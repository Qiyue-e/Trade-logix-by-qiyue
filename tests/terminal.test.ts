import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, expect, test } from "vitest"
import { sha256 } from "../packages/db/src/index.ts"
import type { Launch, Runner } from "../apps/terminal/src/mt5.ts"
import { boot, deal, type Env } from "./helper.ts"

let env: Env
let api = ""
const launches: Launch[] = []
/** Perilaku broker tiruan per nomor akun. */
const broker: Record<string, { password: string; master?: string; symbols?: string[]; server?: string }> = {
  "5001": { password: "Investor1!", master: "Utama99!" }, "5002": { password: "Investor2!", symbols: ["EURUSDc"] }, "5003": { password: "Investor3!", server: "Exness-MT5Real36" }, "5004": { password: "Investor4!" },
}

/** Terminal tiruan: menulis jurnal UTF-16 dan berbicara lewat berkas seperti EA. */
const runner: Runner = {
  servers: () => ["Exness-MT5Real36", "Exness-MT5Trial6"],
  sweep: () => {},
  start(l) {
    launches.push(l)
    let stopped = false
    let done = () => {}
    const exited = new Promise<void>((ok) => { done = ok })
    const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
    const say = (m: string) => { mkdirSync(join(l.dir, "logs"), { recursive: true }); writeFileSync(join(l.dir, "logs", "20260101.log"), Buffer.from(`AA\t0\t00:00:00.000\tNetwork\t'${l.login}': ${m}\r\n`, "utf16le"), { flag: "a" }) }
    void (async () => {
      const b = broker[l.login]
      if (!l.server.startsWith("Exness-MT5")) return
      if (!b || ![b.password, b.master].includes(l.password)) { say(`authorization on ${l.server} failed (Invalid account)`); return }
      say(`authorized on ${l.server} through Access Point #1`)
      const trade = l.password === b.master
      if (b.symbols && !b.symbols.includes(l.symbol)) return
      const dir = join(l.dir, "MQL5", "Files", "TradeLogix", "bridge")
      const store = join(l.dir, "token.json")
      let n = 0
      const post = async (path: string, body: object, token = "", key = `k-${Math.random()}`) => {
        const id = `${Date.now()}-${++n}`
        writeFileSync(join(dir, `req-${id}.tmp`), `${path}\n${key}\n${token}\ntrade=${trade ? 1 : 0};offset=0\n${JSON.stringify(body)}`)
        renameSync(join(dir, `req-${id}.tmp`), join(dir, `req-${id}.txt`))
        while (!stopped && !existsSync(join(dir, `res-${id}.txt`))) await wait(5)
        if (stopped) throw new Error("berhenti")
        const [status, , ...rest] = readFileSync(join(dir, `res-${id}.txt`), "utf8").split("\n")
        return { status: Number(status), body: JSON.parse(rest.join("\n")) }
      }
      const server = b.server ?? l.server
      const loginHash = sha256(`${server}|${l.login}`)
      try {
        if (l.code) {
          const c = await post("/connector/claim", { code: l.code, device: "d-1", server, loginMask: `***${l.login.slice(-3)}`, loginHash, mode: "hedging", currency: "USD", eaVersion: "1.1.0", build: "6410" })
          if (c.status !== 200) return
          writeFileSync(store, JSON.stringify((await post("/connector/token", { claimToken: c.body.claimToken, device: "d-1" })).body))
        }
        const t = JSON.parse(readFileSync(store, "utf8"))
        await post("/connector/heartbeat", { generation: t.generation, connected: true, observedAt: new Date().toISOString(), loginHash }, t.accessToken)
        if (l.code) await post("/connector/batches", { generation: t.generation, seq: 1, observedAt: new Date().toISOString(), stream: "live", deals: [deal({ offsetMin: 0 })], snapshots: [{ observedAt: new Date().toISOString(), currency: "USD", balance: "100", equity: "100", floating: "0", credit: "0" }] }, t.accessToken)
      } catch { /* dihentikan */ }
    })()
    return { stop: () => { stopped = true; done() }, exited }
  },
}

let stopAgent: () => Promise<void>
const base = mkdtempSync(join(tmpdir(), "tl-term-"))
const agent = async () => (await import("../apps/terminal/src/agent.ts")).startAgent({ runner, api, base, timing: { login: 500, chart: 250, retry: 100, poll: 10 } })
beforeAll(async () => {
  env = await boot("tl_terminal", { MT5_MAX_ACTIVE_ACCOUNTS: "2" })
  api = env.origin
})
afterAll(async () => { await stopAgent?.(); await env.close() })

type C = Awaited<ReturnType<Env["signup"]>>
const until = async (c: C, id: string, want: string) => {
  let last: any
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 25))) { last = await c.get(`/accounts/${id}/terminal`); if (last.state === want || (want === "connected" && ["syncing", "online"].includes(last.state))) return last }
  throw new Error(`keadaan tidak menjadi ${want}: ${JSON.stringify(last)}`)
}
const form = (login: string, password: string, o: object = {}) => ({ alias: `Exness ${login}`, server: "Exness-MT5Real36", login, password, historyDays: 90, ...o })
const stored = (id: string) => env.db.asSystem((tx) => tx.terminal_logins.findUnique({ where: { account_id: id } }))

