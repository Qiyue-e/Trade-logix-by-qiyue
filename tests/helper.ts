import { randomUUID } from "node:crypto"
import { mkdtemp, readdir, readFile } from "node:fs/promises"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import pg from "pg"
import { inject } from "vitest"
import WebSocket from "ws"
import { operations, validateEvent, explain } from "../packages/contracts/src/index.ts"

const ORIGIN = "http://localhost:3000"
export const PASSWORD = "sandi-uji-panjang-1"
const matchers = Object.values(operations).map((op) => ({ op, re: new RegExp(`^${op.path.replace(/:\w+/g, "[^/]+")}$`) }))
/** Operasi yang responsnya sudah dicocokkan dengan skema OpenAPI selama berkas uji berjalan. */
export const exercised = new Set<string>()

export async function boot(name: string, env: Record<string, string> = {}) {
  const base = inject("pg")
  const admin = new pg.Client({ connectionString: `${base}/postgres` })
  await admin.connect()
  await admin.query(`drop database if exists ${name} with (force)`)
  await admin.query(`create database ${name} template tl_template`)
  const dir = await mkdtemp(join(tmpdir(), "tl-"))
  const host = new URL(base).host
  Object.assign(process.env, {
    APP_ENV: "test", PUBLIC_APP_ORIGIN: ORIGIN, DATABASE_URL: `postgresql://tradelogix_app:app@${host}/${name}`, DATABASE_SYSTEM_URL: `postgresql://tradelogix_system:sys@${host}/${name}`,
    SESSION_SECRET: "s".repeat(40), TOKEN_HASH_KEY: "t".repeat(40), MAIL_DIR: `${dir}/mail`, PRIVATE_STORAGE_DIR: `${dir}/files`, RATE_LIMIT_SCALE: "1000", HOST: "127.0.0.1", MT5_MAX_ACTIVE_ACCOUNTS: "1", ...env,
  })
  const db = await import("../packages/db/src/index.ts")
  const worker = await import("../apps/worker/src/worker.ts")
  const { createApp } = await import("../apps/api/src/app.ts")
  const app = await createApp(0)
  const port = (app.server.address() as AddressInfo).port

  const settle = async () => { await worker.drainIngest(); await worker.drainJobs() }
  const mail = async (to: string) => {
    const files = (await readdir(`${dir}/mail`)).sort()
    const all = await Promise.all(files.map(async (f) => JSON.parse(await readFile(`${dir}/mail/${f}`, "utf8"))))
    return all.filter((m) => m.to === to)
  }

  class Client {
    cookies = new Map<string, string>()
    email = ""
    async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: any; headers: Headers; raw: Buffer }> {
      const mutates = method !== "GET"
      const binary = Buffer.isBuffer(body)
      const res = await fetch(`http://127.0.0.1:${port}/v1${path}`, {
        method, body: body === undefined ? undefined : binary ? new Uint8Array(body) : JSON.stringify(body),
        headers: {
          origin: ORIGIN, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(body !== undefined && !binary ? { "content-type": "application/json" } : {}),
          ...(mutates ? { "x-csrf-token": this.cookies.get("tl_csrf") ?? "", "idempotency-key": randomUUID() } : {}), ...headers,
        },
      })
      for (const c of res.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!; v ? this.cookies.set(k, v) : this.cookies.delete(k) }
      const raw = Buffer.from(await res.arrayBuffer())
      const json = res.headers.get("content-type")?.includes("json") ? JSON.parse(raw.toString()) : null
      const op = matchers.find((m) => m.op.method === method.toLowerCase() && m.re.test(path.split("?")[0]))?.op
      if (op && res.status < 300) {
        if (res.status !== op.status) throw new Error(`${op.id}: status ${res.status}, kontrak ${op.status}`)
        if (!op.response(json)) throw new Error(`${op.id}: respons melanggar kontrak: ${explain(op.response)} ${JSON.stringify(json).slice(0, 400)}`)
        exercised.add(op.id)
      }
      return { status: res.status, body: json, headers: res.headers, raw }
    }
    async ok(method: string, path: string, body?: unknown, headers?: Record<string, string>) {
      const r = await this.call(method, path, body, headers)
      if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`)
      return r.body
    }
    get = (p: string) => this.ok("GET", p)
    post = (p: string, b?: unknown, h?: Record<string, string>) => this.ok("POST", p, b, h)
    login = (password = PASSWORD) => this.ok("POST", "/auth/login", { email: this.email, password })
    live(origin = ORIGIN) { return new WebSocket(`ws://127.0.0.1:${port}/v1/live`, { headers: { origin, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } }) }
  }

  const signup = async (label: string) => {
    const c = new Client()
    c.email = `${label}@contoh.test`
    const { policyVersion } = await c.get("/meta")
    await c.post("/auth/register", { email: c.email, password: PASSWORD, acceptedPolicy: policyVersion })
    await c.post("/auth/verify", { token: /token=(\S+)/.exec((await mail(c.email)).at(-1).text)![1] })
    await c.login()
    return c
  }

  /** Terminal tiruan yang berbicara lewat protokol konektor yang sama dengan EA. */
  const terminal = async (c: InstanceType<typeof Client>, o: { login?: string; mode?: string; currency?: string; accountId?: string } = {}) => {
    const { login = "1001", mode = "hedging", currency = "USD" } = o
    const accountId = o.accountId ?? (await c.post("/accounts", { alias: `Demo ${login}`, source: "mt5", currency })).id
    const { code, pairingId } = await c.post(`/accounts/${accountId}/pairings`)
    const ea = new Client()
    const { claimToken } = await ea.post("/connector/claim", { code, device: "dev-1", server: "Contoh-Demo", loginMask: `••${login.slice(-2)}`, loginHash: `hash-${login}`.padEnd(64, "0"), mode, currency, eaVersion: "1.0.0", build: "5000" })
    await c.post(`/pairings/${pairingId}/approve`, { confirmed: true })
    const t = await ea.post("/connector/token", { claimToken, device: "dev-1" })
    let seq = 0
    const auth = { authorization: `Bearer ${t.accessToken}` }
    const send = async (b: object, headers: Record<string, string> = {}) => {
      const body = { generation: t.generation, seq: ++seq, observedAt: new Date().toISOString(), stream: "live", ...b }
      return ea.call("POST", "/connector/batches", body, { ...auth, ...headers })
    }
    const snapshot = (balance: string, floating = "0", at = new Date()) => ({ observedAt: at.toISOString(), currency, balance, equity: String(Number(balance) + Number(floating)), floating, credit: "0" })
    return {
      accountId, ea, auth, code, claimToken, generation: t.generation as number, snapshot, send,
      async push(b: object) { const r = await send(b); if (r.status !== 202) throw new Error(`batch ${r.status} ${JSON.stringify(r.body)}`); await settle(); return r.body },
      heartbeat: (connected = true) => ea.call("POST", "/connector/heartbeat", { generation: t.generation, connected, observedAt: new Date().toISOString(), loginHash: `hash-${login}`.padEnd(64, "0") }, auth),
      history: (b: object, days = 90) => ({ stream: "history", rangeFrom: new Date(Date.now() - days * 86_400_000).toISOString(), rangeTo: new Date().toISOString(), ...b }),
    }
  }

  return {
    origin: `http://127.0.0.1:${port}`, db, worker, Client, signup, terminal, settle, mail, admin,
    close: async () => { await app.close(); await db.closeDb(); await admin.end() },
  }
}
export type Env = Awaited<ReturnType<typeof boot>>

