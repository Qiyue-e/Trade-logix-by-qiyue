import { D, connectionState, str, type ConnState } from "@tradelogix/domain"
import type { Prisma, Tx } from "@tradelogix/db"
import { ApiError, notFound } from "./http.ts"

export type Account = Prisma.trading_accountsGetPayload<{}>
/** Akun orang lain dan akun yang tidak ada sama-sama 404. RLS menyaring, kondisi pemilik menegaskan. */
export async function ownAccount(tx: Tx, userId: string, id: string): Promise<Account> {
  const a = await tx.trading_accounts.findFirst({ where: { id, owner_id: userId } })
  if (!a) throw notFound()
  return a
}

export async function connState(tx: Tx, a: Account): Promise<{ state: ConnState; broker: Prisma.broker_connectionsGetPayload<{ include: { inv_mt5_connections_broker_id: true } }> | null; backlog: number }> {
  const broker = await tx.broker_connections.findUnique({ where: { account_id: a.id }, include: { inv_mt5_connections_broker_id: true } })
  const mt5 = broker?.inv_mt5_connections_broker_id
  const backlog = mt5 ? await tx.ingest_batches.count({ where: { connection_id: mt5.id, state: "stored" } }) : 0
  const state = connectionState({ source: a.source, paired: !!mt5?.token_hash && !mt5.revoked_at, stored: broker?.status ?? (a.source === "mt5" ? "pending" : null), lastSeen: broker?.last_seen ?? null, brokerConnected: broker?.broker_connected ?? false, backlog: backlog > 5 })
  return { state, broker, backlog }
}

const opt = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as T
const dec = (v: Prisma.Decimal | null | undefined) => (v == null ? undefined : str(v))
export const iso = (d: Date | null | undefined) => d?.toISOString()

export const accountOut = (a: Account, state: string) => opt({ id: a.id, alias: a.alias, currency: a.currency, mode: a.mode as "netting", status: state, loginMask: a.login_mask || undefined })
export const tradeOut = (t: Prisma.tradesGetPayload<{}>) => opt({
  id: t.id, accountId: t.account_id, symbol: t.symbol, side: t.side, source: t.source, lot: str(t.total_lots), entryPrice: str(t.entry_price), exitPrice: dec(t.exit_price),
  openedAt: iso(t.opened_at)!, closedAt: iso(t.closed_at), gross: str(t.gross), commission: str(t.commission), swap: str(t.swap), fee: str(t.fee), net: str(t.net), state: t.state,
})
export const dealOut = (d: Prisma.dealsGetPayload<{}>) => opt({
  ticket: d.ticket, orderTicket: d.order_ticket, positionRef: d.position_ref, symbol: d.symbol, kind: d.kind, entry: d.entry, side: d.side, volume: d.volume && D(d.volume).gt(0) ? str(d.volume) : undefined, price: dec(d.price),
  profit: str(d.profit), commission: str(d.commission), swap: str(d.swap), fee: str(d.fee), brokerTimeMs: String(d.broker_time_ms), offsetMin: d.offset_min, happenedAt: iso(d.happened_at), magic: d.magic, comment: d.comment, sl: dec(d.sl), tp: dec(d.tp), revision: d.revision,
})
export const orderOut = (o: Prisma.ordersGetPayload<{}>) => opt({
  ticket: o.ticket, positionRef: o.position_ref, symbol: o.symbol, kind: o.kind, side: o.side, state: o.state, lot: str(o.volume), remaining: str(o.remaining), price: str(o.price ?? 0), sl: dec(o.sl), tp: dec(o.tp), placedAt: iso(o.placed_at)!, endedAt: iso(o.ended_at), magic: o.magic, comment: o.comment,
})
export const positionOut = (p: Prisma.positionsGetPayload<{}>) => opt({
  positionRef: p.position_ref, ticket: p.ticket, symbol: p.symbol, side: p.side, volume: str(p.volume), entryPrice: str(p.avg_price), price: str(p.current_price ?? p.avg_price), sl: dec(p.sl), tp: dec(p.tp), floating: str(p.floating), swap: str(p.swap), openedAt: iso(p.opened_at)!, observedAt: iso(p.observed_at)!,
})

export const journalInclude = { rel_before_emotion_id: true, rel_after_emotion_id: true, rel_trade_id: { include: { inv_trade_tags_trade_id: { include: { rel_tag_id: true } } } } } as const
export const journalOut = (j: Prisma.trade_journalsGetPayload<{ include: typeof journalInclude }>) => opt({
  id: j.id, tradeId: j.trade_id!, revision: j.revision, notes: j.notes, strategyId: j.strategy_id, setup: j.setup, entryReason: j.entry_reason, exitReason: j.exit_reason, market: j.market, sessionId: j.session_id,
  beforeEmotion: j.rel_before_emotion_id?.label, afterEmotion: j.rel_after_emotion_id?.label, lesson: j.lesson, mistakes: (j.mistakes as string[] | null) ?? undefined, rating: j.rating, checklist: (j.checklist as object | null) ?? undefined,
  tags: j.rel_trade_id?.inv_trade_tags_trade_id.map((t) => t.rel_tag_id.label) ?? [], reviewed: !!j.reviewed_at,
})

/** Cursor buram berisi waktu dan ID baris terakhir sehingga urutan tetap stabil saat data bertambah. */
export const encodeCursor = (at: Date, id: string) => Buffer.from(`${at.toISOString()}|${id}`).toString("base64url")
export function decodeCursor(c: string | undefined): { at: Date; id: string } | null {
  if (!c) return null
  const [at, id] = Buffer.from(c, "base64url").toString().split("|")
  if (!/^[0-9a-f-]{36}$/.test(id ?? "") || Number.isNaN(Date.parse(at))) throw new ApiError(400, "INVALID_CURSOR", "Cursor tidak valid")
  return { at: new Date(at), id }
}
export const page = <T extends { id: string }>(rows: T[], limit: number, at: (r: T) => Date) => ({
  rows: rows.slice(0, limit), pageCursor: rows.length > limit ? encodeCursor(at(rows[limit - 1]), rows[limit - 1].id) : undefined,
})
export const before = (field: string, c: { at: Date; id: string } | null) => (c ? { OR: [{ [field]: { lt: c.at } }, { [field]: c.at, id: { lt: c.id } }] } : {})
