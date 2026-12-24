import { randomBytes } from "node:crypto"
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { asSystem, cfg, decrypt, hashToken, notify, type Tx } from "@tradelogix/db"
import pg from "pg"
import { logTail, type Runner, type Running } from "./mt5.ts"

/** Satu simbol dibutuhkan hanya untuk membuka chart. Akhiran berbeda per jenis akun Exness, jadi dicoba bergantian. */
const SYMBOLS = ["EURUSD", "EURUSDm", "EURUSDc", "EURUSDz", "EURUSDr", "XAUUSD", "XAUUSDm", "XAUUSDc", "BTCUSD", "BTCUSDm", "BTCUSDc"]
const PATHS = /^\/connector\/(claim|token|rotate|heartbeat|batches)$/
/** Kesalahan yang harus diperbaiki pemilik. Selain ini, terminal dicoba lagi sendiri. */
const FATAL = ["LOGIN_REJECTED", "MASTER_PASSWORD", "SERVER_UNKNOWN", "NO_CHART", "ACCOUNT_MISMATCH", "ACCOUNT_ALREADY_CONNECTED", "ALREADY_EXISTS", "QUOTA_EXCEEDED", "SECRET_UNREADABLE"] as const
type Fatal = (typeof FATAL)[number]
type Row = NonNullable<Awaited<ReturnType<Tx["terminal_logins"]["findUnique"]>>>
export type Timing = { login: number; chart: number; retry: number; poll: number }
const TIMING: Timing = { login: 60_000, chart: 25_000, retry: 5_000, poll: 100 }

const log = (event: string, data: object = {}) => console.log(JSON.stringify({ level: "info", event, ...data }))

class Session {
  private stopped = false
  private repair = false
  private failures = 0
  private symbols: string[]
  private running?: Running
  private wake?: () => void
  private saved = ""
  constructor(readonly row: Row, private readonly dir: string, private readonly runner: Runner, private readonly api: string, private readonly timing: Timing) {
    this.symbols = [...new Set([...(row.symbol ? [row.symbol] : []), ...SYMBOLS])]
  }

  async run() {
    while (!this.stopped) {
      let result: Fatal | "retry" | "symbol" | "pair"
      try { result = await this.once() } catch (e) { log("terminal_error", { id: this.row.id, error: (e as Error).name }); result = "retry" }
      if (this.stopped) return
      if (result === "symbol") { this.symbols.shift(); if (!this.symbols.length) result = "NO_CHART" }
      if ((FATAL as readonly string[]).includes(result)) return this.fail(result as Fatal)
      if (result === "pair") this.repair = true
      const wait = result === "retry" ? Math.min(300_000, this.timing.retry * 2 ** Math.min(this.failures++, 6)) : 200
      await new Promise<void>((ok) => { this.wake = ok; setTimeout(ok, wait) })
    }
  }

  private async once(): Promise<Fatal | "retry" | "symbol" | "pair"> {
    let secret: { login: string; password: string }
    try { secret = JSON.parse(decrypt(this.row.secret_enc!)) } catch { return "SECRET_UNREADABLE" }
    const bridge = join(this.dir, "MQL5", "Files", "TradeLogix", "bridge")
    rmSync(bridge, { recursive: true, force: true })
    mkdirSync(bridge, { recursive: true })
    const code = await this.pairingCode()
    const read = logTail(this.dir)
    await this.save("starting")
    const running = (this.running = this.runner.start({ dir: this.dir, server: this.row.server, symbol: this.symbols[0], code, ...secret }))
    let gone = false
    void running.exited.then(() => { gone = true })
    const started = Date.now()
    let [authorized, heard, connected] = [0, false, this.row.connected_at !== null]
    let result: Fatal | "retry" | "symbol" | "pair" | undefined
    try {
      while (!result) {
        if (this.stopped) return "retry"
        const lines = read()
        // Pesan jurnal terminal selalu berbahasa Inggris.
        const refused = /authorization on .+ failed(?: \((.+?)\))?/i.exec(lines)
        if (refused) result = /connection|timeout|common error|busy|network/i.test(refused[1] ?? "") ? "retry" : "LOGIN_REJECTED"
        else if (/trading has been enabled/i.test(lines)) result = "MASTER_PASSWORD"
        if (!authorized && /authorized on /i.test(lines)) { authorized = Date.now(); await this.save("connecting") }
        if (result) break
        for (const f of readdirSync(bridge).filter((x) => /^req-[\d-]+\.txt$/.test(x)).sort()) {
          heard = true
          const r = await this.forward(bridge, f)
          if (r.trade) { result = "MASTER_PASSWORD"; break }
          if (r.path === "/connector/claim" && r.status >= 400 && r.status < 500 && r.status !== 429) result = (FATAL as readonly string[]).includes(r.code) ? (r.code as Fatal) : "pair"
          else if (r.status === 401 || r.code === "STALE_GENERATION" || (r.path === "/connector/token" && r.status === 404)) result = "pair"
          else if (r.path === "/connector/token" && r.status === 200) { connected = true; this.failures = 0; this.repair = false; await this.connected(r.offset) }
          else if (r.path === "/connector/heartbeat" && r.status === 200) { this.failures = 0; if (!connected) { connected = true; await this.connected(r.offset) } else await this.save(r.state === "online" ? "online" : "syncing") }
          if (result) break
        }
        if (result) break
        if (gone) result = "retry"
        else if (!authorized && !heard && Date.now() - started > this.timing.login) result = connected ? "retry" : "SERVER_UNKNOWN"
        else if (authorized && !heard && Date.now() - authorized > this.timing.chart) result = "symbol"
        else await new Promise((ok) => setTimeout(ok, this.timing.poll))
      }
      return result
    } finally {
      if (!gone) { running.stop(); await Promise.race([running.exited, new Promise((ok) => setTimeout(ok, 5000))]) }
    }
  }

