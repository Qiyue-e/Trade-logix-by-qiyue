import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { cfg } from "./config.ts"

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url")
export const hashToken = (v: string) => createHmac("sha256", cfg.tokenKey).update(v).digest("hex")
export const sign = (v: string) => createHmac("sha256", cfg.sessionSecret).update(v).digest("base64url")
export const sha256 = (v: string | Buffer) => createHash("sha256").update(v).digest("hex")
export const safeEqual = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)]
  return x.length === y.length && timingSafeEqual(x, y)
}

const key = () => createHash("sha256").update(`enc:${cfg.sessionSecret}`).digest()
export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", key(), iv)
  return Buffer.concat([iv, c.update(plain, "utf8"), c.final(), c.getAuthTag()]).toString("base64")
}
export function decrypt(enc: string): string {
  const b = Buffer.from(enc, "base64")
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12))
  d.setAuthTag(b.subarray(-16))
  return d.update(b.subarray(12, -16), undefined, "utf8") + d.final("utf8")
}

/** JSON dengan kunci terurut, dasar checksum yang tidak tergantung urutan kolom pengirim. */
export const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`
  : JSON.stringify(v) ?? "null"
