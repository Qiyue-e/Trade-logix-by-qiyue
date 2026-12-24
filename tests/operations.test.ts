import { createHmac } from "node:crypto"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { operations } from "../packages/contracts/src/index.ts"
import { boot, deal, exercised, type Env } from "./helper.ts"

let t: Env
const calls: any[] = []
const answer = { findings: [{ factIds: ["F1"], text: "Dari 35 trade, 100% positif. Tinjau 35 entri itu." }, { factIds: ["F1"], text: "Ada 99 trade buruk." }, { factIds: ["F1"], text: "Sebaiknya buy EURUSD." }] }
const ai = createServer((req, res) => {
  let body = ""
  req.on("data", (d) => { body += d }).on("end", () => { calls.push(JSON.parse(body)); res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }] })) })
})
beforeAll(async () => {
  await new Promise<void>((ok) => ai.listen(0, "127.0.0.1", ok))
  t = await boot("tl_ops", { BILLING_ENABLED: "true", BILLING_WEBHOOK_SECRET: "rahasia-webhook", BILLING_CHECKOUT_URL: "https://bayar.contoh.test/checkout", AI_ENABLED: "true", AI_API_KEY: "kunci-uji", AI_BASE_URL: `http://127.0.0.1:${(ai.address() as AddressInfo).port}` })
})
afterAll(async () => { await t.close(); ai.close() })

