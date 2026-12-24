import { randomUUID } from "node:crypto"
import { Controller, Req as R, Res } from "@nestjs/common"
import { asOwner, asSystem, audit, cfg, decrypt, encrypt, enqueue, hashToken, randomToken, safeEqual, sendMail, sha256, sign, type Tx } from "@tradelogix/db"
import { PLANS, isZone } from "@tradelogix/domain"
import type { Response } from "express"
import { createRemoteJWKSet, jwtVerify } from "jose"
import { z } from "zod"
import { POLICY_VERSION, clearCookies, createSession, hashPassword, matchTotp, newTotpSecret, readCookie, revokeSessions, sessionCookies, verifyPassword } from "./lib/auth.ts"
import { ApiError, Ext, Op, invalid, notFound, type Req } from "./lib/http.ts"
import { limit } from "./lib/limits.ts"
import { effectiveLimits } from "./lib/plan.ts"

const CURRENCIES = new Set(Intl.supportedValuesOf("currency"))
const profileOut = (p: { owner_id: string; display_name: string; timezone: string; locale: string; display_currency: string; theme: string }) =>
  ({ id: p.owner_id, displayName: p.display_name, timezone: p.timezone, language: p.locale, currency: p.display_currency, theme: p.theme })
const google = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
const email = (v: string) => v.trim().toLowerCase()

async function issueToken(tx: Tx, userId: string, kind: "verify" | "reset", minutes: number) {
  const token = randomToken()
  await tx.auth_tokens.updateMany({ where: { user_id: userId, kind, used_at: null }, data: { used_at: new Date() } })
  await tx.auth_tokens.create({ data: { user_id: userId, kind, token_hash: hashToken(token), expires_at: new Date(Date.now() + minutes * 60_000) } })
  return token
}
/** Pembaruan bersyarat memastikan hanya satu pemakaian yang menang walau dua permintaan tiba bersamaan. */
async function spendToken(tx: Tx, kind: string, token: string) {
  const [t] = await tx.auth_tokens.updateManyAndReturn({ where: { kind, token_hash: hashToken(token), used_at: null, expires_at: { gt: new Date() } }, data: { used_at: new Date() } })
  if (!t) throw invalid("Tautan sudah dipakai atau kedaluwarsa", "TOKEN_INVALID")
  return t
}
async function activate(tx: Tx, userId: string, name: string) {
  await tx.users.update({ where: { id: userId }, data: { status: "active", verified_at: new Date() } })
  const old = await tx.user_profiles.findUnique({ where: { owner_id: userId } })
  if (old) return
  await tx.user_profiles.create({ data: { owner_id: userId, display_name: name.slice(0, 80) || "Trader", preferences: { onboardingStep: 1 } } })
  await tx.subscriptions.create({ data: { owner_id: userId, plan: "free", status: "active", limits: {} } })
  await tx.trading_sessions.createMany({ data: [
    { owner_id: userId, name: "London", timezone: "Europe/London", start_min: 480, end_min: 990, priority: 1 },
    { owner_id: userId, name: "New York", timezone: "America/New_York", start_min: 480, end_min: 1020, priority: 2 },
    { owner_id: userId, name: "Tokyo", timezone: "Asia/Tokyo", start_min: 540, end_min: 1080, priority: 3 },
  ] })
}
const verifyMail = (to: string, token: string) => sendMail({ to, subject: "Verifikasi email TradeLogix", text: `Buka tautan ini untuk mengaktifkan akun. Berlaku 24 jam.\nOpen this link to activate your account. Valid for 24 hours.\n\n${cfg.origin}/verify?token=${token}` })

@Controller()
export class IdentityController {
  @Ext("get", "meta", { security: "public" })
  meta() {
    return { policyVersion: POLICY_VERSION, google: !!cfg.googleId, billing: cfg.billingEnabled, ai: cfg.aiEnabled, telegram: !!cfg.telegramToken, environment: cfg.env, phoneUrl: cfg.lanOrigins[0] ?? null, catalog: PLANS }
  }

