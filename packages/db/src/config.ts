import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { config as dotenv } from "dotenv"

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url))
if (existsSync(`${ROOT}.env`)) dotenv({ path: `${ROOT}.env`, quiet: true })

const s = (k: string, d = "") => process.env[k] || d
const n = (k: string, d: number) => Number(process.env[k] || d)
const b = (k: string) => process.env[k] === "true"

/** Dibaca saat dipakai supaya uji dapat menyetel lingkungan lebih dulu. */
export const cfg = {
  get env() { return s("APP_ENV", "development") },
  get origin() { return s("PUBLIC_APP_ORIGIN", "http://localhost:3000") },
  /** Alamat Wi-Fi dari mode HP. Diabaikan di produksi, yang hanya mengenal satu origin HTTPS. */
  get lanOrigins() { return this.env === "production" ? [] : s("LAN_ORIGINS").split(",").filter(Boolean) },
  get origins() { return [this.origin, ...this.lanOrigins] },
  get databaseUrl() { return s("DATABASE_URL") },
  get systemUrl() { return s("DATABASE_SYSTEM_URL") },
  get migrationUrl() { return s("DATABASE_MIGRATION_URL") },
  get storageDir() { return s("PRIVATE_STORAGE_DIR", `${ROOT}.dev/storage`) },
  get mailDir() { return s("MAIL_DIR", `${ROOT}.dev/mail`) },
  get sessionSecret() { return s("SESSION_SECRET") },
  get tokenKey() { return s("TOKEN_HASH_KEY") },
  get billingEnabled() { return b("BILLING_ENABLED") },
  get billingSecret() { return s("BILLING_WEBHOOK_SECRET") },
  get checkoutUrl() { return s("BILLING_CHECKOUT_URL") },
  get aiEnabled() { return b("AI_ENABLED") && !!s("AI_API_KEY") },
  get aiKey() { return s("AI_API_KEY") },
  get aiModel() { return s("AI_MODEL", "claude-opus-5-6") },
  get aiUrl() { return s("AI_BASE_URL", "https://api.anthropic.com") },
  get snapshotBase() { return s("TRADINGVIEW_SNAPSHOT_BASE", "https://s3.tradingview.com/snapshots") },
  get emailKey() { return s("EMAIL_API_KEY") },
  get emailFrom() { return s("EMAIL_FROM", "TradeLogix <no-reply@example.org>") },
  get telegramToken() { return s("TELEGRAM_BOT_TOKEN") },
  get googleId() { return s("GOOGLE_CLIENT_ID") },
  get googleSecret() { return s("GOOGLE_CLIENT_SECRET") },
  get pairingTtl() { return n("MT5_PAIRING_TTL_SECONDS", 300) },
  get maxBatchBytes() { return n("MT5_MAX_BATCH_BYTES", 262144) },
  get lookbackDays() { return n("MT5_HISTORY_LOOKBACK_DAYS", 90) },
  get overlapMinutes() { return n("MT5_REPLAY_OVERLAP_MINUTES", 10) },
  get connectorTtlDays() { return n("MT5_TOKEN_TTL_DAYS", 30) },
  get wsReplaySeconds() { return n("WS_REPLAY_TTL_SECONDS", 900) },
  get wsReplayLimit() { return n("WS_REPLAY_LIMIT", 10000) },
  get rateLimitScale() { return n("RATE_LIMIT_SCALE", 1) },
}

export function assertProductionConfig(): void {
  const missing = ["DATABASE_URL", "DATABASE_SYSTEM_URL", "SESSION_SECRET", "TOKEN_HASH_KEY"].filter((k) => !process.env[k])
  if (missing.length) throw new Error(`Konfigurasi wajib belum diisi: ${missing.join(", ")}`)
  if (cfg.env !== "production") return
  if (cfg.sessionSecret.length < 32 || cfg.tokenKey.length < 32) throw new Error("SESSION_SECRET dan TOKEN_HASH_KEY minimal 32 karakter")
  if (!cfg.origin.startsWith("https://")) throw new Error("PUBLIC_APP_ORIGIN wajib HTTPS di produksi")
  if (b("DEMO_DATA_ENABLED")) throw new Error("Mode contoh ditolak pada produksi")
}
