"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Badge, Button, Card, Definition, Empty, Field, Input, LinkButton, Load, Money, Notice, PageHead, Segmented, Select, Table, cx, useToast } from "@/components/ui"
import { ApiError, api, qs } from "@/lib/api"
import { ago, dateTime, isDecimal, num, parseNum } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Policy = { basis: "equity" | "balance"; timezone: string; dailyPct: string; weeklyPct: string; maxDdPct: string; maxTrades: number; resetTime: string }
type Period = { from: string; start: string; flows: string; loss: string; pct: string | null; limit: string } | null
type Usage = { asOf: string | null; version: number | null; day: Period; week: Period; trades: number | null; maxTrades: number | null; exposure: { risk: string; withoutSl: number; unknown: number; positions: number }; symbols: string[] }

export default function Risk() {
  const { t } = useT()
  const s = useScope()
  const id = s.accountId
  const { data: d } = useDetails(id)
  const policy = useQuery({ queryKey: ["account", id, "risk"], enabled: !!id, queryFn: () => api<Policy>("GET", `/accounts/${id}/risk`).catch((e) => { if (e instanceof ApiError && e.status === 404) return null; throw e }) })
  const usage = useQuery({ queryKey: ["account", id, "usage"], enabled: !!id, queryFn: () => api<Usage>("GET", `/accounts/${id}/risk/usage`) })
  if (!id) return <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} action={<LinkButton kind="primary" href="/accounts">{t("Buka akun trading", "Open trading accounts")}</LinkButton>} />
  return (
    <>
      <PageHead title={t("Risiko", "Risk")} sub={t("Batas ini hanya memberi peringatan. TradeLogix tidak menutup posisi atau menolak order.", "These limits only warn you. TradeLogix never closes positions or blocks orders.")} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Load q={usage}>{(u) => <UsageCard u={u} currency={d?.currency ?? "USD"} manual={d?.source === "manual"} />}</Load>
        <Load q={policy}>{(p) => <PolicyForm key={`${id}-${p ? "set" : "new"}`} p={p} id={id} />}</Load>
        {d?.source === "mt5" && <Load q={usage}>{(u) => <Calculator id={id} symbols={u.symbols} currency={d.currency} />}</Load>}
        <Violations id={id} />
      </div>
    </>
  )
}

function Meter({ label, p, currency }: { label: string; p: NonNullable<Period>; currency: string }) {
  const { t, lang } = useT()
  const [pct, limit] = [Number(p.pct ?? 0), Number(p.limit)]
  const used = limit > 0 ? (pct / limit) * 100 : 0
  const tone = used >= 100 ? "down" : used >= 80 ? "warn" : null
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><span className="font-medium">{label}</span><span className="tabular-nums">{p.pct === null ? t("Belum dapat dihitung", "Cannot be calculated") : `${num(pct, lang, 0, 2)}% ${t("dari", "of")} ${num(limit, lang)}%`}{tone && <span className="ml-2"><Badge tone={tone}>{tone === "down" ? t("Batas tercapai", "Limit reached") : t("Mendekati batas", "Near the limit")}</Badge></span>}</span></div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(pct, limit)} aria-valuetext={`${pct}%`} className="mt-2 h-2 overflow-hidden rounded-full bg-raised"><div className={cx("h-full rounded-full", tone === "down" ? "bg-down-mark" : tone === "warn" ? "bg-warn-mark" : "bg-[var(--c-series)]")} style={{ width: `${Math.min(100, Math.max(0, used))}%` }} /></div>
      <p className="mt-1.5 text-xs text-mute">{t("Rugi", "Loss")} <Money value={p.loss} currency={currency} /> {t("dari nilai awal", "from a starting value of")} <Money value={p.start} currency={currency} />{Number(p.flows) !== 0 && <>, {t("arus dana", "cash flow")} <Money value={p.flows} currency={currency} signed /></>}</p>
    </div>
  )
}
function UsageCard({ u, currency, manual }: { u: Usage; currency: string; manual: boolean }) {
  const { t, lang } = useT()
  const e = u.exposure
  return (
    <Card title={t("Pemakaian", "Usage")} note={u.asOf && `${t("Data dari", "Data from")} ${ago(u.asOf, lang)}`}>
      {manual ? <p className="text-mute">{t("Akun manual tidak memiliki nilai ekuitas langsung, jadi pemakaian batas rugi tidak dihitung.", "Manual accounts have no live equity, so loss limits are not measured.")}</p> : !u.version ? <p className="text-mute">{t("Tentukan batas lebih dulu untuk melihat pemakaiannya.", "Set limits first to see usage.")}</p> : <div className="space-y-5">
        {u.day ? <Meter label={t("Rugi harian", "Daily loss")} p={u.day} currency={currency} /> : <p className="text-mute">{t("Rugi harian belum diketahui. Menunggu data dari terminal.", "Daily loss is not known yet. Waiting for the terminal.")}</p>}
        {u.week && <Meter label={t("Rugi pekanan", "Weekly loss")} p={u.week} currency={currency} />}
        <Definition items={[[t("Trade dibuka hari ini", "Trades opened today"), <span key="t" className={u.trades !== null && u.maxTrades !== null && u.trades >= u.maxTrades ? "text-down" : ""}>{u.trades} / {u.maxTrades}</span>]]} />
      </div>}
      {!manual && <div className="mt-5 border-t border-line pt-4"><h3 className="mb-2 text-sm font-semibold">{t("Paparan terbuka", "Open exposure")}</h3>
        {!u.asOf ? <p className="text-mute">{t("Belum diketahui", "Not known yet")}</p> : !e.positions ? <p className="text-mute">{t("Tidak ada posisi berjalan.", "No open positions.")}</p> : <><p><Money value={e.risk} currency={currency} className="font-semibold" /> <span className="text-mute">{t(`bila semua SL tersentuh, dari ${e.positions} posisi`, `if every SL is hit, across ${e.positions} positions`)}</span></p>
          {e.withoutSl > 0 && <div className="mt-3"><Notice tone="warn" title={t(`${e.withoutSl} posisi tanpa SL`, `${e.withoutSl} positions without a stop loss`)}>{t("Risikonya tidak terbatas dan tidak termasuk angka di atas.", "Their risk is unlimited and not included in the figure above.")}</Notice></div>}
          {e.unknown > 0 && <p className="mt-2 text-sm text-warn">{t(`${e.unknown} posisi belum dapat dihitung karena metadata instrumen belum ada.`, `${e.unknown} positions cannot be measured because instrument metadata is missing.`)}</p>}</>}
      </div>}
    </Card>
  )
}

