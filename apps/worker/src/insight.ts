import { D, FORMULA_VERSION } from "@tradelogix/domain"
import { accountMetrics, asSystem, cfg, closedTrades, type Prisma } from "@tradelogix/db"
import { JobError } from "./report.ts"

export const MIN_TRADES = 30
export type Fact = { id: string; label: string; numbers: string[]; tradeIds: string[] }
type Finding = { factIds: string[]; text: string }

const round = (v: string | null) => (v === null ? null : D(v).toDecimalPlaces(2).toFixed())

/** Hanya agregat bernomor yang keluar dari server. ID trade, komentar, gambar, dan identitas tetap di dalam. */
export async function collectFacts(accountId: string, from: Date, to: Date) {
  return asSystem(async (tx) => {
    const account = await tx.trading_accounts.findUniqueOrThrow({ where: { id: accountId } })
    const facts: Fact[] = []
    const add = (label: string, numbers: (string | number | null)[], tradeIds: string[] = []) => { if (numbers.every((n) => n !== null)) facts.push({ id: `F${facts.length + 1}`, label, numbers: numbers.map(String), tradeIds }) }
    const trades = await closedTrades(tx, accountId, { from, to })
    let base: Awaited<ReturnType<typeof accountMetrics>> | null = null
    for (const g of ["symbol", "side", "session", "duration", "day"] as const) {
      const m = await accountMetrics(tx, account, { from, to }, "Asia/Jakarta", g)
      base ??= m
      for (const x of m.groups ?? []) if (x.labelled && x.count >= 5) add(`${g}=${x.key}: count, win rate %, expectancy ${account.currency}`, [x.count, round(x.winRate.value), round(x.expectancy.value)], x.tradeIds)
    }
    const s = base!.stats
    if (!s) throw new JobError("DATA_ON_HOLD")
    if (s.count < MIN_TRADES) throw new JobError("INSUFFICIENT_SAMPLE")
    add("all: count, win rate %, expectancy", [s.count, round(s.winRate.value), round(s.expectancy.value)], trades.map((t) => t.id))
    if (base!.revengeCandidates.length) add("opened within 10 minutes of a loss with >1.5x median size: count", [base!.revengeCandidates.length], base!.revengeCandidates)
    const unreviewed = trades.filter((t) => !t.inv_trade_journals_trade_id?.reviewed_at)
    add("trades without a review: count", [unreviewed.length], unreviewed.map((t) => t.id))
    return { facts, count: s.count, seq: Number(account.stream_seq) }
  })
}

const ADVICE = /\b(beli|jual|buy|sell|entry now|open a position|buka posisi|pasti|dijamin|guarantee[ds]?|will profit)\b/i
/** Setiap angka dalam klaim harus ada pada fakta yang dirujuk. Arahan transaksi dan jaminan hasil ditolak. */
export function acceptFinding(f: Finding, facts: Map<string, Fact>): boolean {
  const cited = f.factIds.map((id) => facts.get(id))
  if (!cited.length || cited.some((x) => !x) || ADVICE.test(f.text)) return false
  const allowed = cited.flatMap((x) => [...x!.numbers, ...(x!.label.match(/\d+(\.\d+)?/g) ?? [])]).map((n) => D(n).abs().toFixed())
  const used = f.text.replaceAll(/F\d+/g, "").match(/\d+(?:[.,]\d+)?/g) ?? []
  return used.every((n) => allowed.includes(D(n.replace(",", ".")).toFixed()))
}

const schema = {
  type: "object", additionalProperties: false, required: ["findings"],
  properties: { findings: { type: "array", items: { type: "object", additionalProperties: false, required: ["factIds", "text"], properties: { factIds: { type: "array", items: { type: "string" } }, text: { type: "string" } } } } },
}

async function askModel(facts: Fact[], language: string): Promise<Finding[]> {
  const r = await fetch(`${cfg.aiUrl}/v1/messages`, {
    method: "POST", signal: AbortSignal.timeout(90_000),
    headers: { "content-type": "application/json", "x-api-key": cfg.aiKey, "anthropic-version": "2026-10-21" },
    body: JSON.stringify({
      model: cfg.aiModel, max_tokens: 4096,
      system: `You summarise a trader's own statistics for reflection. Write up to 5 findings in ${language === "en" ? "English" : "Indonesian"}. Each finding cites factIds and uses only numbers copied exactly from those facts. Never compute new numbers, never recommend an instrument, direction or trade, never promise results. Suggest what to review in the journal.`,
      messages: [{ role: "user", content: JSON.stringify(facts.map(({ id, label, numbers }) => ({ id, label, numbers }))) }],
      output_config: { format: { type: "json_schema", schema } },
    }),
  })
  if (!r.ok) throw new Error(`Penyedia AI menjawab ${r.status}`)
  const body: any = await r.json()
  if (body.stop_reason !== "end_turn") throw new JobError("AI_NO_USABLE_OUTPUT")
  return JSON.parse(body.content.findLast((c: any) => c.type === "text").text).findings
}

export async function runInsight(ownerId: string, p: { accountId: string; from: string; to: string }) {
  const consent = () => asSystem((tx) => tx.user_profiles.findUniqueOrThrow({ where: { owner_id: ownerId } }))
  const profile = await consent()
  if (!profile.ai_consent_at) throw new JobError("AI_CONSENT_REQUIRED")
  if (!cfg.aiEnabled) throw new JobError("AI_DISABLED")
  const { facts, count, seq } = await collectFacts(p.accountId, new Date(p.from), new Date(p.to))
  const known = new Map(facts.map((f) => [f.id, f]))
  const findings = (await askModel(facts, profile.locale)).filter((f) => acceptFinding(f, known))
  if (!(await consent()).ai_consent_at) throw new JobError("AI_CONSENT_REVOKED")
  await asSystem((tx) => tx.insight_reports.create({ data: {
    owner_id: ownerId, account_id: p.accountId, period_start: new Date(p.from), period_end: new Date(p.to), formula_version: FORMULA_VERSION, consent_at: profile.ai_consent_at!,
    evidence: { facts, count, sourceSeq: seq } as unknown as Prisma.InputJsonValue, result: { findings } as unknown as Prisma.InputJsonValue,
  } }))
}
