import {
  D, brokerOffset, brokerToUtc, buildEpisodes, classifyLedger, isCanceledKind, isTradeKind, lossFor, reconcile, str,
  type Episode, type OffsetRule,
} from "@tradelogix/domain"
import { asSystem, cfg, emit, notify, type Prisma, type Tx } from "@tradelogix/db"
import { evaluateRisk } from "./risk.ts"

type Account = Prisma.trading_accountsGetPayload<{}>
type Batch = Prisma.ingest_batchesGetPayload<{}>
type Ctx = { tx: Tx; account: Account; brokerId: string; connectionId: string; live: boolean; insertOnly: boolean; order: bigint; touched: Set<string> }

const MAX_ATTEMPTS = 5
const eq = (a: unknown, b: unknown) => (a == null || b == null ? a == b : typeof a === "object" || typeof b === "object" ? D(a as any).eq(D(b as any)) : a === b)
const orderState = (s: string) => (["filled", "canceled", "expired", "placed"].includes(s) ? s : s === "rejected" ? "canceled" : "placed")

/** Kunci penasihat menjaga satu penulis per akun walau ada beberapa pekerja. */
export const lockAccount = async (tx: Tx, accountId: string): Promise<boolean> =>
  (await tx.$queryRaw<{ ok: boolean }[]>`select pg_try_advisory_xact_lock(hashtextextended(${accountId}, 7)) ok`)[0].ok

/** Proses satu batch tertua. false berarti antrean akun kosong, terkunci, atau sedang menunggu jeda ulang. */
export async function processNext(accountId: string): Promise<boolean> {
  let current: Batch | null = null
  try {
    return await asSystem(async (tx) => {
      if (!(await lockAccount(tx, accountId))) return false
      current = await tx.ingest_batches.findFirst({
        where: { state: "stored", rel_connection_id: { rel_broker_id: { account_id: accountId } } },
        orderBy: [{ generation: "asc" }, { seq: "asc" }],
      })
      if (!current) return false
      if (current.attempts && Date.now() - +current.updated_at < 1000 * 2 ** current.attempts) return false
      await applyBatch(tx, current)
      await tx.ingest_batches.update({ where: { id: current.id }, data: { state: "processed" } })
      return true
    })
  } catch (error) {
    if (!current) throw error
    await recordFailure(accountId, current, error)
    return true
  }
}

async function recordFailure(accountId: string, batch: Batch, error: unknown) {
  // Jangan mencatat isi batch: komentar dan identitas akun tidak boleh masuk log.
  console.error(JSON.stringify({ level: "error", event: "ingest_failed", batchId: batch.id, attempt: batch.attempts + 1, error: error instanceof Error ? error.name : "unknown" }))
  if (cfg.env === "test") console.error(error)
  await asSystem(async (tx) => {
    const failed = batch.attempts + 1 >= MAX_ATTEMPTS
    await tx.ingest_batches.update({ where: { id: batch.id }, data: { attempts: { increment: 1 }, state: failed ? "failed" : "stored" } })
    if (!failed) return
    const { owner_id } = await tx.trading_accounts.findUniqueOrThrow({ where: { id: accountId } })
    await tx.jobs.create({ data: { owner_id, kind: "ingest_retry", state: "failed", attempts: MAX_ATTEMPTS, error_code: "INGEST_FAILED", params: { batchId: batch.id, accountId } } })
    await tx.broker_connections.update({ where: { account_id: accountId }, data: { status: "review", last_error: "INGEST_FAILED" } })
    await emit(tx, accountId, "sync.failed", { code: "INGEST_FAILED", retryable: true })
  })
}

