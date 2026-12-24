import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

export const ROOT = fileURLToPath(new URL("../", import.meta.url))
/** Buat .env dengan rahasia acak bila belum ada. Berkas yang sudah ada tidak pernah diubah. */
export function ensureEnv(): boolean {
  if (existsSync(`${ROOT}.env`)) return false
  const rnd = () => randomBytes(32).toString("base64url")
  let text = readFileSync(`${ROOT}.env.example`, "utf8")
  for (const k of ["SESSION_SECRET", "TOKEN_HASH_KEY"]) text = text.replace(new RegExp(`^${k}=$`, "m"), `${k}=${rnd()}`)
  for (const role of ["app", "system"]) text = text.replace(`tradelogix_${role}:GANTI`, `tradelogix_${role}:${rnd()}`)
  writeFileSync(`${ROOT}.env`, text)
  return true
}
