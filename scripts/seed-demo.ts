import { randomUUID } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import type { AddressInfo } from "node:net"
import { cfg, closeDb, asSystem } from "../packages/db/src/index.ts"

// Data ilustrasi untuk pengembangan. Semua angka dibuat oleh skrip ini, bukan hasil trading nyata.
if (cfg.env === "production") throw new Error("Data contoh ditolak pada produksi")
if (cfg.emailKey) throw new Error("Kosongkan EMAIL_API_KEY saat membuat data contoh")
process.env.RATE_LIMIT_SCALE = "1000"
const EMAIL = "demo@contoh.test"
const PASSWORD = "contoh-tradelogix-lokal"

const { createApp } = await import("../apps/api/src/app.ts")
const { drainIngest, drainJobs, retention } = await import("../apps/worker/src/worker.ts")
const app = await createApp(0)
const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/v1`
const cookies = new Map<string, string>()
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: {
    origin: cfg.origin, cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(body === undefined ? {} : { "content-type": "application/json" }),
    ...(method === "GET" ? {} : { "x-csrf-token": cookies.get("tl_csrf") ?? "", "idempotency-key": randomUUID() }), ...headers } })
  for (const c of res.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!; cookies.set(k, v) }
  const out = await res.json() as any
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(out)}`)
  return out
}
if (await asSystem((tx) => tx.users.findUnique({ where: { email: EMAIL } }))) {
  console.log(`Data contoh sudah ada. Masuk dengan ${EMAIL} / ${PASSWORD}`)
  await app.close(); await closeDb(); process.exit(0)
}

let s = 7
const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647
const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)]

const { policyVersion } = await call("GET", "/meta")
await call("POST", "/auth/register", { email: EMAIL, password: PASSWORD, acceptedPolicy: policyVersion })
const mails = await Promise.all((await readdir(cfg.mailDir)).sort().map(async (f) => JSON.parse(await readFile(`${cfg.mailDir}/${f}`, "utf8"))))
await call("POST", "/auth/verify", { token: /token=(\S+)/.exec(mails.filter((m) => m.to === EMAIL).at(-1).text)![1] })
await call("POST", "/auth/login", { email: EMAIL, password: PASSWORD })
await call("PUT", "/me/onboarding", { step: 5 })
const acc = await call("POST", "/accounts", { alias: "Contoh ilustrasi", source: "mt5", currency: "USD" })
const pair = await call("POST", `/accounts/${acc.id}/pairings`)
const { claimToken } = await call("POST", "/connector/claim", { code: pair.code, device: "contoh", server: "Contoh-Demo", loginMask: "***001", loginHash: "c".repeat(64), mode: "hedging", currency: "USD", eaVersion: "1.0.0", build: "0" })
await call("POST", `/pairings/${pair.pairingId}/approve`, { confirmed: true })
const token = await call("POST", "/connector/token", { claimToken, device: "contoh" })
const bearer = { authorization: `Bearer ${token.accessToken}` }

const DAY = 86_400_000
const now = Date.now()
const OFF = 120
let ticket = 700_000
let balance = 10_000
const deals: any[] = []
const plans: { ref: string; good: boolean }[] = []
const mk = (at: number, p: object) => ({ ticket: String(++ticket), profit: "0", commission: "0", swap: "0", fee: "0", brokerTimeMs: String(Math.round(at) + OFF * 60_000), offsetMin: OFF, revision: 1, ...p })
deals.push(mk(now - 89 * DAY, { kind: "balance", profit: "10000", comment: "Initial deposit" }))
const market = { EURUSD: [1.08, 0.0001, 10, 5], XAUUSD: [2650, 0.1, 10, 2], GBPUSD: [1.27, 0.0001, 10, 5] } as const
for (let d = 88; d >= 1; d--) {
  const day = now - d * DAY
  if ([0, 6].includes(new Date(day).getUTCDay())) continue
  for (let n = Math.floor(rnd() * 4); n > 0; n--) {
    const symbol = pick(Object.keys(market) as (keyof typeof market)[])
    const [mid, pip, pipValue, digits] = market[symbol]
    const [side, lot] = [pick(["buy", "sell"]), pick([0.1, 0.2, 0.3])]
    const open = new Date(day).setUTCHours(pick([7, 8, 9, 13, 14, 15]), Math.floor(rnd() * 60), 0, 0)
    const win = rnd() < 0.47
    const pips = win ? 18 + rnd() * 34 : -(12 + rnd() * 14)
    const entry = mid * (1 + (rnd() - 0.5) * 0.02)
    const dir = side === "buy" ? 1 : -1
    const profit = pips * pipValue * lot
    const ref = String(ticket + 1)
    const close = open + (20 + rnd() * 240) * 60_000
    const back = side === "buy" ? "sell" : "buy"
    deals.push(mk(open, { kind: side, side, entry: "IN", symbol, positionRef: ref, volume: String(lot), price: entry.toFixed(digits), sl: (entry - dir * 20 * pip).toFixed(digits), tp: (entry + dir * 40 * pip).toFixed(digits), commission: (-3.5 * lot).toFixed(2) }))
    deals.push(mk(close, { kind: back, side: back, entry: "OUT", symbol, positionRef: ref, volume: String(lot), price: (entry + dir * pips * pip).toFixed(digits), profit: profit.toFixed(2), commission: (-3.5 * lot).toFixed(2), swap: rnd() < 0.1 ? "-0.85" : "0" }))
    plans.push({ ref, good: win })
  }
  if (d === 40) deals.push(mk(day, { kind: "balance", profit: "-500", comment: "Withdrawal" }))
}
const sum = (x: any) => Number(x.profit) + Number(x.commission) + Number(x.swap)
let seq = 0
const send = (b: object) => call("POST", "/connector/batches", { generation: token.generation, seq: ++seq, observedAt: new Date().toISOString(), ...b }, { ...bearer })
const range = { stream: "history", rangeFrom: new Date(now - 90 * DAY).toISOString(), rangeTo: new Date(now).toISOString() }
const specs = Object.entries(market).map(([symbol, [, pip]]) => ({ symbol, tickSize: String(pip / 10), tickLoss: "1", volumeMin: "0.01", volumeMax: "100", volumeStep: "0.01", observedAt: new Date().toISOString() }))
await send({ ...range, symbolSpecs: specs })
balance = 0
deals.sort((a, b) => Number(a.brokerTimeMs) - Number(b.brokerTimeMs))
for (let i = 0; i < deals.length; i += 45) {
  const part = deals.slice(i, i + 45)
  const snapshots = part.map((d) => { balance += sum(d); return { observedAt: new Date(Number(d.brokerTimeMs) - OFF * 60_000).toISOString(), currency: "USD", balance: balance.toFixed(2), equity: balance.toFixed(2), floating: "0", credit: "0" } })
  await send({ ...range, deals: part, snapshots })
}
// Satu posisi berjalan dan satu order menunggu.
const ref = String(ticket + 1)
const opened = now - 95 * 60_000
await send({ stream: "live", deals: [mk(opened, { kind: "buy", side: "buy", entry: "IN", symbol: "EURUSD", positionRef: ref, volume: "0.3", price: "1.08240", sl: "1.08000", tp: "1.08720", commission: "-1.05" })],
  positions: [{ positionRef: ref, ticket: ref, symbol: "EURUSD", side: "buy", volume: "0.3", entryPrice: "1.08240", price: "1.08345", sl: "1.08000", tp: "1.08720", floating: "31.50", swap: "0", openedAt: new Date(opened).toISOString(), observedAt: new Date().toISOString() }], completePositions: true,
  orders: [{ ticket: "900001", symbol: "XAUUSD", kind: "sell_limit", side: "sell", state: "placed", lot: "0.1", remaining: "0.1", price: "2688.00", sl: "2694.00", tp: "2668.00", placedAt: new Date(now - 3 * 3_600_000).toISOString() }] })
