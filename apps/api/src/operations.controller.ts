import { randomUUID } from "node:crypto"
import { Controller, Req as R } from "@nestjs/common"
import { D, FORMULA_VERSION, PLANS, isZone, str, type PlanId } from "@tradelogix/domain"
import { asOwner, asSystem, audit, cfg, closedTrades, enqueue, safeEqual, sign, storage, wakeWorker, type Prisma } from "@tradelogix/db"
import { createHmac } from "node:crypto"
import { filterOf } from "./accounts.controller.ts"
import { ApiError, Ext, Op, conflict, invalid, notFound, type Req } from "./lib/http.ts"
import { limit } from "./lib/limits.ts"
import { before, connState, decodeCursor, iso, ownAccount, page } from "./lib/map.ts"
import { currentPlan, effectiveLimits } from "./lib/plan.ts"

const pid = (r: Req) => String(r.params.id)
const state = (j: { id: string; state: string }) => ({ id: j.id, state: j.state })

async function requireAdmin(r: Req, roles = ["admin"]) {
  if (!roles.includes(r.session.role)) throw new ApiError(403)
  if (!r.session.mfaAt) throw new ApiError(403, "MFA_REQUIRED", "Akses operasi memerlukan verifikasi dua langkah")
}

@Controller()
export class OperationsController {
  @Ext("get", "health", { security: "public" })
  async health() {
    await asSystem((tx) => tx.$queryRaw`select 1`)
    return { ok: true }
  }

  // ---- Laporan dan impor ----------------------------------------------------------------------

