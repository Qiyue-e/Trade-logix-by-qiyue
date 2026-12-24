"use client"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { MetricValue, TradesTable } from "@/components/bits"
import { ChartCard, SeriesChart } from "@/components/charts"
import { Filters } from "@/components/filters"
import type { Analytics, JournalRow, Position } from "@/components/metrics"
import { StateBadge } from "@/components/shell"
import { Badge, Card, Definition, Empty, LinkButton, Load, Money, Notice, PageHead, Segmented, Side, Skeleton, Stat, Table } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { ago, dateTime, num, priceFormat } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

export default function Dashboard() {
  const { t } = useT()
  const { account, accounts } = useScope()
  if (!account) return <Empty title={accounts.length ? t("Akun tidak ditemukan", "Account not found") : t("Belum ada akun trading", "No trading account yet")} action={<><LinkButton kind="primary" href="/connect">{t("Hubungkan MT5", "Connect MT5")}</LinkButton><LinkButton href="/accounts?new=manual">{t("Buat jurnal manual", "Create a manual journal")}</LinkButton></>}>{accounts.length ? t("Tautan ini menunjuk ke akun yang tidak dapat Anda buka. Pilih akun di atas.", "This link points to an account you cannot open. Choose one above.") : t("Hubungkan terminal agar transaksi masuk sendiri, atau catat manual.", "Connect your terminal to import trades automatically, or log them by hand.")}</Empty>
  return <Overview key={account.id} />
}

