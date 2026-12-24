import { assertProductionConfig, closeDb } from "@tradelogix/db"
import { startWorker } from "./worker.ts"

assertProductionConfig()
const stop = await startWorker()
console.log(JSON.stringify({ level: "info", event: "worker_started" }))
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => { await stop(); await closeDb(); process.exit(0) })
