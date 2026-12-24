import { assertProductionConfig, closeDb } from "@tradelogix/db"
import { createApp } from "./app.ts"

assertProductionConfig()
const port = Number(process.env.API_PORT ?? 4000)
const app = await createApp(port)
console.log(JSON.stringify({ level: "info", event: "api_started", port }))
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => { await app.close(); await closeDb(); process.exit(0) })