function Overview() {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const id = s.accountId
  const details = useDetails(id)
  const stats = useQuery({ queryKey: ["account", id, "analytics", s.filters], queryFn: () => api<Analytics>("GET", `/accounts/${id}/analytics${qs({ ...s.filters, timezone: me.timezone })}`), placeholderData: keepPreviousData })
  const positions = useQuery({ queryKey: ["account", id, "positions"], queryFn: () => api<{ items: Position[]; asOf: string }>("GET", `/accounts/${id}/positions`) })
  const recent = useQuery({ queryKey: ["journal-list", id, "recent"], queryFn: () => api<{ items: JournalRow[] }>("GET", `/accounts/${id}/journal${qs({ limit: 6 })}`) })
  const todo = useQuery({ queryKey: ["journal-list", id, "todo"], queryFn: () => api<{ items: JournalRow[]; total: number }>("GET", `/accounts/${id}/journal${qs({ limit: 5, reviewed: "no", state: "closed" })}`) })
  const [mode, setMode] = useState<"booked" | "balance" | "equity">("booked")
  const filtered = !!(s.symbol || s.strategy)
  const whole = filtered ? <Badge>{t("Seluruh akun", "Whole account")}</Badge> : undefined
  return (
    <Load q={details} skeleton={<><div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-72" /></>}>{(d) => {
      const c = d.currency
      const series = !stats.data ? [] : mode === "booked" ? stats.data.metrics.series.booked : stats.data.metrics.series.account.map((p) => ({ at: p.at, value: p[mode] }))
      const none = <span className="text-sm font-normal text-mute">{t("Belum diketahui", "Not known yet")}</span>
      return (
        <div>
          <PageHead title={d.alias} sub={<span className="flex flex-wrap items-center gap-2"><StateBadge state={d.state} />{d.snapshot ? <span>{t("Data", "Data from")} {dateTime(d.snapshot.at, lang, me.timezone)} ({ago(d.snapshot.at, lang)})</span> : d.source === "manual" && <span>{t("Nilai dihitung dari trade yang Anda catat.", "Values come from the trades you log.")}</span>}</span>} />
          <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {d.source === "mt5" ? <>
              <Stat label={t("Saldo", "Balance")} sub={whole}>{d.snapshot ? <Money value={d.snapshot.balance} currency={c} /> : none}</Stat>
              <Stat label={t("Ekuitas", "Equity")} sub={whole}>{d.snapshot ? <Money value={d.snapshot.equity} currency={c} /> : none}</Stat>
              <Stat label={t("P/L berjalan", "Floating P/L")} sub={whole}>{d.snapshot ? <Money value={d.snapshot.floating} currency={c} signed icon /> : none}</Stat>
            </> : <Stat label={t("P/L total", "Total P/L")}><Money value={d.booked.total} currency={c} signed icon /></Stat>}
            <Stat label={t("P/L hari ini", "P/L today")} sub={whole}><Money value={d.booked.day} currency={c} signed icon /></Stat>
            {d.source === "manual" && <><Stat label={t("P/L pekan ini", "P/L this week")}><Money value={d.booked.week} currency={c} signed icon /></Stat><Stat label={t("P/L bulan ini", "P/L this month")}><Money value={d.booked.month} currency={c} signed icon /></Stat></>}
          </div>
          <Filters />
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8"><Load q={stats} skeleton={<Skeleton className="h-80" />}>{(a) => (
              <ChartCard title={mode === "booked" ? t("P/L buku kumulatif", "Cumulative booked P/L") : mode === "balance" ? t("Saldo", "Balance") : t("Ekuitas", "Equity")}
                actions={d.source === "mt5" && <Segmented label={t("Isi grafik", "Chart series")} value={mode} onChange={setMode} options={[["booked", t("Hasil", "Result")], ["balance", t("Saldo", "Balance")], ["equity", t("Ekuitas", "Equity")]]} />}
                note={mode !== "booked" && filtered ? t("Saldo dan ekuitas mencakup seluruh akun. Filter instrumen dan strategi tidak berlaku di sini.", "Balance and equity cover the whole account. Instrument and strategy filters do not apply here.") : undefined}
                head={[t("Waktu", "Time"), c]} rows={series.slice(-300).toReversed().map((p) => [dateTime(p.at, lang, me.timezone), <Money key="v" value={p.value} currency={c} signed={mode === "booked"} />])}>
                <SeriesChart points={series} currency={c} zeroLine={mode === "booked"} />
              </ChartCard>)}</Load></div>
            <Card className="lg:col-span-4" title={t("Perlu diulas", "To review")} actions={todo.data && todo.data.total > 0 && <span className="text-sm text-mute tabular-nums">{todo.data.total}</span>}>
              <Load q={todo}>{(r) => r.items.length ? <><ul className="divide-y divide-line">{r.items.map((x) => <li key={x.id}><LinkButton kind="ghost" href={s.href(`/trades/${x.id}`)} className="h-auto w-full !justify-between !px-0 !py-2.5 !font-normal hover:!bg-transparent"><span><span className="block font-medium text-ink">{x.symbol}</span><span className="block text-xs text-mute"><Side side={x.side} /> · {x.closedAt && ago(x.closedAt, lang)}</span></span><Money value={x.net} currency={c} signed /></LinkButton></li>)}</ul><LinkButton kind="primary" className="mt-3 w-full" href={s.href(`/trades/${r.items[0].id}`)}>{t("Lengkapi ulasan", "Complete a review")}</LinkButton></> : <Empty title={t("Semua trade sudah diulas", "All trades are reviewed")} />}</Load>
            </Card>
            <Card className="lg:col-span-12" title={t("Ringkasan periode", "Period summary")} note={stats.data?.coverage === "partial" ? t("Histori belum lengkap. Angka dapat berubah.", "History is incomplete. Figures may change.") : undefined}>
              <Load q={stats}>{({ metrics: m }) => m.stats ? <Definition items={[
                [t("P/L buku", "Booked P/L"), <Money key="a" value={m.booked} currency={c} signed />], ...(d.source === "mt5" ? [[t("P/L pekan ini", "P/L this week"), <Money key="w" value={d.booked.week} currency={c} signed />], [t("P/L bulan ini", "P/L this month"), <Money key="b" value={d.booked.month} currency={c} signed />]] as [string, React.ReactNode][] : []),
                [t("Trade selesai", "Closed trades"), num(m.stats.count, lang)], ["Win rate", <MetricValue key="c" m={m.stats.winRate} suffix="%" max={1} />], ["Profit factor", <MetricValue key="d" m={m.stats.profitFactor} />],
                [t("Expectancy per trade", "Expectancy per trade"), <MetricValue key="e" m={m.stats.expectancy} currency={c} signed />], [t("Rata-rata imbalan : risiko", "Average reward : risk"), <MetricValue key="f" m={m.stats.avgPlanRatio} />], [t("Drawdown maksimum", "Max drawdown"), <MetricValue key="g" m={m.maxDrawdown} suffix="%" />],
                [t("Menang beruntun", "Win streak"), num(m.stats.maxWinStreak, lang)], [t("Rugi beruntun", "Loss streak"), num(m.stats.maxLossStreak, lang)],
              ]} /> : <Notice tone="warn">{t("Statistik ditahan sampai data akun selesai diperiksa.", "Statistics are on hold until the account data is reviewed.")}</Notice>}</Load>
            </Card>
            {d.source === "mt5" && <Card className="lg:col-span-12" title={t("Posisi berjalan", "Open positions")} actions={<LinkButton small kind="ghost" href={s.href("/positions")}>{t("Lihat semua", "View all")}</LinkButton>}>
              <Load q={positions}>{(p) => p.items.length ? <Table label={t("Posisi berjalan", "Open positions")}><thead><tr><th scope="col">{t("Instrumen", "Instrument")}</th><th scope="col">Lot</th><th scope="col">SL</th><th scope="col">TP</th><th scope="col" className="!text-right">{t("P/L berjalan", "Floating P/L")}</th></tr></thead><tbody>{p.items.slice(0, 5).map((x) => { const price = priceFormat(lang, x.entryPrice, x.price, x.sl, x.tp); return <tr key={x.positionRef}><td className="font-medium">{x.symbol} <span className="font-normal text-mute"><Side side={x.side} /></span></td><td className="tabular-nums">{num(x.volume, lang, 2)}</td><td className="tabular-nums">{x.sl ? price(x.sl) : <span className="text-warn">{t("Tanpa SL", "No SL")}</span>}</td><td className="tabular-nums">{x.tp ? price(x.tp) : t("Tidak ada", "None")}</td><td className="text-right"><Money value={x.floating} currency={c} signed icon /></td></tr> })}</tbody></Table> : <p className="text-mute">{d.snapshot ? t("Tidak ada posisi berjalan.", "No open positions.") : t("Belum diketahui. Menunggu data dari terminal.", "Not known yet. Waiting for the terminal.")}</p>}</Load>
            </Card>}
            <Card className="lg:col-span-12" title={t("Aktivitas terkini", "Recent activity")} actions={<LinkButton small kind="ghost" href={s.href("/journal")}>{t("Buka jurnal", "Open journal")}</LinkButton>}>
              <Load q={recent}>{(r) => r.items.length ? <TradesTable label={t("Aktivitas terkini", "Recent activity")} rows={r.items} currency={c} /> : <Empty title={t("Belum ada transaksi", "No trades yet")} />}</Load>
            </Card>
          </div>
        </div>
      )
    }}</Load>
  )
}