export async function applyBatch(tx: Tx, batch: Batch, insertOnly = false): Promise<void> {
  const conn = await tx.mt5_connections.findUniqueOrThrow({ where: { id: batch.connection_id }, include: { rel_broker_id: { include: { rel_account_id: true } } } })
  const account = conn.rel_broker_id.rel_account_id
  const b = batch.body as any
  const ctx: Ctx = {
    tx, account, brokerId: conn.broker_id, connectionId: conn.id, live: b.stream === "live", insertOnly,
    order: BigInt(batch.generation) * 1_000_000_000_000n + batch.seq, touched: new Set(),
  }

  if (b.stream === "history") await beginImport(ctx, b)
  for (const s of b.symbolSpecs ?? []) await saveSpec(ctx, s)
  for (const o of b.orders ?? []) await saveOrder(ctx, o)
  for (const ticket of b.removedOrderTickets ?? []) {
    await tx.orders.updateMany({ where: { account_id: account.id, ticket, state: "placed" }, data: { state: "canceled", ended_at: new Date(b.observedAt), observed_seq: ctx.order } })
    if (ctx.live) await emit(tx, account.id, "order.updated", { ticket, state: "canceled" })
  }
  await saveDeals(ctx, b.deals ?? [])
  for (const ticket of b.removedDealTickets ?? []) await voidDeal(ctx, ticket)
  if (!insertOnly) await savePositions(ctx, b.positions ?? [], b.completePositions === true, new Date(b.observedAt))
  for (const ref of ctx.touched) await rebuildPosition(ctx, ref)
  const snap = insertOnly ? null : await saveSnapshots(ctx, b.snapshots ?? [])
  if (snap && ctx.live) await evaluateRisk(tx, account, snap)
  if (b.stream !== "live") await finishRange(ctx, b, snap?.balance ?? null)
}

async function saveSpec({ tx, account }: Ctx, s: any) {
  const data = { tick_size: s.tickSize, tick_loss: s.tickLoss, volume_min: s.volumeMin, volume_max: s.volumeMax, volume_step: s.volumeStep, observed_at: new Date(s.observedAt) }
  await tx.symbol_specs.upsert({ where: { account_id_symbol: { account_id: account.id, symbol: s.symbol } }, create: { account_id: account.id, symbol: s.symbol, ...data }, update: data })
}

async function saveOrder({ tx, account, order, live }: Ctx, o: any) {
  const where = { account_id_ticket: { account_id: account.id, ticket: o.ticket } }
  const old = await tx.orders.findUnique({ where })
  if (old && old.observed_seq >= order) return
  const data = {
    position_ref: o.positionRef ?? null, symbol: o.symbol, kind: o.kind, side: o.side, state: orderState(o.state), volume: o.lot, remaining: o.remaining, price: o.price,
    sl: o.sl ?? null, tp: o.tp ?? null, magic: o.magic ?? null, comment: o.comment ?? null, placed_at: new Date(o.placedAt), ended_at: o.endedAt ? new Date(o.endedAt) : null, observed_seq: order,
  }
  await tx.orders.upsert({ where, create: { account_id: account.id, ticket: o.ticket, ...data }, update: data })
  const changed = !old || (["state", "price", "sl", "tp", "remaining"] as const).some((k) => !eq(old[k], data[k]))
  if (live && changed) await emit(tx, account.id, "order.updated", { ticket: o.ticket, state: data.state })
}

const dealTime = (account: Account, brokerMs: bigint, given: number | undefined) => {
  const offset = given ?? brokerOffset(account.offset_rules as OffsetRule | null, Number(brokerMs))
  return { offset_min: offset, happened_at: offset == null ? null : brokerToUtc(Number(brokerMs), offset) }
}

const DEAL_FIELDS = ["order_ticket", "position_ref", "symbol", "entry", "kind", "side", "volume", "price", "sl", "tp", "profit", "commission", "swap", "fee", "broker_time_ms", "comment"] as const

