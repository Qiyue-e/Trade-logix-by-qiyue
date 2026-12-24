import { D, localDay, periodStart, dayRange, FORMULA_VERSION, str } from "@tradelogix/domain"
import { asSystem, bookRows, cfg, closedTrades, emit, hashToken, notify, sendMail, sign, storage } from "@tradelogix/db"

const DAY = 86_400_000

/** Tandai koneksi yang berhenti mengirim. Kunci dedup membuat pemeriksaan berulang menghasilkan satu pesan. */
export async function detectOffline(now = new Date()) {
  const rows = await asSystem((tx) => tx.broker_connections.findMany({
    where: { status: { in: ["online", "importing"] }, inv_mt5_connections_broker_id: { revoked_at: null }, last_seen: { lt: new Date(+now - 60_000) } }, include: { rel_account_id: true },
  }))
  for (const c of rows) await asSystem(async (tx) => {
    const { count } = await tx.broker_connections.updateMany({ where: { id: c.id, last_seen: c.last_seen, status: c.status }, data: { status: "offline" } })
    if (!count) return
    await emit(tx, c.account_id, "connection.changed", { status: "offline", lastSeen: c.last_seen!.toISOString() })
    await notify(tx, { ownerId: c.rel_account_id.owner_id, accountId: c.account_id, kind: "connection_lost", dedup: `offline:${c.account_id}:${+c.last_seen!}`, urgency: "warning", href: "/accounts",
      message: { id: `Koneksi ${c.rel_account_id.alias} terputus. Nilai terakhir dibekukan.`, en: `${c.rel_account_id.alias} went offline. Last values are frozen.` } })
  })
  return rows.length
}

const inQuiet = (q: any, zone: string, now: Date) => {
  if (!q?.start || !q?.end) return false
  const hm = now.toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" })
  return q.start <= q.end ? hm >= q.start && hm < q.end : hm >= q.start || hm < q.end
}

/** Teruskan pesan ke email atau Telegram hanya setelah persetujuan. Pesan tidak memuat nominal. */
export async function deliverExternal(now = new Date()) {
  const users = await asSystem((tx) => tx.user_profiles.findMany({ include: { rel_owner_id: true }, where: { rel_owner_id: { status: "active" }, OR: [{ preferences: { path: ["channels", "email"], equals: true } }, { preferences: { path: ["channels", "telegram"], equals: true } }] } }))
  for (const u of users) {
    const prefs = u.preferences as any
    if (inQuiet(prefs.channels.quietHours, u.timezone, now)) continue
    for (const channel of ["email", "telegram"] as const) {
      if (!prefs.channels[channel]) continue
      const since = new Date(Math.max(Date.parse(prefs.channels.since ?? now.toISOString()), +now - DAY))
      const pending = await asSystem((tx) => tx.$queryRaw<{ dedup_key: string; kind: string; data: any }[]>`
        select n.dedup_key, n.kind, n.data from notifications n where n.owner_id = ${u.owner_id}::uuid and n.channel = 'app' and n.created_at >= ${since}
          and not exists (select 1 from notifications x where x.owner_id = n.owner_id and x.dedup_key = n.dedup_key and x.channel = ${channel}) order by n.created_at limit 20`)
      if (!pending.length) continue
      const text = pending.map((p) => `• ${p.data.message[u.locale] ?? p.data.message.id}`).join("\n")
      if (channel === "email") {
        const stop = `${cfg.origin}/v1/unsubscribe?u=${u.owner_id}&s=${sign(`unsub:${u.owner_id}`)}`
        await sendMail({ to: u.rel_owner_id.email, subject: u.locale === "en" ? "TradeLogix updates" : "Pemberitahuan TradeLogix", text: `${text}\n\n${cfg.origin}/notifications\n\n${u.locale === "en" ? "Stop these emails" : "Berhenti menerima email"}: ${stop}` })
      } else if (cfg.telegramToken && prefs.telegramChatId) await telegram("sendMessage", { chat_id: prefs.telegramChatId, text })
      else continue
      await asSystem((tx) => tx.notifications.createMany({ skipDuplicates: true, data: pending.map((p) => ({ owner_id: u.owner_id, dedup_key: p.dedup_key, channel, kind: p.kind, data: p.data, state: "sent" })) }))
    }
  }
}

async function telegram(method: string, body: object): Promise<any> {
  const r = await fetch(`https://api.telegram.org/bot${cfg.telegramToken}/${method}`, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`Telegram menjawab ${r.status}`)
  return ((await r.json()) as any).result
}

let telegramOffset = 0
/** Pesan "/start KODE" menautkan percakapan dengan akun yang meminta kode tersebut. */
export async function linkTelegram() {
  if (!cfg.telegramToken) return
  for (const u of await telegram("getUpdates", { offset: telegramOffset, timeout: 0 })) {
    telegramOffset = u.update_id + 1
    const code = /^\/start (\S+)/.exec(u.message?.text ?? "")?.[1]
    if (!code || u.message.chat.type !== "private") continue
    await asSystem(async (tx) => {
      const t = await tx.auth_tokens.findFirst({ where: { kind: "telegram", token_hash: hashToken(code), used_at: null, expires_at: { gt: new Date() } } })
      if (!t) return
      await tx.auth_tokens.update({ where: { id: t.id }, data: { used_at: new Date() } })
      const p = await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: t.user_id } })
      await tx.user_profiles.update({ where: { id: p.id }, data: { preferences: { ...(p.preferences as object), telegramChatId: String(u.message.chat.id) } } })
    })
  }
}

