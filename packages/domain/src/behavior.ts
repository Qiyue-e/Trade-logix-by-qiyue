import { D, type Num } from "./money.ts"
import { median } from "./stats.ts"

/** null berarti belum ada aturan yang dijawab, sehingga skor tidak diberikan. */
export function disciplineScore(checklist: Record<string, unknown> | null | undefined): { score: number | null; met: number; answered: number; unanswered: number } {
  const v = Object.values(checklist ?? {})
  const answered = v.filter((x) => typeof x === "boolean")
  const met = answered.filter(Boolean).length
  return { score: answered.length ? Math.round((1000 * met) / answered.length) / 10 : null, met, answered: answered.length, unanswered: v.length - answered.length }
}

export type RevengeInput = { id: string; symbol: string; openedAt: Date; closedAt: Date | null; lots: Num; net: Num }
/**
 * Dugaan balas dendam: dibuka ≤ 10 menit setelah rugi dan volume > 1,5× median 20 trade terakhir
 * pada simbol yang sama. Kurang dari 20 pembanding berarti tidak ada kesimpulan.
 */
export function revengeCandidates(trades: RevengeInput[]): string[] {
  const t = [...trades].sort((a, b) => +a.openedAt - +b.openedAt)
  return t.filter((x, i) => {
    const prior = t.slice(0, i).filter((y) => y.symbol === x.symbol).slice(-20)
    if (prior.length < 20) return false
    const afterLoss = t.some((y) => y.closedAt && D(y.net).lt(0) && +x.openedAt >= +y.closedAt && +x.openedAt - +y.closedAt <= 600_000)
    return afterLoss && Number(x.lots) > 1.5 * median(prior.map((y) => Number(y.lots)))!
  }).map((x) => x.id)
}
