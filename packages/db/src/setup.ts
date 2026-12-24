import { execFile } from "node:child_process"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import pg from "pg"
import { cfg } from "./config.ts"

/** Jalankan migrasi sebagai pemilik tabel, lalu beri kata sandi pada dua peran runtime. */
export async function migrate(): Promise<void> {
  const cwd = fileURLToPath(new URL("..", import.meta.url))
  const cli = createRequire(import.meta.url).resolve("prisma/build/index.js")
  await promisify(execFile)(process.execPath, [cli, "migrate", "deploy", "--config", "prisma.config.ts"], {
    cwd, env: { ...process.env, DATABASE_MIGRATION_URL: cfg.migrationUrl },
  })
  const db = new pg.Client({ connectionString: cfg.migrationUrl })
  await db.connect()
  try {
    for (const url of [cfg.databaseUrl, cfg.systemUrl]) {
      const u = new URL(url)
      const role = decodeURIComponent(u.username)
      if (!["tradelogix_app", "tradelogix_system"].includes(role)) throw new Error(`Peran runtime tidak dikenal: ${role}`)
      await db.query(`ALTER ROLE ${role} LOGIN PASSWORD ${pg.escapeLiteral(decodeURIComponent(u.password))}`)
    }
  } finally {
    await db.end()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrate()
  console.log("Migrasi selesai.")
}