async function saveDeals(ctx: Ctx, deals: any[]) {
  const { tx, account } = ctx
  if (!deals.length) return
  const known = new Map((await tx.deals.findMany({ where: { account_id: account.id, ticket: { in: deals.map((d) => d.ticket) } } })).map((d) => [d.ticket, d]))
  for (const d of deals) {
    const ms = BigInt(d.brokerTimeMs)
    const data = {
      order_ticket: d.orderTicket ?? null, position_ref: d.positionRef ?? null, symbol: d.symbol ?? null, entry: d.entry ?? null, kind: d.kind, side: d.side ?? null,
      volume: d.volume ?? null, price: d.price ?? null, sl: d.sl ?? null, tp: d.tp ?? null, profit: d.profit, commission: d.commission, swap: d.swap, fee: d.fee,
      magic: d.magic ?? null, comment: d.comment ?? null, broker_time_ms: ms, voided: isCanceledKind(d.kind), ...dealTime(account, ms, d.offsetMin),
    }
    const old = known.get(d.ticket)
    // Rekonsiliasi lama datang tanpa offset; waktu yang sudah pasti tidak boleh kembali menjadi tidak pasti.
    if (old?.offset_min != null && data.offset_min == null && old.broker_time_ms === ms) Object.assign(data, { offset_min: old.offset_min, happened_at: old.happened_at })
    let row
    if (!old) {
      row = await tx.deals.create({ data: { account_id: account.id, ticket: d.ticket, revision: 1, ...data } })
      known.set(d.ticket, row)
    } else {
      const same = DEAL_FIELDS.every((k) => eq(old[k], (data as any)[k])) && old.voided === data.voided
      const timeGained = !old.happened_at && !!data.happened_at
      if (ctx.insertOnly || (same && !timeGained)) continue
      if (!same) await keepRevision(ctx, old, "broker_correction")
      row = await tx.deals.update({ where: { id: old.id }, data: { ...data, revision: same ? old.revision : old.revision + 1 } })
      if (!same) await emit(tx, account.id, "deal.revised", { ticket: d.ticket, revision: row.revision })
      if (old.position_ref) ctx.touched.add(old.position_ref)
    }
    if (isTradeKind(row.kind) || isCanceledKind(row.kind)) { if (row.position_ref) ctx.touched.add(row.position_ref) }
    else await saveLedger(tx, account, row)
  }
}

async function saveLedger(tx: Tx, account: Account, d: Prisma.dealsGetPayload<{}>) {
  const amount = D(d.profit).plus(D(d.commission)).plus(D(d.swap)).plus(D(d.fee))
  const c = classifyLedger(d.kind, amount, d.comment)
  const old = await tx.balance_transactions.findUnique({ where: { deal_id: d.id } })
  // Klasifikasi yang sudah dikonfirmasi pemilik tidak ditimpa pemetaan otomatis.
  const mapping = old?.mapped_by === "owner" ? {} : { kind: c.kind, state: c.state, mapped_by: c.mappedBy }
  const base = { amount: str(amount), currency: account.currency, booked_at: d.happened_at }
  await tx.balance_transactions.upsert({
    where: { deal_id: d.id }, update: { ...base, ...mapping },
    create: { account_id: account.id, deal_id: d.id, ...base, kind: c.kind, state: c.state, mapped_by: c.mappedBy },
  })
}

const keepRevision = ({ tx, account }: Ctx, old: Prisma.dealsGetPayload<{}>, reason: string) =>
  tx.source_revisions.create({
    data: { account_id: account.id, kind: "deal", source_key: old.ticket, version: old.revision, reason, observed_at: new Date(),
      payload: JSON.parse(JSON.stringify(old, (_, v) => (typeof v === "bigint" ? v.toString() : v))) },
  })

async function voidDeal(ctx: Ctx, ticket: string) {
  const old = await ctx.tx.deals.findUnique({ where: { account_id_ticket: { account_id: ctx.account.id, ticket } } })
  if (!old || old.voided || ctx.insertOnly) return
  await keepRevision(ctx, old, "broker_removed")
  await ctx.tx.deals.update({ where: { id: old.id }, data: { voided: true, revision: old.revision + 1 } })
  await emit(ctx.tx, ctx.account.id, "deal.revised", { ticket, revision: old.revision + 1 })
  if (old.position_ref) ctx.touched.add(old.position_ref)
}

async function savePositions({ tx, account, order, live }: Ctx, rows: any[], complete: boolean, observedAt: Date) {
  for (const p of rows) {
    const where = { account_id_position_ref: { account_id: account.id, position_ref: p.positionRef } }
    const old = await tx.positions.findUnique({ where })
    if (old && old.seq >= order) continue
    const data = {
      ticket: p.ticket, symbol: p.symbol, side: p.side, volume: p.volume, avg_price: p.entryPrice, current_price: p.price, sl: p.sl ?? null, tp: p.tp ?? null,
      floating: p.floating, swap: p.swap, opened_at: new Date(p.openedAt), observed_at: new Date(p.observedAt), closed_at: null, seq: order,
    }
    await tx.positions.upsert({ where, create: { account_id: account.id, position_ref: p.positionRef, ...data }, update: data })
    if (!old || old.closed_at) {
      if (live) await emit(tx, account.id, "position.opened", { positionRef: p.positionRef, symbol: p.symbol, volume: str(p.volume) })
    } else if (!eq(old.sl, data.sl) || !eq(old.tp, data.tp)) {
      await emit(tx, account.id, "position.updated", { positionRef: p.positionRef, sl: str(p.sl ?? 0), tp: str(p.tp ?? 0) })
    }
  }
  // Hanya snapshot yang dinyatakan lengkap boleh menutup posisi yang tidak disebut.
  if (complete) {
    await tx.positions.updateMany({
      where: { account_id: account.id, closed_at: null, seq: { lt: order }, position_ref: { notIn: rows.map((p) => p.positionRef) } },
      data: { closed_at: observedAt, seq: order },
    })
  }
}

