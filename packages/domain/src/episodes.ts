import type { Decimal } from "decimal.js"
import { D, ZERO, type Num } from "./money.ts"

export type Side = "buy" | "sell"
export type DealInput = {
  id: string
  ticket: string
  positionRef: string | null
  symbol: string | null
  entry: string | null
  side: Side | null
  volume: Num | null
  price: Num | null
  sl: Num | null
  tp: Num | null
  profit: Num
  commission: Num
  swap: Num
  fee: Num
  brokerTimeMs: bigint
  happenedAt: Date | null
}

export type Allocation = {
  dealId: string
  leg: "open" | "close"
  volume: Decimal
  gross: Decimal
  commission: Decimal
  swap: Decimal
  fee: Decimal
  /** source = angka broker apa adanya, estimated = biaya dibagi proporsional pada pembalikan. */
  basis: "source" | "estimated"
}

export type Episode = {
  key: string
  positionRef: string
  symbol: string
  side: Side
  totalLots: Decimal
  openLots: Decimal
  entryPrice: Decimal
  exitPrice: Decimal | null
  initialSl: Decimal | null
  initialTp: Decimal | null
  openedAt: Date
  closedAt: Date | null
  gross: Decimal
  commission: Decimal
  swap: Decimal
  fee: Decimal
  net: Decimal
  state: "open" | "partial" | "closed" | "review"
  reasons: string[]
  allocations: Allocation[]
}

type Draft = Episode & { entryNotional: Decimal; exitNotional: Decimal; exitLots: Decimal }

const flip = (s: Side): Side => (s === "buy" ? "sell" : "buy")
const at = (d: DealInput) => d.happenedAt ?? new Date(Number(d.brokerTimeMs))

/**
 * Susun episode eksposur (nol → nol atau berbalik arah) untuk SATU position identifier.
 * Deal yang dibatalkan harus sudah dikeluarkan pemanggil.
 */
