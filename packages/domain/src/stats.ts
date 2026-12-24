import type { Decimal } from "decimal.js"
import { D, ZERO, sum, type Num } from "./money.ts"

export type ClosedTrade = {
  id: string
  net: Num
  closedAt: Date
  openedAt: Date
  risk?: Num | null
  reward?: Num | null
}
export type Unavailable = "NO_SAMPLE" | "NO_LOSS" | "ZERO_DENOMINATOR" | "INSUFFICIENT_DAYS" | "MISSING_CUT_POINT" | "NON_POSITIVE_EQUITY"
/** value null selalu disertai alasan. Nilai hilang tidak pernah diganti nol. */
export type Metric = { value: string | null; reason?: Unavailable; n?: number }

const ok = (v: Decimal, n?: number): Metric => ({ value: v.toDecimalPlaces(8).toFixed(), ...(n === undefined ? {} : { n }) })
const none = (reason: Unavailable): Metric => ({ value: null, reason })

export type TradeStats = {
  count: number; wins: number; losses: number; breakeven: number
  net: string
  winRate: Metric; profitFactor: Metric; expectancy: Metric; avgWin: Metric; avgLoss: Metric
  best: Metric & { ids: string[] }; worst: Metric & { ids: string[] }
  maxWinStreak: number; maxLossStreak: number
  avgPlanRatio: Metric; avgR: Metric; medianDurationMs: number | null
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export const planRatio = (t: Pick<ClosedTrade, "risk" | "reward">): Decimal | null =>
  t.risk != null && t.reward != null && D(t.risk).gt(0) && D(t.reward).gt(0) ? D(t.reward).div(D(t.risk)) : null
export const actualR = (t: Pick<ClosedTrade, "net" | "risk">): Decimal | null =>
  t.risk != null && D(t.risk).gt(0) ? D(t.net).div(D(t.risk)) : null

export function tradeStats(trades: ClosedTrade[]): TradeStats {
  const t = [...trades].sort((a, b) => +a.closedAt - +b.closedAt || a.id.localeCompare(b.id))
  const n = t.length
  const win = t.filter((x) => D(x.net).gt(0))
  const loss = t.filter((x) => D(x.net).lt(0))
  const profit = sum(win.map((x) => x.net))
  const lost = sum(loss.map((x) => x.net)).abs()
  const net = profit.minus(lost)

  let [w, l, maxW, maxL] = [0, 0, 0, 0]
  for (const x of t) {
    const s = D(x.net).cmp(0)
    w = s > 0 ? w + 1 : 0
    l = s < 0 ? l + 1 : 0
    maxW = Math.max(maxW, w)
    maxL = Math.max(maxL, l)
  }
  const extreme = (pick: (a: Decimal, b: Decimal) => boolean) => {
    if (!n) return { ...none("NO_SAMPLE"), ids: [] }
    const v = t.map((x) => D(x.net)).reduce((a, b) => (pick(b, a) ? b : a))
    return { ...ok(v), ids: t.filter((x) => D(x.net).eq(v)).map((x) => x.id) }
  }
  const avg = (xs: (Decimal | null)[]) => {
    const v = xs.filter((x): x is Decimal => x !== null)
    return v.length ? ok(sum(v).div(v.length), v.length) : none("NO_SAMPLE")
  }

  return {
    count: n, wins: win.length, losses: loss.length, breakeven: n - win.length - loss.length,
    net: net.toFixed(),
    winRate: n ? ok(D(100).times(win.length).div(n)) : none("NO_SAMPLE"),
    profitFactor: !n ? none("NO_SAMPLE") : lost.isZero() ? none("NO_LOSS") : ok(profit.div(lost)),
    expectancy: n ? ok(net.div(n)) : none("NO_SAMPLE"),
    avgWin: win.length ? ok(profit.div(win.length)) : none("NO_SAMPLE"),
    avgLoss: loss.length ? ok(lost.neg().div(loss.length)) : none("NO_SAMPLE"),
    best: extreme((a, b) => a.gt(b)), worst: extreme((a, b) => a.lt(b)),
    maxWinStreak: maxW, maxLossStreak: maxL,
    avgPlanRatio: avg(t.map(planRatio)), avgR: avg(t.map(actualR)),
    medianDurationMs: median(t.map((x) => +x.closedAt - +x.openedAt)),
  }
}

export type DrawdownResult = { pct: Decimal; nominal: Decimal; from: number; to: number } | null
/** Penurunan terbesar dari puncak berjalan. from/to adalah indeks titik pada kurva. */
export function maxDrawdown(curve: Num[]): DrawdownResult {
  if (!curve.length) return null
  let peak = D(curve[0])
  let peakAt = 0
  let best = { pct: ZERO, nominal: ZERO, from: 0, to: 0 }
  let nominal = ZERO
  curve.forEach((v, i) => {
    const x = D(v)
    if (x.gt(peak)) { peak = x; peakAt = i }
    const drop = peak.minus(x)
    if (drop.gt(nominal)) nominal = drop
    if (peak.gt(0) && drop.div(peak).gt(best.pct)) best = { pct: drop.div(peak), nominal: ZERO, from: peakAt, to: i }
  })
  return { ...best, nominal }
}

/** Laba bersih buku dibagi penurunan nominal terbesar kurva hasil kumulatif (saldo tanpa arus modal). */
export function recoveryFactor(cumulative: Num[]): Metric {
  if (!cumulative.length) return none("NO_SAMPLE")
  const dd = maxDrawdown([0, ...cumulative])!
  return dd.nominal.isZero() ? none("ZERO_DENOMINATOR") : ok(D(cumulative[cumulative.length - 1]).div(dd.nominal))
}

export type EquityPoint = { at: Date; equity: Num }
export type Flow = { at: Date; amount: Num }

/**
 * Indeks imbal hasil tertimbang waktu, awal = 100. Setiap arus dana memerlukan pengamatan ekuitas
 * paling lambat maxGapMs sesudahnya; ekuitas sebelum arus = pengamatan itu dikurangi arus.
 */
export function twrIndex(points: EquityPoint[], flows: Flow[], maxGapMs = 120_000):
  { index: { at: Date; value: Decimal }[]; total: Decimal } | { unavailable: Unavailable } {
  if (points.length < 2) return { unavailable: "NO_SAMPLE" }
  const p = [...points].sort((a, b) => +a.at - +b.at)
  const f = flows.filter((x) => x.at > p[0].at && x.at <= p[p.length - 1].at).sort((a, b) => +a.at - +b.at)
  let base = D(p[0].equity)
  let level = D(100)
  if (base.lte(0)) return { unavailable: "NON_POSITIVE_EQUITY" }
  const index = [{ at: p[0].at, value: level }]
  let k = 0
  for (let i = 1; i < p.length; i++) {
    let flow = ZERO
    while (k < f.length && f[k].at <= p[i].at) {
      if (+p[i].at - +f[k].at > maxGapMs) return { unavailable: "MISSING_CUT_POINT" }
      flow = flow.plus(D(f[k++].amount))
    }
    const eq = D(p[i].equity)
    const value = level.times(eq.minus(flow)).div(base)
    index.push({ at: p[i].at, value })
    if (!flow.isZero()) {
      level = value
      base = eq
      if (base.lte(0)) return { unavailable: "NON_POSITIVE_EQUITY" }
    }
  }
  return { index, total: index[index.length - 1].value.div(100).minus(1) }
}

/** Return harian; null menandai hari perdagangan tanpa observasi dan membatalkan rasio. */
export function sharpeSortino(returns: (Num | null)[]): { sharpe: Metric; sortino: Metric } {
  if (returns.length < 30 || returns.some((r) => r === null)) {
    return { sharpe: none("INSUFFICIENT_DAYS"), sortino: none("INSUFFICIENT_DAYS") }
  }
  const r = returns.map((x) => D(x!))
  const n = r.length
  const mean = sum(r).div(n)
  const scaled = mean.times(D(252).sqrt())
  const sd = sum(r.map((x) => x.minus(mean).pow(2))).div(n - 1).sqrt()
  const down = sum(r.map((x) => (x.lt(0) ? x.pow(2) : ZERO))).div(n).sqrt()
  return {
    sharpe: sd.lt("1e-20") ? none("ZERO_DENOMINATOR") : ok(scaled.div(sd), n),
    sortino: down.isZero() ? none("ZERO_DENOMINATOR") : ok(scaled.div(down), n),
  }
}

export const durationBucket = (ms: number) => { const m = ms / 60_000; return m < 5 ? "<5m" : m < 30 ? "5-30m" : m < 120 ? "30-120m" : ">=120m" }
export const DURATION_BUCKETS = ["<5m", "5-30m", "30-120m", ">=120m"]
export const rBucket = (r: Num) => { const x = D(r); return x.lt(-1) ? "<-1R" : x.lt(0) ? "-1..0R" : x.lt(1) ? "0..1R" : x.lt(2) ? "1..2R" : ">=2R" }
export const R_BUCKETS = ["<-1R", "-1..0R", "0..1R", "1..2R", ">=2R"]
