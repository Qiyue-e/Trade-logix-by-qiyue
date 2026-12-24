import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { PASSWORD, boot, deal, listen, range, type Env } from "./helper.ts"

let t: Env
beforeAll(async () => { t = await boot("tl_access") })
afterAll(() => t.close())

describe("identitas", () => {
  it("TL-01: reset sandi mencabut semua sesi dan tautan hanya sekali pakai", async () => {
    const a = await t.signup("reset")
    const b = new t.Client(); b.email = a.email
    await b.login()
    expect((await a.get("/sessions")).items).toHaveLength(2)
    await a.post("/auth/forgot", { email: a.email })
    const token = /token=(\S+)/.exec((await t.mail(a.email)).at(-1).text)![1]
    const anon = new t.Client()
    await anon.post("/auth/reset", { token, password: "sandi-baru-panjang-2" })
    expect((await a.call("GET", "/me")).status).toBe(401)
    expect((await b.call("GET", "/me")).status).toBe(401)
    expect((await anon.call("POST", "/auth/reset", { token, password: "sandi-lain-panjang-3" })).body.code).toBe("TOKEN_INVALID")
    expect((await b.call("POST", "/auth/login", { email: a.email, password: PASSWORD })).status).toBe(401)
    await b.login("sandi-baru-panjang-2")
  })

  it("pesan login dan pendaftaran tidak membocorkan akun", async () => {
    const a = await t.signup("ada")
    const c = new t.Client()
    const wrong = await c.call("POST", "/auth/login", { email: a.email, password: "salah" })
    const ghost = await c.call("POST", "/auth/login", { email: "tidak-ada@contoh.test", password: "salah" })
    expect([wrong.status, wrong.body.code, wrong.body.message]).toEqual([ghost.status, ghost.body.code, ghost.body.message])
    const { policyVersion } = await c.get("/meta")
    const again = await c.post("/auth/register", { email: a.email, password: PASSWORD, acceptedPolicy: policyVersion })
    const fresh = await c.post("/auth/register", { email: "baru@contoh.test", password: PASSWORD, acceptedPolicy: policyVersion })
    expect(again).toEqual(fresh)
    expect((await c.call("POST", "/auth/login", { email: "baru@contoh.test", password: PASSWORD })).body.code).toBe("EMAIL_NOT_VERIFIED")
  })

  it("menolak CSRF, origin asing, dan kunci idempotensi yang dipakai ulang untuk isi lain", async () => {
    const a = await t.signup("csrf")
    const body = { alias: "Manual", source: "manual", currency: "USD" }
    expect((await a.call("POST", "/accounts", body, { "x-csrf-token": "salah" })).body.code).toBe("CSRF_FAILED")
    expect((await a.call("POST", "/accounts", body, { origin: "https://jahat.test" })).body.code).toBe("ORIGIN_REJECTED")
    const key = { "idempotency-key": "kunci-sama" }
    const first = await a.post("/accounts", body, key)
    expect(await a.post("/accounts", body, key)).toEqual(first)
    expect((await a.call("POST", "/accounts", { ...body, alias: "Lain" }, key)).status).toBe(409)
    expect((await a.get("/accounts")).items).toHaveLength(1)
  })

  it("rotasi cookie mendeteksi penggunaan ulang", async () => {
    const a = await t.signup("rotasi")
    const old = a.cookies.get("tl_session")!
    const id = old.split(".")[0]
    const age = (s: number) => t.db.asSystem((tx) => tx.auth_sessions.update({ where: { id }, data: { rotated_at: new Date(Date.now() - s * 1000) } }))
    await age(1000)
    await a.get("/me")
    expect(a.cookies.get("tl_session")).not.toBe(old)
    await a.get("/me")
    const thief = new t.Client()
    thief.cookies.set("tl_session", old)
    expect((await thief.call("GET", "/me")).status).toBe(200) // masih dalam tenggang permintaan paralel
    await age(120)
    expect((await thief.call("GET", "/me")).status).toBe(401)
    expect((await a.call("GET", "/me")).status).toBe(401)
  })

  it("MFA membatasi sesi sampai kode diterima, dan kode tidak bisa dipakai ulang", async () => {
    const { totp } = await import("../apps/api/src/lib/auth.ts")
    const a = await t.signup("mfa")
    const { factorId, url } = await a.post("/auth/mfa/enroll")
    const secret = new URL(url).searchParams.get("secret")!
    const code = totp(secret, Math.floor(Date.now() / 30_000))
    await a.post("/auth/mfa/verify", { factorId, code })
    const b = new t.Client(); b.email = a.email
    expect((await b.login()).mfaRequired).toBe(true)
    expect((await b.call("GET", "/me")).body.code).toBe("MFA_REQUIRED")
    expect((await b.call("POST", "/auth/mfa/verify", { factorId, code })).body.code).toBe("MFA_INVALID")
    await b.post("/auth/mfa/verify", { factorId, code: totp(secret, Math.floor(Date.now() / 30_000) + 1) })
    await b.get("/me")
  })

  it("aksi sensitif meminta autentikasi ulang", async () => {
    const a = await t.signup("ulang")
    await t.db.asSystem((tx) => tx.auth_sessions.updateMany({ where: { user: { email: a.email } }, data: { authenticated_at: new Date(0) } }))
    expect((await a.call("POST", "/me/export")).body.code).toBe("REAUTH_REQUIRED")
    await a.post("/auth/reauth", { password: PASSWORD })
    await a.post("/me/export")
  })
})

