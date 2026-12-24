import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { promisify } from "node:util"
import { asSystem, cfg, hashToken, randomToken, sign, type Tx } from "@tradelogix/db"
import { ApiError } from "./http.ts"
import { effectiveLimits } from "./plan.ts"

export const POLICY_VERSION = "2026-12"
const SESSION_DAYS = 30
const ROTATE_MS = 15 * 60_000
const GRACE_MS = 60_000

export type SessionCtx = { id: string; userId: string; role: string; restricted: boolean; mfaAt: Date | null; authenticatedAt: Date }
export type ConnectorCtx = { connectionId: string; brokerId: string; accountId: string; ownerId: string; generation: number }

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString("base64")}$${(await kdf(password.normalize("NFKC"), salt, 32, COST)).toString("base64")}`
}
const DUMMY = hashPassword("tradelogix-dummy")
/** Akun yang tidak ada tetap menjalankan KDF agar waktu respons tidak membocorkan keberadaannya. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, salt, hash] = (stored ?? (await DUMMY)).split("$")
  const got = await kdf(password.normalize("NFKC"), Buffer.from(salt, "base64"), 32, COST)
  return timingSafeEqual(got, Buffer.from(hash, "base64")) && !!stored
}

export const csrfFor = (sessionId: string) => sign(`csrf:${sessionId}`)
const attrs = () => `Path=/; SameSite=Lax${cfg.origin.startsWith("https:") ? "; Secure" : ""}`
export const sessionCookies = (id: string, secret: string) => [
  `tl_session=${id}.${secret}; HttpOnly; Max-Age=${SESSION_DAYS * 86400}; ${attrs()}`,
  `tl_csrf=${csrfFor(id)}; Max-Age=${SESSION_DAYS * 86400}; ${attrs()}`,
]
export const clearCookies = () => [`tl_session=; HttpOnly; Max-Age=0; ${attrs()}`, `tl_csrf=; Max-Age=0; ${attrs()}`]
export const readCookie = (header: string | undefined, name: string) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(header ?? "")?.[1]

export async function createSession(tx: Tx, userId: string, device: string, restricted: boolean) {
  const secret = randomToken()
  const now = new Date()
  const s = await tx.auth_sessions.create({ data: { user_id: userId, secret_hash: hashToken(secret), device: device.slice(0, 200) || "Perangkat", restricted, authenticated_at: now, expires_at: new Date(+now + SESSION_DAYS * 86_400_000) } })
  await tx.users.update({ where: { id: userId }, data: { last_auth: now } })
  return { id: s.id, secret }
}

/**
 * Cookie berputar tiap 15 menit. Rahasia lama yang muncul lagi setelah pengganti dipakai berarti
 * cookie disalin, sehingga sesi dicabut. Bila pengganti belum pernah dipakai, responsnya hilang di jalan.
 */
export async function authenticateSession(cookie: string | undefined): Promise<{ session: SessionCtx; refreshed?: string } | null> {
  const [id, secret] = (readCookie(cookie, "tl_session") ?? "").split(".")
  if (!/^[0-9a-f-]{36}$/.test(id) || !secret) return null
  const hash = hashToken(secret)
  return asSystem(async (tx) => {
    const s = await tx.auth_sessions.findUnique({ where: { id }, include: { user: true } })
    const now = new Date()
    if (!s || s.revoked_at || s.expires_at <= now || s.user.status !== "active") return null
    const session: SessionCtx = { id, userId: s.user_id, role: s.user.role, restricted: s.restricted, mfaAt: s.mfa_at, authenticatedAt: s.authenticated_at }
    const rotate = async () => {
      const next = randomToken()
      const { count } = await tx.auth_sessions.updateMany({ where: { id, secret_hash: s.secret_hash }, data: { secret_hash: hashToken(next), prev_hash: hash, secret_used: false, rotated_at: now, last_seen: now } })
      return count ? next : undefined
    }
    if (s.secret_hash === hash) {
      if (+now - +s.rotated_at > ROTATE_MS) return { session, refreshed: await rotate() }
      if (!s.secret_used || +now - +s.last_seen > 60_000) await tx.auth_sessions.updateMany({ where: { id }, data: { secret_used: true, last_seen: now } })
      return { session }
    }
    if (s.prev_hash === hash) {
      if (+now - +s.rotated_at <= GRACE_MS) return { session }
      if (!s.secret_used) return { session, refreshed: await rotate() }
      await tx.auth_sessions.update({ where: { id }, data: { revoked_at: now } })
      await tx.$executeRaw`select pg_notify('tl_sessions', ${id})`
    }
    return null
  })
}

export async function revokeSessions(tx: Tx, where: { user_id: string; id?: string }) {
  const rows = await tx.auth_sessions.findMany({ where: { ...where, revoked_at: null }, select: { id: true } })
  await tx.auth_sessions.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { revoked_at: new Date() } })
  for (const r of rows) await tx.$executeRaw`select pg_notify('tl_sessions', ${r.id})`
  return rows.length
}

export async function authenticateConnector(header: string | undefined): Promise<ConnectorCtx> {
  const token = /^Bearer (\S{20,200})$/.exec(header ?? "")?.[1]
  if (!token) throw new ApiError(401)
  const hash = hashToken(token)
  const c = await asSystem(async (tx) => {
    const c = await tx.mt5_connections.findFirst({ where: { OR: [{ token_hash: hash }, { prev_token_hash: hash }] }, include: { rel_broker_id: { include: { rel_account_id: { include: { rel_owner_id: true } } } } } })
    if (c?.prev_token_hash && c.token_hash === hash) await tx.mt5_connections.update({ where: { id: c.id }, data: { prev_token_hash: null } })
    if (c && cfg.billingEnabled) {
      const account = c.rel_broker_id.rel_account_id
      const active = await tx.mt5_connections.findMany({ where: { revoked_at: null, token_hash: { not: null }, rel_broker_id: { rel_account_id: { owner_id: account.owner_id } } }, orderBy: { created_at: "asc" }, select: { id: true } })
      const { mt5Accounts } = await effectiveLimits(tx, account.owner_id)
      if (active.findIndex((x) => x.id === c.id) >= mt5Accounts) throw new ApiError(403, "QUOTA_EXCEEDED", "Kuota akun aktif paket ini terlampaui")
    }
    return c
  })
  if (!c || c.revoked_at || !c.expires_at || c.expires_at <= new Date()) throw new ApiError(401, "TOKEN_REVOKED", "Token konektor tidak berlaku. Pasangkan ulang terminal.")
  const account = c.rel_broker_id.rel_account_id
  if (account.rel_owner_id.status !== "active") throw new ApiError(401, "TOKEN_REVOKED", "Token konektor tidak berlaku.")
  return { connectionId: c.id, brokerId: c.broker_id, accountId: account.id, ownerId: account.owner_id, generation: c.generation }
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
export const newTotpSecret = () => [...randomBytes(32)].map((b) => B32[b & 31]).join("")
export function totp(secret: string, step: number): string {
  let bits = ""
  for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, "0")
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const h = createHmac("sha1", key).update(msg).digest()
  const o = h[19] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0")
}
/** Cocokkan ±1 langkah waktu dan tolak langkah yang sudah dipakai. */
export function matchTotp(secret: string, code: string, lastStep: bigint): number | null {
  const now = Math.floor(Date.now() / 30_000)
  return [now, now - 1, now + 1].find((s) => BigInt(s) > lastStep && totp(secret, s) === code) ?? null
}
