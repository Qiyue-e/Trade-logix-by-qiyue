import { existsSync } from "node:fs"
import EmbeddedPostgres from "embedded-postgres"

/** PostgreSQL 17 sungguhan tanpa Docker, hanya untuk pengembangan dan uji. */
export async function startPostgres(dir: string, port: number, flags: string[] = []) {
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "postgres", port, persistent: true, postgresFlags: flags, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {}, onError: () => {} })
  if (!existsSync(`${dir}/PG_VERSION`)) await pg.initialise()
  await pg.start()
  return pg
}
