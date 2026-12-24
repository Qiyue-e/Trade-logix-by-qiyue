import type { Point } from "./charts"
export type Metric = { value: string | null; reason?: string; n?: number }
export type Group = { key: string; labelled: boolean; count: number; share: number; net: string; winRate: Metric; expectancy: Metric; profitFactor: Metric; tradeIds: string[]; small: boolean }
export type Metrics = {
  timezone: string; held: boolean; booked: string; openBooked: string; reviewCount: number; uncertainDates: number; recoveryFactor: Metric; accountReturn: Metric; maxDrawdown: Metric & { from?: string; to?: string }; sharpe: Metric; sortino: Metric; tradingDays: number; disciplineAvg: Metric
  stats: { count: number; wins: number; losses: number; breakeven: number; net: string; winRate: Metric; profitFactor: Metric; expectancy: Metric; avgWin: Metric; avgLoss: Metric; best: Metric & { ids: string[] }; worst: Metric & { ids: string[] }; maxWinStreak: number; maxLossStreak: number; avgPlanRatio: Metric; avgR: Metric; medianDurationMs: number | null } | null
  revengeCandidates: unknown[]; durations: { key: string; count: number }[]; rMultiples: { key: string; count: number }[]; series: { booked: Point[]; account: { at: string; balance: string; equity: string }[]; index: Point[] }; groups?: Group[]
}
export type Analytics = { sample: number; metrics: Metrics; coverage: "full" | "partial" | "held" }
export type Trade = { id: string; accountId: string; symbol: string; side: "buy" | "sell"; source: "mt5" | "manual"; lot: string; entryPrice: string; exitPrice?: string; openedAt: string; closedAt?: string; gross: string; commission: string; swap: string; fee: string; net: string; state: "open" | "partial" | "closed" | "review" }
export type JournalRow = Trade & { reviewed: boolean; draft: boolean; rating: number | null; strategy: string | null; tags: string[] }
export type Position = { positionRef: string; ticket: string; symbol: string; side: string; volume: string; entryPrice: string; price: string; sl?: string; tp?: string; floating: string; swap: string; openedAt: string; observedAt: string }