  @Op("tl001")
  async register(@R() r: Req) {
    const to = email(r.body.email)
    limit(`register:${to}`, 5, 3600)
    if (r.body.acceptedPolicy !== POLICY_VERSION) throw invalid("Versi kebijakan sudah berubah. Muat ulang halaman.", "POLICY_OUTDATED")
    if (r.body.password.length < 12) throw invalid("Kata sandi minimal 12 karakter", "WEAK_PASSWORD")
    const password_hash = await hashPassword(r.body.password)
    const mail = await asSystem(async (tx) => {
      const old = await tx.users.findUnique({ where: { email: to } })
      if (old?.status === "active") return () => sendMail({ to, subject: "Akun TradeLogix Anda sudah ada", text: `Seseorang mencoba mendaftar dengan email ini. Masuk atau pulihkan sandi di ${cfg.origin}/login` })
      const id = old?.id ?? randomUUID()
      if (!old) await tx.users.create({ data: { id, email: to, policy_version: r.body.acceptedPolicy } })
      await tx.auth_credentials.upsert({ where: { user_id: id }, create: { user_id: id, password_hash }, update: { password_hash } })
      const token = await issueToken(tx, id, "verify", 24 * 60)
      return () => verifyMail(to, token)
    })
    await mail()
    return { message: "Periksa email untuk melanjutkan." }
  }

  @Ext("post", "auth/resend", { security: "public", status: 202, schema: z.object({ email: z.email().max(320) }) })
  async resend(@R() r: Req) {
    const to = email(r.body.email)
    limit(`resend:${to}`, 3, 900)
    const token = await asSystem(async (tx) => {
      const u = await tx.users.findUnique({ where: { email: to } })
      return u?.status === "pending" ? issueToken(tx, u.id, "verify", 24 * 60) : null
    })
    if (token) await verifyMail(to, token)
    return { message: "Jika akun menunggu verifikasi, tautan baru sudah dikirim." }
  }

  @Op("tl002")
  async verify(@R() r: Req) {
    await asSystem(async (tx) => {
      const t = await spendToken(tx, "verify", r.body.token)
      const u = await tx.users.findUniqueOrThrow({ where: { id: t.user_id } })
      await activate(tx, u.id, u.email.split("@")[0])
    })
    return { message: "Email terverifikasi. Silakan masuk." }
  }

  @Op("tl003")
  async login(@R() r: Req, @Res({ passthrough: true }) res: Response) {
    const to = email(r.body.email)
    limit(`login:${to}:${r.ip}`, 10, 900)
    const u = await asSystem((tx) => tx.users.findUnique({ where: { email: to }, include: { credentials: true, mfa_factors: { where: { verified_at: { not: null } } } } }))
    const ok = await verifyPassword(r.body.password, u?.credentials?.password_hash)
    if (!ok || !u || u.status === "deleted") throw new ApiError(401, "LOGIN_FAILED", "Email atau kata sandi tidak cocok")
    if (u.status !== "active") throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Verifikasi email lebih dulu")
    const mfaRequired = u.mfa_factors.length > 0
    const s = await asSystem((tx) => createSession(tx, u.id, r.headers["user-agent"] ?? "", mfaRequired))
    res.setHeader("Set-Cookie", sessionCookies(s.id, s.secret))
    return { mfaRequired, sessionId: s.id }
  }

  @Ext("post", "auth/reauth", { schema: z.object({ password: z.string().min(1).max(128) }) })
  async reauth(@R() r: Req) {
    limit(`reauth:${r.userId}`, 10, 900)
    const c = await asSystem((tx) => tx.auth_credentials.findUnique({ where: { user_id: r.userId } }))
    if (!(await verifyPassword(r.body.password, c?.password_hash))) throw new ApiError(403, "LOGIN_FAILED", "Kata sandi tidak cocok")
    await asSystem((tx) => tx.auth_sessions.update({ where: { id: r.session.id }, data: { authenticated_at: new Date() } }))
    return { message: "Identitas dikonfirmasi." }
  }

