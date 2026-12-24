import type { Decimal } from "decimal.js"
import { D, ZERO, type Num } from "./money.ts"

export type SymbolSpec = { tickSize: Num; tickLoss: Num; volumeMin: Num; volumeMax: Num; volumeStep: Num }
export type SizeError = "SL_WRONG_SIDE" | "TP_WRONG_SIDE" | "BELOW_MINIMUM" | "INVALID_SPEC"

/** Kerugian uang untuk jarak harga tertentu pada instrumen linear. */
export const lossFor = (spec: SymbolSpec, distance: Num, lots: Num): Decimal =>
  D(distance).abs().div(D(spec.tickSize)).times(D(spec.tickLoss)).times(D(lots))

/** Simulasi ukuran posisi, dibulatkan ke bawah menurut langkah broker. */
export function positionSize(p: {
  side: "buy" | "sell"; entry: Num; sl: Num; tp?: Num | null; budget: Num; spec: SymbolSpec; costPerLot?: Num
}): { volume: Decimal; risk: Decimal } | { error: SizeError } {
  const [entry, sl] = [D(p.entry), D(p.sl)]
  if (p.side === "buy" ? sl.gte(entry) : sl.lte(entry)) return { error: "SL_WRONG_SIDE" }
  if (p.tp != null && (p.side === "buy" ? D(p.tp).lte(entry) : D(p.tp).gte(entry))) return { error: "TP_WRONG_SIDE" }
  const { spec } = p
  if ([spec.tickSize, spec.tickLoss, spec.volumeStep, spec.volumeMin].some((x) => D(x).lte(0))) return { error: "INVALID_SPEC" }
  const perLot = lossFor(spec, entry.minus(sl), 1).plus(D(p.costPerLot ?? 0))
  const step = D(spec.volumeStep)
  let volume = D(p.budget).div(perLot).div(step).floor().times(step)
  if (volume.gt(D(spec.volumeMax))) volume = D(spec.volumeMax).div(step).floor().times(step)
  if (volume.lt(D(spec.volumeMin))) return { error: "BELOW_MINIMUM" }
  return { volume, risk: volume.times(perLot) }
}

/** maks(0, nilai awal + arus eksternal bersih − nilai sekarang) dan persentasenya terhadap nilai awal. */
export function periodLoss(p: { start: Num; flows: Num; now: Num }): { loss: Decimal; pct: Decimal | null } {
  const start = D(p.start)
  const raw = start.plus(D(p.flows)).minus(D(p.now))
  const loss = raw.gt(0) ? raw : ZERO
  return { loss, pct: start.gt(0) ? loss.div(start).times(100) : null }
}

/** Ambang tertinggi yang sudah dicapai. Lompatan langsung ke 100% tidak menghasilkan dua peringatan. */
export function reachedThreshold(used: Num, limit: Num): 80 | 100 | null {
  const l = D(limit)
  if (l.lte(0)) return null
  const share = D(used).div(l).times(100)
  return share.gte(100) ? 100 : share.gte(80) ? 80 : null
}

export type OpenPosition = { side: "buy" | "sell"; volume: Num; entryPrice: Num; sl: Num | null; symbol: string }
/** Paparan ke SL tanpa saling hapus. Posisi tanpa SL atau tanpa metadata dihitung terpisah, bukan nol. */
export function openExposure(positions: OpenPosition[], specs: Map<string, SymbolSpec>): { risk: Decimal; withoutSl: number; unknown: number } {
  let [risk, withoutSl, unknown] = [ZERO, 0, 0]
  for (const p of positions) {
    if (p.sl == null || D(p.sl).isZero()) { withoutSl++; continue }
    const spec = specs.get(p.symbol)
    if (!spec) { unknown++; continue }
    const distance = p.side === "buy" ? D(p.entryPrice).minus(D(p.sl)) : D(p.sl).minus(D(p.entryPrice))
    if (distance.gt(0)) risk = risk.plus(lossFor(spec, distance, p.volume))
  }
  return { risk, withoutSl, unknown }
}