  /** Teruskan satu permintaan EA ke API yang sama dengan jalur EA biasa. */
  private async forward(bridge: string, file: string) {
    const raw = readFileSync(join(bridge, file), "utf8")
    rmSync(join(bridge, file), { force: true })
    const [path, key, token, meta] = raw.split("\n", 4)
    const body = raw.slice([path, key, token, meta].reduce((n, x) => n + x.length + 1, 0))
    const out = { path, trade: /(?:^|;)trade=1(?:;|$)/.test(meta ?? ""), offset: Number(/offset=(-?\d+)/.exec(meta ?? "")?.[1] ?? NaN), status: 0, code: "", state: "" }
    // Kata sandi utama membuka izin trading. Tidak ada data yang diteruskan pada keadaan itu.
    if (out.trade || !PATHS.test(path)) return out
    let [text, retry] = ["", "0"]
    try {
      const res = await fetch(`${this.api}/v1${path}`, { method: "POST", body, signal: AbortSignal.timeout(7000), headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(key ? { "idempotency-key": key } : {}) } })
      out.status = res.status
      retry = res.headers.get("retry-after") ?? "0"
      text = await res.text()
      const json = JSON.parse(text || "{}")
      out.code = json.code ?? ""
      out.state = json.state ?? ""
    } catch { /* EA menyimpan data dan mencoba lagi. */ }
    const res = join(bridge, file.replace("req-", "res-"))
    writeFileSync(`${res}.tmp`, `${out.status}\n${retry}\n${text}`)
    renameSync(`${res}.tmp`, res)
    return out
  }

  /** Kode baru hanya dibuat bila terminal belum punya izin yang berlaku. */
  private pairingCode(): Promise<string> {
    return asSystem(async (tx) => {
      const live = await tx.mt5_connections.findFirst({ where: { revoked_at: null, token_hash: { not: null }, expires_at: { gt: new Date() }, rel_broker_id: { account_id: this.row.account_id } } })
      if (live && this.row.connected_at && !this.repair) return ""
      const code = randomBytes(12).toString("hex").toUpperCase()
      await tx.pairing_codes.updateMany({ where: { account_id: this.row.account_id, consumed_at: null, expires_at: { gt: new Date() } }, data: { expires_at: new Date() } })
      const p = await tx.pairing_codes.create({ data: { account_id: this.row.account_id, code_hash: hashToken(code), expires_at: new Date(Date.now() + cfg.pairingTtl * 1000), attempts: 0 } })
      await tx.terminal_logins.updateMany({ where: this.mine, data: { pairing_id: p.id } })
      return code
    })
  }

  private get mine() { return { id: this.row.id, version: this.row.version } }
  private async save(state: string) {
    if (state === this.saved) return
    this.saved = state
    await asSystem((tx) => tx.terminal_logins.updateMany({ where: this.mine, data: { state, error: null } }))
  }
  private async connected(offset: number) {
    this.row.connected_at = new Date()
    this.saved = "syncing"
    await asSystem(async (tx) => {
      await tx.terminal_logins.updateMany({ where: this.mine, data: { state: "syncing", error: null, connected_at: this.row.connected_at, symbol: this.symbols[0] } })
      // Server Exness memakai UTC+0 sepanjang tahun. Aturan hanya diisi bila jam terminal membuktikannya dan pemilik belum memilih.
      if (/^exness/i.test(this.row.server) && offset === 0) await tx.$executeRaw`update trading_accounts set offset_rules = '{"type":"fixed","offset":0}'::jsonb where id = ${this.row.account_id}::uuid and offset_rules is null`
    })
    log("terminal_connected", { id: this.row.id })
  }
  private async fail(error: Fatal) {
    log("terminal_failed", { id: this.row.id, error })
    await asSystem(async (tx) => {
      // Kata sandi yang ditolak atau yang bisa dipakai trading tidak disimpan.
      const drop = error === "MASTER_PASSWORD" || error === "LOGIN_REJECTED"
      const { count } = await tx.terminal_logins.updateMany({ where: this.mine, data: { state: "failed", error, ...(drop ? { secret_enc: null } : {}) } })
      if (!count || !this.row.connected_at) return
      const a = await tx.trading_accounts.findUniqueOrThrow({ where: { id: this.row.account_id } })
      await notify(tx, { ownerId: a.owner_id, accountId: a.id, kind: "connection_lost", dedup: `terminal:${this.row.id}:${this.row.version}:${error}`, urgency: "warning", href: `/connect?account=${a.id}`, message: { id: `Login broker ${a.alias} perlu diisi ulang.`, en: `${a.alias} needs its broker login again.` } })
    })
  }

  stop() { this.stopped = true; this.running?.stop(); this.wake?.() }
  get exited() { return this.running?.exited ?? Promise.resolve() }
}

