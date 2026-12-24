/**
 * Nama server MT5 Exness per entitas. Angka yang terlewat memang tidak ada pada sumbernya.
 * Diperiksa 25 Des 2026 dari tradesviz.com/brokers/Exness dan mtbridge.in/brokers. Server lain tetap bisa ditulis sendiri.
 */
const upTo = (n: number, skip: number[] = []) => Array.from({ length: n }, (_, i) => i + 1).filter((x) => !skip.includes(x))
const COMMON = { real: [...upTo(12), 14, 15, 50], demo: upTo(12) }
const ENTITIES: { prefix: string; name: string; real: number[]; demo: number[] }[] = [
  { prefix: "Exness", name: "Exness", real: upTo(51, [13, 45, 47, 49]), demo: upTo(17, [13]) },
  { prefix: "ExnessSC", name: "Exness Seychelles (SC)", ...COMMON },
  { prefix: "ExnessBV", name: "Exness Curaçao (BV)", ...COMMON },
  { prefix: "ExnessMU", name: "Exness Mauritius (MU)", ...COMMON },
  { prefix: "ExnessMenaFinancial", name: "Exness MENA", real: [...upTo(12), 14, 15, ...upTo(27).filter((x) => x >= 17), 32, 33, 34, 35], demo: upTo(16, [13]) },
  { prefix: "ExnessKE", name: "Exness Kenya (KE)", real: [4, 9, 10, 21], demo: [4, 9, 10] },
  { prefix: "ExnessJO", name: "Exness Yordania (JO)", real: [2, 35], demo: [2, 16] },
]
export type ServerKind = "real" | "demo"
/** Nomor 1 ditulis tanpa angka: Exness-MT5Real, lalu Exness-MT5Real2. */
export const exnessServers = (kind: ServerKind) =>
  ENTITIES.map((e) => ({ name: e.name, servers: e[kind].map((n) => `${e.prefix}-MT5${kind === "real" ? "Real" : "Trial"}${n === 1 ? "" : n}`) }))
export const kindOf = (server: string): ServerKind => (/trial|demo/i.test(server) ? "demo" : "real")
