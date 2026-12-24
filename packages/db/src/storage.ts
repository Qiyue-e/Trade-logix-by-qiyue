import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { dirname, resolve, sep } from "node:path"
import { cfg } from "./config.ts"

/** Penyimpanan objek privat. Berkas hanya keluar melalui API setelah pemilik diperiksa. */
const at = (key: string) => {
  const root = resolve(cfg.storageDir)
  const path = resolve(root, key)
  if (!path.startsWith(root + sep)) throw new Error("kunci objek tidak valid")
  return path
}
export const storage = {
  async put(key: string, body: Buffer | string) { const p = at(key); await mkdir(dirname(p), { recursive: true }); await writeFile(p, body) },
  get: (key: string) => readFile(at(key)),
  delete: (key: string) => rm(at(key), { force: true }),
}