  @Op("tl056")
  report(@R() r: Req) {
    limit(`export:${r.userId}`, 10, 3600)
    const b = r.body
    filterOf(b)
    if (!isZone(b.timezone)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
    return asOwner(r.userId, async (tx) => {
      const a = await ownAccount(tx, r.userId, String(r.params.accountId))
      if (!(await effectiveLimits(tx, r.userId)).formats.includes(b.format)) throw new ApiError(403, "PLAN_REQUIRED", "Format ini belum termasuk paket Anda")
      if ((await connState(tx, a)).state === "review") throw conflict("DATA_ON_HOLD", "Laporan ditahan sampai data akun selesai diperiksa")
      return state(await enqueue(tx, r.userId, "report", { ...b, accountId: a.id, formulaVersion: FORMULA_VERSION, requestedSeq: Number(a.stream_seq) }))
    })
  }

  @Op("tl057")
  job(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const j = await tx.jobs.findFirst({ where: { id: pid(r), owner_id: r.userId } })
      if (!j) throw notFound()
      if (j.state !== "done" || !j.object_key || j.kind === "import" || !j.expires_at || j.expires_at <= new Date()) return { job: state(j) }
      const exp = Date.now() + 5 * 60_000
      return { job: state(j), url: `${cfg.origin}/v1/files/${j.id}?exp=${exp}&sig=${sign(`file:${j.id}:${exp}`)}`, expiresAt: new Date(exp).toISOString() }
    })
  }

  @Ext("get", "jobs")
  jobs(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({
      items: (await tx.jobs.findMany({ where: { owner_id: r.userId, kind: { in: ["report", "export_data", "import", "insight", "remap_time"] } }, orderBy: { created_at: "desc" }, take: 30 }))
        .map((j) => { const p = j.params as any; return { id: j.id, kind: j.kind, state: j.state, errorCode: j.error_code, createdAt: iso(j.created_at), available: !!j.object_key && j.kind !== "import", accountId: p.accountId ?? null, format: p.format ?? null, from: p.from ?? null, to: p.to ?? null, phase: p.phase ?? null } }),
    }))
  }

  @Op("tl058")
  importCsv(@R() r: Req) {
    if (!isZone(r.body.timezone)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
    if (Object.values(r.body.mapping).some((v) => typeof v !== "string" || v.length > 200)) throw invalid("Pemetaan kolom tidak valid")
    return asOwner(r.userId, async (tx) => {
      const a = await ownAccount(tx, r.userId, String(r.params.accountId))
      if (a.source !== "manual") throw invalid("Impor CSV hanya untuk akun manual", "NOT_MANUAL")
      const u = await tx.file_uploads.findFirst({ where: { id: r.body.uploadId, owner_id: r.userId, kind: "import" } })
      if (!u) throw notFound()
      if (u.state !== "clean") throw conflict("UPLOAD_NOT_READY", "Berkas belum selesai diunggah")
      return state(await enqueue(tx, r.userId, "import", { accountId: a.id, uploadKey: u.object_key, mapping: r.body.mapping, timezone: r.body.timezone }))
    })
  }

  @Ext("get", "imports/:id")
  async preview(@R() r: Req) {
    const j = await asOwner(r.userId, (tx) => tx.jobs.findFirst({ where: { id: pid(r), owner_id: r.userId, kind: "import" } }))
    if (!j) throw notFound()
    const committed = (j.params as any).phase === "commit"
    return { ...state(j), errorCode: j.error_code, committed: committed && j.state === "done", preview: j.object_key ? JSON.parse((await storage.get(j.object_key)).toString()) : null }
  }

  @Op("tl059")
  confirm(@R() r: Req) {
    if (r.body.confirm !== true) throw invalid("Impor perlu konfirmasi")
    return asOwner(r.userId, async (tx) => {
      const j = await tx.jobs.findFirst({ where: { id: pid(r), owner_id: r.userId, kind: "import" } })
      if (!j) throw notFound()
      const params = j.params as any
      if (params.phase === "commit") return state(j)
      if (j.state !== "done" || !j.object_key) throw conflict("PREVIEW_NOT_READY", "Pratinjau belum selesai")
      const next = await tx.jobs.update({ where: { id: j.id }, data: { state: "queued", attempts: 0, params: { ...params, phase: "commit" } } })
      await wakeWorker(tx)
      return state(next)
    })
  }

  // ---- Wawasan AI -----------------------------------------------------------------------------

  @Op("tl061")
  insight(@R() r: Req) {
    const f = filterOf(r.body)
    return asOwner(r.userId, async (tx) => {
      const a = await ownAccount(tx, r.userId, String(r.params.accountId))
      const profile = await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: r.userId } })
      if (!profile.ai_consent_at) throw new ApiError(403, "AI_CONSENT_REQUIRED", "Berikan persetujuan analisis AI lebih dulu")
      if (!cfg.aiEnabled) throw new ApiError(503, "AI_DISABLED", "Layanan AI belum diaktifkan. Laporan statistik tetap tersedia.")
      const max = (await effectiveLimits(tx, r.userId)).aiPerMonth
      const used = await tx.jobs.count({ where: { owner_id: r.userId, kind: "insight", state: { not: "failed" }, created_at: { gte: new Date(Date.now() - 30 * 86_400_000) } } })
      if (used >= max) throw new ApiError(429, "AI_QUOTA", "Kuota laporan AI bulan ini sudah habis")
      const n = (await closedTrades(tx, a.id, f)).length
      if (n < 30) throw invalid(`Perlu 30 trade selesai, kurang ${30 - n}`, "INSUFFICIENT_SAMPLE")
      return state(await enqueue(tx, r.userId, "insight", { accountId: a.id, from: r.body.from, to: r.body.to }))
    })
  }

  @Ext("get", "insights")
  insights(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({
      items: (await tx.insight_reports.findMany({ where: { owner_id: r.userId }, orderBy: { created_at: "desc" }, take: 50 })).map((x) => ({ id: x.id, accountId: x.account_id, from: iso(x.period_start), to: iso(x.period_end), createdAt: iso(x.created_at), evidence: x.evidence, findings: (x.result as any).findings })),
    }))
  }

  @Op("tl062")
  dropInsight(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      if (!(await tx.insight_reports.deleteMany({ where: { id: pid(r), owner_id: r.userId } })).count) throw notFound()
      return { message: "Laporan AI dihapus." }
    })
  }

  // ---- Notifikasi -----------------------------------------------------------------------------

  @Op("tl063")
  notifications(@R() r: Req) {
    const max = r.q.limit ?? 50
    return asOwner(r.userId, async (tx) => {
      const lang = (await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: r.userId } })).locale
      const rows = await tx.notifications.findMany({ where: { owner_id: r.userId, channel: "app", ...before("created_at", decodeCursor(r.q.cursor)) }, orderBy: [{ created_at: "desc" }, { id: "desc" }], take: max + 1 })
      const p = page(rows, max, (n) => n.created_at)
      return { items: p.rows.map((n) => noteOut(n, lang)), ...(p.pageCursor ? { pageCursor: p.pageCursor } : {}) }
    })
  }

  @Ext("get", "notifications/meta")
  notificationMeta(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({ items: (await tx.notifications.findMany({ where: { owner_id: r.userId, channel: "app" }, orderBy: { created_at: "desc" }, take: 100 })).map((n) => { const d = n.data as any; return { id: n.id, href: d.href, urgency: d.urgency } }) }))
  }

  @Op("tl064")
  read(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const lang = (await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: r.userId } })).locale
      const [n] = await tx.notifications.updateManyAndReturn({ where: { id: pid(r), owner_id: r.userId, channel: "app" }, data: { read_at: r.body.read ? new Date() : null, state: r.body.read ? "read" : "unread" } })
      if (!n) throw notFound()
      return noteOut(n, lang)
    })
  }

  @Ext("post", "notifications/read-all")
  async readAll(@R() r: Req) {
    await asOwner(r.userId, (tx) => tx.notifications.updateMany({ where: { owner_id: r.userId, channel: "app", read_at: null }, data: { read_at: new Date(), state: "read" } }))
    return { message: "Semua pesan ditandai dibaca." }
  }

  // ---- Langganan ------------------------------------------------------------------------------

  @Op("tl066")
  subscription(@R() r: Req) {
    return asOwner(r.userId, async (tx) => {
      const c = await currentPlan(tx, r.userId)
      const l = await effectiveLimits(tx, r.userId)
      const [{ used }] = await tx.$queryRaw<{ used: number }[]>`select coalesce(sum(s.bytes), 0)::float8 used from trade_screenshots s join trade_journals j on j.id = s.journal_id where j.owner_id = ${r.userId}::uuid`
      const accounts = await tx.broker_connections.count({ where: { rel_account_id: { owner_id: r.userId }, inv_mt5_connections_broker_id: { revoked_at: null } } })
      return { plan: c.plan, state: c.state, quota: { ...l, usedImageBytes: used, usedMt5Accounts: accounts, validTo: iso(c.validTo) ?? null, pendingPlan: c.pending, billingEnabled: cfg.billingEnabled, catalog: PLANS } }
    })
  }

  @Ext("get", "subscription/invoices")
  invoices(@R() r: Req) {
    return asOwner(r.userId, async (tx) => ({ items: (await tx.billing_events.findMany({ where: { rel_subscription_id: { owner_id: r.userId } }, orderBy: { created_at: "desc" }, take: 50 })).map((e) => ({ id: e.id, invoice: e.invoice_ref, amount: str(e.amount), currency: e.currency, status: e.status, at: iso(e.created_at) })) }))
  }

  @Op("tl067")
  async checkout(@R() r: Req) {
    if (!cfg.billingEnabled || !cfg.checkoutUrl) throw new ApiError(503, "BILLING_DISABLED", "Pembayaran belum dibuka")
    const plan = r.body.plan as PlanId
    const ref = `TL-${randomUUID()}`
    await asSystem(async (tx) => {
      const s = await tx.subscriptions.findUniqueOrThrow({ where: { owner_id: r.userId } })
      await tx.subscriptions.update({ where: { id: s.id }, data: { provider_ref: ref, limits: { ...(s.limits as object), pendingPlan: plan } } })
      await audit(tx, { actor: r.userId, action: "billing.checkout", type: "subscription", key: s.id, requestId: r.requestId, metadata: { plan } })
    })
    const u = new URL(cfg.checkoutUrl)
    for (const [k, v] of Object.entries({ ref, plan, amount: PLANS[plan].priceIdr, currency: "IDR" })) u.searchParams.set(k, String(v))
    return { url: u.toString() }
  }

  @Op("tl068")
  async cancel(@R() r: Req) {
    return asSystem(async (tx) => {
      const c = await currentPlan(tx, r.userId)
      if (c.plan === "free") throw conflict("NO_SUBSCRIPTION", "Tidak ada langganan aktif")
      await tx.subscriptions.update({ where: { owner_id: r.userId }, data: { status: "canceling" } })
      await audit(tx, { actor: r.userId, action: "billing.cancel", type: "user", key: r.userId, requestId: r.requestId })
      return { state: "canceling" }
    })
  }

  /** Tanda tangan: X-Webhook-Signature: t=<detik>,v1=<hmac sha256 atas "t.body">. */
  @Op("tl069")
  async webhook(@R() r: Req) {
    const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(String(r.headers["x-webhook-signature"] ?? ""))
    if (!cfg.billingSecret || !m || Math.abs(Date.now() / 1000 - Number(m[1])) > 300) throw new ApiError(401, "BAD_SIGNATURE", "Tanda tangan tidak valid")
    if (!safeEqual(createHmac("sha256", cfg.billingSecret).update(`${m[1]}.${r.rawBody}`).digest("hex"), m[2])) throw new ApiError(401, "BAD_SIGNATURE", "Tanda tangan tidak valid")
    const b = r.body
    const price = PLANS[b.plan as PlanId].priceIdr
    if (b.currency !== "IDR" || (b.status === "paid" && !D(b.amount).eq(price))) throw invalid("Jumlah atau mata uang tidak cocok dengan katalog", "AMOUNT_MISMATCH")
    await asSystem(async (tx) => {
      const [s] = await tx.$queryRaw<Prisma.subscriptionsGetPayload<{}>[]>`select * from subscriptions where provider_ref = ${b.invoiceRef} for update`
      if (!s) throw invalid("Faktur tidak dikenal", "UNKNOWN_INVOICE")
      const { count } = await tx.billing_events.createMany({ data: [{ subscription_id: s.id, event_ref: b.eventId, amount: b.amount, currency: b.currency, invoice_ref: b.invoiceRef, status: b.status }], skipDuplicates: true })
      if (!count) return
      const now = new Date()
      if (b.status === "paid") {
        const start = s.plan === b.plan && s.valid_to && s.valid_to > now ? new Date(s.valid_to) : now
        const valid_to = new Date(start)
        valid_to.setUTCMonth(valid_to.getUTCMonth() + 1)
        await tx.subscriptions.update({ where: { id: s.id }, data: { plan: b.plan, status: "active", valid_to, grace_to: null, limits: {} } })
      } else if (b.status === "failed" && s.plan !== "free") {
        await tx.subscriptions.update({ where: { id: s.id }, data: { status: "grace", grace_to: new Date(Math.max(+now, +(s.valid_to ?? now)) + 7 * 86_400_000) } })
      } else if (b.status === "failed") await tx.subscriptions.update({ where: { id: s.id }, data: { limits: {} } })
      await audit(tx, { actor: null, action: `billing.${b.status}`, type: "subscription", key: s.id, requestId: r.requestId, metadata: { plan: b.plan } })
    })
    return { message: "Diterima." }
  }

  // ---- Operasi --------------------------------------------------------------------------------

  @Op("tl070")
  async connections(@R() r: Req) {
    await requireAdmin(r, ["admin", "support"])
    const max = r.q.limit ?? 50
    return asSystem(async (tx) => {
      const rows = await tx.broker_connections.findMany({ where: before("created_at", decodeCursor(r.q.cursor)), orderBy: [{ created_at: "desc" }, { id: "desc" }], take: max + 1, include: { rel_account_id: true } })
      const p = page(rows, max, (x) => x.created_at)
      const items = []
      // Alias pengguna dapat memuat nama orang, jadi hanya potongan ID yang tampil.
      for (const c of p.rows) items.push({ id: c.id, alias: `akun-${c.account_id.slice(0, 8)}`, state: `${(await connState(tx, c.rel_account_id)).state}${c.last_error ? `:${c.last_error}` : ""}`, ...(c.last_seen ? { lastSeen: iso(c.last_seen) } : {}) })
      return { items, ...(p.pageCursor ? { pageCursor: p.pageCursor } : {}) }
    })
  }

  @Op("tl071")
  async auditLog(@R() r: Req) {
    await requireAdmin(r)
    const max = r.q.limit ?? 50
    return asSystem(async (tx) => {
      const rows = await tx.audit_logs.findMany({ where: before("created_at", decodeCursor(r.q.cursor)), orderBy: [{ created_at: "desc" }, { id: "desc" }], take: max + 1 })
      const p = page(rows, max, (x) => x.created_at)
      return { items: p.rows.map((a) => ({ id: a.id, action: a.action, requestId: a.request_id, createdAt: iso(a.created_at) })), ...(p.pageCursor ? { pageCursor: p.pageCursor } : {}) }
    })
  }

  @Ext("get", "admin/jobs")
  async queue(@R() r: Req) {
    await requireAdmin(r, ["admin", "support"])
    return asSystem(async (tx) => ({
      counts: Object.fromEntries((await tx.jobs.groupBy({ by: ["state"], _count: true })).map((x) => [x.state, x._count])),
      batches: Object.fromEntries((await tx.ingest_batches.groupBy({ by: ["state"], _count: true })).map((x) => [x.state, x._count])),
      failed: (await tx.jobs.findMany({ where: { state: "failed" }, orderBy: { updated_at: "desc" }, take: 50 })).map((j) => ({ id: j.id, kind: j.kind, errorCode: j.error_code, attempts: j.attempts, at: iso(j.updated_at) })),
      features: { ai: cfg.aiEnabled, billing: cfg.billingEnabled, google: !!cfg.googleId, telegram: !!cfg.telegramToken, email: !!cfg.emailKey },
    }))
  }

  @Op("tl072")
  async retry(@R() r: Req) {
    await requireAdmin(r)
    const reason = r.body.reason.trim()
    if (reason.length < 5) throw invalid("Tuliskan alasan minimal 5 karakter")
    return asSystem(async (tx) => {
      const { count } = await tx.jobs.updateMany({ where: { id: pid(r), state: "failed" }, data: { state: "queued", attempts: 0, error_code: null } })
      if (!count) {
        if (await tx.jobs.findUnique({ where: { id: pid(r) } })) throw conflict("NOT_FAILED", "Hanya pekerjaan gagal yang dapat dijadwalkan ulang")
        throw notFound()
      }
      await audit(tx, { actor: r.userId, action: "job.retry", type: "job", key: pid(r), requestId: r.requestId, reason })
      await wakeWorker(tx)
      return { id: pid(r), state: "queued" }
    })
  }
}

const noteOut = (n: { id: string; kind: string; data: unknown; read_at: Date | null; created_at: Date }, lang: string) =>
  ({ id: n.id, kind: n.kind, message: (n.data as any).message[lang] ?? (n.data as any).message.id, read: !!n.read_at, createdAt: iso(n.created_at)! })
