import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { balance, boot, deal, listen, range, type Env } from "./helper.ts"

let t: Env
beforeAll(async () => { t = await boot("tl_sync") })
afterAll(() => t.close())
const ago = (min: number) => new Date(Date.now() - min * 60_000)
/** Contoh A pada PRD: beli 1,00 lalu keluar 0,40 dan 0,60 dengan hasil bersih 94. */
const exampleA = (ref = "501") => [
  deal({ positionRef: ref, at: ago(60), commission: "-2" }),
  deal({ positionRef: ref, at: ago(40), kind: "sell", side: "sell", entry: "OUT", volume: "0.40", price: "1.101", profit: "40", commission: "-1" }),
  deal({ positionRef: ref, at: ago(15), kind: "sell", side: "sell", entry: "OUT", volume: "0.60", price: "1.102", profit: "60", commission: "-2", swap: "-1" }),
]
const position = (p: object = {}) => ({ positionRef: "501", ticket: "501", symbol: "EURUSD", side: "buy", volume: "1.00", entryPrice: "1.1", price: "1.1005", sl: "1.098", tp: "1.104", floating: "50", swap: "0", openedAt: ago(60).toISOString(), observedAt: new Date().toISOString(), ...p })

describe("koneksi", () => {
  it("TL-04 dan TL-09: satu konektor, kode sekali pakai, pencabutan permanen", async () => {
    const a = await t.signup("koneksi")
    const ea = await t.terminal(a)
    const claim = { code: ea.code, device: "dev-2", server: "Contoh-Demo", loginMask: "••01", loginHash: "x".repeat(64), mode: "hedging", currency: "USD", eaVersion: "1.0.0", build: "5000" }
    expect((await ea.ea.call("POST", "/connector/claim", claim)).body.code).toBe("PAIRING_CODE_USED")
    expect((await ea.ea.call("POST", "/connector/token", { claimToken: ea.claimToken, device: "dev-1" })).status).toBe(404)
    // Beta: satu akun MT5 aktif.
    expect((await a.call("POST", "/accounts", { alias: "Kedua", source: "mt5", currency: "USD" })).body.code).toBe("QUOTA_EXCEEDED")

    await ea.push({ deals: exampleA() })
    await a.ok("DELETE", `/accounts/${ea.accountId}/connection`)
    expect((await ea.send({ deals: [deal()] })).body.code).toBe("TOKEN_REVOKED")
    expect((await ea.heartbeat()).status).toBe(401)
    expect((await a.get(`/accounts/${ea.accountId}/trades`)).items).toHaveLength(1)
    expect((await a.get(`/accounts/${ea.accountId}/sync`)).status).toBe("offline")

    // Pemasangan ulang menaikkan generasi dan melanjutkan akun yang sama; akun MT5 lain ditolak.
    await expect(t.terminal(a, { accountId: ea.accountId, login: "9999" })).rejects.toThrow(/ACCOUNT_MISMATCH/)
    const again = await t.terminal(a, { accountId: ea.accountId })
    expect(again.generation).toBe(2)
  })

  it("terminal berganti akun langsung dikarantina", async () => {
    const a = await t.signup("ganti")
    const ea = await t.terminal(a)
    const r = await ea.ea.call("POST", "/connector/heartbeat", { generation: 1, connected: true, observedAt: new Date().toISOString(), loginHash: "f".repeat(64) }, ea.auth)
    expect(r.body.state).toBe("review")
    expect((await a.get(`/accounts/${ea.accountId}/sync`)).status).toBe("review")
    expect((await a.call("POST", `/accounts/${ea.accountId}/reports`, { from: ago(9).toISOString(), to: ago(1).toISOString(), format: "csv", timezone: "UTC", includeNotes: false })).body.code).toBe("DATA_ON_HOLD")
  })

  it("rotasi token menerima token lama sampai pengganti dipakai", async () => {
    const a = await t.signup("putar")
    const ea = await t.terminal(a)
    const next = await ea.ea.post("/connector/rotate", { device: "dev-1" }, ea.auth)
    expect((await ea.heartbeat()).status).toBe(200)
    await ea.ea.post("/connector/heartbeat", { generation: 1, connected: true, observedAt: new Date().toISOString(), loginHash: "hash-1001".padEnd(64, "0") }, { authorization: `Bearer ${next.accessToken}` })
    expect((await ea.heartbeat()).status).toBe(401)
  })
})