const webhook = (body: object, secret = "rahasia-webhook", at = Math.floor(Date.now() / 1000)) =>
  new t.Client().call("POST", "/billing/webhook", body, { "x-webhook-signature": `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${JSON.stringify(body)}`).digest("hex")}` })
const subscribe = async (c: any, plan = "pro", amount = "149000") => {
  const ref = new URL((await c.post("/subscription/checkout", { plan })).url).searchParams.get("ref")!
  return { eventId: `evt-${ref}`, plan, amount, currency: "IDR", invoiceRef: ref, status: "paid" }
}

describe("langganan", () => {
  it("TL-23: webhook ganda menghasilkan satu perubahan paket", async () => {
    const a = await t.signup("tagihan")
    const event = await subscribe(a)
    expect((await a.get("/subscription")).state).toBe("pending")
    expect((await a.get("/subscription")).plan).toBe("free")
    expect((await webhook(event, "salah")).status).toBe(401)
    expect((await webhook(event, undefined, 1000)).status).toBe(401)
    expect((await webhook({ ...event, amount: "1" })).body.code).toBe("AMOUNT_MISMATCH")
    const [x, y] = await Promise.all([webhook(event), webhook(event)])
    expect([x.status, y.status]).toEqual([200, 200])
    const s = await a.get("/subscription")
    expect([s.plan, s.state, s.quota.mt5Accounts]).toEqual(["pro", "active", 3])
    expect(+new Date(s.quota.validTo) - Date.now()).toBeLessThan(32 * 86_400_000)
    expect((await a.get("/subscription/invoices")).items).toHaveLength(1)
    await webhook({ ...event, eventId: "evt-gagal", status: "failed" })
    expect((await a.get("/subscription")).state).toBe("grace")
    await a.post("/subscription/cancel")
  })
})

describe("wawasan AI", () => {
  it("TL-22: tanpa persetujuan tidak ada panggilan, klaim tanpa bukti dibuang", async () => {
    const a = await t.signup("ai")
    const acc = (await a.post("/accounts", { alias: "M", source: "manual", currency: "USD" })).id
    for (let i = 0; i < 35; i++) await a.post(`/accounts/${acc}/trades`, { symbol: "EURUSD", side: "buy", lot: "1", entryPrice: "1", exitPrice: "2", openedAt: new Date(Date.UTC(2026, 5, 1, i)).toISOString(), closedAt: new Date(Date.UTC(2026, 5, 1, i, 30)).toISOString(), gross: "10", commission: "0", swap: "0", fee: "0" })
    const period = { from: "2026-05-30T00:00:00Z", to: "2026-07-01T00:00:00Z" }
    expect((await a.call("POST", `/accounts/${acc}/insights`, period)).body.code).toBe("AI_CONSENT_REQUIRED")
    await a.post(`/accounts/${acc}/reports`, { ...period, format: "csv", timezone: "UTC", includeNotes: false })
    await t.settle()
    expect(calls).toHaveLength(0)

    await a.ok("PUT", "/me/ai-consent", { granted: true })
    expect((await a.call("POST", `/accounts/${acc}/insights`, period)).body.code).toBe("AI_QUOTA") // paket Free
    await webhook(await subscribe(a))
    await a.post(`/accounts/${acc}/insights`, period)
    await t.settle()
    expect(calls).toHaveLength(1)
    expect(JSON.stringify(calls[0])).not.toMatch(/tradeId|@contoh|[0-9a-f]{8}-[0-9a-f]{4}/)
    const [r] = (await a.get("/insights")).items
    expect(r.findings).toEqual([answer.findings[0]])
    await a.ok("DELETE", `/insights/${r.id}`)
    await a.ok("PUT", "/me/ai-consent", { granted: false })
  })
})

describe("operasi", () => {
  it("TL-24: admin MFA mencoba ulang sekali dengan alasan tercatat", async () => {
    const { totp } = await import("../apps/api/src/lib/auth.ts")
    const [admin, user] = [await t.signup("admin"), await t.signup("biasa")]
    const jobId = await t.db.asSystem(async (tx) => {
      await tx.users.update({ where: { email: admin.email }, data: { role: "admin" } })
      const u = await tx.users.findUniqueOrThrow({ where: { email: user.email } })
      return (await tx.jobs.create({ data: { owner_id: u.id, kind: "export_data", state: "failed", params: {}, error_code: "INTERNAL", attempts: 5 } })).id
    })
    expect((await user.call("GET", "/admin/audit")).status).toBe(403)
    expect((await admin.call("GET", "/admin/audit")).body.code).toBe("MFA_REQUIRED")
    const { factorId, url } = await admin.post("/auth/mfa/enroll")
    await admin.post("/auth/mfa/verify", { factorId, code: totp(new URL(url).searchParams.get("secret")!, Math.floor(Date.now() / 30_000)) })
    expect((await admin.get("/admin/jobs")).failed.map((j: any) => j.id)).toContain(jobId)
    const [p, q] = await Promise.all([1, 2].map(() => admin.call("POST", `/admin/jobs/${jobId}/retry`, { reason: "penyimpanan sudah pulih" })))
    expect([p.status, q.status].sort()).toEqual([202, 409])
    const log = await t.db.asSystem((tx) => tx.audit_logs.findMany({ where: { action: "job.retry", object_key: jobId } }))
    expect(log.map((l) => l.reason)).toEqual(["penyimpanan sudah pulih"])
    await t.settle()
    expect((await user.get(`/jobs/${jobId}`)).job.state).toBe("done")
    await admin.get("/admin/audit?limit=5")
    await admin.get("/admin/connections")
  })

  it("penghapusan akun mencabut akses lalu menghapus data dan menyisakan tanda", async () => {
    const a = await t.signup("hapus")
    const ea = await t.terminal(a)
    await ea.push({ deals: [deal(), deal({ entry: "OUT", kind: "sell", side: "sell", profit: "1" })], orders: [{ ticket: "9", symbol: "EURUSD", kind: "buy_limit", side: "buy", state: "placed", lot: "1", remaining: "1", price: "1", placedAt: new Date().toISOString() }], snapshots: [ea.snapshot("1")] })
    const [x] = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    await a.ok("PUT", `/trades/${x.id}/journal`, { revision: 0, content: { notes: "n", tags: ["t"], beforeEmotion: "takut", reviewed: false } })
    expect((await a.get(`/accounts/${ea.accountId}/orders`)).items).toHaveLength(1)
    await a.post(`/accounts/${ea.accountId}/resync`, { from: new Date(0).toISOString(), to: new Date().toISOString() })
    const { id } = await a.get("/me")
    await a.ok("DELETE", "/me", { confirm: true })
    expect((await ea.heartbeat()).status).toBe(401)
    await t.settle()
    const left = await t.db.asSystem(async (tx) => [await tx.trading_accounts.count({ where: { owner_id: id } }), await tx.trade_journals.count({ where: { owner_id: id } }), (await tx.users.findUniqueOrThrow({ where: { id } })).status])
    expect(left).toEqual([0, 0, "deleted"])
    expect((await a.call("POST", "/auth/login", { email: a.email, password: "sandi-uji-panjang-1" })).status).toBe(401)
  })

  it("ringkasan harian dan retensi berjalan pada data nyata", async () => {
    const a = await t.signup("retensi")
    const ea = await t.terminal(a)
    const y = new Date(Date.now() - 86_400_000)
    await ea.push(ea.history({ deals: [deal({ at: y }), deal({ at: new Date(+y + 1000), entry: "OUT", kind: "sell", side: "sell", profit: "4" })], snapshots: [ea.snapshot("1000", "0", new Date(+y - 60_000)), ea.snapshot("1004", "0", new Date(+y + 2000))] }))
    await t.worker.retention()
    const rows = await t.db.asSystem((tx) => tx.daily_statistics.findMany({ where: { account_id: ea.accountId } }))
    expect(rows.reduce((n, r) => n + Number(r.pnl), 0)).toBe(4)
    expect(await t.worker.pruneOutbox()).toBeGreaterThanOrEqual(0)
  })

  it("sisa operasi kontrak dan penutupan rute tanpa sesi", async () => {
    const a = await t.signup("kontrak")
    const ea = await t.terminal(a)
    await ea.push({ symbolSpecs: [{ symbol: "EURUSD", tickSize: "0.00001", tickLoss: "1", volumeMin: "0.01", volumeMax: "50", volumeStep: "0.01", observedAt: new Date().toISOString() }], snapshots: [ea.snapshot("10000")] })
    const est = { symbol: "EURUSD", side: "buy", entryPrice: "1.10240", sl: "1.10000", tp: "1.11", budget: "50" }
    expect(await a.post(`/accounts/${ea.accountId}/risk/estimate`, est)).toMatchObject({ volume: "0.2", risk: "48" })
    expect((await a.call("POST", `/accounts/${ea.accountId}/risk/estimate`, { ...est, sl: "1.2" })).body.code).toBe("SL_WRONG_SIDE")
    await a.ok("PATCH", `/accounts/${ea.accountId}`, { alias: "Baru" })
    await a.ok("PUT", "/me/channels", { email: false, telegram: false })
    expect((await a.call("PUT", "/me/channels", { email: true, telegram: false })).body.code).toBe("PLAN_REQUIRED")
    expect((await a.call("GET", "/auth/google")).status).toBe(503)
    const anon = new t.Client()
    for (const op of Object.values(operations).filter((o) => o.security !== "public" && o.id !== "tl069")) {
      const r = await anon.call(op.method.toUpperCase(), op.path.replace(/:\w+/g, "00000000-0000-4000-8000-000000000000"), op.method === "get" ? undefined : {})
      expect([op.id, r.status]).toEqual([op.id, 401])
    }
    console.log(`Operasi yang responsnya dicocokkan di berkas ini: ${exercised.size}`)
  })
})
