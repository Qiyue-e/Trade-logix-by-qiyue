import type { IncomingMessage, Server } from "node:http"
import type { Duplex } from "node:stream"
import { asOwner, asSystem, cfg } from "@tradelogix/db"
import pg from "pg"
import { WebSocketServer, type WebSocket } from "ws"
import { authenticateSession } from "./lib/auth.ts"
import { randomUUID } from "node:crypto"

type Sub = { sent: number; busy: boolean; again: boolean }
type Client = { ws: WebSocket; sessionId: string; userId: string; subs: Map<string, Sub>; control: number[]; alive: boolean }
const PAGE = 500

/**
 * Gateway /v1/live. Peristiwa dibaca dari outbox yang sudah ter-commit; NOTIFY hanya pemicu,
 * sehingga pesan yang terlewat terkejar pada pembacaan berikutnya.
 */
export async function startLive(server: Server): Promise<() => Promise<void>> {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  const clients = new Set<Client>()
  let stopped = false

  const onUpgrade = async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (new URL(req.url ?? "/", "http://x").pathname !== "/v1/live") { socket.destroy(); return }
    const reject = (code: number) => { socket.write(`HTTP/1.1 ${code} Rejected\r\nConnection: close\r\n\r\n`); socket.destroy() }
    socket.on("error", () => socket.destroy())
    if (!cfg.origins.includes(req.headers.origin ?? "")) return reject(403)
    const s = await authenticateSession(req.headers.cookie).catch(() => null)
    if (!s || s.session.restricted) return reject(401)
    // Rahasia pengganti tidak dapat dikirim lewat upgrade; permintaan REST berikutnya akan memutarnya lagi.
    wss.handleUpgrade(req, socket, head, (ws) => {
      const c: Client = { ws, sessionId: s.session.id, userId: s.session.userId, subs: new Map(), control: [], alive: true }
      clients.add(c)
      ws.on("pong", () => { c.alive = true })
      ws.on("close", () => clients.delete(c))
      ws.on("error", () => ws.terminate())
      ws.on("message", (raw) => void onMessage(c, raw.toString()).catch(() => ws.close(1013)))
    })
  }
  server.on("upgrade", onUpgrade)

  const send = (c: Client, m: object) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m)) }
  const error = (c: Client, code: string) => send(c, { type: "error", code, requestId: randomUUID() })

  async function onMessage(c: Client, raw: string) {
    const now = Date.now()
    c.control = c.control.filter((t) => now - t < 60_000)
    if (c.control.push(now) > 30) return c.ws.close(1013)
    let m: any
    try { m = JSON.parse(raw) } catch { return error(c, "INVALID_FORMAT") }
    if (!m || typeof m.accountId !== "string" || !/^[0-9a-f-]{36}$/.test(m.accountId)) return error(c, "INVALID_FORMAT")
    if (m.type === "unsubscribe") { c.subs.delete(m.accountId); return }
    if (m.type !== "subscribe" || !Number.isSafeInteger(m.afterSeq) || m.afterSeq < 0) return error(c, "INVALID_FORMAT")
    const account = await asOwner(c.userId, (tx) => tx.trading_accounts.findFirst({ where: { id: m.accountId, owner_id: c.userId } }))
    if (!account) return error(c, "ACCESS_DENIED")
    if (!c.subs.has(account.id) && c.subs.size >= 10) return error(c, "TOO_MANY_SUBSCRIPTIONS")
    const through = Number(account.stream_seq)
    send(c, { type: "subscribed", accountId: account.id, throughSeq: through })
    if (m.afterSeq > through) return resync(c, account.id, through, "cursor_ahead")
    c.subs.set(account.id, { sent: m.afterSeq, busy: false, again: false })
    await relay(c, account.id)
  }

  function resync(c: Client, accountId: string, seq: number, reason: string) {
    c.subs.delete(accountId)
    send(c, { type: "resync.required", accountId, seq: Math.max(1, seq), eventId: randomUUID(), at: new Date().toISOString(), data: { reason } })
  }

  async function relay(c: Client, accountId: string) {
    const sub = c.subs.get(accountId)
    if (!sub) return
    if (sub.busy) { sub.again = true; return }
    sub.busy = true
    try {
      do {
        sub.again = false
        // Dibaca dengan konteks pemilik: bila hak berubah, RLS mengosongkan hasil.
        const { rows, head } = await asOwner(c.userId, async (tx) => ({
          head: await tx.trading_accounts.findFirst({ where: { id: accountId }, select: { stream_seq: true } }),
          rows: await tx.outbox_events.findMany({ where: { account_id: accountId, seq: { gt: sub.sent } }, orderBy: { seq: "asc" }, take: PAGE }),
        }))
        if (!head) { c.ws.close(1008); return }
        if (rows.length ? Number(rows[0].seq) !== sub.sent + 1 : Number(head.stream_seq) > sub.sent) { resync(c, accountId, Number(head.stream_seq), "cursor_expired"); return }
        for (const r of rows) { if (c.subs.get(accountId) !== sub) return; send(c, r.payload as object); sub.sent = Number(r.seq) }
        if (c.ws.bufferedAmount > 8 * 1024 * 1024) { c.ws.close(1013); return }
        if (rows.length === PAGE) sub.again = true
      } while (sub.again)
    } finally { sub.busy = false }
  }
  const broadcast = (accountId: string) => { for (const c of clients) if (c.subs.has(accountId)) void relay(c, accountId).catch(() => {}) }

  let listener: pg.Client | undefined
  const connect = async () => {
    const l = new pg.Client({ connectionString: cfg.systemUrl })
    l.on("error", () => { if (!stopped) setTimeout(() => void connect().catch(() => {}), 1000) })
    await l.connect()
    l.on("notification", (n) => {
      if (n.channel === "tl_events") broadcast(n.payload!)
      else for (const c of clients) if (c.sessionId === n.payload) c.ws.close(1008, "session")
    })
    await l.query("listen tl_events; listen tl_sessions")
    listener = l
    for (const c of clients) for (const id of c.subs.keys()) void relay(c, id).catch(() => {})
  }
  await connect()

  const ping = setInterval(() => { for (const c of clients) { c.alive = false; c.ws.ping(); setTimeout(() => { if (!c.alive) c.ws.terminate() }, 10_000).unref() } }, 20_000)
  // Sesi yang habis masa berlaku atau pengguna yang dinonaktifkan tidak mengirim NOTIFY.
  const expiry = setInterval(async () => {
    const ids = [...new Set([...clients].map((c) => c.sessionId))]
    if (!ids.length) return
    const live = new Set((await asSystem((tx) => tx.auth_sessions.findMany({ where: { id: { in: ids }, revoked_at: null, expires_at: { gt: new Date() }, user: { status: "active" } }, select: { id: true } })).catch(() => ids.map((id) => ({ id })))).map((x) => x.id))
    for (const c of clients) if (!live.has(c.sessionId)) c.ws.close(1008, "session")
  }, 60_000)

  return async () => {
    stopped = true
    clearInterval(ping); clearInterval(expiry)
    server.off("upgrade", onUpgrade)
    for (const c of clients) c.ws.terminate()
    wss.close()
    await listener?.end()
  }
}
