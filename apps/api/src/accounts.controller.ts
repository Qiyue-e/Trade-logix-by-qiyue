import { randomBytes, randomUUID } from "node:crypto"
import { Controller, Req as R } from "@nestjs/common"
import {
  D, LEDGER_KINDS, brokerOffset, contractStatus, isZone, localDay, openExposure, periodLoss, periodStart, positionSize, str, type LedgerKind, type OffsetRule,
} from "@tradelogix/domain"
import { accountMetrics, asOwner, asSystem, audit, bookRows, canonical, cfg, closedTrades, decrypt, emit, encrypt, enqueue, externalFlows, hashToken, isUniqueViolation, notify, randomToken, sha256, sumBook, wakeTerminal, wakeWorker, type Filter, type GroupBy, type Tx } from "@tradelogix/db"
import { z } from "zod"
import { ApiError, Ext, Op, conflict, invalid, notFound, type Req } from "./lib/http.ts"
import { accountOut, before, connState, dealOut, decodeCursor, iso, orderOut, ownAccount, page, positionOut, tradeOut, type Account } from "./lib/map.ts"
import { limit } from "./lib/limits.ts"
import { effectiveLimits } from "./lib/plan.ts"

const id = (r: Req) => String(r.params.accountId)
const owned = <T>(r: Req, fn: (tx: Tx, a: Account) => Promise<T>) => asOwner(r.userId, async (tx) => fn(tx, await ownAccount(tx, r.userId, id(r))))

export function filterOf(q: any): Filter {
  const f = { from: q.from && new Date(q.from), to: q.to && new Date(q.to), symbol: q.symbol, strategyId: q.strategyId }
  if (f.from && f.to) {
    if (f.from >= f.to) throw invalid("Awal rentang harus sebelum akhir")
    if (+f.to - +f.from > 367 * 86_400_000) throw invalid("Rentang maksimum 366 hari")
  }
  return f
}
export async function zoneOf(tx: Tx, userId: string, given?: string) {
  if (given && !isZone(given)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
  return given ?? (await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: userId } })).timezone
}
/** Ikat identitas broker dari klaim terminal ke akun, lalu izinkan terminal menukar token. */
async function approvePairing(tx: Tx, p: { id: string; claim: unknown; rejected_at: Date | null; expires_at: Date; rel_account_id: Account }) {
  const c = p.claim as any
  const a = p.rel_account_id
  if (p.rejected_at || p.expires_at <= new Date()) throw conflict("PAIRING_EXPIRED", "Permintaan ini sudah tidak berlaku")
  if ((await activeMt5(tx, a.owner_id, a.id)) >= (await effectiveLimits(tx, a.owner_id)).mt5Accounts) throw new ApiError(403, "QUOTA_EXCEEDED", "Kuota akun MT5 aktif sudah terpakai")
  const same = a.server_key === c.server && a.login_hash === c.loginHash
  if (!same && (await tx.deals.count({ where: { account_id: a.id } }))) throw conflict("ACCOUNT_MISMATCH", "Terminal memakai akun lain. Histori akun ini tidak boleh berganti identitas.")
  if (!same && (await tx.trading_accounts.count({ where: { owner_id: a.owner_id, server_key: c.server, login_hash: c.loginHash, id: { not: a.id } } }))) throw conflict("ACCOUNT_ALREADY_CONNECTED", "Akun MT5 ini sudah ada di daftar akun Anda")
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: c.currency }).resolvedOptions().maximumFractionDigits ?? 2
  await tx.trading_accounts.update({ where: { id: a.id }, data: { server_key: c.server, login_hash: c.loginHash, login_mask: c.loginMask, mode: c.mode, currency: c.currency, digits } })
  const { count } = await tx.pairing_codes.updateMany({ where: { id: p.id, approved_at: null, rejected_at: null }, data: { approved_at: new Date(), expires_at: new Date(Date.now() + cfg.pairingTtl * 1000) } })
  if (!count) throw conflict("PAIRING_EXPIRED", "Permintaan ini sudah tidak berlaku")
}
const activeMt5 = (tx: Tx, ownerId: string, except?: string) =>
  tx.mt5_connections.count({ where: { revoked_at: null, token_hash: { not: null }, rel_broker_id: { rel_account_id: { owner_id: ownerId, ...(except ? { id: { not: except } } : {}) } } } })

/** Penghubung MT5 melapor setiap 5 detik. */
const HOST_TTL = 20_000