let ticket = 1000
export const deal = (p: Record<string, unknown> & { at?: Date } = {}) => {
  const { at = new Date(Date.now() - 60_000), ...rest } = p
  return { ticket: String(++ticket), kind: "buy", entry: "IN", side: "buy", symbol: "EURUSD", positionRef: "77", volume: "1.00", price: "1.10000", profit: "0", commission: "0", swap: "0", fee: "0", brokerTimeMs: String(+at + 7_200_000), offsetMin: 120, revision: 1, ...rest }
}
export const balance = (amount: string, comment: string, at: Date) => ({ ticket: String(++ticket), kind: "balance", profit: amount, commission: "0", swap: "0", fee: "0", comment, brokerTimeMs: String(+at + 7_200_000), offsetMin: 120, revision: 1 })

/** Kumpulkan peristiwa WSS dan validasi masing-masing terhadap events.schema.json. */
export function listen(ws: WebSocket) {
  const events: any[] = []
  ws.on("message", (m) => {
    const e = JSON.parse(m.toString())
    if (!["subscribed", "error"].includes(e.type) && !validateEvent(e)) throw new Error(`peristiwa ${e.type} melanggar skema: ${explain(validateEvent)}`)
    events.push(e)
  })
  return {
    events, open: () => new Promise<void>((ok, no) => { ws.once("open", () => ok()); ws.once("error", no) }),
    async until(test: (e: any) => boolean, ms = 5000) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) { const hit = events.find(test); if (hit) return hit }
      throw new Error(`peristiwa tidak tiba. Diterima: ${events.map((e) => e.type).join(", ")}`)
    },
  }
}
export const range = (from: Date, to = new Date(Date.now() + 60_000)) => `from=${from.toISOString()}&to=${to.toISOString()}`