function PolicyForm({ p, id }: { p: Policy | null; id: string }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const toast = useToast()
  const client = useQueryClient()
  const show = (v: string) => (lang === "id" ? v.replace(".", ",") : v)
  const [f, setF] = useState(() => ({ basis: p?.basis ?? "equity", dailyPct: show(p?.dailyPct ?? "2"), weeklyPct: show(p?.weeklyPct ?? "5"), maxDdPct: show(p?.maxDdPct ?? "10"), maxTrades: String(p?.maxTrades ?? 5), resetTime: p?.resetTime ?? "00:00" }))
  const pct = (v: string) => { const n = parseNum(v, lang); return isDecimal(n) && Number(n) > 0 && Number(n) <= 100 ? null : t("Isi antara 0 dan 100", "Enter a value between 0 and 100") }
  const badTrades = /^[1-9]\d{0,2}$/.test(f.maxTrades) ? null : t("Isi angka bulat 1 sampai 999", "Enter a whole number from 1 to 999")
  const save = useMutation({ mutationFn: () => api("PUT", `/accounts/${id}/risk`, { basis: f.basis, timezone: p?.timezone ?? me.timezone, dailyPct: parseNum(f.dailyPct, lang), weeklyPct: parseNum(f.weeklyPct, lang), maxDdPct: parseNum(f.maxDdPct, lang), maxTrades: +f.maxTrades, resetTime: f.resetTime }), onSuccess: () => { void client.invalidateQueries({ queryKey: ["account", id] }); toast(t("Batas tersimpan", "Limits saved")) } })
  const field = (k: "dailyPct" | "weeklyPct" | "maxDdPct", label: string) => <Field label={label} error={pct(f[k])}>{(a) => <Input {...a} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Field>
  return (
    <Card title={t("Batas", "Limits")} note={t(`Peringatan dikirim pada 80% dan 100%. Zona waktu ${p?.timezone ?? me.timezone}.`, `Warnings are sent at 80% and 100%. Time zone ${p?.timezone ?? me.timezone}.`)}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        <div><p className="mb-1 text-[13px] font-medium">{t("Dasar hitung", "Basis")}</p><Segmented label={t("Dasar hitung", "Basis")} value={f.basis} onChange={(v) => setF({ ...f, basis: v })} options={[["equity", t("Ekuitas", "Equity")], ["balance", t("Saldo", "Balance")]]} /></div>
        <div className="grid gap-4 sm:grid-cols-2">{field("dailyPct", t("Rugi harian (%)", "Daily loss (%)"))}{field("weeklyPct", t("Rugi pekanan (%)", "Weekly loss (%)"))}{field("maxDdPct", t("Drawdown maksimum (%)", "Max drawdown (%)"))}
          <Field label={t("Trade per hari", "Trades per day")} error={badTrades}>{(a) => <Input {...a} inputMode="numeric" value={f.maxTrades} onChange={(e) => setF({ ...f, maxTrades: e.target.value })} />}</Field>
          <Field label={t("Jam reset harian", "Daily reset time")}>{(a) => <Input {...a} type="time" value={f.resetTime} required onChange={(e) => setF({ ...f, resetTime: e.target.value })} />}</Field></div>
        {save.error && <p role="alert" className="text-sm text-down">{save.error.message}</p>}
        <Button type="submit" kind="primary" busy={save.isPending} disabled={!!(pct(f.dailyPct) || pct(f.weeklyPct) || pct(f.maxDdPct) || badTrades)}>{t("Simpan batas", "Save limits")}</Button>
      </form>
    </Card>
  )
}

function Calculator({ id, symbols, currency }: { id: string; symbols: string[]; currency: string }) {
  const { t, lang } = useT()
  const [f, setF] = useState({ symbol: symbols[0] ?? "", side: "buy" as "buy" | "sell", entryPrice: "", sl: "", tp: "", budget: "" })
  const n = (k: "entryPrice" | "sl" | "tp" | "budget") => parseNum(f[k], lang)
  const ok = (k: "entryPrice" | "sl" | "tp" | "budget") => isDecimal(n(k)) && Number(n(k)) > 0
  const calc = useMutation({ mutationFn: () => api<{ volume: string; risk: string; asOf: string }>("POST", `/accounts/${id}/risk/estimate`, { symbol: f.symbol, side: f.side, entryPrice: n("entryPrice"), sl: n("sl"), tp: n("tp"), budget: n("budget") }) })
  const field = (k: "entryPrice" | "sl" | "tp" | "budget", label: string) => <Field label={label}>{(p) => <Input {...p} inputMode="decimal" value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); calc.reset() }} />}</Field>
  return (
    <Card title={t("Kalkulator ukuran posisi", "Position size calculator")} note={t("Perkiraan dari metadata broker dan biaya trade terakhir. Slippage dan gap tidak termasuk.", "An estimate from broker metadata and recent trade costs. Slippage and gaps are not included.")}>
      {!symbols.length ? <p className="text-mute">{t("Metadata instrumen belum diterima dari terminal.", "Instrument metadata has not arrived from the terminal.")}</p> : <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); calc.mutate() }}>
        <div className="grid grid-cols-2 gap-4"><Field label={t("Instrumen", "Instrument")}>{(p) => <Select {...p} value={f.symbol} onChange={(e) => { setF({ ...f, symbol: e.target.value }); calc.reset() }}>{symbols.map((x) => <option key={x}>{x}</option>)}</Select>}</Field><div><p className="mb-1 text-[13px] font-medium">{t("Arah", "Side")}</p><Segmented label={t("Arah", "Side")} value={f.side} onChange={(v) => { setF({ ...f, side: v }); calc.reset() }} options={[["buy", t("Beli", "Buy")], ["sell", t("Jual", "Sell")]]} /></div>
          {field("entryPrice", t("Harga masuk", "Entry price"))}{field("sl", "Stop loss")}{field("tp", "Take profit")}{field("budget", `${t("Risiko maksimal", "Maximum risk")} (${currency})`)}</div>
        <Button type="submit" busy={calc.isPending} disabled={!(ok("entryPrice") && ok("sl") && ok("tp") && ok("budget"))}>{t("Hitung volume", "Calculate volume")}</Button>
        {calc.error && <p role="alert" className="text-sm text-down">{calc.error.message}</p>}
        {calc.data && <div role="status" className="rounded-lg bg-raised p-3"><p className="text-lg font-semibold">{num(calc.data.volume, lang, 2)} lot</p><p className="text-sm text-mute">{t("Risiko", "Risk")} <Money value={calc.data.risk} currency={currency} />, {t("metadata dari", "metadata from")} {ago(calc.data.asOf, lang)}</p></div>}
      </form>}
    </Card>
  )
}

