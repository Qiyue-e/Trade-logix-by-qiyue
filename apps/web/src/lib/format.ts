export type Lang = "id" | "en"
const tag = (l: Lang) => (l === "id" ? "id-ID" : "en-GB")
const cache = new Map<string, Intl.NumberFormat>()
const nf = (l: Lang, min: number, max: number) => {
  const k = `${l}${min}${max}`
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat(tag(l), { minimumFractionDigits: min, maximumFractionDigits: max }))
  return cache.get(k)!
}
/** Intl menerima string desimal utuh, jadi nominal tidak pernah lewat bilangan float. */
export const num = (v: string | number, l: Lang, min = 0, max = 8) => nf(l, min, max).format(v as number).replace("-", "−")
export const digitsOf = (currency: string) => { try { return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2 } catch { return 2 } }
export function money(v: string, currency: string, l: Lang, signed = false) {
  const d = digitsOf(currency)
  const s = num(v, l, d, d)
  const zero = !/[1-9]/.test(s)
  return `${zero ? s.replace("−", "") : signed && !v.startsWith("-") ? `+${s}` : s} ${currency}`
}
export const signOf = (v: string | number) => Math.sign(Number(v))

const part = (l: Lang, zone: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag(l), { timeZone: zone, ...o })
export const dateTime = (iso: string, l: Lang, zone: string) => part(l, zone, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso))
export const clock = (iso: string, l: Lang, zone: string) => part(l, zone, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(iso))
export const dayLabel = (day: string, l: Lang, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) => part(l, "UTC", o).format(new Date(`${day}T00:00:00Z`))
export function ago(iso: string, l: Lang, now = Date.now()) {
  const s = Math.round((Date.parse(iso) - now) / 1000)
  const [v, u] = Math.abs(s) < 60 ? [s, "second"] : Math.abs(s) < 3600 ? [s / 60, "minute"] : Math.abs(s) < 86_400 ? [s / 3600, "hour"] : [s / 86_400, "day"]
  return new Intl.RelativeTimeFormat(tag(l), { numeric: "auto" }).format(Math.round(v as number), u as "second")
}
export function duration(ms: number, l: Lang) {
  const m = Math.round(ms / 60_000)
  const [d, h, mm] = [Math.floor(m / 1440), Math.floor((m % 1440) / 60), m % 60]
  const u = l === "id" ? ["h", "j", "m"] : ["d", "h", "m"]
  return [d && `${d}${u[0]}`, h && `${h}${u[1]}`, (mm || (!d && !h)) && `${mm}${u[2]}`].filter(Boolean).join(" ")
}

// Tanggal lokal (YYYY-MM-DD) dan perbatasannya dalam UTC.
export const localDay = (at: Date | string | number, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at))
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
export const monthStart = (day: string, shift = 0) => { const [y, m] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + shift, 1)).toISOString().slice(0, 10) }
export const weekStart = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
const wall = (at: number, zone: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at)).map((x) => [x.type, x.value]))
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
}
/** Waktu dinding "YYYY-MM-DDTHH:mm" pada zona tertentu menjadi instan UTC. */
export function toUtc(local: string, zone: string): string {
  const target = Date.parse(`${local.length === 10 ? `${local}T00:00` : local}:00Z`)
  let at = target
  for (let i = 0; i < 3; i++) at += target - wall(at, zone)
  // Tengah malam yang dilewati DST: pakai menit sah pertama sesudahnya.
  if (wall(at, zone) < target) at += target - wall(at, zone)
  return new Date(at).toISOString()
}
export const toLocalInput = (iso: string, zone: string) => new Date(wall(Date.parse(iso), zone)).toISOString().slice(0, 16)
export const isDecimal = (v: string) => /^-?\d{1,16}(\.\d{1,8})?$/.test(v)
/** Terima 1.234,56 maupun 1234.56 sesuai bahasa. */
export const parseNum = (v: string, l: Lang) => { const s = v.trim().replaceAll(" ", "").replace("−", "-"); return l === "id" && s.includes(",") ? s.replaceAll(".", "").replace(",", ".") : s.replaceAll(l === "en" ? "," : "\u0000", "") }
export const bytes = (n: number, l: Lang) => (n >= 1024 ** 3 ? `${num(n / 1024 ** 3, l, 0, 1)} GB` : `${num(n / 1024 ** 2, l, 0, 1)} MB`)

/** Harga dalam satu baris memakai jumlah desimal yang sama: 1,0824 dan 1,08345 menjadi 1,08240 dan 1,08345. */
export const priceFormat = (l: Lang, ...prices: (string | null | undefined)[]) => {
  const digits = Math.min(8, Math.max(0, ...prices.map((p) => (p?.split(".")[1] ?? "").replace(/0+$/, "").length)))
  return (v: string) => num(v, l, digits)
}
