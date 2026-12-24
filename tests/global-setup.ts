import { rm } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import pg from "pg"
import type { TestProject } from "vitest/node"
import { startPostgres } from "../scripts/pg.ts"

const PORT = 54329
/** Satu klaster PostgreSQL per sesi uji. Setiap berkas uji menyalin basis data templat yang sudah dimigrasikan. */
export default async function setup(project: TestProject) {
  const dir = fileURLToPath(new URL("../.dev/pg-test", import.meta.url))
  let base = process.env.TEST_DATABASE_URL
  let server: Awaited<ReturnType<typeof startPostgres>> | undefined
  if (!base) {
    await rm(dir, { recursive: true, force: true })
    server = await startPostgres(dir, PORT, ["-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off", "-c", "max_connections=200", "-c", "timezone=Asia/Jakarta"])
    base = `postgresql://postgres:postgres@localhost:${PORT}`
  }
  const c = new pg.Client({ connectionString: `${base}/postgres` })
  await c.connect()
  await c.query("drop database if exists tl_template with (force)")
  await c.query("create database tl_template")
  await c.end()
  const host = new URL(base).host
  Object.assign(process.env, { DATABASE_MIGRATION_URL: `${base}/tl_template`, DATABASE_URL: `postgresql://tradelogix_app:app@${host}/tl_template`, DATABASE_SYSTEM_URL: `postgresql://tradelogix_system:sys@${host}/tl_template` })
  const { migrate } = await import("../packages/db/src/setup.ts")
  await migrate()
  project.provide("pg", base)
  return async () => { await server?.stop() }
}
declare module "vitest" { export interface ProvidedContext { pg: string } }
