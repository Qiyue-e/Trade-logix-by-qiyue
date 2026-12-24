import { existsSync } from "node:fs"
import { join } from "node:path"
import { ROOT, closeDb } from "@tradelogix/db"
import { startAgent } from "./agent.ts"
import { findTerminal, mt5Runner } from "./mt5.ts"

const say = (event: string, message: string) => console.log(JSON.stringify({ level: "info", event, message }))
let stop: (() => Promise<void>) | undefined
let closing = false
const boot = async () => {
  const exe = process.platform === "win32" ? findTerminal() : null
  const ea = join(ROOT, "connectors", "mt5", "TradeLogix.ex5")
  if (!exe || !existsSync(ea)) { say("terminal_idle", "MetaTrader 5 tidak ditemukan. Login broker tidak tersedia, jalur EA tetap bisa dipakai."); setTimeout(() => void boot(), 60_000); return }
  stop = await startAgent({ runner: mt5Runner(exe, ea), api: process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`, base: process.env.TERMINAL_DIR || join(ROOT, ".dev", "terminals") })
  if (closing) await stop()
  say("terminal_started", "Penghubung MT5 siap.")
}
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => { if (closing) return; closing = true; await stop?.(); await closeDb(); process.exit(0) })
await boot()
