import { DateTime, IANAZone } from "luxon"

export type OffsetRule =
  | { type: "fixed"; offset: number }
  | { type: "iana"; zone: string }
  /** Banyak server broker memakai GMT+2/+3 yang berganti mengikuti DST Amerika Serikat. */
  | { type: "us_dst"; base: number }

export const isZone = (z: string): boolean => IANAZone.isValidZone(z)

export const localDay = (at: Date, zone: string): string => DateTime.fromJSDate(at, { zone }).toFormat("yyyy-MM-dd")
export const localHour = (at: Date, zone: string): number => DateTime.fromJSDate(at, { zone }).hour
/** 1 = Senin sampai 7 = Minggu. */
export const localWeekday = (at: Date, zone: string): number => DateTime.fromJSDate(at, { zone }).weekday
export const minuteOfDay = (at: Date, zone: string): number => {
  const t = DateTime.fromJSDate(at, { zone })
  return t.hour * 60 + t.minute
}

/** Interval [awal, akhir) satu tanggal lokal. Panjangnya bisa 23 atau 25 jam saat DST berganti. */
export function dayRange(day: string, zone: string): { from: Date; to: Date } {
  const start = DateTime.fromISO(day, { zone }).startOf("day")
  return { from: start.toJSDate(), to: start.plus({ days: 1 }).startOf("day").toJSDate() }
}

/**
 * Awal periode risiko yang sedang berjalan. Pekan dimulai Senin pada jam reset.
 * resetMin adalah menit sejak tengah malam di zona aturan.
 */
export function periodStart(at: Date, zone: string, resetMin: number, unit: "day" | "week"): Date {
  const t = DateTime.fromJSDate(at, { zone })
  const reset = (d: DateTime) => d.set({ hour: Math.floor(resetMin / 60), minute: resetMin % 60, second: 0, millisecond: 0 })
  if (unit === "day") {
    const today = reset(t)
    return (today <= t ? today : reset(t.minus({ days: 1 }))).toJSDate()
  }
  const monday = reset(t.startOf("week"))
  return (monday <= t ? monday : reset(t.minus({ weeks: 1 }).startOf("week"))).toJSDate()
}

/**
 * Waktu MT5 adalah jam dinding server yang ditulis seolah UTC. Hasil null berarti offset
 * tidak bisa dipastikan: jam yang dilewati atau berulang saat DST berganti.
 */
export function brokerOffset(rule: OffsetRule | null | undefined, brokerMs: number): number | null {
  if (!rule) return null
  if (rule.type === "fixed") return rule.offset
  const zone = rule.type === "iana" ? rule.zone : "America/New_York"
  // us_dst: server berganti serentak dengan New York, selisih tetap terhadap jam New York.
  const shift = rule.type === "us_dst" ? rule.base + 300 : 0
  const wall = brokerMs - shift * 60_000
  const found = new Set<number>()
  const z = IANAZone.create(zone)
  for (const probe of [-86_400_000, 86_400_000]) {
    const off = z.offset(wall + probe)
    if (z.offset(wall - off * 60_000) === off) found.add(off)
  }
  if (found.size !== 1) return null
  return [...found][0] + shift
}

export const brokerToUtc = (brokerMs: number, offsetMin: number): Date => new Date(brokerMs - offsetMin * 60_000)

export type SessionDef = { id: string; name: string; timezone: string; startMin: number; endMin: number; priority: number }

/** Sesi dengan prioritas terkecil menang bila tumpang tindih. Akhir < awal berarti lintas tengah malam. */
export function matchSession(at: Date, sessions: SessionDef[]): SessionDef | null {
  const hit = sessions.filter((s) => {
    const m = minuteOfDay(at, s.timezone)
    return s.startMin <= s.endMin ? m >= s.startMin && m < s.endMin : m >= s.startMin || m < s.endMin
  })
  return hit.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))[0] ?? null
}
