import pg from "pg"
import { ROOT } from "./env.ts"
import { startPostgres } from "./pg.ts"

/** Nyalakan PostgreSQL lokal bila DATABASE_MIGRATION_URL menunjuk ke port bawaan pengembangan. */
export async function localDatabase(): Promise<() => Promise<void>> {
  const { cfg, migrate } = await import("../packages/db/src/index.ts")
  const url = new URL(cfg.migrationUrl)
  let stop = async () => {}
  if (["localhost", "127.0.0.1"].includes(url.hostname) && url.port === "54330") {
    const alive = await new pg.Client({ connectionString: cfg.migrationUrl.replace(/\/[^/]*$/, "/postgres") }).connect().then(() => true, () => false)
    if (!alive) { const server = await startPostgres(`${ROOT}.dev/pg`, 54330); stop = () => server.stop() }
    const c = new pg.Client({ connectionString: cfg.migrationUrl.replace(/\/[^/]*$/, "/postgres") })
    await c.connect()
    const name = url.pathname.slice(1)
    if (!(await c.query("select 1 from pg_database where datname = $1", [name])).rowCount) await c.query(`create database ${pg.escapeIdentifier(name)}`)
    await c.end()
  }
  await migrate()
  return stop
}
