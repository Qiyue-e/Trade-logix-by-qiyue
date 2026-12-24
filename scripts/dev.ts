import { spawn } from "node:child_process"
import { mkdirSync, readFileSync, watch } from "node:fs"
import { ROOT, ensureEnv } from "./env.ts"
import { lanAddresses } from "./lan.ts"

if (ensureEnv()) console.log(".env dibuat dengan rahasia acak.")
const { cfg } = await import("../packages/db/src/index.ts")
const { localDatabase } = await import("./local-db.ts")
const port = new URL(cfg.origin).port || "3000"
// Mode HP membuka web ke Wi-Fi yang sama. Tanpa mode ini, hanya komputer ini yang bisa membukanya.
const phone = process.argv.includes("--hp")
const lan = phone ? lanAddresses().map((ip) => `http://${ip}:${port}`) : []
process.env.LAN_ORIGINS = lan.join(",")
if (phone) console.log(lan.length ? `\n[hp] Buka di HP: ${lan[0]}\n[hp] HP harus memakai Wi-Fi yang sama dengan komputer ini. Koneksinya tidak terenkripsi, jadi jangan dipakai di Wi-Fi umum.\n` : "\n[hp] Komputer ini tidak terhubung ke jaringan rumah, jadi mode HP tidak aktif.\n")
console.log("Menyiapkan basis data…")
const stopDb = await localDatabase()

// Tanpa penyedia email, tautan verifikasi ditulis ke berkas dan ditampilkan di sini.
if (!cfg.emailKey) {
  mkdirSync(cfg.mailDir, { recursive: true })
  const seen = new Set<string>()
  watch(cfg.mailDir, (_, f) => {
    if (!f || seen.has(f)) return
    seen.add(f)
    setTimeout(() => { try { const m = JSON.parse(readFileSync(`${cfg.mailDir}/${f}`, "utf8")); console.log(`\n[email] ${m.subject} → ${m.to}\n${m.text}\n`) } catch { seen.delete(f) } }, 100)
  })
}

const run = (args: string[], cwd = ROOT, env = {}) => spawn(process.execPath, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } })
const children = [
  run(["--import", "tsx", "apps/api/src/main.ts"], ROOT, { HOST: "127.0.0.1" }),
  run(["--import", "tsx", "apps/worker/src/main.ts"]),
  // Login broker memerlukan MetaTrader 5, jadi penghubungnya hanya dijalankan di Windows.
  ...(process.platform === "win32" ? [run(["--import", "tsx", "apps/terminal/src/main.ts"])] : []),
  run([`${ROOT}apps/web/node_modules/next/dist/bin/next`, "dev", "-p", port, "-H", lan.length ? "0.0.0.0" : "127.0.0.1"], `${ROOT}apps/web`),
]
let closing = false
const close = async (code = 0) => {
  if (closing) return
  closing = true
  await Promise.all(children.map((c) => new Promise<void>((ok) => { if (c.exitCode !== null || c.signalCode) return ok(); c.once("exit", () => ok()); c.kill("SIGTERM"); setTimeout(ok, 5000).unref() })))
  await stopDb()
  process.exit(code)
}
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => void close())
for (const c of children) c.once("exit", (code) => void close(code ?? 1))
