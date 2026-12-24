import { asSystem, cfg, emit, storage, wakeTerminal, type Prisma } from "@tradelogix/db"
import { applyBatch, lockAccount, remapTime } from "./ingest.ts"
import { commitImport, previewImport, type ImportParams } from "./imports.ts"
import { runInsight } from "./insight.ts"
import { JobError, renderReport, type ReportParams } from "./report.ts"

type Job = Prisma.jobsGetPayload<{}>
type Result = { key?: string; params?: object } | void
const DAY = 86_400_000

const handlers: Record<string, (job: Job, params: any) => Promise<Result>> = {
  async report(job, p: ReportParams) {
    const key = `jobs/${job.id}.${p.format}`
    await storage.put(key, await renderReport(p))
    return { key }
  },
  async import(job, p: ImportParams) {
    if (p.phase === "commit") { await commitImport(p); return }
    return previewImport(job.id, p)
  },
  insight: (job, p) => runInsight(job.owner_id, p),
  remap_time: (_, p) => remapTime(p.accountId),
  async ingest_retry(_, p) {
    await asSystem(async (tx) => {
      if (!(await lockAccount(tx, p.accountId))) throw new Error("akun sedang diproses")
      const batch = await tx.ingest_batches.findUniqueOrThrow({ where: { id: p.batchId } })
      if (batch.state !== "failed") return
      // Batch lama hanya boleh melengkapi, bukan menimpa pengamatan yang lebih baru.
      await applyBatch(tx, batch, true)
      await tx.ingest_batches.update({ where: { id: batch.id }, data: { state: "processed" } })
      await tx.broker_connections.update({ where: { account_id: p.accountId }, data: { status: "online", last_error: null, resync_from: new Date(Date.now() - 30 * DAY), resync_to: new Date() } })
    })
  },
  async export_data(job) {
    const key = `jobs/${job.id}.json`
    await storage.put(key, JSON.stringify(await exportOwner(job.owner_id), (_, v) => (typeof v === "bigint" ? v.toString() : v), 2))
    return { key }
  },
  delete_account: (job) => deleteOwner(job.owner_id),
}

export async function runNextJob(): Promise<boolean> {
  const [job] = await asSystem((tx) => tx.$queryRaw<Job[]>`
    update jobs set state = 'running', attempts = attempts + 1, updated_at = now() where id = (
      select id from jobs where state = 'queued' and kind <> 'resync' and (attempts = 0 or updated_at < now() - make_interval(secs => power(2, attempts)))
      order by created_at for update skip locked limit 1) returning *`)
  if (!job) return false
  try {
    const r = (await handlers[job.kind](job, job.params)) ?? {}
    await asSystem(async (tx) => {
      // Setelah penghapusan akun, baris pekerjaan ikut hilang.
      await tx.jobs.updateMany({ where: { id: job.id }, data: { state: "done", object_key: r.key, error_code: null, expires_at: r.key ? new Date(Date.now() + DAY) : null, ...(r.params ? { params: r.params as any } : {}) } })
      const accountId = (job.params as any).accountId
      if (job.kind === "report") await emit(tx, accountId, "report.ready", { jobId: job.id })
    })
  } catch (error) {
    const final = error instanceof JobError || job.attempts >= 5
    console.error(JSON.stringify({ level: "error", event: "job_failed", jobId: job.id, kind: job.kind, final, code: error instanceof JobError ? error.code : (error as Error)?.name }))
    if (cfg.env === "test" && !(error instanceof JobError)) console.error(error)
    await asSystem((tx) => tx.jobs.updateMany({ where: { id: job.id }, data: { state: final ? "failed" : "queued", error_code: error instanceof JobError ? error.code : "INTERNAL" } }))
  }
  return true
}

export const requeueStuck = () => asSystem((tx) => tx.jobs.updateMany({ where: { state: "running", kind: { not: "resync" }, updated_at: { lt: new Date(Date.now() - 10 * 60_000) } }, data: { state: "queued" } }))

