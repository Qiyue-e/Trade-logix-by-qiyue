import { cfg } from "@tradelogix/db"
import pg from "pg"
import { pendingAccounts, processNext } from "./ingest.ts"
import { requeueStuck, runNextJob } from "./jobs.ts"
import { deliverExternal, detectOffline, linkTelegram, pruneOutbox, retention } from "./ticks.ts"

export * from "./ingest.ts"
export * from "./imports.ts"
export * from "./insight.ts"
export * from "./jobs.ts"
export * from "./report.ts"
export * from "./ticks.ts"

/** Kosongkan antrean batch. Antarakun berjalan paralel, satu akun selalu berurutan. */
export async function drainIngest() {
  const ids = (await pendingAccounts()).map((r) => r.id)
  const run = async () => { for (let id = ids.shift(); id; id = ids.shift()) while (await processNext(id)); }
  await Promise.all(Array.from({ length: 6 }, run))
}
export async function drainJobs() { while (await runNextJob()); }

export async function startWorker() {
  let stopped = false
  const guard = (name: string, fn: () => Promise<unknown>) => async () => {
    try { await fn() } catch (e) { console.error(JSON.stringify({ level: "error", event: "tick_failed", name, error: (e as Error).name, message: (e as Error).message?.slice(0, 200) })) }
  }
  // Satu putaran berjalan pada satu waktu; sinyal yang tiba di tengah putaran memicu putaran berikutnya.
  const loop = (name: string, fn: () => Promise<unknown>) => {
    let [busy, again] = [false, false]
    const run = async () => {
      if (stopped) return
      if (busy) { again = true; return }
      busy = true
      do { again = false; await guard(name, fn)() } while (again && !stopped)
      busy = false
    }
    return run
  }
  const ingest = loop("ingest", drainIngest)
  const jobs = loop("jobs", drainJobs)
  const every = (ms: number, name: string, fn: () => Promise<unknown>) => { const l = loop(name, fn); void l(); return setInterval(l, ms) }

  const connect = async () => {
    const c = new pg.Client({ connectionString: cfg.systemUrl })
    c.on("error", () => { if (!stopped) setTimeout(() => void connect().catch(() => {}), 2000) })
    await c.connect()
    c.on("notification", () => { void ingest(); void jobs() })
    await c.query("listen tl_work")
    listener = c
  }
  let listener: pg.Client | undefined
  await connect()
  // Polling melengkapi LISTEN: pekerjaan yang tersisa setelah restart tetap ditemukan.
  const timers = [
    setInterval(ingest, 1000), setInterval(jobs, 2000), every(5000, "offline", () => detectOffline()), every(30_000, "deliver", () => deliverExternal()),
    every(10_000, "telegram", linkTelegram), every(60_000, "stuck", requeueStuck), every(60_000, "outbox", () => pruneOutbox()), every(3_600_000, "retention", () => retention()),
  ]
  void ingest(); void jobs()
  return async () => { stopped = true; timers.forEach(clearInterval); await listener?.end() }
}