function Violations({ id }: { id: string }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const q = useQuery({ queryKey: ["account", id, "violations"], queryFn: () => api<{ items: { ruleKey: string; period: string; threshold: string; observed: string; at: string }[] }>("GET", `/accounts/${id}/violations${qs({ limit: 50 })}`) })
  const names: Record<string, string> = { daily_loss: t("Rugi harian", "Daily loss"), weekly_loss: t("Rugi pekanan", "Weekly loss"), max_drawdown: t("Drawdown maksimum", "Max drawdown"), max_trades: t("Jumlah trade harian", "Trades per day") }
  return <Card title={t("Riwayat peringatan", "Warning history")}><Load q={q}>{(r) => r.items.length ? <Table label={t("Riwayat peringatan", "Warning history")}><thead><tr>{[t("Waktu", "Time"), t("Batas", "Limit"), t("Ambang", "Threshold"), t("Teramati", "Observed")].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{r.items.map((v, i) => { const u = v.ruleKey.startsWith("max_trades") ? "" : "%"; return <tr key={i} className="tabular-nums"><td className="text-xs whitespace-nowrap">{dateTime(v.at, lang, me.timezone)}</td><td>{names[v.ruleKey.split(":")[0]] ?? v.ruleKey}</td><td className="whitespace-nowrap">{t(`${num(v.threshold, lang)}% dari batas`, `${num(v.threshold, lang)}% of limit`)}</td><td>{num(v.observed, lang, 0, 2)}{u}</td></tr> })}</tbody></Table> : <p className="text-mute">{t("Belum ada batas yang terlewati.", "No limits have been crossed.")}</p>}</Load></Card>
}