async function exportOwner(ownerId: string) {
  return asSystem(async (tx) => ({
    exportedAt: new Date().toISOString(),
    profile: await tx.user_profiles.findUnique({ where: { owner_id: ownerId } }),
    accounts: await tx.trading_accounts.findMany({ where: { owner_id: ownerId }, omit: { login_hash: true }, include: {
      inv_deals_account_id: true, inv_orders_account_id: true, inv_positions_account_id: true, inv_balance_transactions_account_id: true,
      inv_trades_account_id: { include: { inv_trade_allocations_trade_id: true, inv_trade_tags_trade_id: { include: { rel_tag_id: true } } } },
      inv_risk_settings_account_id: { include: { inv_risk_violations_rule_id: true } }, inv_daily_statistics_account_id: true,
    } }),
    journals: await tx.trade_journals.findMany({ where: { owner_id: ownerId }, include: { inv_journal_revisions_journal_id: true, inv_trade_screenshots_journal_id: true } }),
    strategies: await tx.strategies.findMany({ where: { owner_id: ownerId }, include: { inv_strategy_rules_strategy_id: true } }),
    reflections: await tx.daily_reflections.findMany({ where: { owner_id: ownerId } }),
    sessions: await tx.trading_sessions.findMany({ where: { owner_id: ownerId } }),
    insights: await tx.insight_reports.findMany({ where: { owner_id: ownerId } }),
  }))
}

/**
 * Hapus data aktif dan objek privat. Baris users disisakan tanpa identitas sebagai daftar penghapusan,
 * sehingga pemulihan cadangan dapat mendeteksi akun yang harus dihapus lagi. Catatan tagihan dipertahankan.
 */
export async function deleteOwner(ownerId: string) {
  const keys = await asSystem(async (tx) => {
    const files = await tx.file_uploads.findMany({ where: { owner_id: ownerId }, select: { object_key: true } })
    const shots = await tx.trade_screenshots.findMany({ where: { rel_journal_id: { owner_id: ownerId } }, select: { object_key: true } })
    const jobs = await tx.jobs.findMany({ where: { owner_id: ownerId, object_key: { not: null } }, select: { object_key: true } })
    const own = { owner_id: ownerId }
    const acc = { rel_account_id: own }
    const conn = { rel_connection_id: { rel_broker_id: acc } }
    await tx.trade_screenshots.deleteMany({ where: { rel_journal_id: own } })
    await tx.journal_revisions.deleteMany({ where: { rel_journal_id: own } })
    await tx.trade_journals.deleteMany({ where: own })
    await tx.trade_tags.deleteMany({ where: { rel_trade_id: acc } })
    await tx.trade_allocations.deleteMany({ where: { rel_trade_id: acc } })
    await tx.risk_violations.deleteMany({ where: { rel_rule_id: acc } })
    for (const t of ["synchronization_logs", "synchronization_checkpoints", "ingest_batches"] as const) await (tx[t] as any).deleteMany({ where: conn })
    await tx.mt5_connections.deleteMany({ where: { rel_broker_id: acc } })
    for (const t of ["trades", "balance_transactions", "deals", "orders", "positions", "source_revisions", "account_snapshots", "daily_statistics", "outbox_events", "symbol_specs", "risk_settings", "insight_reports", "pairing_codes", "terminal_logins", "broker_connections"] as const) await (tx[t] as any).deleteMany({ where: acc })
    await tx.strategy_rules.deleteMany({ where: { rel_strategy_id: own } })
    for (const t of ["trading_accounts", "strategies", "trading_sessions", "emotions", "tags", "daily_reflections", "notifications", "file_uploads", "idempotency_records", "jobs", "user_profiles"] as const) await (tx[t] as any).deleteMany({ where: own })
    for (const t of ["auth_sessions", "auth_tokens", "mfa_factors", "auth_credentials"] as const) await (tx[t] as any).deleteMany({ where: { user_id: ownerId } })
    await tx.users.update({ where: { id: ownerId }, data: { email: `deleted+${ownerId}@invalid`, status: "deleted", role: "trader" } })
    return [...files, ...shots, ...jobs].map((x) => x.object_key!)
  })
  for (const k of keys) await storage.delete(k)
  await asSystem(wakeTerminal)
}