test("login investor menyambung sendiri, tersimpan terenkripsi, dan tidak pernah dikembalikan", async () => {
  const c = await env.signup("term-a")
  expect(await c.get("/terminal-logins/options")).toEqual({ available: false, servers: [] })
  expect((await c.call("POST", "/terminal-logins", form("5001", "Investor1!"))).body.code).toBe("TERMINAL_HOST_OFFLINE")
  stopAgent = await agent()
  expect(await c.get("/terminal-logins/options")).toEqual({ available: true, servers: ["Exness-MT5Real36", "Exness-MT5Trial6"] })

  const { accountId } = await c.post("/terminal-logins", form("5001", "Investor1!"))
  await until(c, accountId, "connected")
  let d: any
  for (const end = Date.now() + 5000; !d?.snapshot && Date.now() < end; await new Promise((ok) => setTimeout(ok, 25))) { await env.settle(); d = await c.get(`/accounts/${accountId}/details`) }
  expect(d).toMatchObject({ loginMask: "***001", currency: "USD", offsetRule: { type: "fixed", offset: 0 }, snapshot: { balance: "100" } })
  expect((await c.get(`/accounts/${accountId}/trades`)).items).toHaveLength(1)

  const row = JSON.stringify(await stored(accountId))
  expect(row).not.toContain("Investor1!")
  expect(row).not.toContain("5001")
  expect(JSON.stringify([await c.get(`/accounts/${accountId}/terminal`), await c.get("/accounts"), d])).not.toMatch(/Investor1!|"5001"/)
  await expect(env.db.asOwner((await env.db.asSystem((tx) => tx.trading_accounts.findUniqueOrThrow({ where: { id: accountId } }))).owner_id, (tx) => tx.terminal_logins.findMany())).rejects.toThrow()

  // Pengguna lain tidak dapat melihat atau mengganti login ini.
  const other = await env.signup("term-b")
  expect((await other.call("GET", `/accounts/${accountId}/terminal`)).status).toBe(404)
  expect((await other.call("POST", "/terminal-logins", form("5001", "Investor1!", { accountId }))).status).toBe(404)

  // Setelah penghubung menyala ulang, izin lama dipakai tanpa kode baru.
  await stopAgent()
  launches.length = 0
  stopAgent = await agent()
  await until(c, accountId, "connected")
  expect(launches.map((l) => l.code)).toEqual([""])

  // Memutuskan akun menghapus kata sandi dan salinan terminal.
  await c.ok("DELETE", `/accounts/${accountId}/connection`)
  expect(await stored(accountId)).toBeNull()
  for (const end = Date.now() + 5000; readdirSync(base).includes(accountId) && Date.now() < end;) await new Promise((ok) => setTimeout(ok, 25))
  expect(readdirSync(base)).not.toContain(accountId)
})

test("kata sandi utama ditolak sebelum data dikirim dan tidak disimpan", async () => {
  const c = await env.signup("term-c")
  const { accountId } = await c.post("/terminal-logins", form("5001", "Utama99!"))
  expect(await until(c, accountId, "failed")).toMatchObject({ error: "MASTER_PASSWORD" })
  expect((await stored(accountId))!.secret_enc).toBeNull()
  expect((await c.get(`/accounts/${accountId}/details`)).snapshot).toBeNull()
  // Login yang benar pada akun yang sama langsung melanjutkan.
  await c.post("/terminal-logins", form("5001", "Investor1!", { accountId }))
  await until(c, accountId, "connected")
})

test("kata sandi salah, server tidak dikenal, dan akun berbeda berhenti dengan alasan jelas", async () => {
  const c = await env.signup("term-d")
  launches.length = 0
  const a = await c.post("/terminal-logins", form("5001", "salah"))
  expect(await until(c, a.accountId, "failed")).toMatchObject({ error: "LOGIN_REJECTED" })
  expect(launches).toHaveLength(1) // tidak mengulang login yang ditolak
  const b = await c.post("/terminal-logins", form("5001", "Investor1!", { server: "Lain-Server" }))
  expect(await until(c, b.accountId, "failed")).toMatchObject({ error: "SERVER_UNKNOWN" })
  const m = await c.post("/terminal-logins", form("5003", "Investor3!", { server: "Exness-MT5Trial6" }))
  expect(await until(c, m.accountId, "failed")).toMatchObject({ error: "ACCOUNT_MISMATCH" })
  expect((await c.call("POST", "/terminal-logins", form("abc", "Investor1!"))).status).toBe(400)
  expect((await c.call("POST", "/terminal-logins", form("5001", "a\nb=c"))).status).toBe(400)
  expect((await c.call("POST", "/terminal-logins", form("5001", "Investor1!", { server: "A\nLogin=1" }))).status).toBe(400)
})

test("akhiran simbol dicoba bergantian dan akun ganda ditolak", async () => {
  const c = await env.signup("term-e")
  launches.length = 0
  const a = await c.post("/terminal-logins", form("5002", "Investor2!"))
  await until(c, a.accountId, "connected")
  expect(launches.map((l) => l.symbol)).toEqual(["EURUSD", "EURUSDm", "EURUSDc"])
  expect((await stored(a.accountId))!.symbol).toBe("EURUSDc")
  const twin = await c.post("/terminal-logins", form("5002", "Investor2!"))
  expect(await until(c, twin.accountId, "failed")).toMatchObject({ error: "ACCOUNT_ALREADY_CONNECTED" })
})