  @Op("tl004")
  async forgot(@R() r: Req) {
    const to = email(r.body.email)
    limit(`forgot:${to}`, 3, 900)
    const token = await asSystem(async (tx) => {
      const u = await tx.users.findUnique({ where: { email: to } })
      return u?.status === "active" ? issueToken(tx, u.id, "reset", 30) : null
    })
    if (token) await sendMail({ to, subject: "Pemulihan sandi TradeLogix", text: `Tautan berlaku 30 menit dan hanya sekali pakai.\nThis link is valid once, for 30 minutes.\n\n${cfg.origin}/reset?token=${token}` })
    return { message: "Jika email terdaftar, tautan pemulihan sudah dikirim." }
  }

  @Op("tl005")
  async reset(@R() r: Req) {
    if (r.body.password.length < 12) throw invalid("Kata sandi minimal 12 karakter", "WEAK_PASSWORD")
    const password_hash = await hashPassword(r.body.password)
    await asSystem(async (tx) => {
      const { user_id } = await spendToken(tx, "reset", r.body.token)
      await tx.auth_credentials.upsert({ where: { user_id }, create: { user_id, password_hash }, update: { password_hash } })
      const revoked = await revokeSessions(tx, { user_id })
      await audit(tx, { actor: user_id, action: "auth.password_reset", type: "user", key: user_id, requestId: r.requestId, metadata: { revoked } })
    })
    return { message: "Sandi diperbarui. Semua sesi lama dicabut." }
  }

