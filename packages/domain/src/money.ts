import { Decimal } from "decimal.js"

export const Dec = Decimal.clone({ precision: 60, toExpNeg: -40, toExpPos: 60 })
export type Num = Decimal.Value | { toString(): string }

export const D = (v: Num): Decimal => new Dec(typeof v === "object" ? v.toString() : v)
export const ZERO = D(0)
export const sum = (xs: Num[]): Decimal => xs.reduce<Decimal>((a, x) => a.plus(D(x)), ZERO)

/** Teks desimal tanpa eksponen, maksimal 16 angka di belakang koma sesuai numeric(38,16). */
export const str = (v: Num): string => {
  const d = D(v)
  const s = d.decimalPlaces() > 16 ? d.toDecimalPlaces(16).toFixed() : d.toFixed()
  return s === "-0" ? "0" : s
}

/** numeric(38,16) memuat 22 angka sebelum titik dan 16 sesudahnya. Kelebihan ditolak, bukan dibulatkan. */
export const fitsNumeric = (v: string): boolean => /^-?\d{1,22}(\.\d{1,16})?$/.test(v)