export function buildEpisodes(positionRef: string, input: DealInput[]): Episode[] {
  const deals = input.filter((d) => d.side && d.volume != null && D(d.volume).gt(0))
  const rank = (d: DealInput) => (d.entry === "IN" ? 0 : d.entry === "INOUT" ? 1 : 2)
  deals.sort((a, b) => Number(a.brokerTimeMs - b.brokerTimeMs) || rank(a) - rank(b) || (BigInt(a.ticket) < BigInt(b.ticket) ? -1 : 1))

  // Pembalikan yang sewaktu dengan eksekusi lain dapat menghasilkan episode berbeda tergantung urutan.
  const ambiguous = new Set<DealInput>()
  for (let i = 1; i < deals.length; i++) {
    const [a, b] = [deals[i - 1], deals[i]]
    if (a.brokerTimeMs === b.brokerTimeMs && (a.entry === "INOUT" || b.entry === "INOUT")) ambiguous.add(a).add(b)
  }

  const out: Draft[] = []
  let cur = null as Draft | null

  const start = (d: DealInput, side: Side, key: string): Draft => {
    const e: Draft = {
      key, positionRef, symbol: d.symbol ?? "?", side, totalLots: ZERO, openLots: ZERO, entryPrice: ZERO, exitPrice: null,
      initialSl: d.sl != null && !D(d.sl).isZero() ? D(d.sl) : null,
      initialTp: d.tp != null && !D(d.tp).isZero() ? D(d.tp) : null,
      openedAt: at(d), closedAt: null, gross: ZERO, commission: ZERO, swap: ZERO, fee: ZERO, net: ZERO,
      state: "open", reasons: [], allocations: [], entryNotional: ZERO, exitNotional: ZERO, exitLots: ZERO,
    }
    out.push(e)
    return e
  }
  const flag = (e: Draft, reason: string) => { if (!e.reasons.includes(reason)) e.reasons.push(reason) }
  const apply = (e: Draft, d: DealInput, a: Omit<Allocation, "dealId">) => {
    e.allocations.push({ dealId: d.id, ...a })
    e.gross = e.gross.plus(a.gross)
    e.commission = e.commission.plus(a.commission)
    e.swap = e.swap.plus(a.swap)
    e.fee = e.fee.plus(a.fee)
    const price = D(d.price ?? 0)
    if (a.leg === "open") {
      e.totalLots = e.totalLots.plus(a.volume)
      e.openLots = e.openLots.plus(a.volume)
      e.entryNotional = e.entryNotional.plus(price.times(a.volume))
    } else {
      e.openLots = e.openLots.minus(a.volume)
      e.exitLots = e.exitLots.plus(a.volume)
      e.exitNotional = e.exitNotional.plus(price.times(a.volume))
      if (e.openLots.lte(0)) e.closedAt = at(d)
    }
    if (!d.happenedAt) flag(e, "TIME_UNCERTAIN")
    if (ambiguous.has(d)) flag(e, "ORDER_AMBIGUOUS")
  }
  const whole = (d: DealInput, leg: "open" | "close") => ({
    leg, volume: D(d.volume!), gross: D(d.profit), commission: D(d.commission), swap: D(d.swap), fee: D(d.fee), basis: "source" as const,
  })

  for (const d of deals) {
    const vol = D(d.volume!)
    const side = d.side!
    const live: Draft | null = cur && cur.openLots.gt(0) ? cur : null

    if (d.entry === "IN") {
      if (live && live.side !== side) flag(live, "ENTRY_CONFLICT")
      cur = live ?? start(d, side, `${positionRef}:${d.ticket}`)
      apply(cur, d, whole(d, "open"))
      continue
    }

    if (!live) {
      // Pembuka berada di luar histori yang terbaca.
      const e = start(d, flip(side), `${positionRef}:${d.ticket}:partial`)
      e.totalLots = vol
      e.openLots = vol
      flag(e, "MISSING_ENTRY")
      apply(e, d, whole(d, "close"))
      cur = e
      continue
    }

    if (live.side === side) flag(live, "ENTRY_CONFLICT")

    if (d.entry === "INOUT" && vol.gt(live.openLots)) {
      const closing: Decimal = live.openLots
      const opening = vol.minus(closing)
      const part = (x: Num) => D(x).times(closing).div(vol).toDecimalPlaces(16)
      const commission = part(d.commission)
      const fee = part(d.fee)
      const basis = D(d.commission).isZero() && D(d.fee).isZero() ? "source" as const : "estimated" as const
      apply(live, d, { leg: "close", volume: closing, gross: D(d.profit), commission, swap: D(d.swap), fee, basis })
      const next = start(d, side, `${positionRef}:${d.ticket}`)
      // Sisa pengurangan, bukan pembagian kedua, menjaga jumlah alokasi persis sama dengan sumber.
      apply(next, d, { leg: "open", volume: opening, gross: ZERO, commission: D(d.commission).minus(commission), swap: ZERO, fee: D(d.fee).minus(fee), basis })
      cur = next
      continue
    }

    if (vol.gt(live.openLots)) flag(live, "VOLUME_MISMATCH")
    apply(live, d, whole(d, "close"))
  }

  return out.map(({ entryNotional, exitNotional, exitLots, ...e }) => {
    if (e.openLots.lt(0)) e.openLots = ZERO
    const missing = e.reasons.includes("MISSING_ENTRY")
    e.entryPrice = missing ? ZERO : entryNotional.div(e.totalLots).toDecimalPlaces(16)
    e.exitPrice = exitLots.gt(0) ? exitNotional.div(exitLots).toDecimalPlaces(16) : null
    e.net = e.gross.plus(e.commission).plus(e.swap).plus(e.fee)
    e.state = e.reasons.length ? "review" : e.closedAt ? "closed" : exitLots.gt(0) ? "partial" : "open"
    return e
  })
}

/** Biaya yang sudah dibukukan tetapi episodenya belum selesai. */
export const unallocatedCost = (eps: Pick<Episode, "closedAt" | "net">[]): Decimal =>
  eps.filter((e) => !e.closedAt).reduce((a, e) => a.plus(e.net), ZERO)