  @Op("tl006")
  googleStart(@Res({ passthrough: true }) res: Response) {
    if (!cfg.googleId) throw new ApiError(503, "GOOGLE_DISABLED", "Masuk dengan Google belum diaktifkan")
    const [state, verifier, nonce] = [randomToken(), randomToken(48), randomToken()]
    const value = encrypt(JSON.stringify({ state, verifier, nonce, exp: Date.now() + 600_000 }))
    res.setHeader("Set-Cookie", `tl_oauth=${encodeURIComponent(value)}; HttpOnly; Path=/; Max-Age=600; SameSite=Lax${cfg.origin.startsWith("https:") ? "; Secure" : ""}`)
    const q = new URLSearchParams({ client_id: cfg.googleId, redirect_uri: `${cfg.origin}/login/google`, response_type: "code", scope: "openid email profile", state, nonce, code_challenge_method: "S256", code_challenge: Buffer.from(sha256(verifier), "hex").toString("base64url") })
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` }
  }

  @Op("tl007")
  async googleCallback(@R() r: Req, @Res({ passthrough: true }) res: Response) {
    const fail = () => new ApiError(401, "OAUTH_FAILED", "Masuk dengan Google gagal. Ulangi dari halaman masuk.")
    let saved: { state: string; verifier: string; nonce: string; exp: number }
    try { saved = JSON.parse(decrypt(decodeURIComponent(readCookie(r.headers.cookie, "tl_oauth") ?? ""))) } catch { throw fail() }
    if (saved.exp < Date.now() || !safeEqual(saved.state, r.q.state)) throw fail()
    const t = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ client_id: cfg.googleId, client_secret: cfg.googleSecret, code: r.q.code, code_verifier: saved.verifier, grant_type: "authorization_code", redirect_uri: `${cfg.origin}/login/google` }) })
    if (!t.ok) throw fail()
    const { payload } = await jwtVerify(((await t.json()) as any).id_token, google, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: cfg.googleId }).catch(() => { throw fail() })
    if (payload.nonce !== saved.nonce || !payload.email_verified) throw fail()
    const to = email(String(payload.email))
    const s = await asSystem(async (tx) => {
      const linked = await tx.auth_credentials.findUnique({ where: { google_sub: payload.sub! } })
      const u = linked ? await tx.users.findUniqueOrThrow({ where: { id: linked.user_id } }) : await tx.users.findUnique({ where: { email: to } })
      const id = u?.id ?? randomUUID()
      if (!u) await tx.users.create({ data: { id, email: to, policy_version: POLICY_VERSION } })
      // Sandi dari pendaftaran yang belum terverifikasi bisa milik orang lain, jadi dihapus saat Google membuktikan email.
      if (!linked) await tx.auth_credentials.upsert({ where: { user_id: id }, create: { user_id: id, google_sub: payload.sub }, update: { google_sub: payload.sub, ...(u?.status === "pending" ? { password_hash: null } : {}) } })
      if (u?.status !== "active") await activate(tx, id, String(payload.name ?? to.split("@")[0]))
      const mfa = await tx.mfa_factors.count({ where: { user_id: id, verified_at: { not: null } } })
      return createSession(tx, id, r.headers["user-agent"] ?? "", mfa > 0)
    })
    res.setHeader("Set-Cookie", [...sessionCookies(s.id, s.secret), "tl_oauth=; Path=/; Max-Age=0"])
    return { sessionId: s.id }
  }

  @Ext("get", "auth/mfa", { restricted: true })
  async factors(@R() r: Req) {
    const f = await asSystem((tx) => tx.mfa_factors.findMany({ where: { user_id: r.userId, verified_at: { not: null } } }))
    return { restricted: r.session.restricted, items: f.map((x) => ({ id: x.id })) }
  }

  @Op("tl008", { recent: true, secret: true })
  async enroll(@R() r: Req) {
    const secret = newTotpSecret()
    return asSystem(async (tx) => {
      await tx.mfa_factors.deleteMany({ where: { user_id: r.userId, verified_at: null } })
      const f = await tx.mfa_factors.create({ data: { user_id: r.userId, secret_enc: encrypt(secret) } })
      const u = await tx.users.findUniqueOrThrow({ where: { id: r.userId } })
      return { factorId: f.id, url: `otpauth://totp/${encodeURIComponent(`TradeLogix:${u.email}`)}?secret=${secret}&issuer=TradeLogix` }
    })
  }

  @Op("tl009", { restricted: true, secret: true })
  async mfaVerify(@R() r: Req) {
    limit(`mfa:${r.userId}`, 10, 300)
    return asSystem(async (tx) => {
      const f = await tx.mfa_factors.findFirst({ where: { id: r.body.factorId, user_id: r.userId } })
      // Sesi terbatas hanya boleh memakai faktor yang sudah aktif.
      if (!f || (r.session.restricted && !f.verified_at)) throw notFound()
      const step = matchTotp(decrypt(f.secret_enc), r.body.code, f.last_step)
      if (step === null) throw invalid("Kode salah, sudah dipakai, atau kedaluwarsa", "MFA_INVALID")
      const { count } = await tx.mfa_factors.updateMany({ where: { id: f.id, last_step: f.last_step }, data: { last_step: BigInt(step), verified_at: f.verified_at ?? new Date() } })
      if (!count) throw invalid("Kode sudah dipakai", "MFA_INVALID")
      if (!f.verified_at) await tx.mfa_factors.deleteMany({ where: { user_id: r.userId, id: { not: f.id } } })
      await tx.auth_sessions.update({ where: { id: r.session.id }, data: { restricted: false, mfa_at: new Date() } })
      return { verified: true }
    })
  }

  @Ext("delete", "auth/mfa", { recent: true })
  async disableMfa(@R() r: Req) {
    if (r.session.role !== "trader") throw new ApiError(403, "MFA_MANDATORY", "Akun operasi wajib memakai MFA")
    await asSystem(async (tx) => {
      await tx.mfa_factors.deleteMany({ where: { user_id: r.userId } })
      await audit(tx, { actor: r.userId, action: "auth.mfa_disabled", type: "user", key: r.userId, requestId: r.requestId })
    })
    return { message: "Verifikasi dua langkah dimatikan." }
  }

  @Op("tl010", { restricted: true, secret: true })
  async logout(@R() r: Req, @Res({ passthrough: true }) res: Response) {
    await asSystem((tx) => revokeSessions(tx, { user_id: r.userId, id: r.session.id }))
    res.removeHeader("Set-Cookie")
    res.setHeader("Set-Cookie", clearCookies())
    return { message: "Anda sudah keluar." }
  }

  @Op("tl011")
  async sessions(@R() r: Req) {
    const rows = await asSystem((tx) => tx.auth_sessions.findMany({ where: { user_id: r.userId, revoked_at: null, expires_at: { gt: new Date() } }, orderBy: { last_seen: "desc" }, take: 100 }))
    return { items: rows.map((s) => ({ id: s.id, device: s.device, lastSeen: s.last_seen.toISOString() })) }
  }

  @Op("tl012")
  async revoke(@R() r: Req) {
    if (!(await asSystem((tx) => revokeSessions(tx, { user_id: r.userId, id: String(r.params.id) })))) throw notFound()
    return { message: "Sesi dicabut." }
  }

  @Op("tl013")
  me(@R() r: Req) {
    return asOwner(r.userId, async (tx) => profileOut(await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: r.userId } })))
  }

  @Ext("get", "me/context")
  async context(@R() r: Req) {
    return asSystem(async (tx) => {
      const u = await tx.users.findUniqueOrThrow({ where: { id: r.userId }, include: { inv_user_profiles_owner_id: true, credentials: true, mfa_factors: { where: { verified_at: { not: null } } } } })
      const prefs = u.inv_user_profiles_owner_id!.preferences as any
      return {
        sessionId: r.session.id, email: u.email, role: u.role, mfa: u.mfa_factors.length > 0, mfaSession: !!r.session.mfaAt, hasPassword: !!u.credentials?.password_hash, aiConsent: !!u.inv_user_profiles_owner_id!.ai_consent_at,
        onboardingStep: prefs.onboardingStep ?? 1, channels: { email: !!prefs.channels?.email, telegram: !!prefs.channels?.telegram, quietHours: prefs.channels?.quietHours ?? null }, telegramLinked: !!prefs.telegramChatId,
        limits: await effectiveLimits(tx, r.userId), unread: await tx.notifications.count({ where: { owner_id: r.userId, channel: "app", read_at: null } }),
      }
    })
  }

  @Ext("put", "me/onboarding", { schema: z.object({ step: z.number().int().min(1).max(5) }) })
  async onboarding(@R() r: Req) {
    await mergePrefs(r.userId, { onboardingStep: r.body.step })
    return { step: r.body.step }
  }

  @Op("tl014")
  async updateMe(@R() r: Req) {
    const b = r.body
    if (!isZone(b.timezone)) throw invalid("Zona waktu tidak dikenal", "INVALID_TIMEZONE")
    if (!CURRENCIES.has(b.currency)) throw invalid("Mata uang tidak dikenal", "INVALID_CURRENCY")
    return asOwner(r.userId, async (tx) => profileOut(await tx.user_profiles.update({ where: { owner_id: r.userId }, data: { display_name: b.displayName, timezone: b.timezone, locale: b.language, display_currency: b.currency, theme: b.theme } })))
  }

  @Op("tl015", { recent: true })
  async exportMe(@R() r: Req) {
    limit(`export:${r.userId}`, 10, 3600)
    return asOwner(r.userId, async (tx) => {
      const j = await enqueue(tx, r.userId, "export_data", {})
      await audit(tx, { actor: r.userId, action: "me.export", type: "job", key: j.id, requestId: r.requestId })
      return { id: j.id, state: j.state }
    })
  }

  @Op("tl016", { recent: true })
  async deleteMe(@R() r: Req, @Res({ passthrough: true }) res: Response) {
    if (r.body.confirm !== true) throw invalid("Penghapusan perlu konfirmasi")
    const job = await asSystem(async (tx) => {
      await tx.users.update({ where: { id: r.userId }, data: { status: "deleting" } })
      await revokeSessions(tx, { user_id: r.userId })
      await tx.mt5_connections.updateMany({ where: { rel_broker_id: { rel_account_id: { owner_id: r.userId } } }, data: { revoked_at: new Date(), token_hash: null, prev_token_hash: null } })
      await audit(tx, { actor: r.userId, action: "me.delete", type: "user", key: r.userId, requestId: r.requestId })
      return enqueue(tx, r.userId, "delete_account", {})
    })
    res.removeHeader("Set-Cookie")
    res.setHeader("Set-Cookie", clearCookies())
    return { id: job.id, state: job.state }
  }

  @Op("tl060")
  async consent(@R() r: Req) {
    await asOwner(r.userId, async (tx) => {
      await tx.user_profiles.update({ where: { owner_id: r.userId }, data: { ai_consent_at: r.body.granted ? new Date() : null } })
      if (!r.body.granted) await tx.jobs.updateMany({ where: { owner_id: r.userId, kind: "insight", state: "queued" }, data: { state: "failed", error_code: "AI_CONSENT_REVOKED" } })
      await audit(tx, { actor: r.userId, action: r.body.granted ? "ai.consent_granted" : "ai.consent_revoked", type: "user", key: r.userId, requestId: r.requestId })
    })
    return { granted: r.body.granted }
  }

  @Op("tl065")
  async channels(@R() r: Req) {
    const { email: mail, telegram, quietHours } = r.body
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/
    if (quietHours && Object.keys(quietHours).length && !(hhmm.test(quietHours.start) && hhmm.test(quietHours.end))) throw invalid("Jam tenang memakai format HH:MM")
    await asOwner(r.userId, async (tx) => {
      const p = await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: r.userId } })
      const prefs = p.preferences as any
      const limits = await effectiveLimits(tx, r.userId)
      if (telegram && !prefs.telegramChatId) throw invalid("Tautkan Telegram lebih dulu", "TELEGRAM_NOT_LINKED")
      if ((mail && !limits.email) || (telegram && !limits.telegram)) throw new ApiError(403, "PLAN_REQUIRED", "Saluran ini belum termasuk paket Anda")
      const since = prefs.channels?.email || prefs.channels?.telegram ? prefs.channels.since : new Date().toISOString()
      await tx.user_profiles.update({ where: { id: p.id }, data: { preferences: { ...prefs, channels: { email: mail, telegram, quietHours: quietHours ?? null, since } } } })
    })
    return { state: "saved" }
  }

  @Ext("post", "me/telegram", { status: 201 })
  async telegram(@R() r: Req) {
    if (!cfg.telegramToken) throw new ApiError(503, "TELEGRAM_DISABLED", "Telegram belum diaktifkan")
    const code = randomToken(18)
    await asSystem((tx) => tx.auth_tokens.create({ data: { user_id: r.userId, kind: "telegram", token_hash: hashToken(code), expires_at: new Date(Date.now() + 600_000) } }))
    const bot = await fetch(`https://api.telegram.org/bot${cfg.telegramToken}/getMe`, { signal: AbortSignal.timeout(10_000) }).then((x) => x.json() as any)
    return { url: `https://t.me/${bot.result.username}?start=${code}` }
  }

  @Ext("get", "unsubscribe", { security: "public" })
  async unsubscribe(@R() r: Req, @Res({ passthrough: true }) res: Response) {
    const { u, s } = r.query
    if (typeof u !== "string" || typeof s !== "string" || !safeEqual(s, sign(`unsub:${u}`))) throw notFound()
    const p = await asOwner(u, (tx) => tx.user_profiles.findUnique({ where: { owner_id: u } }))
    if (p) await mergePrefs(u, { channels: { ...((p.preferences as any).channels ?? {}), email: false } })
    res.type("text/plain")
    return "Email pemberitahuan dimatikan. / Email notifications are off."
  }
}

const mergePrefs = (userId: string, patch: object) => asOwner(userId, async (tx) => {
  const p = await tx.user_profiles.findUniqueOrThrow({ where: { owner_id: userId } })
  await tx.user_profiles.update({ where: { id: p.id }, data: { preferences: { ...(p.preferences as object), ...patch } } })
})