async function saveSnapshots({ tx, account, live }: Ctx, rows: any[]) {
  if (!rows.length) return null
  rows = [...rows].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt))
  let last = await tx.account_snapshots.findFirst({ where: { account_id: account.id, resolution: "latest" } })
  for (const s of rows) {
    if (s.currency !== account.currency) throw new Error("mata uang snapshot berbeda dari akun")
    const at = new Date(s.observedAt)
    const data = { observed_at: at, balance: s.balance, equity: s.equity, floating: s.floating, credit: s.credit, currency: s.currency }
    if (last && at <= last.observed_at) continue
    const material = !last || !eq(last.balance, s.balance) || !eq(last.credit, s.credit)
    const newMinute = !last || Math.floor(+at / 60_000) !== Math.floor(+last.observed_at / 60_000)
    if (material || newMinute) {
      await tx.account_snapshots.createMany({ data: [{ account_id: account.id, resolution: material ? "change" : "minute", ...data }], skipDuplicates: true })
    }
    last = last
      ? await tx.account_snapshots.update({ where: { id: last.id }, data })
      : await tx.account_snapshots.create({ data: { account_id: account.id, resolution: "latest", ...data } })
  }
  if (last && live) {
    await emit(tx, account.id, "account.updated", { balance: str(last.balance), equity: str(last.equity), floating: str(last.floating), currency: last.currency, asOf: last.observed_at.toISOString() })
  }
  return last
}