/** Ringkasan harian bertahan setelah snapshot menit dibersihkan. Hanya hari yang sudah selesai yang ditulis. */
export async function rollupDaily(now = new Date(), days = 2) {
  const accounts = await asSystem((tx) => tx.trading_accounts.findMany({ where: { status: { not: "deleted" } }, include: { rel_owner_id: { include: { inv_user_profiles_owner_id: true } } } }))
  for (const a of accounts) {
    const zone = a.rel_owner_id.inv_user_profiles_owner_id?.timezone ?? "Asia/Jakarta"
    for (let i = 1; i <= days; i++) {
      const day = localDay(new Date(+periodStart(now, zone, 0, "day") - (i - 1) * DAY - DAY / 2), zone)
      const range = dayRange(day, zone)
      await asSystem(async (tx) => {
        const book = await bookRows(tx, a.id, range)
        const closed = await closedTrades(tx, a.id, range)
        const [last, before] = [await lastSnap(tx, a.id, range.to), await lastSnap(tx, a.id, range.from)]
        if (!book.length && !closed.length && (!last || last.observed_at < range.from)) return
        const review = await tx.trades.count({ where: { account_id: a.id, state: "review" } })
        const flows = await tx.balance_transactions.count({ where: { account_id: a.id, kind: { not: "trading_cost" }, booked_at: { gte: range.from, lt: range.to } } })
        const inDay = last && last.observed_at >= range.from ? last : null
        const data = {
          currency: a.currency, pnl: str(book.reduce((s, r) => s.plus(D(r.amount)), D(0))), closed_net: str(closed.reduce((s, t) => s.plus(D(t.net)), D(0))),
          count: closed.length, wins: closed.filter((t) => t.net.gt(0)).length, losses: closed.filter((t) => t.net.lt(0)).length, equity_close: inDay?.equity ?? null,
          daily_return: inDay && before && before.equity.gt(0) && !flows ? str(D(inDay.equity).div(D(before.equity)).minus(1)) : null, coverage: review ? "partial" : "full",
        }
        const key = { account_id: a.id, day: new Date(`${day}T00:00:00Z`), timezone: zone, formula_version: FORMULA_VERSION }
        await tx.daily_statistics.upsert({ where: { account_id_day_timezone_formula_version: key }, create: { ...key, ...data }, update: data })
      })
    }
  }
}
const lastSnap = (tx: Parameters<Parameters<typeof asSystem>[0]>[0], account_id: string, before: Date) =>
  tx.account_snapshots.findFirst({ where: { account_id, resolution: { not: "latest" }, observed_at: { lt: before } }, orderBy: { observed_at: "desc" } })

export async function retention(now = new Date()) {
  const ago = (ms: number) => new Date(+now - ms)
  await rollupDaily(now)
  const files = await asSystem(async (tx) => {
    await tx.account_snapshots.deleteMany({ where: { resolution: { not: "latest" }, observed_at: { lt: ago(90 * DAY) } } })
    await tx.ingest_batches.deleteMany({ where: { state: "processed", created_at: { lt: ago(30 * DAY) } } })
    await tx.synchronization_logs.deleteMany({ where: { created_at: { lt: ago(30 * DAY) } } })
    await tx.audit_logs.deleteMany({ where: { created_at: { lt: ago(180 * DAY) } } })
    await tx.idempotency_records.deleteMany({ where: { expires_at: { lt: now } } })
    await tx.auth_tokens.deleteMany({ where: { expires_at: { lt: ago(DAY) } } })
    await tx.auth_sessions.deleteMany({ where: { OR: [{ expires_at: { lt: now } }, { revoked_at: { lt: ago(DAY) } }] } })
    const jobs = await tx.jobs.findMany({ where: { object_key: { not: null }, expires_at: { lt: now } } })
    await tx.jobs.updateMany({ where: { id: { in: jobs.map((j) => j.id) } }, data: { object_key: null } })
    const uploads = await tx.file_uploads.findMany({ where: { state: { not: "attached" }, expires_at: { lt: now } } })
    await tx.file_uploads.deleteMany({ where: { id: { in: uploads.map((u) => u.id) } } })
    return [...jobs, ...uploads].map((x) => x.object_key!)
  })
  for (const f of files) await storage.delete(f)
}

/** Riwayat siaran: 15 menit atau 10.000 pesan terakhir per akun. */
export const pruneOutbox = (now = new Date()) => asSystem((tx) => tx.$executeRaw`
  delete from outbox_events o using trading_accounts a where a.id = o.account_id and (o.created_at < ${new Date(+now - cfg.wsReplaySeconds * 1000)} or o.seq <= a.stream_seq - ${cfg.wsReplayLimit})`)