describe("TL-03: isolasi pemilik", () => {
  it("REST menjawab 404, WSS menolak, dan RLS menahan kueri tanpa filter", async () => {
    const [a, b] = [await t.signup("pemilik"), await t.signup("penyusup")]
    const ea = await t.terminal(a)
    await ea.push({ deals: [deal(), deal({ entry: "OUT", side: "sell", kind: "sell", profit: "5" })], snapshots: [ea.snapshot("1005")] })
    const [trade] = (await a.get(`/accounts/${ea.accountId}/trades`)).items
    const journal = await a.ok("PUT", `/trades/${trade.id}/journal`, { revision: 0, content: { lesson: "rahasia", reviewed: true } })
    const report = await a.post(`/accounts/${ea.accountId}/reports`, { from: new Date(0).toISOString(), to: new Date(86_400_000).toISOString(), format: "csv", timezone: "UTC", includeNotes: false })
    const strategy = await a.post("/strategies", { name: "S", rules: ["[entry] x"] })
    const acc = `/accounts/${ea.accountId}`
    const reads = [`${acc}/overview`, `${acc}/details`, `${acc}/sync`, `${acc}/orders`, `${acc}/deals`, `${acc}/positions`, `${acc}/trades`, `${acc}/journal`, `${acc}/analytics`, `${acc}/calendar`, `${acc}/day?${range(new Date(0), new Date(1))}`, `${acc}/risk`, `${acc}/risk/usage`, `${acc}/violations`, `${acc}/flows`, `/trades/${trade.id}`, `/trades/${trade.id}/extras`, `/trades/${trade.id}/journal`, `/jobs/${report.id}`]
    for (const p of reads) expect([p, (await b.call("GET", p)).status]).toEqual([p, 404])
    const writes: [string, string, unknown?][] = [
      ["PATCH", acc, { alias: "x" }], ["DELETE", `${acc}/connection`], ["POST", `${acc}/pairings`], ["POST", `${acc}/resync`, { from: new Date(0).toISOString(), to: new Date().toISOString() }], ["DELETE", `/trades/${trade.id}`],
      ["PUT", `/trades/${trade.id}/journal`, { revision: 1, content: { reviewed: false } }], ["POST", `/journals/${journal.id}/screenshots`, { uploadId: journal.id, phase: "before" }], ["DELETE", `/strategies/${strategy.id}`], ["POST", `/strategies/${strategy.id}/versions`, { rules: [] }],
    ]
    for (const [m, p, body] of writes) expect([m, p, (await b.call(m, p, body)).status]).toEqual([m, p, 404])

    const ws = b.live()
    const l = listen(ws)
    await l.open()
    ws.send(JSON.stringify({ type: "subscribe", accountId: ea.accountId, afterSeq: 0 }))
    expect((await l.until((e) => e.type === "error")).code).toBe("ACCESS_DENIED")
    expect(l.events).toHaveLength(1)
    ws.close()

    const bId = (await b.get("/me")).id
    const seen = await t.db.asOwner(bId, async (tx) => [await tx.trading_accounts.count(), await tx.deals.count(), await tx.trades.count(), await tx.trade_journals.count(), await tx.outbox_events.count(), await tx.jobs.count({ where: { id: report.id } })])
    expect(seen).toEqual([0, 0, 0, 0, 0, 0])
    // Tabel identitas tidak terbaca peran aplikasi sama sekali.
    await expect(t.db.asOwner(bId, (tx) => tx.auth_sessions.count())).rejects.toThrow()
  })

  it("basis data menolak perubahan data broker walau lewat pemiliknya", async () => {
    const a = await t.signup("kunci")
    const ea = await t.terminal(a, { login: "2002" })
    await ea.push({ deals: [deal()] })
    const id = (await a.get("/me")).id
    await expect(t.db.asOwner(id, (tx) => tx.deals.updateMany({ data: { profit: 999 } }))).rejects.toThrow()
    expect((await t.db.asOwner(id, (tx) => tx.trades.updateMany({ data: { net: 999 } }))).count).toBe(0)
  })

  it("waktu dari SQL dan Prisma sama walau zona server bukan UTC", async () => {
    const [r] = await t.db.asSystem((tx) => tx.$queryRaw<{ now: Date }[]>`select now()`)
    expect(Math.abs(+r.now - Date.now())).toBeLessThan(5000)
    const [u] = await t.db.asSystem((tx) => tx.$queryRaw<{ s: number }[]>`select abs(extract(epoch from now() - max(created_at)))::float s from users`)
    expect(u.s).toBeLessThan(120)
  })

  it("semua tabel publik memakai RLS dan peran runtime tidak dapat melewatinya", async () => {
    const r = await t.db.asSystem((tx) => tx.$queryRaw<{ n: bigint }[]>`select count(*) n from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity and relname <> '_prisma_migrations'`)
    expect(Number(r[0].n)).toBe(0)
    const roles = await t.db.asSystem((tx) => tx.$queryRaw<any[]>`select rolbypassrls, rolsuper from pg_roles where rolname like 'tradelogix_%'`)
    expect(roles).toHaveLength(2)
    expect(roles.some((x) => x.rolbypassrls || x.rolsuper)).toBe(false)
  })
})

describe("WSS", () => {
  it("menolak origin asing, sesi kosong, dan menutup kanal saat keluar", async () => {
    const a = await t.signup("kanal")
    await expect(listen(a.live("https://jahat.test")).open()).rejects.toThrow(/403/)
    await expect(listen(new t.Client().live()).open()).rejects.toThrow(/401/)
    const ws = a.live()
    await listen(ws).open()
    const closed = new Promise<number>((ok) => ws.once("close", ok))
    await a.post("/auth/logout")
    expect(await closed).toBe(1008)
  })
})
