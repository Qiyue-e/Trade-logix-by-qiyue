import { randomUUID } from "node:crypto"
import type { Tx } from "./index.ts"

/**
 * Simpan peristiwa siaran dalam transaksi yang sama dengan perubahannya. Kunci baris akun membuat
 * nomor urut tanpa celah, dan pg_notify baru terkirim setelah commit.
 */
export async function emit(tx: Tx, accountId: string, type: string, data: Record<string, unknown>): Promise<number> {
  const [{ stream_seq: seq }] = await tx.$queryRaw<{ stream_seq: bigint }[]>`
    update trading_accounts set stream_seq = stream_seq + 1 where id = ${accountId}::uuid returning stream_seq`
  const payload = { type, accountId, seq: Number(seq), eventId: randomUUID(), at: new Date().toISOString(), data }
  await tx.outbox_events.create({ data: { account_id: accountId, topic: type, seq, payload: payload as any, attempts: 0 } })
  await tx.$executeRaw`select pg_notify('tl_events', ${accountId})`
  return Number(seq)
}

export const wakeWorker = (tx: Tx) => tx.$executeRaw`select pg_notify('tl_work', '')`

export const wakeTerminal = (tx: Tx) => tx.$executeRaw`select pg_notify('tl_terminal', '')`

export async function enqueue(tx: Tx, ownerId: string, kind: string, params: object) {
  const job = await tx.jobs.create({ data: { owner_id: ownerId, kind, params: params as any, state: "queued" } })
  await wakeWorker(tx)
  return job
}

/** Pesan dalam aplikasi sekali per kunci. Mengembalikan false bila sudah pernah dibuat. */
export async function notify(tx: Tx, p: { ownerId: string; accountId?: string; kind: string; dedup: string; message: { id: string; en: string }; href?: string; urgency?: "info" | "warning" | "critical" }): Promise<boolean> {
  const [row] = await tx.notifications.createManyAndReturn({
    data: [{ owner_id: p.ownerId, dedup_key: p.dedup, channel: "app", kind: p.kind, state: "unread",
      data: { message: p.message, href: p.href ?? null, urgency: p.urgency ?? "info", accountId: p.accountId ?? null } }],
    skipDuplicates: true,
  })
  if (!row) return false
  if (p.accountId) await emit(tx, p.accountId, "notification.created", { notificationId: row.id })
  return true
}

export const audit = (tx: Tx, p: { actor: string | null; action: string; type: string; key: string; requestId: string; reason?: string; metadata?: object }) =>
  tx.audit_logs.createMany({ data: [{ actor_id: p.actor, action: p.action, object_type: p.type, object_key: p.key, request_id: p.requestId, reason: p.reason, metadata: p.metadata as any }] })
