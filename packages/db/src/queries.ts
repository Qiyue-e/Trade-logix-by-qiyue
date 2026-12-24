import { D, matchSession, type SessionDef } from "@tradelogix/domain"
import { Prisma, type Tx } from "./index.ts"

/** Interval [from, to): awal termasuk, akhir tidak. */
export type Filter = { from?: Date; to?: Date; symbol?: string; strategyId?: string }

const span = (col: Prisma.Sql, f: Filter) => Prisma.sql`
  ${f.from ? Prisma.sql`and ${col} >= ${f.from}` : Prisma.empty} ${f.to ? Prisma.sql`and ${col} < ${f.to}` : Prisma.empty}`

export type BookRow = { at: Date | null; amount: Prisma.Decimal; source: "deal" | "cost" | "manual"; ref: string; symbol: string | null; label: string; trade_id: string | null }

/**
 * Sumber P/L buku menurut waktu pencatatan. Setiap deal muncul sekali; deal yang terbagi ke dua episode
 * hanya dipecah saat filter strategi aktif. Arus modal tidak pernah termasuk.
 */
export function bookRows(tx: Tx, accountId: string, f: Filter = {}): Promise<BookRow[]> {
  const symbol = (c: Prisma.Sql) => (f.symbol ? Prisma.sql`and ${c} = ${f.symbol}` : Prisma.empty)
  const deals = f.strategyId
    ? Prisma.sql`select d.happened_at at, a.gross + a.commission + a.swap + a.fee amount, 'deal' source, d.ticket ref, d.symbol, coalesce(d.entry, d.kind) label, a.trade_id
        from trade_allocations a join deals d on d.id = a.deal_id join trade_journals j on j.trade_id = a.trade_id
        where d.account_id = ${accountId}::uuid and not d.voided and j.strategy_id = ${f.strategyId}::uuid ${symbol(Prisma.sql`d.symbol`)} ${span(Prisma.sql`d.happened_at`, f)}`
    : Prisma.sql`select d.happened_at at, d.profit + d.commission + d.swap + d.fee amount, 'deal' source, d.ticket ref, d.symbol, coalesce(d.entry, d.kind) label,
        (select a.trade_id from trade_allocations a where a.deal_id = d.id order by a.leg limit 1) trade_id
        from deals d where d.account_id = ${accountId}::uuid and not d.voided and d.kind in ('buy','sell') ${symbol(Prisma.sql`d.symbol`)} ${span(Prisma.sql`d.happened_at`, f)}`
  const costs = f.symbol || f.strategyId
    ? Prisma.empty
    : Prisma.sql`union all select b.booked_at, b.amount, 'cost', d.ticket, null, 'trading_cost', null from balance_transactions b join deals d on d.id = b.deal_id
        where b.account_id = ${accountId}::uuid and b.kind = 'trading_cost' and b.state = 'confirmed' and not d.voided ${span(Prisma.sql`b.booked_at`, f)}`
  return tx.$queryRaw<BookRow[]>`
    select * from (${deals} ${costs}
      union all select t.closed_at, t.net, 'manual', t.id::text, t.symbol, 'manual', t.id from trades t ${f.strategyId ? Prisma.sql`join trade_journals j on j.trade_id = t.id and j.strategy_id = ${f.strategyId}::uuid` : Prisma.empty}
        where t.account_id = ${accountId}::uuid and t.source = 'manual' and t.deleted_at is null and t.closed_at is not null ${symbol(Prisma.sql`t.symbol`)} ${span(Prisma.sql`t.closed_at`, f)}
    ) x order by at nulls last, ref`
}

export const sumBook = async (tx: Tx, accountId: string, f: Filter = {}) =>
  (await bookRows(tx, accountId, f)).filter((r) => r.at || !f.from).reduce((a, r) => a.plus(D(r.amount)), D(0))

export const tradeWhere = (accountId: string, f: Filter, by: "closed_at" | "opened_at" = "closed_at"): Prisma.tradesWhereInput => ({
  account_id: accountId, deleted_at: null,
  ...(f.symbol ? { symbol: f.symbol } : {}),
  ...(f.strategyId ? { inv_trade_journals_trade_id: { strategy_id: f.strategyId } } : {}),
  ...(f.from || f.to ? { [by]: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } } : {}),
})

export const closedTrades = (tx: Tx, accountId: string, f: Filter = {}) =>
  tx.trades.findMany({
    where: { ...tradeWhere(accountId, f), state: "closed", NOT: { closed_at: null } },
    orderBy: [{ closed_at: "asc" }, { id: "asc" }],
    include: { inv_trade_journals_trade_id: { include: { rel_strategy_id: true, rel_before_emotion_id: true, rel_session_id: true } } },
  })
export type TradeRow = Awaited<ReturnType<typeof closedTrades>>[number]

export async function sessionResolver(tx: Tx, ownerId: string) {
  const defs: SessionDef[] = (await tx.trading_sessions.findMany({ where: { owner_id: ownerId } }))
    .map((s) => ({ id: s.id, name: s.name, timezone: s.timezone, startMin: s.start_min, endMin: s.end_min, priority: s.priority }))
  return (t: TradeRow) => t.inv_trade_journals_trade_id?.rel_session_id?.name ?? matchSession(t.opened_at, defs)?.name ?? null
}

/** Arus eksternal: semua transaksi saldo kecuali biaya trading. Kredit ikut karena mengubah ekuitas. */
export const externalFlows = (tx: Tx, accountId: string, from?: Date, to?: Date) =>
  tx.balance_transactions.findMany({
    where: { account_id: accountId, kind: { not: "trading_cost" }, rel_deal_id: { voided: false }, booked_at: { ...(from ? { gt: from } : {}), ...(to ? { lte: to } : { not: null }) } },
    orderBy: { booked_at: "asc" },
  })

export type SnapshotPoint = { observed_at: Date; balance: Prisma.Decimal; equity: Prisma.Decimal; credit: Prisma.Decimal; resolution: string }
/** Maksimal ±300 ember. Titik minimum, maksimum, terakhir, dan perubahan saldo selalu dipertahankan. */
export const snapshotSeries = (tx: Tx, accountId: string, from: Date, to: Date) => tx.$queryRaw<SnapshotPoint[]>`
  select observed_at, balance, equity, credit, resolution from (
    select *, row_number() over (partition by b order by equity) lo, row_number() over (partition by b order by equity desc) hi,
      row_number() over (partition by b order by observed_at desc) la from (
      select observed_at, balance, equity, credit, resolution,
        width_bucket(extract(epoch from observed_at)::float8, ${from.getTime() / 1000}::float8, ${to.getTime() / 1000 + 1}::float8, 300) b
      from account_snapshots where account_id = ${accountId}::uuid and resolution <> 'latest' and observed_at >= ${from} and observed_at < ${to}) q) r
  where lo = 1 or hi = 1 or la = 1 or resolution = 'change' order by observed_at, resolution`
