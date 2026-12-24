import {
  D, DURATION_BUCKETS, FORMULA_VERSION, R_BUCKETS, actualR, disciplineScore, durationBucket, localDay, localHour, localWeekday, maxDrawdown,
  rBucket, recoveryFactor, revengeCandidates, sharpeSortino, str, tradeStats, twrIndex, type ClosedTrade,
} from "@tradelogix/domain"
import { bookRows, closedTrades, externalFlows, sessionResolver, snapshotSeries, tradeWhere, type Filter, type TradeRow } from "./queries.ts"
import type { Tx } from "./index.ts"

export type GroupBy = "symbol" | "strategy" | "session" | "day" | "hour" | "lot" | "emotion" | "side" | "duration"

export const toClosed = (t: TradeRow): ClosedTrade => ({ id: t.id, net: t.net, openedAt: t.opened_at, closedAt: t.closed_at!, risk: t.risk_amount, reward: t.reward_amount })

/** Hari perdagangan = Senin sampai Jumat dalam zona laporan. */
function weekdays(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) { const w = new Date(t).getUTCDay(); if (w && w < 6) out.push(new Date(t).toISOString().slice(0, 10)) }
  return out
}

export async function accountMetrics(tx: Tx, account: { id: string; owner_id: string }, f: Filter, zone: string, groupBy?: GroupBy) {
  const [trades, book, conn, reviewCount, openTrades, uncertain] = [
    await closedTrades(tx, account.id, f), await bookRows(tx, account.id, f),
    await tx.broker_connections.findUnique({ where: { account_id: account.id } }),
    await tx.trades.count({ where: { ...tradeWhere(account.id, { ...f, from: undefined, to: undefined }), state: "review" } }),
    await tx.trades.findMany({ where: { ...tradeWhere(account.id, { ...f, from: undefined, to: undefined }), state: { in: ["open", "partial"] } }, select: { net: true } }),
    await tx.deals.count({ where: { account_id: account.id, voided: false, happened_at: null } }),
  ]
  const held = conn?.status === "review"
  const closed = trades.map(toClosed)

  let running = D(0)
  const booked = book.filter((r) => r.at).map((r) => ({ at: r.at!.toISOString(), value: str((running = running.plus(D(r.amount)))) }))

  // Nilai akun tidak ikut berubah oleh filter simbol atau strategi.
  const [range] = await tx.$queryRaw<{ a: Date | null; b: Date | null }[]>`
    select min(observed_at) a, max(observed_at) b from account_snapshots where account_id = ${account.id}::uuid and resolution <> 'latest'`
  const from = f.from && range.a && f.from > range.a ? f.from : range.a
  const to = f.to ?? (range.b ? new Date(+range.b + 1) : null)
  const snaps = from && to && to > from ? await snapshotSeries(tx, account.id, from, to) : []
  const flows = snaps.length ? await externalFlows(tx, account.id, snaps[0].observed_at, snaps[snaps.length - 1].observed_at) : []
  const twr = twrIndex(snaps.map((s) => ({ at: s.observed_at, equity: s.equity })), flows.map((x) => ({ at: x.booked_at!, amount: x.amount })))
  const curve = "index" in twr ? twr.index : null
  const dd = curve && maxDrawdown(curve.map((p) => p.value))

  const daily = new Map<string, ReturnType<typeof D>>()
  for (const p of curve ?? []) daily.set(localDay(p.at, zone), p.value)
  const returns: (string | null)[] = []
  if (curve) {
    const days = weekdays(localDay(curve[0].at, zone), localDay(curve[curve.length - 1].at, zone))
    for (let i = 1; i < days.length; i++) {
      const [a, b] = [daily.get(days[i - 1]), daily.get(days[i])]
      returns.push(a && b ? b.div(a).minus(1).toFixed() : null)
    }
  }
  const ratios = sharpeSortino(returns)

  const session = await sessionResolver(tx, account.owner_id)
  const rs = closed.map(actualR)
  const hist = <T,>(keys: string[], xs: T[], key: (x: T) => string) => keys.map((k) => ({ key: k, count: xs.filter((x) => key(x) === k).length }))
  const scores = trades.map((t) => disciplineScore(t.inv_trade_journals_trade_id?.checklist as any).score).filter((x): x is number => x !== null)

  const keyOf = (t: TradeRow): string | null => {
    const j = t.inv_trade_journals_trade_id
    switch (groupBy) {
      case "symbol": return t.symbol
      case "strategy": return j?.rel_strategy_id ? `${j.rel_strategy_id.name} v${j.rel_strategy_id.version}` : null
      case "session": return session(t)
      case "day": return String(localWeekday(t.opened_at, zone))
      case "hour": return String(localHour(t.opened_at, zone)).padStart(2, "0")
      case "lot": return str(t.total_lots)
      case "emotion": return j?.rel_before_emotion_id?.label ?? null
      case "side": return t.side
      case "duration": return durationBucket(+t.closed_at! - +t.opened_at)
      default: return null
    }
  }
  const groups = groupBy && Object.entries(Object.groupBy(trades, (t) => keyOf(t) ?? "—")).map(([key, ts]) => {
    const s = tradeStats(ts!.map(toClosed))
    return { key, labelled: key !== "—", count: s.count, share: Math.round((1000 * s.count) / trades.length) / 10, net: s.net, winRate: s.winRate, expectancy: s.expectancy, profitFactor: s.profitFactor, tradeIds: ts!.map((t) => t.id), small: s.count < 30 }
  }).sort((a, b) => (groupBy === "strategy" && !a.small && !b.small ? Number(b.expectancy.value) - Number(a.expectancy.value) : ["day", "hour", "lot"].includes(groupBy) ? a.key.localeCompare(b.key, "en", { numeric: true }) : b.count - a.count))

  return {
    formulaVersion: FORMULA_VERSION, timezone: zone, held,
    period: { from: f.from?.toISOString() ?? null, to: f.to?.toISOString() ?? null },
    booked: str(running),
    openBooked: str(openTrades.reduce((a, t) => a.plus(D(t.net)), D(0))),
    reviewCount, uncertainDates: uncertain,
    stats: held ? null : tradeStats(closed),
    recoveryFactor: recoveryFactor(booked.map((x) => x.value)),
    accountReturn: "total" in twr ? { value: twr.total.times(100).toDecimalPlaces(6).toFixed() } : { value: null, reason: twr.unavailable },
    maxDrawdown: dd ? { value: dd.pct.times(100).toDecimalPlaces(6).toFixed(), from: curve![dd.from].at.toISOString(), to: curve![dd.to].at.toISOString() } : { value: null, reason: "unavailable" in twr ? twr.unavailable : "NO_SAMPLE" },
    sharpe: ratios.sharpe, sortino: ratios.sortino, tradingDays: returns.length,
    disciplineAvg: scores.length ? { value: String(Math.round((10 * scores.reduce((a, b) => a + b, 0)) / scores.length) / 10), n: scores.length } : { value: null, reason: "NO_SAMPLE" },
    revengeCandidates: revengeCandidates(trades.map((t) => ({ id: t.id, symbol: t.symbol, openedAt: t.opened_at, closedAt: t.closed_at, lots: t.total_lots, net: t.net }))),
    durations: hist(DURATION_BUCKETS, closed, (t) => durationBucket(+t.closedAt - +t.openedAt)),
    rMultiples: [...hist(R_BUCKETS, rs.filter((r) => r !== null), (r) => rBucket(r!)), { key: "—", count: rs.filter((r) => r === null).length }],
    series: { booked, account: snaps.map((s) => ({ at: s.observed_at.toISOString(), balance: str(s.balance), equity: str(s.equity) })), index: (curve ?? []).map((p) => ({ at: p.at.toISOString(), value: p.value.toDecimalPlaces(6).toFixed() })) },
    ...(groups ? { groupBy, groups } : {}),
  }
}