/** Susun ulang semua episode satu position identifier tanpa menyentuh catatan pengguna. */
export async function rebuildPosition(ctx: Pick<Ctx, "tx" | "account" | "live">, ref: string) {
  const { tx, account, live } = ctx
  const deals = await tx.deals.findMany({ where: { account_id: account.id, position_ref: ref, voided: false, kind: { in: ["buy", "sell"] } } })
  const episodes = buildEpisodes(ref, deals.map((d) => ({
    id: d.id, ticket: d.ticket, positionRef: d.position_ref, symbol: d.symbol, entry: d.entry, side: d.side as "buy" | "sell" | null, volume: d.volume, price: d.price, sl: d.sl, tp: d.tp,
    profit: d.profit, commission: d.commission, swap: d.swap, fee: d.fee, brokerTimeMs: d.broker_time_ms, happenedAt: d.happened_at,
  })))
  const existing = await tx.trades.findMany({ where: { account_id: account.id, position_ref: ref, source: "mt5" }, include: { inv_trade_allocations_trade_id: true, inv_trade_journals_trade_id: true } })
  const position = await tx.positions.findUnique({ where: { account_id_position_ref: { account_id: account.id, position_ref: ref } } })
  const saved = new Map<string, { id: string; dealIds: Set<string> }>()

  for (const e of episodes) {
    const old = existing.find((t) => t.episode_key === e.key)
    const spec = await tx.symbol_specs.findUnique({ where: { account_id_symbol: { account_id: account.id, symbol: e.symbol } } })
    const active = position && !position.closed_at && !e.closedAt ? position : null
    // SL/TP pertama yang teramati dipertahankan walau kemudian digeser di terminal.
    const initialSl = old?.initial_sl ?? e.initialSl ?? active?.sl ?? null
    const initialTp = old?.initial_tp ?? e.initialTp ?? active?.tp ?? null
    const opened = e.allocations.find((a) => a.leg === "open")
    const money = (target: unknown, sign: 1 | -1) => {
      if (target == null || D(target as any).isZero() || !spec || !opened) return null
      const distance = D(e.entryPrice).minus(D(target as any)).times(e.side === "buy" ? sign : -sign)
      return distance.gt(0) ? str(lossFor({ tickSize: spec.tick_size, tickLoss: spec.tick_loss, volumeMin: spec.volume_min, volumeMax: spec.volume_max, volumeStep: spec.volume_step }, distance, opened.volume)) : null
    }
    const data = {
      symbol: e.symbol, side: e.side, total_lots: str(e.totalLots), open_lots: str(e.openLots), entry_price: str(e.entryPrice), exit_price: e.exitPrice && str(e.exitPrice),
      initial_sl: initialSl && str(initialSl), initial_tp: initialTp && str(initialTp), risk_amount: old?.risk_amount ?? money(initialSl, 1), reward_amount: old?.reward_amount ?? money(initialTp, -1),
      opened_at: e.openedAt, closed_at: e.closedAt, duration_ms: e.closedAt ? BigInt(+e.closedAt - +e.openedAt) : null,
      gross: str(e.gross), commission: str(e.commission), swap: str(e.swap), fee: str(e.fee), net: str(e.net), state: e.state, review_reasons: e.reasons, position_ref: ref,
    }
    const row = old
      ? await tx.trades.update({ where: { id: old.id }, data: { ...data, revision: { increment: 1 } } })
      : await tx.trades.create({ data: { account_id: account.id, source: "mt5", episode_key: e.key, revision: 1, ...data } })
    await tx.trade_allocations.deleteMany({ where: { trade_id: row.id } })
    await tx.trade_allocations.createMany({ data: e.allocations.map((a) => ({
      trade_id: row.id, deal_id: a.dealId, leg: a.leg, volume: str(a.volume), gross: str(a.gross), commission: str(a.commission), swap: str(a.swap), fee: str(a.fee), basis: a.basis,
    })) })
    saved.set(e.key, { id: row.id, dealIds: new Set(e.allocations.map((a) => a.dealId)) })
    if (live) await announce(tx, account, e, row.id, old)
  }

  // Terminal dengan sangat banyak posisi tidak dapat mengirim snapshot lengkap dalam satu batch.
  if (position && !position.closed_at && episodes.length && episodes.every((e) => e.closedAt)) {
    await tx.positions.update({ where: { id: position.id }, data: { closed_at: episodes.at(-1)!.closedAt } })
  }
  for (const gone of existing.filter((t) => !saved.has(t.episode_key))) await retire(ctx, gone, [...saved.values()])
}

async function announce(tx: Tx, account: Account, e: Episode, tradeId: string, old: { state: string; open_lots: Prisma.Decimal } | undefined) {
  const base = { ownerId: account.owner_id, accountId: account.id, href: `/trades/${tradeId}` }
  if (!old && e.state === "open") {
    await notify(tx, { ...base, kind: "trade_opened", dedup: `open:${tradeId}`, message: { id: `Posisi ${e.symbol} dibuka`, en: `${e.symbol} position opened` } })
  }
  if (e.state === "partial" && !eq(old?.open_lots, e.openLots)) {
    await emit(tx, account.id, "position.partial", { positionRef: e.positionRef, remaining: str(e.openLots), bookedNet: str(e.net) })
  }
  if (e.state === "closed" && old?.state !== "closed") {
    await emit(tx, account.id, "trade.closed", { tradeId, net: str(e.net), currency: account.currency })
    await notify(tx, { ...base, kind: "trade_closed", dedup: `close:${tradeId}`, message: { id: `Transaksi ${e.symbol} selesai. Tambahkan ulasan.`, en: `${e.symbol} trade closed. Add a review.` } })
  }
}

