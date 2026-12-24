import { D, periodLoss, periodStart, reachedThreshold, str } from "@tradelogix/domain"
import { emit, externalFlows, notify, type Prisma, type Tx } from "@tradelogix/db"

type Snap = { observed_at: Date; balance: Prisma.Decimal; equity: Prisma.Decimal }

/** Periksa batas pemilik terhadap snapshot terbaru. Hasilnya hanya peringatan, tidak pernah perintah broker. */
export async function evaluateRisk(tx: Tx, account: { id: string; owner_id: string; alias: string }, snap: Snap) {
  if (Date.now() - +snap.observed_at > 120_000) return
  const rule = await tx.risk_settings.findFirst({ where: { account_id: account.id }, orderBy: { version: "desc" } })
  if (!rule) return
  const basis = rule.basis === "balance" ? "balance" : "equity"
  const day = periodStart(snap.observed_at, rule.timezone, rule.reset_min, "day")
  const week = periodStart(snap.observed_at, rule.timezone, rule.reset_min, "week")

  const lossSince = async (start: Date) => {
    const where = { account_id: account.id, resolution: { not: "latest" } }
    const first = (await tx.account_snapshots.findFirst({ where: { ...where, observed_at: { lte: start } }, orderBy: { observed_at: "desc" } }))
      ?? (await tx.account_snapshots.findFirst({ where: { ...where, observed_at: { gt: start } }, orderBy: { observed_at: "asc" } }))
    if (!first) return null
    const flows = (await externalFlows(tx, account.id, first.observed_at, snap.observed_at)).filter((f) => basis === "equity" || f.kind !== "credit")
    const net = flows.reduce((a, f) => a.plus(D(f.amount)), D(0))
    return { ...periodLoss({ start: first[basis], flows: net, now: snap[basis] }), start: str(first[basis]), flows: str(net), from: first.observed_at }
  }

  const checks: { key: string; period: string; limit: Prisma.Decimal | number | null; used: string | null; evidence: object }[] = []
  for (const [key, start, limit] of [["daily_loss", day, rule.daily_pct], ["weekly_loss", week, rule.weekly_pct]] as const) {
    const r = limit && (await lossSince(start))
    if (r) checks.push({ key, period: start.toISOString(), limit, used: r.pct && str(r.pct), evidence: { basis, start: r.start, flows: r.flows, now: str(snap[basis]), from: r.from } })
  }
  if (rule.max_dd_pct) {
    const dd = await drawdown(tx, account.id, basis, snap, rule.challenge as { ddMethod?: string } | null)
    if (dd) checks.push({ key: "max_drawdown", period: `v${rule.version}`, limit: rule.max_dd_pct, used: dd.pct, evidence: dd })
  }
  if (rule.max_trades) {
    const n = await tx.trades.count({ where: { account_id: account.id, deleted_at: null, opened_at: { gte: day } } })
    checks.push({ key: "max_trades", period: day.toISOString(), limit: rule.max_trades, used: String(n), evidence: { count: n } })
  }

  for (const c of checks) {
    const hit = c.used != null && c.limit != null ? reachedThreshold(c.used, c.limit) : null
    if (!hit) continue
    const seen = await tx.risk_violations.findMany({ where: { rule_id: rule.id, rule_key: c.key, period: c.period } })
    if (seen.some((v) => D(v.threshold).gte(hit))) continue
    await tx.risk_violations.create({ data: { rule_id: rule.id, rule_key: c.key, period: c.period, threshold: hit, observed: c.used!, evidence: { ...c.evidence, limit: str(c.limit!), ruleVersion: rule.version, at: snap.observed_at } as any } })
    await emit(tx, account.id, "risk.warning", { ruleId: rule.id, threshold: hit, observed: c.used! })
    await notify(tx, { ownerId: account.owner_id, accountId: account.id, kind: "risk_warning", dedup: `risk:${rule.id}:${c.key}:${c.period}:${hit}`, urgency: hit === 100 ? "critical" : "warning", href: "/risk",
      message: { id: `${account.alias}: pemakaian batas risiko mencapai ${hit}%`, en: `${account.alias}: risk limit usage reached ${hit}%` } })
  }
}

/** Puncak dikoreksi arus dana. Metode static mengacu ke modal awal, trailing ke puncak berjalan. */
async function drawdown(tx: Tx, accountId: string, basis: "equity" | "balance", snap: Snap, opts: { ddMethod?: string } | null) {
  const where = { account_id: accountId, resolution: { not: "latest" } }
  const first = await tx.account_snapshots.findFirst({ where, orderBy: { observed_at: "asc" } })
  if (!first) return null
  const flows = await externalFlows(tx, accountId, first.observed_at, snap.observed_at)
  const method = opts?.ddMethod === "static" ? "static" : "trailing"
  let [cum, peak, from] = [D(0), D(first[basis]), first.observed_at]
  for (const [i, end] of [...flows.map((f) => f.booked_at!), null].entries()) {
    if (method === "trailing") {
      const m = await tx.account_snapshots.aggregate({ _max: { [basis]: true } as any, where: { ...where, observed_at: { gte: from, ...(end ? { lt: end } : { lte: snap.observed_at }) } } })
      const top = (m._max as any)?.[basis]
      if (top != null && D(top).minus(cum).gt(peak)) peak = D(top).minus(cum)
    }
    if (end) { cum = cum.plus(D(flows[i].amount)); from = end }
  }
  if (peak.lte(0)) return null
  const now = D(snap[basis]).minus(cum)
  const loss = peak.minus(now)
  return { method, basis, peak: str(peak), adjustedNow: str(now), flows: str(cum), pct: str(loss.gt(0) ? loss.div(peak).times(100) : 0) }
}
