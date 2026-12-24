import type { Decimal } from "decimal.js"
import { D, ZERO, sum, type Num } from "./money.ts"

export type LedgerKind = "deposit" | "withdrawal" | "credit" | "bonus" | "correction" | "trading_cost" | "other"
export const LEDGER_KINDS: LedgerKind[] = ["deposit", "withdrawal", "credit", "bonus", "correction", "trading_cost", "other"]
export type Classified = { kind: LedgerKind; state: "confirmed" | "unconfirmed"; mappedBy: string }

export const isTradeKind = (k: string) => k === "buy" || k === "sell"
export const isCanceledKind = (k: string) => k === "buy_canceled" || k === "sell_canceled"

/**
 * Petakan deal nontrading. BALANCE saja tidak membuktikan deposit, jadi tanpa petunjuk komentar
 * entri itu menunggu konfirmasi pemilik. Apa pun statusnya, arus modal tidak pernah masuk P/L.
 */
export function classifyLedger(kind: string, amount: Num, comment?: string | null): Classified {
  const a = D(amount)
  if (kind === "balance") {
    const c = comment ?? ""
    if (a.gte(0) && /deposit|top.?up|initial|setor/i.test(c)) return { kind: "deposit", state: "confirmed", mappedBy: "comment-v1" }
    if (a.lt(0) && /withdraw|w\/d|tarik/i.test(c)) return { kind: "withdrawal", state: "confirmed", mappedBy: "comment-v1" }
    return { kind: a.gte(0) ? "deposit" : "withdrawal", state: "unconfirmed", mappedBy: "sign-v1" }
  }
  if (kind === "credit") return { kind: "credit", state: "confirmed", mappedBy: "type-v1" }
  if (kind === "bonus") return { kind: "bonus", state: "confirmed", mappedBy: "type-v1" }
  if (kind === "correction") return { kind: "correction", state: "unconfirmed", mappedBy: "type-v1" }
  if (kind.startsWith("commission")) return { kind: "trading_cost", state: "confirmed", mappedBy: "type-v1" }
  return { kind: "other", state: "unconfirmed", mappedBy: "unknown-v1" }
}

type DealMoney = { kind: string; voided?: boolean; profit: Num; commission: Num; swap: Num; fee: Num }
export const dealNet = (d: Omit<DealMoney, "kind">): Decimal => sum([d.profit, d.commission, d.swap, d.fee])

/** P/L buku: deal trading ditambah biaya mandiri terverifikasi. Arus modal dikeluarkan. */
export function bookedPnl(deals: DealMoney[], costs: { kind: string; state: string; amount: Num }[] = []): Decimal {
  const trading = deals.filter((d) => isTradeKind(d.kind) && !d.voided).reduce((a, d) => a.plus(dealNet(d)), ZERO)
  return costs.filter((c) => c.kind === "trading_cost" && c.state === "confirmed").reduce((a, c) => a.plus(D(c.amount)), trading)
}

/** Selisih saldo terhadap buku besar. Lebih dari satu unit terkecil berarti perlu diperiksa. */
export function reconcile(p: { start: Num; end: Num; ledger: Num; digits: number }): { diff: Decimal; ok: boolean } {
  const diff = D(p.end).minus(D(p.start)).minus(D(p.ledger))
  return { diff, ok: diff.abs().lte(D(10).pow(-p.digits)) }
}
