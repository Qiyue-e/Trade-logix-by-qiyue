import { PLANS, type Plan, type PlanId } from "@tradelogix/domain"
import { cfg, type Tx } from "@tradelogix/db"

export async function currentPlan(tx: Tx, ownerId: string): Promise<{ plan: PlanId; state: string; validTo: Date | null; pending: string | null }> {
  const s = await tx.subscriptions.findUnique({ where: { owner_id: ownerId } })
  const now = new Date()
  const pending = (s?.limits as any)?.pendingPlan ?? null
  const live = s && s.plan !== "free" && ((s.valid_to && s.valid_to > now) || (s.grace_to && s.grace_to > now))
  return live ? { plan: s.plan as PlanId, state: s.status, validTo: s.valid_to, pending } : { plan: "free", state: pending ? "pending" : "active", validTo: null, pending }
}

/** Selama penagihan belum dibuka, format laporan tidak dibatasi paket tetapi beta tetap satu akun MT5 aktif. */
export async function effectiveLimits(tx: Tx, ownerId: string): Promise<Plan> {
  if (!cfg.billingEnabled) return { ...PLANS.free, formats: ["csv", "xlsx", "pdf"], email: true, telegram: true, aiPerMonth: cfg.aiEnabled ? 4 : 0, mt5Accounts: Number(process.env.MT5_MAX_ACTIVE_ACCOUNTS || 1) }
  return PLANS[(await currentPlan(tx, ownerId)).plan]
}
