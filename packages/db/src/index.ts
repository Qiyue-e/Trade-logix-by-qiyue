import { PrismaPg } from "@prisma/adapter-pg"
import { Prisma, PrismaClient } from "../generated/client.ts"
import { cfg } from "./config.ts"

export { Prisma }
export type Tx = Prisma.TransactionClient
export * from "./config.ts"
export * from "./crypto.ts"
export * from "./events.ts"
export * from "./storage.ts"
export * from "./mail.ts"
export * from "./queries.ts"
export * from "./metrics.ts"
export * from "./setup.ts"

// Adapter Prisma membaca dan menulis timestamptz tanpa offset, jadi sesi wajib UTC apa pun zona servernya.
const clients = new Map<string, PrismaClient>()
const client = (url: string) => {
  let c = clients.get(url)
  if (!c) clients.set(url, (c = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 10, options: "-c timezone=UTC" }) })))
  return c
}
const opts = { maxWait: 10_000, timeout: 60_000 }

/** Transaksi atas nama satu pemilik. Konteks hanya hidup di dalam transaksi sehingga aman bagi pool. */
export const asOwner = <T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
  client(cfg.databaseUrl).$transaction(async (tx) => {
    await tx.$executeRaw`select set_config('app.user_id', ${userId}, true)`
    return fn(tx)
  }, opts)

/** Transaksi sistem untuk autentikasi, konektor, pekerja, dan admin. Pemanggil wajib memvalidasi pemilik. */
export const asSystem = <T>(fn: (tx: Tx) => Promise<T>, isolationLevel?: "RepeatableRead"): Promise<T> =>
  client(cfg.systemUrl).$transaction(fn, { ...opts, isolationLevel })

export const closeDb = async () => { await Promise.all([...clients.values()].map((c) => c.$disconnect())); clients.clear() }

export const isUniqueViolation = (e: unknown): boolean => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