type Existing = Prisma.tradesGetPayload<{ include: { inv_trade_allocations_trade_id: true; inv_trade_journals_trade_id: true } }>
/** Koreksi memecah atau mengganti episode. Jurnal dipindah hanya bila tujuannya pasti. */
async function retire({ tx, account }: Pick<Ctx, "tx" | "account">, gone: Existing, next: { id: string; dealIds: Set<string> }[]) {
  const journal = gone.inv_trade_journals_trade_id
  const dealIds = gone.inv_trade_allocations_trade_id.map((a) => a.deal_id)
  const heirs = next.filter((n) => dealIds.some((d) => n.dealIds.has(d)))
  const target = heirs.length === 1 && !(await tx.trade_journals.findUnique({ where: { trade_id: heirs[0].id } })) ? heirs[0].id : null
  if (journal) {
    const revision = journal.revision + 1
    await tx.trade_journals.update({ where: { id: journal.id }, data: { trade_id: target, link_state: target ? "linked" : "needs_link", revision } })
    const last = await tx.journal_revisions.findFirst({ where: { journal_id: journal.id }, orderBy: { revision: "desc" } })
    await tx.journal_revisions.create({ data: { journal_id: journal.id, revision, content: { ...(last?.content as object), link: { from: gone.id, to: target, reason: "broker_correction", symbol: gone.symbol, openedAt: gone.opened_at.toISOString() } } } })
    if (!target) {
      await notify(tx, { ownerId: account.owner_id, accountId: account.id, kind: "journal_unlinked", dedup: `unlinked:${journal.id}:${revision}`, urgency: "warning", href: "/journal?unlinked=1",
        message: { id: "Koreksi broker memutus tautan jurnal. Pilih transaksi yang sesuai.", en: "A broker correction unlinked a journal. Choose the matching trade." } })
    }
  }
  if (target) {
    const tags = await tx.trade_tags.findMany({ where: { trade_id: gone.id } })
    await tx.trade_tags.createMany({ data: tags.map((t) => ({ trade_id: target, tag_id: t.tag_id })), skipDuplicates: true })
  }
  await tx.trade_tags.deleteMany({ where: { trade_id: gone.id } })
  await tx.trade_allocations.deleteMany({ where: { trade_id: gone.id } })
  await tx.trades.delete({ where: { id: gone.id } })
}

async function beginImport({ tx, account, brokerId }: Ctx, b: any) {
  const broker = await tx.broker_connections.findUniqueOrThrow({ where: { id: brokerId } })
  const log = await tx.synchronization_logs.findFirst({ where: { rel_connection_id: { broker_id: brokerId }, status: "running" } })
  if (!log) {
    const mt5 = await tx.mt5_connections.findUniqueOrThrow({ where: { broker_id: brokerId } })
    await tx.synchronization_logs.create({ data: { connection_id: mt5.id, trace_id: crypto.randomUUID(), status: "running", from_at: new Date(b.rangeFrom), to_at: new Date(b.rangeTo), processed: 0 } })
    await tx.broker_connections.update({ where: { id: brokerId }, data: { processed: 0, ...(broker.status === "review" ? {} : { status: "importing" }) } })
    await emit(tx, account.id, "sync.started", { from: new Date(b.rangeFrom).toISOString(), to: new Date(b.rangeTo).toISOString() })
  }
}

/** Jumlah semua perubahan saldo menurut buku besar. Kredit tidak mengubah saldo. */
export const ledgerTotal = async (tx: Tx, accountId: string) =>
  D((await tx.$queryRaw<{ s: Prisma.Decimal | null }[]>`select sum(profit + commission + swap + fee) s from deals where account_id = ${accountId}::uuid and not voided and kind <> 'credit'`)[0].s ?? 0)