@Controller()
export class AccountsController {
  @Op("tl017")
  list(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const rows = await tx.trading_accounts.findMany({ where: { owner_id: r.userId }, orderBy: { created_at: "asc" }, take: 100 })
      const items = []
      for (const a of rows) items.push(accountOut(a, (await connState(tx, a)).state))
      return { items }
    })
  }

  @Op("tl018")
  async create(@R() r: Req) {
    const { alias, source, currency } = r.body
    if (!Intl.supportedValuesOf("currency").includes(currency)) throw invalid("Mata uang tidak dikenal", "INVALID_CURRENCY")
    const manual = source === "manual"
    return asOwner(r.userId, async (tx) => {
      const count = await tx.trading_accounts.count({ where: { owner_id: r.userId } })
      if (count >= 50) throw new ApiError(403, "QUOTA_EXCEEDED", "Jumlah akun sudah maksimal")
      if (!manual && (await activeMt5(tx, r.userId)) >= (await effectiveLimits(tx, r.userId)).mt5Accounts) throw new ApiError(403, "QUOTA_EXCEEDED", "Kuota akun MT5 aktif sudah terpakai. Putuskan koneksi lain lebih dulu.")
      const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
      // Identitas sementara unik sampai terminal dikonfirmasi pemilik.
      const a = await tx.trading_accounts.create({ data: { owner_id: r.userId, alias, source, currency, digits, mode: manual ? "manual" : "hedging", server_key: manual ? "manual" : "pending", login_hash: randomUUID(), login_mask: "" } })
      return accountOut(a, manual ? "manual" : "pending")
    })
  }

  @Op("tl019")
  rename(@R() r: Req) {
    return owned(r, async (tx, a) => accountOut(await tx.trading_accounts.update({ where: { id: a.id }, data: { alias: r.body.alias } }), (await connState(tx, a)).state))
  }

  @Op("tl020")
  overview(@R() r: Req) {
    const f = filterOf(r.q)
    return owned(r, async (tx, a) => {
      const cursor = Number(a.stream_seq)
      const { state } = await connState(tx, a)
      const snap = await tx.account_snapshots.findFirst({ where: { account_id: a.id, resolution: "latest" } })
      const net = str(await sumBook(tx, a.id, f))
      const closedCount = (await closedTrades(tx, a.id, f)).length
      if (a.source === "manual") {
        const total = str(await sumBook(tx, a.id))
        return { asOf: new Date().toISOString(), status: "online", currency: a.currency, balance: total, equity: total, floating: "0", net, closedCount, cursor }
      }
      if (!snap) throw conflict("SNAPSHOT_UNAVAILABLE", "Nilai akun belum diterima dari terminal")
      return { asOf: iso(snap.observed_at), status: contractStatus(state), currency: a.currency, balance: str(snap.balance), equity: str(snap.equity), floating: str(snap.floating), net, closedCount, cursor }
    })
  }

  /** Keadaan lengkap untuk UI, termasuk nilai yang belum tersedia sebagai null. */
  @Ext("get", "accounts/:accountId/details")
  details(@R() r: Req) {
    return owned(r, async (tx, a) => {
      const { state, broker, backlog } = await connState(tx, a)
      const snap = await tx.account_snapshots.findFirst({ where: { account_id: a.id, resolution: "latest" } })
      const [uncertain, unconfirmed, review, unlinked] = [
        await tx.deals.count({ where: { account_id: a.id, happened_at: null, voided: false } }), await tx.balance_transactions.count({ where: { account_id: a.id, state: "unconfirmed" } }),
        await tx.trades.count({ where: { account_id: a.id, state: "review" } }), await tx.trade_journals.count({ where: { owner_id: r.userId, link_state: "needs_link" } }),
      ]
      const first = await tx.deals.findFirst({ where: { account_id: a.id, happened_at: { not: null } }, orderBy: { happened_at: "asc" } })
      const zone = await zoneOf(tx, r.userId)
      const now = new Date()
      const day = periodStart(now, zone, 0, "day")
      const month = new Date(`${localDay(now, zone).slice(0, 7)}-01T00:00:00Z`)
      const monthStart = new Date(+month - (brokerOffset({ type: "iana", zone }, +month) ?? 0) * 60_000)
      const symbols = await tx.trades.findMany({ where: { account_id: a.id, deleted_at: null }, distinct: ["symbol"], select: { symbol: true }, orderBy: { symbol: "asc" } })
      return {
        id: a.id, alias: a.alias, source: a.source, mode: a.mode, currency: a.currency, digits: a.digits, server: a.source === "mt5" && !["pending", "manual"].includes(a.server_key) ? maskServer(a.server_key) : null, loginMask: a.login_mask || null,
        state, lastSeen: iso(broker?.last_seen) ?? null, matchedThrough: iso(broker?.matched_through) ?? null, lastError: broker?.last_error ?? null, processed: broker?.processed ?? 0, backlog,
        eaVersion: broker?.inv_mt5_connections_broker_id?.ea_version ?? null, tokenExpiresAt: iso(broker?.inv_mt5_connections_broker_id?.expires_at) ?? null,
        snapshot: snap && { at: iso(snap.observed_at), balance: str(snap.balance), equity: str(snap.equity), floating: str(snap.floating), credit: str(snap.credit) },
        booked: { day: str(await sumBook(tx, a.id, { from: day })), week: str(await sumBook(tx, a.id, { from: periodStart(now, zone, 0, "week") })), month: str(await sumBook(tx, a.id, { from: monthStart })), total: str(await sumBook(tx, a.id)) },
        historyFrom: iso(first?.happened_at) ?? null, offsetRule: a.offset_rules ?? null, symbols: symbols.map((s) => s.symbol),
        attention: { uncertainDates: uncertain, unconfirmedFlows: unconfirmed, reviewTrades: review, unlinkedJournals: unlinked }, seq: Number(a.stream_seq),
      }
    })
  }

  @Ext("put", "accounts/:accountId/broker-time", { schema: z.object({ rule: z.discriminatedUnion("type", [
    z.object({ type: z.literal("fixed"), offset: z.number().int().min(-840).max(840) }), z.object({ type: z.literal("iana"), zone: z.string().max(64) }), z.object({ type: z.literal("us_dst"), base: z.number().int().min(-840).max(840) }),
  ]) }) })
  brokerTime(@R() r: Req) {
    const rule = r.body.rule as OffsetRule
    if (rule.type === "iana" && !isZone(rule.zone)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
    return owned(r, async (tx, a) => {
      await tx.trading_accounts.update({ where: { id: a.id }, data: { offset_rules: rule as any, broker_zone: rule.type === "iana" ? rule.zone : null } })
      await audit(tx, { actor: r.userId, action: "account.broker_time", type: "account", key: a.id, requestId: r.requestId, metadata: rule })
      const j = await enqueue(tx, r.userId, "remap_time", { accountId: a.id })
      return { id: j.id, state: j.state }
    })
  }

  @Ext("get", "accounts/:accountId/flows")
  flows(@R() r: Req) {
    return owned(r, async (tx, a) => {
      const rows = await tx.balance_transactions.findMany({ where: { account_id: a.id }, orderBy: [{ booked_at: "desc" }, { id: "desc" }], take: 200, include: { rel_deal_id: { select: { ticket: true, kind: true, comment: true, voided: true } } } })
      return { items: rows.map((b) => ({ id: b.id, kind: b.kind, state: b.state, amount: str(b.amount), currency: b.currency, bookedAt: iso(b.booked_at) ?? null, ticket: b.rel_deal_id.ticket, brokerKind: b.rel_deal_id.kind, comment: b.rel_deal_id.comment, voided: b.rel_deal_id.voided, mappedBy: b.mapped_by })) }
    })
  }

  @Ext("patch", "flows/:id", { schema: z.object({ kind: z.enum(LEDGER_KINDS as [LedgerKind, ...LedgerKind[]]) }) })
  classify(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const { count } = await tx.balance_transactions.updateMany({ where: { id: String(r.params.id), rel_account_id: { owner_id: r.userId } }, data: { kind: r.body.kind, state: "confirmed", mapped_by: "owner" } })
      if (!count) throw notFound()
      await audit(tx, { actor: r.userId, action: "flow.classified", type: "balance_transaction", key: String(r.params.id), requestId: r.requestId, metadata: { kind: r.body.kind } })
      return { kind: r.body.kind, state: "confirmed" }
    })
  }

  // ---- Login broker ---------------------------------------------------------------------------

  @Ext("get", "terminal-logins/options")
  loginOptions() {
    return asSystem(async (tx) => {
      const h = await tx.terminal_hosts.findFirst({ where: { seen_at: { gt: new Date(Date.now() - HOST_TTL) } }, orderBy: { seen_at: "desc" } })
      return { available: !!h, servers: (h?.servers as string[] | undefined) ?? [] }
    })
  }

  /** Simpan login investor. Penghubung di mesin Windows menjalankannya; kata sandi tidak pernah dikirim kembali. */
  @Ext("post", "terminal-logins", { recent: true, status: 202, schema: z.object({
    accountId: z.uuid().optional(), alias: z.string().trim().min(1).max(80).optional(), server: z.string().trim().regex(/^[\w .-]{3,64}$/, "nama server tidak dikenal"),
    login: z.string().trim().regex(/^\d{3,20}$/, "nomor akun hanya berisi angka"), password: z.string().regex(/^[\x21-\x7e]{4,64}$/, "kata sandi memuat karakter yang tidak didukung"), historyDays: z.union([z.literal(90), z.literal(365), z.literal(1825)]).default(90),
  }).refine((b) => b.accountId || b.alias, { message: "nama akun wajib diisi", path: ["alias"] }) })
  connectLogin(@R() r: Req) {
    const b = r.body
    limit(`terminal-login:${r.userId}`, 10, 900)
    return asSystem(async (tx) => {
      if (!(await tx.terminal_hosts.count({ where: { seen_at: { gt: new Date(Date.now() - HOST_TTL) } } }))) throw new ApiError(503, "TERMINAL_HOST_OFFLINE", "Penghubung MT5 tidak berjalan di server ini")
      if ((await activeMt5(tx, r.userId, b.accountId)) >= (await effectiveLimits(tx, r.userId)).mt5Accounts) throw new ApiError(403, "QUOTA_EXCEEDED", "Kuota akun MT5 aktif sudah terpakai. Putuskan koneksi lain lebih dulu.")
      const currency = (await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: r.userId } })).display_currency
      const a = b.accountId ? await ownAccount(tx, r.userId, b.accountId)
        : await tx.trading_accounts.create({ data: { owner_id: r.userId, alias: b.alias, source: "mt5", currency, digits: 2, mode: "hedging", server_key: "pending", login_hash: randomUUID(), login_mask: "" } })
      if (a.source !== "mt5") throw invalid("Akun manual tidak dapat dihubungkan ke MT5")
      if (a.server_key !== "pending" && a.login_hash !== hashToken(sha256(`${a.server_key}|${b.login}`)) && (await tx.deals.count({ where: { account_id: a.id } }))) throw conflict("ACCOUNT_MISMATCH", "Akun ini berisi histori nomor lain. Buat akun baru untuk nomor tersebut.")
      const data = { server: b.server, secret_enc: encrypt(JSON.stringify({ login: b.login, password: b.password })), state: "queued", error: null, symbol: null, pairing_id: null }
      await tx.terminal_logins.upsert({ where: { account_id: a.id }, create: { account_id: a.id, ...data }, update: { ...data, version: { increment: 1 } } })
      const now = new Date()
      const span = { resync_from: new Date(+now - b.historyDays * 86_400_000), resync_to: now }
      await tx.broker_connections.upsert({ where: { account_id: a.id }, create: { account_id: a.id, provider: "mt5-ea", status: "pending", ...span }, update: span })
      await audit(tx, { actor: r.userId, action: "connection.login_saved", type: "account", key: a.id, requestId: r.requestId })
      await wakeTerminal(tx)
      return { accountId: a.id, state: "queued" }
    })
  }

  @Ext("get", "accounts/:accountId/terminal")
  loginState(@R() r: Req) {
    return asSystem(async (tx) => {
      const t = await tx.terminal_logins.findUnique({ where: { account_id: (await ownAccount(tx, r.userId, id(r))).id } })
      return t ? { state: t.state, error: t.error, server: t.server, updatedAt: iso(t.updated_at) } : { state: "none", error: null, server: null, updatedAt: null }
    })
  }

  // ---- Pairing -------------------------------------------------------------------------------

  @Op("tl021", { recent: true, secret: true })
  async pair(@R() r: Req) {
    return asSystem(async (tx) => {
      const a = await ownAccount(tx, r.userId, id(r))
      if (a.source !== "mt5") throw invalid("Akun manual tidak dapat dihubungkan ke MT5")
      if ((await activeMt5(tx, r.userId, a.id)) >= (await effectiveLimits(tx, r.userId)).mt5Accounts) throw new ApiError(403, "QUOTA_EXCEEDED", "Kuota akun MT5 aktif sudah terpakai")
      await tx.pairing_codes.updateMany({ where: { account_id: a.id, consumed_at: null, expires_at: { gt: new Date() } }, data: { expires_at: new Date() } })
      const code = [...randomBytes(8)].map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b & 31]).join("").replace(/(.{4})/, "$1-")
      const expires = new Date(Date.now() + cfg.pairingTtl * 1000)
      const p = await tx.pairing_codes.create({ data: { account_id: a.id, code_hash: hashToken(code), expires_at: expires, attempts: 0 } })
      return { pairingId: p.id, code, expiresAt: expires.toISOString() }
    })
  }

  @Op("tl022")
  async claim(@R() r: Req) {
    const b = r.body
    const claimToken = randomToken()
    return asSystem(async (tx) => {
      const p = await tx.pairing_codes.findUnique({ where: { code_hash: hashToken(b.code.trim().toUpperCase()) } })
      if (!p || p.expires_at <= new Date()) throw new ApiError(404, "PAIRING_CODE_INVALID", "Kode tidak ditemukan atau kedaluwarsa. Buat kode baru di web.")
      const { count } = await tx.pairing_codes.updateMany({ where: { id: p.id, claimed_at: null }, data: {
        claimed_at: new Date(), claim_hash: hashToken(claimToken), pending_device: b.device,
        claim: { server: b.server, loginMask: b.loginMask, loginHash: hashToken(b.loginHash), mode: b.mode, currency: b.currency, eaVersion: b.eaVersion, build: b.build },
      } })
      if (!count) throw conflict("PAIRING_CODE_USED", "Kode sudah dipakai. Buat kode baru di web.")
      // Login yang diisi pemilik di web sudah menjadi persetujuan, asalkan terminal benar-benar masuk ke akun itu.
      const t = await tx.terminal_logins.findUnique({ where: { pairing_id: p.id } })
      if (t) {
        const { login } = JSON.parse(decrypt(t.secret_enc!)) as { login: string }
        if (b.server.toLowerCase() !== t.server.toLowerCase() || b.loginHash !== sha256(`${b.server}|${login}`)) throw conflict("ACCOUNT_MISMATCH", "Terminal memakai akun lain")
        await approvePairing(tx, await tx.pairing_codes.findUniqueOrThrow({ where: { id: p.id }, include: { rel_account_id: true } }))
      }
      return { claimToken, pairingId: p.id }
    })
  }

  @Op("tl023")
  async pairing(@R() r: Req) {
    const p = await asSystem((tx) => tx.pairing_codes.findFirst({ where: { id: String(r.params.id), rel_account_id: { owner_id: r.userId } } }))
    if (!p) throw notFound()
    const c = p.claim as any
    const state = p.consumed_at ? "connected" : p.rejected_at ? "rejected" : p.approved_at ? "approved" : p.expires_at <= new Date() ? "expired" : c ? "claimed" : "waiting"
    return { state, server: c ? maskServer(c.server) : "-", loginMask: c?.loginMask ?? "-", device: p.pending_device ?? "-" }
  }

  @Op("tl024")
  async approve(@R() r: Req) {
    if (r.body.confirmed !== true) throw invalid("Konfirmasi identitas akun diperlukan")
    try {
      return await asSystem(async (tx) => {
        const p = await tx.pairing_codes.findFirst({ where: { id: String(r.params.id), rel_account_id: { owner_id: r.userId } }, include: { rel_account_id: true } })
        if (!p) throw notFound()
        if (!p.claim) throw conflict("PAIRING_NOT_CLAIMED", "Terminal belum memakai kode ini")
        if (p.approved_at) return { state: "approved" }
        await approvePairing(tx, p)
        await audit(tx, { actor: r.userId, action: "connection.approved", type: "account", key: p.account_id, requestId: r.requestId })
        return { state: "approved" }
      })
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("ACCOUNT_ALREADY_CONNECTED", "Akun MT5 ini sudah ada di daftar akun Anda")
      throw e
    }
  }

  @Ext("post", "pairings/:id/reject")
  async reject(@R() r: Req) {
    const { count } = await asSystem((tx) => tx.pairing_codes.updateMany({ where: { id: String(r.params.id), approved_at: null, rel_account_id: { owner_id: r.userId } }, data: { rejected_at: new Date(), expires_at: new Date() } }))
    if (!count) throw notFound()
    return { state: "rejected" }
  }

  @Op("tl025")
  async token(@R() r: Req) {
    return asSystem(async (tx) => {
      const p = await tx.pairing_codes.findUnique({ where: { claim_hash: hashToken(r.body.claimToken) } })
      if (!p || p.consumed_at || p.rejected_at || p.expires_at <= new Date() || p.pending_device !== r.body.device) throw new ApiError(404, "PAIRING_CODE_INVALID", "Persetujuan tidak ditemukan atau sudah dipakai")
      if (!p.approved_at) throw conflict("PENDING_APPROVAL", "Menunggu persetujuan di web")
      const { count } = await tx.pairing_codes.updateMany({ where: { id: p.id, consumed_at: null }, data: { consumed_at: new Date() } })
      if (!count) throw conflict("PAIRING_CODE_USED", "Persetujuan sudah dipakai")
      const c = p.claim as any
      const now = new Date()
      const broker = await tx.broker_connections.upsert({
        where: { account_id: p.account_id }, create: { account_id: p.account_id, provider: "mt5-ea", status: "importing", last_seen: now },
        update: { status: "importing", last_error: null, last_seen: now, processed: 0 },
      })
      // Pilihan rentang dari web dapat sudah tersimpan sebelum token ditukar.
      if (!broker.resync_from) await tx.broker_connections.update({ where: { id: broker.id }, data: { resync_from: new Date(+now - cfg.lookbackDays * 86_400_000), resync_to: now } })
      const accessToken = randomToken()
      const expires_at = new Date(+now + cfg.connectorTtlDays * 86_400_000)
      const data = { device_id: r.body.device, token_hash: hashToken(accessToken), prev_token_hash: null, expires_at, revoked_at: null, build: c.build, ea_version: c.eaVersion, seq: 0n }
      const m = await tx.mt5_connections.upsert({ where: { broker_id: broker.id }, create: { broker_id: broker.id, generation: 1, ...data }, update: { ...data, generation: { increment: 1 } } })
      return { accessToken, expiresAt: expires_at.toISOString(), generation: m.generation }
    })
  }

  @Op("tl026")
  async rotate(@R() r: Req) {
    return asSystem(async (tx) => {
      const m = await tx.mt5_connections.findUniqueOrThrow({ where: { id: r.connector.connectionId } })
      if (m.device_id !== r.body.device) throw new ApiError(403, "DEVICE_MISMATCH", "Token terikat pada perangkat lain")
      const accessToken = randomToken()
      const expires_at = new Date(Date.now() + cfg.connectorTtlDays * 86_400_000)
      await tx.mt5_connections.update({ where: { id: m.id }, data: { prev_token_hash: hashToken(/^Bearer (\S+)$/.exec(r.headers.authorization!)![1]), token_hash: hashToken(accessToken), expires_at } })
      return { accessToken, expiresAt: expires_at.toISOString() }
    })
  }

  @Op("tl027")
  async heartbeat(@R() r: Req) {
    const { generation, connected, loginHash } = r.body
    const c = r.connector
    if (generation !== c.generation) throw conflict("STALE_GENERATION", "Terminal lain sudah menggantikan koneksi ini")
    return asSystem(async (tx) => {
      const b = await tx.broker_connections.findUniqueOrThrow({ where: { id: c.brokerId }, include: { rel_account_id: true } })
      const a = b.rel_account_id
      if (a.login_hash !== hashToken(loginHash)) {
        await tx.broker_connections.update({ where: { id: b.id }, data: { status: "review", last_error: "ACCOUNT_SWITCHED" } })
        await emit(tx, a.id, "connection.changed", { status: "review", lastSeen: new Date().toISOString() })
        return { state: "review", command: "none" }
      }
      const now = new Date()
      const recovered = b.status === "offline" || (b.last_seen && +now - +b.last_seen > 60_000 && b.status === "online")
      const lost = !connected && b.broker_connected
      const cleared = b.status === "review" && b.last_error === "ACCOUNT_SWITCHED"
      let { resync_from, resync_to } = b
      if ((recovered || cleared) && !resync_from) {
        const cp = await tx.synchronization_checkpoints.findFirst({ where: { connection_id: c.connectionId, stream: "history", complete_through: { not: null } }, orderBy: { complete_through: "desc" } })
        resync_from = cp ? new Date(+cp.complete_through! - cfg.overlapMinutes * 60_000) : new Date(+now - cfg.lookbackDays * 86_400_000)
        resync_to = now
      }
      const status = recovered || cleared ? "importing" : b.status
      await tx.broker_connections.update({ where: { id: b.id }, data: { last_seen: now, broker_connected: connected, status, resync_from, resync_to, ...(cleared ? { last_error: null } : {}) } })
      if (recovered) {
        await emit(tx, a.id, "connection.changed", { status: "stale", lastSeen: now.toISOString() })
        await notify(tx, { ownerId: a.owner_id, accountId: a.id, kind: "connection_restored", dedup: `restored:${a.id}:${+(b.last_seen ?? 0)}`, href: "/accounts", message: { id: `Koneksi ${a.alias} pulih. Histori sedang dicocokkan.`, en: `${a.alias} is back. History is being reconciled.` } })
      }
      if (lost) {
        await emit(tx, a.id, "connection.changed", { status: "offline", lastSeen: now.toISOString() })
        await notify(tx, { ownerId: a.owner_id, accountId: a.id, kind: "connection_lost", dedup: `broker:${a.id}:${Math.floor(+now / 60_000)}`, urgency: "warning", href: "/accounts", message: { id: `Terminal ${a.alias} terputus dari broker.`, en: `The ${a.alias} terminal lost its broker connection.` } })
      } else if (connected && !b.broker_connected && !recovered) await emit(tx, a.id, "connection.changed", { status: "online", lastSeen: now.toISOString() })
      return resync_from && resync_to ? { state: status, command: "resync", from: iso(resync_from), to: iso(resync_to) } : { state: status, command: "none" }
    })
  }

  @Op("tl028")
  async batch(@R() r: Req) {
    const b = r.body
    const c = r.connector
    if ((r.rawBody?.length ?? 0) > cfg.maxBatchBytes) throw new ApiError(413)
    const total = ["orders", "deals", "positions", "snapshots", "removedOrderTickets", "removedDealTickets", "symbolSpecs"].reduce((n, k) => n + (b[k]?.length ?? 0), 0)
    if (total > 100) throw new ApiError(413, undefined, "Maksimal 100 objek per batch")
    if (b.stream !== "live" && !(b.rangeFrom && b.rangeTo && b.rangeFrom < b.rangeTo)) throw invalid("Rentang wajib untuk histori")
    if (b.generation !== c.generation) throw conflict("STALE_GENERATION", "Terminal lain sudah menggantikan koneksi ini")
    const key = String(r.headers["idempotency-key"] ?? "")
    if (!key) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Header Idempotency-Key wajib diisi")
    const checksum = sha256(canonical(b))
    return asSystem(async (tx) => {
      const find = () => tx.ingest_batches.findFirst({ where: { connection_id: c.connectionId, OR: [{ idempotency_key: key }, { generation: b.generation, seq: b.seq }] } })
      const replay = (old: NonNullable<Awaited<ReturnType<typeof find>>>) => {
        if (old.checksum !== checksum || old.idempotency_key !== key || Number(old.seq) !== b.seq) throw conflict("BATCH_CONFLICT", "Kunci atau nomor urut sama dengan isi berbeda")
        return { receiptId: old.id, seq: b.seq, state: "duplicate" }
      }
      const old = await find()
      if (old) return replay(old)
      const account = await tx.trading_accounts.findUniqueOrThrow({ where: { id: c.accountId } })
      if ((b.snapshots ?? []).some((s: any) => s.currency !== account.currency)) throw invalid("Mata uang snapshot berbeda dari akun", "CURRENCY_MISMATCH")
      const [row] = await tx.ingest_batches.createManyAndReturn({ data: [{ connection_id: c.connectionId, generation: b.generation, seq: b.seq, idempotency_key: key, checksum, body: b, state: "stored" }], skipDuplicates: true })
      if (!row) return replay((await find())!)
      await tx.mt5_connections.updateMany({ where: { id: c.connectionId, seq: { lt: b.seq } }, data: { seq: b.seq } })
      await wakeWorker(tx)
      return { receiptId: row.id, seq: b.seq, state: "stored" }
    })
  }

  @Op("tl029")
  sync(@R() r: Req) {
    return owned(r, async (tx, a) => {
      const { state, broker } = await connState(tx, a)
      return { accountId: a.id, status: state, ...(broker?.last_seen ? { lastSeen: iso(broker.last_seen) } : {}), ...(broker?.matched_through ? { matchedThrough: iso(broker.matched_through) } : {}), progress: broker?.processed ?? 0 }
    })
  }

  @Op("tl030")
  async resync(@R() r: Req) {
    const [from, to] = [new Date(r.body.from), new Date(r.body.to)]
    if (from >= to) throw invalid("Awal rentang harus sebelum akhir")
    return asSystem(async (tx) => {
      const a = await ownAccount(tx, r.userId, id(r))
      if (a.source !== "mt5") throw invalid("Akun manual tidak memiliki sinkronisasi")
      const active = await tx.jobs.findFirst({ where: { owner_id: r.userId, kind: "resync", state: "queued", AND: [{ params: { path: ["accountId"], equals: a.id } }, { params: { path: ["from"], equals: from.toISOString() } }, { params: { path: ["to"], equals: to.toISOString() } }] } })
      const j = active ?? (await tx.jobs.create({ data: { owner_id: r.userId, kind: "resync", state: "queued", params: { accountId: a.id, from: from.toISOString(), to: to.toISOString() } } }))
      await tx.broker_connections.upsert({ where: { account_id: a.id }, create: { account_id: a.id, provider: "mt5-ea", status: "pending", resync_from: from, resync_to: to }, update: { resync_from: from, resync_to: to } })
      return { id: j.id, state: j.state }
    })
  }

  @Op("tl031")
  async disconnect(@R() r: Req) {
    return asSystem(async (tx) => {
      const a = await ownAccount(tx, r.userId, id(r))
      const b = await tx.broker_connections.findUnique({ where: { account_id: a.id } })
      if (!b) throw notFound()
      await tx.mt5_connections.updateMany({ where: { broker_id: b.id }, data: { revoked_at: new Date(), token_hash: null, prev_token_hash: null } })
      await tx.broker_connections.update({ where: { id: b.id }, data: { status: "offline", broker_connected: false, last_error: "REVOKED_BY_OWNER", resync_from: null, resync_to: null } })
      await tx.pairing_codes.updateMany({ where: { account_id: a.id, consumed_at: null }, data: { expires_at: new Date() } })
      if ((await tx.terminal_logins.deleteMany({ where: { account_id: a.id } })).count) await wakeTerminal(tx)
      await emit(tx, a.id, "connection.changed", { status: "offline", lastSeen: (b.last_seen ?? new Date()).toISOString() })
      await audit(tx, { actor: r.userId, action: "connection.revoked", type: "account", key: a.id, requestId: r.requestId })
      return { message: "Koneksi diputus. Histori dan jurnal tetap tersimpan." }
    })
  }

  // ---- Bacaan sumber --------------------------------------------------------------------------

  @Op("tl032")
  orders(@R() r: Req) {
    const f = filterOf(r.q)
    const limit = r.q.limit ?? 50
    return owned(r, async (tx, a) => {
      const rows = await tx.orders.findMany({ where: { account_id: a.id, symbol: f.symbol, placed_at: { gte: f.from, lt: f.to }, ...before("placed_at", decodeCursor(r.q.cursor)) }, orderBy: [{ placed_at: "desc" }, { id: "desc" }], take: limit + 1 })
      const p = page(rows, limit, (o) => o.placed_at)
      return { items: p.rows.map(orderOut), ...(p.pageCursor ? { pageCursor: p.pageCursor } : {}) }
    })
  }

  @Op("tl033")
  deals(@R() r: Req) {
    const f = filterOf(r.q)
    const limit = r.q.limit ?? 50
    return owned(r, async (tx, a) => {
      const c = decodeCursor(r.q.cursor)
      const ms = c && BigInt(+c.at)
      const rows = await tx.deals.findMany({
        where: { account_id: a.id, symbol: f.symbol, ...(f.from || f.to ? { happened_at: { gte: f.from, lt: f.to } } : {}), ...(f.strategyId ? { inv_trade_allocations_deal_id: { some: { rel_trade_id: { inv_trade_journals_trade_id: { strategy_id: f.strategyId } } } } } : {}),
          ...(c ? { OR: [{ broker_time_ms: { lt: ms! } }, { broker_time_ms: ms!, id: { lt: c.id } }] } : {}) },
        orderBy: [{ broker_time_ms: "desc" }, { id: "desc" }], take: limit + 1,
      })
      const p = page(rows, limit, (d) => new Date(Number(d.broker_time_ms)))
      return { items: p.rows.map(dealOut), ...(p.pageCursor ? { pageCursor: p.pageCursor } : {}) }
    })
  }

  @Op("tl034")
  positions(@R() r: Req) {
    return owned(r, async (tx, a) => {
      const rows = await tx.positions.findMany({ where: { account_id: a.id, closed_at: null, symbol: r.q.symbol }, orderBy: { opened_at: "asc" }, take: 100 })
      const snap = await tx.account_snapshots.findFirst({ where: { account_id: a.id, resolution: "latest" } })
      if (a.source === "mt5" && !snap) throw conflict("SNAPSHOT_UNAVAILABLE", "Posisi belum diketahui karena snapshot belum diterima")
      return { items: rows.map(positionOut), asOf: iso(snap?.observed_at ?? new Date())! }
    })
  }

  @Op("tl035")
  trades(@R() r: Req) {
    const f = filterOf(r.q)
    const limit = r.q.limit ?? 50
    return owned(r, async (tx, a) => {
      const rows = await tx.trades.findMany({
        where: { account_id: a.id, deleted_at: null, symbol: f.symbol, opened_at: { gte: f.from, lt: f.to }, ...(f.strategyId ? { inv_trade_journals_trade_id: { strategy_id: f.strategyId } } : {}), ...before("opened_at", decodeCursor(r.q.cursor)) },
        orderBy: [{ opened_at: "desc" }, { id: "desc" }], take: limit + 1,
      })
      const p = page(rows, limit, (t) => t.opened_at)
      return { items: p.rows.map(tradeOut), ...(p.pageCursor ? { pageCursor: p.pageCursor } : {}) }
    })
  }

  @Op("tl046")
  analytics(@R() r: Req) {
    const f = filterOf(r.q)
    return owned(r, async (tx, a) => {
      const metrics = await accountMetrics(tx, a, f, await zoneOf(tx, r.userId, r.q.timezone), r.q.groupBy as GroupBy | undefined)
      const coverage = metrics.held ? "held" : metrics.reviewCount || metrics.uncertainDates ? "partial" : "full"
      return { sample: metrics.stats?.count ?? 0, metrics, coverage }
    })
  }

  @Op("tl047")
  calendar(@R() r: Req) {
    const f = filterOf(r.q)
    return owned(r, async (tx, a) => {
      const zone = await zoneOf(tx, r.userId, r.q.timezone)
      if (!f.from) f.from = new Date(Date.now() - 31 * 86_400_000)
      const { broker } = await connState(tx, a)
      const days = new Map<string, { pnl: ReturnType<typeof D>; count: number; wins: number; coverage: "full" | "partial" }>()
      const at = (d: Date) => { const k = localDay(d, zone); let x = days.get(k); if (!x) days.set(k, (x = { pnl: D(0), count: 0, wins: 0, coverage: "full" })); return x }
      for (const b of await bookRows(tx, a.id, f)) if (b.at) { const d = at(b.at); d.pnl = d.pnl.plus(D(b.amount)) }
      for (const t of await closedTrades(tx, a.id, f)) { const d = at(t.closed_at!); d.count++; if (t.net.gt(0)) d.wins++ }
      const review = await tx.trades.findMany({ where: { account_id: a.id, state: "review", deleted_at: null }, select: { opened_at: true, closed_at: true } })
      for (const t of review) for (const x of [t.opened_at, t.closed_at]) if (x && x >= f.from && (!f.to || x < f.to)) at(x).coverage = "partial"
      // Hari yang belum terbaca tuntas dari terminal ditandai belum lengkap, bukan dianggap kosong.
      if (a.source === "mt5" && broker?.matched_through) for (const [k, d] of days) if (k > localDay(broker.matched_through, zone)) d.coverage = "partial"
      return { items: [...days].sort(([x], [y]) => (x < y ? -1 : 1)).slice(0, 100).map(([day, d]) => ({ day, pnl: str(d.pnl), count: d.count, wins: d.wins, coverage: d.coverage })) }
    })
  }

  /** Rincian satu tanggal: penyusun P/L buku dan trade yang selesai pada tanggal itu. */
  @Ext("get", "accounts/:accountId/day", { schema: z.object({ from: z.iso.datetime(), to: z.iso.datetime(), symbol: z.string().optional(), strategyId: z.uuid().optional() }) })
  day(@R() r: Req) {
    const f = filterOf(r.q)
    return owned(r, async (tx, a) => {
      const book = await bookRows(tx, a.id, f)
      const closed = await closedTrades(tx, a.id, f)
      const ids = new Set(closed.map((t) => t.id))
      return {
        total: str(book.reduce((s, b) => s.plus(D(b.amount)), D(0))), closed: closed.map(tradeOut),
        openCosts: str(book.filter((b) => !b.trade_id || !ids.has(b.trade_id)).reduce((s, b) => s.plus(D(b.amount)), D(0))),
        rows: book.map((b) => ({ at: iso(b.at) ?? null, amount: str(b.amount), source: b.source, ref: b.ref, symbol: b.symbol, label: b.label, tradeId: b.trade_id })),
      }
    })
  }

  // ---- Risiko ---------------------------------------------------------------------------------

  @Op("tl052")
  risk(@R() r: Req) {
    return owned(r, async (tx, a) => {
      const s = await tx.risk_settings.findFirst({ where: { account_id: a.id }, orderBy: { version: "desc" } })
      if (!s) throw new ApiError(404, "RISK_NOT_SET", "Batas risiko belum disetel")
      return riskOut(s)
    })
  }

  @Op("tl053")
  setRisk(@R() r: Req) {
    const b = r.body
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(b.resetTime)
    if (!m) throw invalid("Jam reset memakai format HH:MM")
    if (!isZone(b.timezone)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
    for (const k of ["dailyPct", "weeklyPct", "maxDdPct"]) if (D(b[k]).gt(100)) throw invalid(`${k} maksimal 100`)
    return owned(r, async (tx, a) => {
      const last = await tx.risk_settings.findFirst({ where: { account_id: a.id }, orderBy: { version: "desc" } })
      const s = await tx.risk_settings.create({ data: { account_id: a.id, version: (last?.version ?? 0) + 1, basis: b.basis, timezone: b.timezone, reset_min: +m[1] * 60 + +m[2], daily_pct: b.dailyPct, weekly_pct: b.weeklyPct, max_dd_pct: b.maxDdPct, max_trades: b.maxTrades, challenge: b.challenge ?? undefined, effective_at: new Date() } })
      await audit(tx, { actor: r.userId, action: "risk.updated", type: "account", key: a.id, requestId: r.requestId, metadata: { version: s.version } })
      return riskOut(s)
    })
  }

  @Op("tl054")
  violations(@R() r: Req) {
    const f = filterOf(r.q)
    return owned(r, async (tx, a) => {
      const rows = await tx.risk_violations.findMany({ where: { rel_rule_id: { account_id: a.id }, created_at: { gte: f.from, lt: f.to } }, orderBy: { created_at: "desc" }, take: r.q.limit ?? 50 })
      return { items: rows.map((v) => ({ ruleKey: v.rule_key, period: v.period, threshold: str(v.threshold), observed: str(v.observed), at: iso(v.created_at)! })) }
    })
  }

  @Ext("get", "accounts/:accountId/risk/usage")
  usage(@R() r: Req) {
    return owned(r, async (tx, a) => {
      const s = await tx.risk_settings.findFirst({ where: { account_id: a.id }, orderBy: { version: "desc" } })
      const snap = await tx.account_snapshots.findFirst({ where: { account_id: a.id, resolution: "latest" } })
      const positions = await tx.positions.findMany({ where: { account_id: a.id, closed_at: null } })
      const specs = new Map((await tx.symbol_specs.findMany({ where: { account_id: a.id } })).map((x) => [x.symbol, { tickSize: x.tick_size, tickLoss: x.tick_loss, volumeMin: x.volume_min, volumeMax: x.volume_max, volumeStep: x.volume_step }]))
      const exp = openExposure(positions.map((p) => ({ side: p.side as "buy", volume: p.volume, entryPrice: p.avg_price, sl: p.sl, symbol: p.symbol })), specs)
      const used: Record<string, object | null> = { day: null, week: null }
      if (s && snap) for (const unit of ["day", "week"] as const) {
        const start = periodStart(snap.observed_at, s.timezone, s.reset_min, unit)
        const where = { account_id: a.id, resolution: { not: "latest" } }
        const first = (await tx.account_snapshots.findFirst({ where: { ...where, observed_at: { lte: start } }, orderBy: { observed_at: "desc" } })) ?? (await tx.account_snapshots.findFirst({ where: { ...where, observed_at: { gt: start } }, orderBy: { observed_at: "asc" } }))
        if (!first) continue
        const basis = s.basis === "balance" ? "balance" : "equity"
        const flows = (await externalFlows(tx, a.id, first.observed_at, snap.observed_at)).filter((x) => basis === "equity" || x.kind !== "credit").reduce((n, x) => n.plus(D(x.amount)), D(0))
        const l = periodLoss({ start: first[basis], flows, now: snap[basis] })
        used[unit] = { from: iso(start), start: str(first[basis]), flows: str(flows), loss: str(l.loss), pct: l.pct && str(l.pct), limit: str((unit === "day" ? s.daily_pct : s.weekly_pct) ?? 0) }
      }
      const today = s && (await tx.trades.count({ where: { account_id: a.id, deleted_at: null, opened_at: { gte: periodStart(new Date(), s.timezone, s.reset_min, "day") } } }))
      return { asOf: iso(snap?.observed_at) ?? null, version: s?.version ?? null, ...used, trades: today, maxTrades: s?.max_trades ?? null, exposure: { risk: str(exp.risk), withoutSl: exp.withoutSl, unknown: exp.unknown, positions: positions.length }, symbols: [...specs.keys()].sort() }
    })
  }

  @Op("tl055")
  estimate(@R() r: Req) {
    const b = r.body
    return owned(r, async (tx, a) => {
      const s = await tx.symbol_specs.findUnique({ where: { account_id_symbol: { account_id: a.id, symbol: b.symbol } } })
      if (!s) throw invalid("Metadata instrumen belum diterima dari terminal", "SPEC_MISSING")
      if (Date.now() - +s.observed_at > 30 * 86_400_000) throw invalid("Metadata instrumen sudah lama. Sambungkan terminal untuk memperbarui.", "SPEC_STALE")
      // Biaya per lot memakai rata-rata biaya nyata 50 trade terakhir pada simbol yang sama.
      const recent = await tx.trades.findMany({ where: { account_id: a.id, symbol: b.symbol, state: "closed" }, orderBy: { closed_at: "desc" }, take: 50, select: { commission: true, fee: true, total_lots: true } })
      const lots = recent.reduce((n, t) => n.plus(D(t.total_lots)), D(0))
      const cost = lots.gt(0) ? recent.reduce((n, t) => n.minus(D(t.commission)).minus(D(t.fee)), D(0)).div(lots) : D(0)
      const x = positionSize({ side: b.side, entry: b.entryPrice, sl: b.sl, tp: b.tp, budget: b.budget, costPerLot: cost.gt(0) ? cost : 0, spec: { tickSize: s.tick_size, tickLoss: s.tick_loss, volumeMin: s.volume_min, volumeMax: s.volume_max, volumeStep: s.volume_step } })
      if ("error" in x) throw invalid({ SL_WRONG_SIDE: "Stop loss berada di sisi yang salah", TP_WRONG_SIDE: "Take profit berada di sisi yang salah", BELOW_MINIMUM: "Anggaran terlalu kecil untuk volume minimum broker", INVALID_SPEC: "Metadata instrumen tidak didukung" }[x.error], x.error)
      return { volume: str(x.volume), risk: str(x.risk), asOf: iso(s.observed_at)! }
    })
  }
}

const maskServer = (s: string) => (s.length <= 6 ? `${s.slice(0, 2)}•••` : `${s.slice(0, 4)}•••${s.slice(-3)}`)
const riskOut = (s: any) => ({
  basis: s.basis, timezone: s.timezone, dailyPct: str(s.daily_pct), weeklyPct: str(s.weekly_pct), maxDdPct: str(s.max_dd_pct), maxTrades: s.max_trades,
  resetTime: `${String(Math.floor(s.reset_min / 60)).padStart(2, "0")}:${String(s.reset_min % 60).padStart(2, "0")}`, ...(s.challenge ? { challenge: s.challenge } : {}),
})