balance -= 1.05
await send({ ...range, lastChunk: true, snapshots: [{ observedAt: new Date().toISOString(), currency: "USD", balance: balance.toFixed(2), equity: (balance + 31.5).toFixed(2), floating: "31.50", credit: "0" }] })
await drainIngest()

const strategies = [
  await call("POST", "/strategies", { name: "London breakout", rules: ["[entry] Rentang Asia sudah terbentuk", "[entry] Harga menutup di luar rentang", "[exit] Target 2R atau struktur berikutnya", "[risk] Maksimal 1% per ide"] }),
  await call("POST", "/strategies", { name: "Pullback tren", rules: ["[entry] Tren H4 jelas", "[entry] Koreksi ke area nilai", "[exit] Keluar saat struktur patah"] }),
]
await call("PUT", `/accounts/${acc.id}/risk`, { basis: "equity", timezone: "Asia/Jakarta", dailyPct: "3", weeklyPct: "6", maxDdPct: "10", maxTrades: 5, resetTime: "00:00" })
const rows = await asSystem((tx) => tx.trades.findMany({ where: { account_id: acc.id, state: "closed" }, orderBy: { closed_at: "asc" } }))
for (const t of rows) {
  if (rnd() < 0.2) continue
  const good = plans.find((p) => p.ref === t.position_ref)!.good
  await call("PUT", `/trades/${t.id}/journal`, { revision: 0, content: {
    strategyId: pick(strategies).id, setup: pick(["Breakout", "Retest", "Pullback"]), entryReason: "Sesuai rencana sesi.", exitReason: good ? "Target tercapai." : "Stop tersentuh.", mistakes: good || rnd() < 0.6 ? [] : [pick(["Masuk terlambat", "Menggeser stop"])],
    lesson: good ? "Tunggu konfirmasi tetap berguna." : "Kurangi entri saat harga sudah jauh.", beforeEmotion: pick(["Tenang", "Fokus", "FOMO"]), afterEmotion: good ? "Puas" : "Kecewa", rating: good ? 4 : 3, tags: [pick(["A+", "B", "Uji coba"])], reviewed: true } })
}
for (let d = 6; d >= 0; d--) await call("POST", "/reflections", { day: new Date(now - d * DAY).toISOString().slice(0, 10), mood: pick(["Tenang", "Fokus", "Lelah"]), habits: { "Mengikuti rencana": true, "Risiko sesuai batas": rnd() > 0.2, "Tidak mengejar harga": rnd() > 0.3, "Menulis jurnal": true, "Berhenti sesuai jadwal": rnd() > 0.3 }, notes: "Catatan ilustrasi." })
await drainJobs()
await retention()
await call("POST", "/connector/heartbeat", { generation: token.generation, connected: true, observedAt: new Date().toISOString(), loginHash: "c".repeat(64) }, bearer)
await app.close()
await closeDb()
console.log(`Data contoh siap: ${rows.length} trade. Masuk dengan ${EMAIL} / ${PASSWORD}`)
process.exit(0)
