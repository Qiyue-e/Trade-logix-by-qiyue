"use client"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { TradesTable } from "@/components/bits"
import type { Trade } from "@/components/metrics"
import { Button, Card, Empty, IconButton, LinkButton, Load, Money, PageHead, Select, Skeleton, Stat, Table, cx } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { addDays, dayLabel, localDay, money, monthStart, num, signOf, toUtc, weekStart } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Day = { day: string; pnl: string; count: number; wins: number; coverage: "full" | "partial" }
type Detail = { total: string; closed: Trade[]; openCosts: string; rows: { at: string | null; amount: string; source: string; ref: string; symbol: string | null; label: string; tradeId: string | null }[] }
// Penjumlahan string desimal tanpa float.
const add = (xs: string[]) => { const n = xs.reduce((a, x) => { const neg = x.startsWith("-"); const [i, f = ""] = x.replace("-", "").split("."); const v = BigInt(i + f.padEnd(16, "0").slice(0, 16)); return neg ? a - v : a + v }, 0n); const s = (n < 0n ? -n : n).toString().padStart(17, "0"); return `${n < 0n ? "-" : ""}${s.slice(0, -16)}.${s.slice(-16)}` }

export default function Calendar() {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const sp = useSearchParams()
  const id = s.accountId
  const { data: d } = useDetails(id)
  const today = localDay(Date.now(), me.timezone)
  const m = sp.get("month")
  const first = m && /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : monthStart(today)
  const next = monthStart(first, 1)
  const start = weekStart(first)
  const weeks = Math.ceil((Date.parse(next) - Date.parse(start)) / (7 * 86_400_000))
  const selected = sp.get("day") ?? ""
  const extra = { symbol: s.symbol || undefined, strategyId: s.strategy || undefined, timezone: me.timezone }
  const q = useQuery({ queryKey: ["account", id, "calendar", first, extra], enabled: !!id, placeholderData: keepPreviousData, queryFn: () => api<{ items: Day[] }>("GET", `/accounts/${id}/calendar${qs({ from: toUtc(start, me.timezone), to: toUtc(addDays(start, weeks * 7), me.timezone), ...extra })}`) })
  const detail = useQuery({ queryKey: ["account", id, "day", selected, extra.symbol, extra.strategyId], enabled: !!id && !!selected, queryFn: () => api<Detail>("GET", `/accounts/${id}/day${qs({ from: toUtc(selected, me.timezone), to: toUtc(addDays(selected, 1), me.timezone), symbol: extra.symbol, strategyId: extra.strategyId })}`) })
  if (!id || !d) return id ? <Skeleton className="h-96" /> : <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} action={<LinkButton kind="primary" href="/accounts">{t("Buka akun trading", "Open trading accounts")}</LinkButton>} />
  const c = d.currency
  const go = (n: number) => s.set({ month: monthStart(first, n).slice(0, 7), day: null })
  const from = d.historyFrom ? localDay(d.historyFrom, me.timezone) : null
  const plain = (v: string) => money(v, c, lang, true).replace(` ${c}`, "")
  // Sel sempit: dibulatkan, tidak dipotong. Nilai tepat ada di label dan rincian tanggal.
  const short = (v: string) => { const n = Number(v); return (n > 0 ? "+" : "") + new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", { notation: "compact", maximumFractionDigits: Math.abs(n) < 10 || Math.abs(n) >= 1000 ? 1 : 0 }).format(n).replace("-", "−").replace(/\s/g, "") }
  const names = [0, 1, 2, 3, 4, 5, 6].map((i) => dayLabel(addDays("2024-01-01", i), lang, { weekday: "short" }))
  return (
    <>
      <PageHead title={t("Kalender", "Calendar")} sub={t(`P/L buku per tanggal menurut zona ${me.timezone}, dalam ${c}.`, `Booked P/L per date in ${me.timezone}, in ${c}.`)}>
        <Select aria-label={t("Instrumen", "Instrument")} className="!w-auto" value={s.symbol} onChange={(e) => s.set({ symbol: e.target.value || null })}><option value="">{t("Semua instrumen", "All instruments")}</option>{d.symbols.map((x) => <option key={x}>{x}</option>)}</Select>
      </PageHead>
      <Load q={q} skeleton={<Skeleton className="h-[32rem]" />}>{(r) => {
        const by = new Map(r.items.map((x) => [x.day, x]))
        const inMonth = r.items.filter((x) => x.day >= first && x.day < next)
        const [count, wins, max] = [inMonth.reduce((a, x) => a + x.count, 0), inMonth.reduce((a, x) => a + x.wins, 0), Math.max(1, ...inMonth.map((x) => x.count))]
        const total = add(inMonth.map((x) => x.pnl))
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"><Stat label={t("Hasil bulan", "Month result")}><Money value={total} currency={c} signed icon /></Stat><Stat label={t("Trade selesai", "Closed trades")}>{num(count, lang)}</Stat><Stat label="Win rate">{count ? `${num((100 * wins) / count, lang, 0, 1)}%` : <span className="text-sm font-normal text-mute">{t("Belum ada sampel", "No sample yet")}</span>}</Stat><Stat label={t("Hari untung / rugi", "Winning / losing days")}>{inMonth.filter((x) => signOf(x.pnl) > 0).length} / {inMonth.filter((x) => signOf(x.pnl) < 0).length}</Stat></div>
            <Card title={dayLabel(first, lang, { month: "long", year: "numeric" })} actions={<><Button small onClick={() => s.set({ month: null, day: today })}>{t("Hari ini", "Today")}</Button><IconButton label={t("Bulan sebelumnya", "Previous month")} onClick={() => go(-1)}><ChevronLeft className="size-5" aria-hidden /></IconButton><IconButton label={t("Bulan berikutnya", "Next month")} onClick={() => go(1)}><ChevronRight className="size-5" aria-hidden /></IconButton></>}
              note={<span className="flex flex-wrap items-center gap-x-4 gap-y-1"><span>{t("Garis di bawah tanggal menunjukkan banyaknya trade.", "The bar under each date shows how many trades closed.")}</span><span>{t("Tanda * berarti histori hari itu belum lengkap.", "An asterisk (*) means that day's history is incomplete.")}</span></span>}>
              <table className="w-full table-fixed border-separate border-spacing-1"><thead><tr>{names.map((n) => <th key={n} scope="col" className="pb-1 text-xs font-medium text-mute">{n}</th>)}<th scope="col" className="hidden w-[13%] pb-1 text-right text-xs font-medium text-mute md:table-cell">{t("Pekan", "Week")}</th></tr></thead>
                <tbody>{Array.from({ length: weeks }, (_, w) => {
                  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, w * 7 + i))
                  const has = days.filter((x) => by.has(x))
                  return <tr key={w}>{days.map((day) => {
                    const x = by.get(day)
                    const out = day < first || day >= next
                    const future = day > today
                    const partial = x?.coverage === "partial" || (!!from && day < from && d.source === "mt5")
                    const sign = x ? signOf(x.pnl) : 0
                    const label = `${dayLabel(day, lang)}: ${x ? `${money(x.pnl, c, lang, true)}, ${x.count} trade, win rate ${x.count ? Math.round((100 * x.wins) / x.count) : 0}%` : future ? t("belum tiba", "not reached") : t("tanpa transaksi", "no trades")}${partial ? `, ${t("histori belum lengkap", "history incomplete")}` : ""}`
                    return <td key={day} className="p-0 align-top"><button type="button" aria-label={label} aria-pressed={day === selected} disabled={future && !x} onClick={() => s.set({ day: day === selected ? null : day })} className={cx("flex h-16 w-full min-w-0 flex-col items-start rounded-lg border p-1 text-left transition sm:h-20 sm:p-2", day === selected ? "border-link ring-1 ring-link" : "border-line hover:border-field", out && "opacity-45", future && "!cursor-default hover:border-line")}>
                      <span className={cx("text-xs tabular-nums", day === today ? "font-bold text-link" : "text-mute")}>{+day.slice(8)}{partial && "*"}</span>
                      {x && <><span className={cx("mt-auto w-full truncate text-[11px] font-medium tabular-nums sm:text-[13px]", sign > 0 ? "text-up" : sign < 0 ? "text-down" : "")}>{sign === 0 ? "0" : <><span className="lg:hidden">{short(x.pnl)}</span><span className="hidden lg:inline">{plain(x.pnl)}</span></>}</span><span className="hidden w-full truncate text-[11px] text-mute sm:block">{x.count} trade{x.count > 0 && ` · ${Math.round((100 * x.wins) / x.count)}%`}</span><span aria-hidden className="mt-1 h-0.5 rounded-full bg-[var(--c-series)]" style={{ width: `${x.count ? Math.max(12, (100 * x.count) / max) : 0}%` }} /></>}
                    </button></td>
                  })}<td className="hidden text-right align-middle text-[13px] md:table-cell">{has.length ? <><span className="block text-xs text-mute">{has.reduce((a, x) => a + by.get(x)!.count, 0)} trade</span><span className={cx("font-medium tabular-nums", signOf(add(has.map((x) => by.get(x)!.pnl))) > 0 ? "text-up" : signOf(add(has.map((x) => by.get(x)!.pnl))) < 0 && "text-down")}>{plain(add(has.map((x) => by.get(x)!.pnl)))}</span></> : null}</td></tr>
                })}</tbody></table>
            </Card>
            {selected && <Card title={dayLabel(selected, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} actions={<LinkButton small href={s.href("/mindset", { day: selected })}>{t("Tulis refleksi", "Write a reflection")}</LinkButton>}>
              <Load q={detail}>{(x) => x.rows.length ? <div className="space-y-5">
                <p>{t("Total hari ini", "Day total")} <Money value={x.total} currency={c} signed className="font-semibold" />{signOf(x.openCosts) !== 0 && <span className="text-mute"> {t("termasuk", "including")} <Money value={x.openCosts} currency={c} signed /> {t("dari posisi yang belum selesai atau biaya akun", "from unfinished positions or account costs")}</span>}</p>
                {x.closed.length > 0 && <TradesTable rows={x.closed} currency={c} label={t("Trade selesai", "Closed trades")} />}
                <details><summary className="py-1 text-sm font-medium">{t(`${x.rows.length} baris penyusun`, `${x.rows.length} source rows`)}</summary><div className="mt-2"><Table label={t("Baris penyusun", "Source rows")}><thead><tr><th scope="col">{t("Waktu", "Time")}</th><th scope="col">{t("Sumber", "Source")}</th><th scope="col">{t("Instrumen", "Instrument")}</th><th scope="col" className="!text-right">{t("Nilai", "Amount")}</th></tr></thead><tbody>{x.rows.map((b, i) => <tr key={i}><td className="tabular-nums">{b.at && new Intl.DateTimeFormat("en-GB", { timeZone: me.timezone, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(b.at))}</td><td>{b.source === "deal" ? `Deal ${b.ref}` : b.source === "cost" ? t("Biaya akun", "Account cost") : t("Manual", "Manual")}</td><td>{b.symbol ?? ""}</td><td className="text-right"><Money value={b.amount} currency={c} signed /></td></tr>)}</tbody></Table></div></details>
              </div> : <Empty title={t("Tidak ada transaksi pada tanggal ini", "No trades on this date")} />}</Load>
            </Card>}
          </div>
        )
      }}</Load>
    </>
  )
}