export async function startAgent(o: { runner: Runner; api: string; base: string; timing?: Partial<Timing> }) {
  const base = resolve(o.base)
  const lock = new pg.Client({ connectionString: cfg.systemUrl })
  await lock.connect()
  // Dua penghubung akan saling merebut terminal, jadi hanya satu yang boleh jalan per basis data.
  if (!(await lock.query("select pg_try_advisory_lock(727001) ok")).rows[0].ok) { await lock.end(); throw new Error("Penghubung MT5 lain sudah berjalan") }
  mkdirSync(base, { recursive: true })
  o.runner.sweep(base)
  const sessions = new Map<string, Session>()
  const folder = (accountId: string) => join(base, accountId)
  let [closed, busy, again] = [false, false, false]

  const end = async (id: string) => { const s = sessions.get(id)!; sessions.delete(id); s.stop(); await Promise.race([s.exited, new Promise((ok) => setTimeout(ok, 5000))]) }
  const reconcile = async () => {
    if (busy) { again = true; return }
    busy = true
    try {
      do {
        again = false
        const rows = await asSystem((tx) => tx.terminal_logins.findMany())
        const byId = new Map(rows.map((r) => [r.account_id, r]))
        for (const [id, s] of sessions) if (byId.get(id)?.version !== s.row.version) await end(id)
        for (const r of rows) {
          if (closed || sessions.has(r.account_id) || r.state === "failed") continue
          const s = new Session(r, folder(r.account_id), o.runner, o.api, { ...TIMING, ...o.timing })
          sessions.set(r.account_id, s)
          void s.run()
        }
        // Login yang dihapus ikut menghapus salinan terminalnya.
        for (const d of readdirSync(base)) if (/^[0-9a-f-]{36}$/.test(d) && !byId.has(d)) try { rmSync(join(base, d), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { /* dicoba lagi pada putaran berikut */ }
      } while (again && !closed)
    } catch (e) { log("terminal_reconcile_failed", { error: (e as Error).name }) } finally { busy = false }
  }
  const beat = async () => {
    const servers = o.runner.servers()
    await asSystem((tx) => tx.terminal_hosts.upsert({ where: { id: "local" }, create: { id: "local", servers, seen_at: new Date() }, update: { servers, seen_at: new Date() } })).catch(() => {})
  }
  lock.on("notification", () => void reconcile())
  // Kunci hilang bersama koneksinya. Proses dihentikan agar penghubung lain tidak berjalan bersamaan.
  lock.on("error", () => { if (!closed) { log("terminal_lock_lost"); for (const s of sessions.values()) s.stop(); process.exitCode = 1; setTimeout(() => process.exit(1), 500) } })
  await lock.query("listen tl_terminal")
  await beat()
  await reconcile()
  const timers = [setInterval(() => void beat(), 5000), setInterval(() => void reconcile(), 5000)]
  return async () => {
    closed = true
    timers.forEach(clearInterval)
    while (busy) await new Promise((ok) => setTimeout(ok, 20))
    await Promise.all([...sessions.keys()].map(end))
    await asSystem((tx) => tx.terminal_hosts.deleteMany({ where: { id: "local" } })).catch(() => {})
    await lock.end()
  }
}
