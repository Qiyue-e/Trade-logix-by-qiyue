"use client"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { MetricValue } from "@/components/bits"
import { BarsChart, ChartCard } from "@/components/charts"
import { Filters } from "@/components/filters"
import type { Analytics, Metric } from "@/components/metrics"
import { Badge, Card, Definition, Empty, LinkButton, Load, Money, Notice, PageHead, Segmented, Skeleton, Table } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { addDays, dateTime, dayLabel, duration, num } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

const bucket = (k: string) => k.replace(">=", "≥ ").replace("..", "–").replace("-1", "−1")
const GROUPS = ["symbol", "strategy", "session", "day", "hour", "side", "lot", "duration", "emotion"] as const
type Group = (typeof GROUPS)[number]
export default function AnalyticsPage() {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const id = s.accountId
  const { data: d } = useDetails(id)
  const g = useSearchParams().get("group") as Group | null
  const group: Group = g && GROUPS.includes(g) ? g : "symbol"
  const q = useQuery({ queryKey: ["account", id, "analytics", s.filters, group], enabled: !!id, placeholderData: keepPreviousData, queryFn: () => api<Analytics>("GET", `/accounts/${id}/analytics${qs({ ...s.filters, timezone: me.timezone, groupBy: group })}`) })
  if (!id) return <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} />
  const c = d?.currency ?? s.account?.currency ?? "USD"
  const names: Record<Group, string> = { symbol: t("Instrumen", "Instrument"), strategy: t("Strategi", "Strategy"), session: t("Sesi", "Session"), day: t("Hari", "Weekday"), hour: t("Jam", "Hour"), side: t("Arah", "Side"), lot: "Lot", duration: t("Durasi", "Duration"), emotion: t("Emosi", "Emotion") }
  const label = (k: string) => (k === "—" ? t("Tanpa data", "Not set") : group === "day" ? dayLabel(addDays("2024-01-01", +k - 1), lang, { weekday: "long" }) : group === "side" ? (k === "buy" ? t("Beli", "Buy") : t("Jual", "Sell")) : group === "hour" ? `${k}:00` : group === "duration" ? bucket(k) : k)
  // Angka dapat ditelusuri: daftar jurnal menerima ID transaksi penyusunnya.
  const open = (ids: string[], text: React.ReactNode) => (ids.length ? <Link className="text-link underline underline-offset-2" href={s.href("/journal", { ids: ids.slice(0, 100).join(",") })}>{text}</Link> : text)
  const metric = (m: Metric, o?: { suffix?: string; currency?: string; signed?: boolean }) => <MetricValue m={m} {...o} />
  return (
    <>
      <PageHead title={t("Analitik", "Analytics")} sub={t(`Dihitung dari trade selesai menurut zona ${me.timezone}.`, `Based on closed trades in ${me.timezone}.`)} />
      <Filters />
      <Load q={q} skeleton={<Skeleton className="h-96" />}>{({ metrics: m, sample, coverage }) => {
        if (!m.stats) return <Notice tone="warn" title={t("Statistik ditahan", "Statistics on hold")}>{t("Saldo dan histori belum cocok. Statistik kembali setelah pemeriksaan selesai.", "Balance and history do not match. Statistics return once the check passes.")}</Notice>
        const x = m.stats
        const groups = m.groups ?? []
        return <div className="space-y-4">
          {coverage === "partial" && <Notice tone="warn">{t(`Histori belum lengkap: ${m.reviewCount} trade perlu diperiksa, ${m.uncertainDates} deal tanpa tanggal pasti.`, `History is incomplete: ${m.reviewCount} trades need review, ${m.uncertainDates} deals have no certain date.`)}</Notice>}
          {sample > 0 && sample < 30 && <Notice tone="info">{t(`Sampel baru ${sample} trade. Di bawah 30, hasil mudah berubah karena kebetulan.`, `Only ${sample} trades in the sample. Below 30, results swing easily by chance.`)}</Notice>}
          <Card title={t(`Hasil dari ${num(sample, lang)} trade`, `Results from ${num(sample, lang)} trades`)}><Definition items={[
            [t("P/L bersih", "Net P/L"), <Money key="1" value={x.net} currency={c} signed />], ["Win rate", metric(x.winRate, { suffix: "%" })], ["Profit factor", metric(x.profitFactor)], ["Expectancy", metric(x.expectancy, { currency: c, signed: true })],
            [t("Menang / rugi / impas", "Win / loss / even"), `${x.wins} / ${x.losses} / ${x.breakeven}`], [t("Rata-rata untung", "Average win"), metric(x.avgWin, { currency: c, signed: true })], [t("Rata-rata rugi", "Average loss"), metric(x.avgLoss, { currency: c, signed: true })],
            [t("Trade terbaik", "Best trade"), open(x.best.ids, metric(x.best, { currency: c, signed: true }))], [t("Trade terburuk", "Worst trade"), open(x.worst.ids, metric(x.worst, { currency: c, signed: true }))],
            [t("Beruntun menang / rugi", "Win / loss streak"), `${x.maxWinStreak} / ${x.maxLossStreak}`], [t("Imbalan : risiko rencana", "Planned reward : risk"), <span key="p">{metric(x.avgPlanRatio)}{x.avgPlanRatio.n !== undefined && <span className="ml-1 text-xs font-normal text-mute">n={x.avgPlanRatio.n}</span>}</span>], [t("R rata-rata", "Average R"), <span key="r">{metric(x.avgR)}{x.avgR.n !== undefined && <span className="ml-1 text-xs font-normal text-mute">n={x.avgR.n}</span>}</span>],
            [t("Median durasi", "Median duration"), x.medianDurationMs === null ? metric({ value: null, reason: "NO_SAMPLE" }) : duration(x.medianDurationMs, lang)], [t("Skor disiplin", "Discipline score"), metric(m.disciplineAvg)],
          ]} /></Card>
          <Card title={t("Kinerja akun", "Account performance")} note={s.symbol || s.strategy ? t("Seluruh akun. Filter instrumen dan strategi tidak berlaku pada kelompok ini, kecuali recovery factor.", "Whole account. Instrument and strategy filters do not apply to this group, except recovery factor.") : t("Imbal hasil dihitung tanpa pengaruh deposit dan penarikan.", "Return excludes the effect of deposits and withdrawals.")}><Definition items={[
            [t("Imbal hasil akun", "Account return"), metric(m.accountReturn, { suffix: "%" })], [t("Drawdown maksimum", "Max drawdown"), <span key="dd">{metric(m.maxDrawdown, { suffix: "%" })}{m.maxDrawdown.from && <span className="block text-xs font-normal text-mute">{dateTime(m.maxDrawdown.from, lang, me.timezone)}</span>}</span>],
            ["Recovery factor", metric(m.recoveryFactor)], [`Sharpe`, metric(m.sharpe)], [`Sortino`, metric(m.sortino)], [t("Hari perdagangan", "Trading days"), num(m.tradingDays, lang)],
          ]} /></Card>
          <div className="overflow-x-auto"><Segmented label={t("Kelompokkan menurut", "Group by")} value={group} onChange={(v) => s.set({ group: v })} options={GROUPS.map((k) => [k, names[k]])} /></div>
          <ChartCard title={t(`P/L bersih menurut ${names[group].toLowerCase()}`, `Net P/L by ${names[group].toLowerCase()}`)} head={[names[group], t("P/L bersih", "Net P/L")]} rows={groups.map((r) => [label(r.key), <Money key="v" value={r.net} currency={c} signed />])}>
            <BarsChart currency={c} rows={groups.slice(0, 24).map((r) => ({ key: r.key, label: label(r.key), value: r.net, detail: `${r.count} trade` }))} />
          </ChartCard>
          {groups.length > 0 && <Card title={t("Perbandingan segmen", "Segment comparison")} note={groups.some((r) => r.small) ? t("Segmen dengan kurang dari 30 trade diberi tanda sampel kecil.", "Segments with fewer than 30 trades are marked as small samples.") : undefined}><Table label={t("Perbandingan segmen", "Segment comparison")}><thead><tr>{[names[group], "Trade", t("Porsi", "Share"), "Win rate", "Profit factor", "Expectancy"].map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col" className="!text-right">{t("P/L bersih", "Net P/L")}</th></tr></thead><tbody>{groups.map((r) => <tr key={r.key} className="tabular-nums"><td>{label(r.key)}{r.small && <span className="ml-2"><Badge>{t("Sampel kecil", "Small sample")}</Badge></span>}</td><td>{open(r.tradeIds, num(r.count, lang))}</td><td>{num(r.share, lang)}%</td><td>{metric(r.winRate, { suffix: "%" })}</td><td>{metric(r.profitFactor)}</td><td>{metric(r.expectancy, { currency: c, signed: true })}</td><td className="text-right"><Money value={r.net} currency={c} signed icon /></td></tr>)}</tbody></Table></Card>}
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title={t("Distribusi R", "R distribution")} note={t("R membandingkan hasil dengan risiko awal. Trade tanpa risiko awal tidak dihitung.", "R compares the result with initial risk. Trades without initial risk are left out.")} head={["R", "Trade"]} rows={x.count ? m.rMultiples.map((r) => [r.key === "—" ? t("Tanpa risiko awal", "No initial risk") : bucket(r.key), num(r.count, lang)]) : []}><BarsChart rows={m.rMultiples.filter((r) => r.key !== "—").map((r) => ({ key: r.key, label: bucket(r.key), value: r.count, detail: "trade" }))} /></ChartCard>
            <ChartCard title={t("Distribusi durasi", "Duration distribution")} head={[t("Durasi", "Duration"), "Trade"]} rows={x.count ? m.durations.map((r) => [bucket(r.key), num(r.count, lang)]) : []}><BarsChart rows={m.durations.map((r) => ({ key: r.key, label: bucket(r.key), value: r.count, detail: "trade" }))} /></ChartCard>
          </div>
          {m.revengeCandidates.length > 0 && <Revenge items={m.revengeCandidates as { id?: string; after?: string }[]} />}
        </div>
      }}</Load>
    </>
  )
}
function Revenge({ items }: { items: any[] }) {
  const { t } = useT()
  const s = useScope()
  const ids = [...new Set(items.map((x) => (typeof x === "string" ? x : (x.id ?? x.tradeId))).filter(Boolean))] as string[]
  return <Notice tone="info" title={t(`${ids.length} trade dibuka cepat dengan lot lebih besar setelah rugi`, `${ids.length} trades opened quickly with a larger lot after a loss`)} actions={<LinkButton small href={s.href("/journal", { ids: ids.slice(0, 100).join(",") })}>{t("Periksa", "Check them")}</LinkButton>}>{t("Ini hanya kandidat untuk ditinjau, bukan kesimpulan tentang emosi Anda.", "These are only candidates to look at, not a verdict on your emotions.")}</Notice>
}
