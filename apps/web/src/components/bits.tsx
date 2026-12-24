"use client"
import Link from "next/link"
import { dateTime, num } from "@/lib/format"
import { useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"
import type { JournalRow, Metric, Trade } from "./metrics"
import { Badge, Money, Side, Table } from "./ui"

const reasons: Record<string, [string, string]> = {
  NO_SAMPLE: ["Belum ada sampel", "No sample yet"], NO_LOSS: ["Belum ada rugi", "No losses yet"], ZERO_DENOMINATOR: ["Belum dapat dihitung", "Cannot be calculated"], NON_POSITIVE_EQUITY: ["Ekuitas nol atau minus", "Equity is zero or below"], INSUFFICIENT_DAYS: ["Hari belum cukup", "Not enough days"], MISSING_CUT_POINT: ["Ada celah data ekuitas", "Gap in equity data"],
}
/** Metrik yang tidak dapat dihitung menampilkan alasannya, bukan nol. */
export function MetricValue({ m, suffix = "", currency, signed, max = 2 }: { m: Metric; suffix?: string; currency?: string; signed?: boolean; max?: number }) {
  const { t, lang } = useT()
  if (m.value === null) { const r = reasons[m.reason ?? ""]; return <span className="text-sm font-normal text-mute">{r ? t(...r) : t("Belum tersedia", "Not available")}</span> }
  return currency ? <Money value={m.value} currency={currency} signed={signed} /> : <span className="tabular-nums">{num(m.value, lang, 0, max)}{suffix}</span>
}
const states: Record<Trade["state"], [string, string, "neutral" | "info" | "warn"]> = { open: ["Berjalan", "Open", "info"], partial: ["Sebagian ditutup", "Partly closed", "info"], closed: ["Selesai", "Closed", "neutral"], review: ["Perlu diperiksa", "Needs review", "warn"] }
export const TradeState = ({ s }: { s: Trade["state"] }) => { const { t } = useT(); return <Badge tone={states[s][2]}>{t(states[s][0], states[s][1])}</Badge> }

export function TradesTable({ rows, currency, label, journal }: { rows: (Trade | JournalRow)[]; currency: string; label: string; journal?: boolean }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const { href } = useScope()
  return (
    <Table label={label}>
      <thead><tr><th scope="col">{t("Instrumen", "Instrument")}</th><th scope="col">{t("Dibuka", "Opened")}</th><th scope="col">{t("Ditutup", "Closed")}</th><th scope="col">{t("Status", "Status")}</th>{journal && <><th scope="col">{t("Ulasan", "Review")}</th><th scope="col">{t("Strategi", "Strategy")}</th></>}<th scope="col" className="!text-right">{t("Hasil bersih", "Net result")}</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id} className="transition hover:bg-raised/60">
          <td><Link href={href(`/trades/${r.id}`)} className="font-medium underline-offset-2 hover:underline">{r.symbol}</Link><span className="block text-xs whitespace-nowrap text-mute"><Side side={r.side} /> {num(r.lot, lang, 2)} lot{r.source === "manual" && ` · ${t("manual", "manual")}`}</span></td>
          <td className="text-xs whitespace-nowrap tabular-nums">{dateTime(r.openedAt, lang, me.timezone)}</td>
          <td className="text-xs whitespace-nowrap tabular-nums">{r.closedAt ? dateTime(r.closedAt, lang, me.timezone) : <span className="text-mute">{t("Belum", "Not yet")}</span>}</td>
          <td><TradeState s={r.state} /></td>
          {journal && "reviewed" in r && <><td className="whitespace-nowrap">{r.reviewed ? <Badge tone="up">{t("Diulas", "Reviewed")}{r.rating ? ` ${r.rating}/5` : ""}</Badge> : r.draft ? <Badge tone="warn">{t("Draf", "Draft")}</Badge> : <span className="text-xs text-mute">{t("Belum diulas", "Not reviewed")}</span>}</td><td className="max-w-48 text-xs"><span className="block truncate">{r.strategy}</span>{r.tags.length > 0 && <span className="block truncate text-mute">{r.tags.join(", ")}</span>}</td></>}
          <td className="text-right"><Money value={r.net} currency={currency} signed icon /></td>
        </tr>))}</tbody>
    </Table>
  )
}