describe("histori", () => {
  it("TL-05: 1.000 deal dan 50 salinan diimpor dua kali tanpa duplikasi", async () => {
    const a = await t.signup("histori")
    const ea = await t.terminal(a)
    const deals = Array.from({ length: 500 }, (_, i) => { const ref = String(10_000 + i); const at = ago(5000 - i * 5); return [deal({ positionRef: ref, at, commission: "-0.07" }), deal({ positionRef: ref, at: new Date(+at + 60_000), entry: "OUT", kind: "sell", side: "sell", profit: i % 3 ? "1.13" : "-0.91" })] }).flat()
    const stream = [...deals, ...deals.slice(0, 50)]
    const run = async () => {
      for (let i = 0; i < stream.length; i += 100) expect((await ea.send(ea.history({ deals: stream.slice(i, i + 100) }))).status).toBe(202)
      await ea.push(ea.history({ lastChunk: true, snapshots: [ea.snapshot("1000")] }))
    }
    await run()
    const total = async () => t.db.asSystem(async (tx) => { const r = await tx.deals.aggregate({ where: { account_id: ea.accountId }, _count: true, _sum: { profit: true, commission: true } }); return [r._count, r._sum.profit!.toString(), r._sum.commission!.toString(), await tx.trades.count({ where: { account_id: ea.accountId, state: "closed" } })] })
    const first = await total()
    expect(first).toEqual([1000, "224.32", "-35", 500])
    await run()
    expect(await total()).toEqual(first)
    expect((await a.get(`/accounts/${ea.accountId}/overview`)).net).toBe("189.32")
    const p1 = await a.get(`/accounts/${ea.accountId}/deals?limit=100`)
    const p2 = await a.get(`/accounts/${ea.accountId}/deals?limit=100&cursor=${p1.pageCursor}`)
    expect(new Set([...p1.items, ...p2.items].map((d: any) => d.ticket)).size).toBe(200)
  })

  it("kunci sama dengan isi sama memutar tanda terima, isi beda ditolak", async () => {
    const a = await t.signup("batch")
    const ea = await t.terminal(a)
    const body = { generation: 1, seq: 1, observedAt: new Date().toISOString(), stream: "live", deals: [deal({ positionRef: "1" })] }
    const h = { ...ea.auth, "idempotency-key": "b-1" }
    const r1 = await ea.ea.call("POST", "/connector/batches", body, h)
    const r2 = await ea.ea.call("POST", "/connector/batches", body, h)
    expect([r1.body.state, r2.body.state, r2.body.receiptId]).toEqual(["stored", "duplicate", r1.body.receiptId])
    expect((await ea.ea.call("POST", "/connector/batches", { ...body, deals: [deal({ positionRef: "2" })] }, h)).body.code).toBe("BATCH_CONFLICT")
    expect((await ea.ea.call("POST", "/connector/batches", { ...body, generation: 9 }, { ...ea.auth, "idempotency-key": "b-2" })).body.code).toBe("STALE_GENERATION")
    expect((await ea.ea.call("POST", "/connector/batches", { ...body, trade: { action: "buy" } }, { ...ea.auth, "idempotency-key": "b-3" })).status).toBe(400)
  })

  it("selisih saldo berulang menahan metrik dan pulih setelah cocok", async () => {
    const a = await t.signup("selisih")
    const ea = await t.terminal(a)
    await ea.push(ea.history({ lastChunk: true, deals: exampleA(), snapshots: [ea.snapshot("1094")] }))
    expect((await a.get(`/accounts/${ea.accountId}/sync`)).status).not.toBe("review")
    const wrong = () => ea.push(ea.history({ lastChunk: true, snapshots: [ea.snapshot("1090", "0", new Date())] }, 1))
    await wrong()
    expect((await ea.heartbeat()).body.command).toBe("resync")
    await wrong()
    expect((await a.get(`/accounts/${ea.accountId}/overview`)).status).toBe("review")
    const held = await a.get(`/accounts/${ea.accountId}/analytics`)
    expect([held.coverage, held.metrics.stats]).toEqual(["held", null])
    await ea.push(ea.history({ lastChunk: true, snapshots: [ea.snapshot("1094")] }, 1))
    expect((await a.get(`/accounts/${ea.accountId}/analytics`)).coverage).toBe("full")
  })
})