async function finishRange(ctx: Ctx, b: any, balance: Prisma.Decimal | null) {
  const { tx, account, brokerId, connectionId } = ctx
  const count = (b.deals ?? []).length
  const broker = await tx.broker_connections.update({ where: { id: brokerId }, data: { processed: { increment: count } } })
  if (b.stream === "history" && count) await emit(tx, account.id, "sync.progress", { processed: broker.processed, expected: 0 })
  if (!b.lastChunk) return
  // Checkpoint tidak boleh melewati batch yang gagal diproses.
  if (await tx.ingest_batches.count({ where: { connection_id: connectionId, state: "failed" } })) return

  if (broker.resync_from && broker.resync_from >= new Date(b.rangeFrom)) await tx.broker_connections.update({ where: { id: brokerId }, data: { resync_from: null, resync_to: null } })

  const mt5 = await tx.mt5_connections.findUniqueOrThrow({ where: { id: connectionId } })
  const through = new Date(b.rangeTo)
  const point = async (stream: string, data: { complete_through?: Date; cursor?: string }) =>
    tx.synchronization_checkpoints.upsert({
      where: { connection_id_stream_generation: { connection_id: connectionId, stream, generation: mt5.generation } },
      create: { connection_id: connectionId, stream, generation: mt5.generation, seq: ctx.order, ...data }, update: { seq: ctx.order, ...data },
    })

  let ok = true
  if (balance) {
    const total = await ledgerTotal(tx, account.id)
    const base = D(balance).minus(total)
    const prior = await tx.synchronization_checkpoints.findFirst({ where: { connection_id: connectionId, stream: "ledger" }, orderBy: { generation: "desc" } })
    const old = prior?.cursor ? (JSON.parse(prior.cursor) as { base: string; from: string; miss: number }) : null
    const from = new Date(b.rangeFrom).toISOString()
    const widened = !old || from < old.from
    const check = widened ? { ok: true } : reconcile({ start: old.base, end: str(balance), ledger: total, digits: account.digits })
    ok = check.ok
    const miss = ok ? 0 : old!.miss + 1
    await point("ledger", { cursor: JSON.stringify({ base: widened ? str(base) : old.base, from: widened ? from : old.from, miss }) })
    if (!ok) {
      if (miss === 1) {
        // Satu selisih bisa berasal dari deal yang tiba saat pembacaan. Baca ulang 30 hari sebelum menyimpulkan.
        await tx.broker_connections.update({ where: { id: brokerId }, data: { resync_from: new Date(Date.now() - 30 * 86_400_000), resync_to: new Date() } })
      } else {
        await tx.broker_connections.update({ where: { id: brokerId }, data: { status: "review", last_error: "RECONCILE_MISMATCH" } })
        await emit(tx, account.id, "sync.failed", { code: "RECONCILE_MISMATCH", retryable: true })
        await notify(tx, { ownerId: account.owner_id, accountId: account.id, kind: "sync_failed", dedup: `mismatch:${account.id}:${from}`, urgency: "critical", href: "/accounts",
          message: { id: `Saldo ${account.alias} belum cocok dengan histori. Metrik ditahan.`, en: `${account.alias} balance does not match its history. Metrics are on hold.` } })
      }
    }
  }
  await tx.synchronization_logs.updateMany({ where: { connection_id: connectionId, status: "running" }, data: { status: ok ? "completed" : "mismatch", processed: broker.processed } })
  if (!ok) return

  await point("history", { complete_through: through })
  const partial = await tx.trades.count({ where: { account_id: account.id, state: "review" } })
  await tx.broker_connections.update({ where: { id: brokerId }, data: { status: "online", last_error: null, matched_through: through } })
  await tx.jobs.updateMany({ where: { owner_id: account.owner_id, kind: "resync", state: { in: ["queued", "running"] }, params: { path: ["accountId"], equals: account.id } }, data: { state: "done" } })
  if (b.stream === "history" || broker.status !== "online") {
    await emit(tx, account.id, "sync.completed", { matchedThrough: through.toISOString(), coverage: partial ? "partial" : "full" })
    await emit(tx, account.id, "connection.changed", { status: "online", lastSeen: (broker.last_seen ?? new Date()).toISOString() })
  }
}

/** Terapkan pemetaan waktu server yang baru dipilih pemilik ke seluruh histori. */
export async function remapTime(accountId: string) {
  await asSystem(async (tx) => {
    if (!(await lockAccount(tx, accountId))) throw new Error("akun sedang diproses")
    const account = await tx.trading_accounts.findUniqueOrThrow({ where: { id: accountId } })
    const deals = await tx.deals.findMany({ where: { account_id: accountId, OR: [{ happened_at: null }, { offset_min: null }] } })
    const refs = new Set<string>()
    for (const d of deals) {
      const t = dealTime(account, d.broker_time_ms, undefined)
      if (!t.happened_at) continue
      await tx.deals.update({ where: { id: d.id }, data: t })
      await tx.balance_transactions.updateMany({ where: { deal_id: d.id }, data: { booked_at: t.happened_at } })
      if (d.position_ref) refs.add(d.position_ref)
    }
    for (const ref of refs) await rebuildPosition({ tx, account, live: false }, ref)
  })
}

export const pendingAccounts = () => asSystem((tx) => tx.$queryRaw<{ id: string }[]>`
  select distinct b.account_id id from ingest_batches i join mt5_connections m on m.id = i.connection_id join broker_connections b on b.id = m.broker_id where i.state = 'stored'`)
