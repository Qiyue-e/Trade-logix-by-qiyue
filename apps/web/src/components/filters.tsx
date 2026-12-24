"use client"
import { addDays, dayLabel, localDay } from "@/lib/format"
import { presets, useDetails, useScope, useStrategies } from "@/lib/scope"
import { useT } from "@/lib/session"
import { Button, Input, Select } from "./ui"

/** Satu baris filter di atas isi yang dipengaruhinya. Semua nilainya tersimpan di URL. */
export function Filters({ instrument = true }: { instrument?: boolean }) {
  const { t, lang } = useT()
  const s = useScope()
  const { data: d } = useDetails(s.accountId)
  const { data: strategies } = useStrategies()
  const list = presets(localDay(Date.now(), s.zone))
  const current = list.findIndex((p) => (p.from === "all" ? !s.from : p.from === s.from && p.to === s.to))
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Select aria-label={t("Rentang tanggal", "Date range")} className="!w-auto" value={current} onChange={(e) => { const p = list[+e.target.value]; if (p) s.set({ from: p.from, to: p.to }) }}>
        {current < 0 && <option value={-1}>{s.from && dayLabel(s.from, lang)} – {s.to && dayLabel(addDays(s.to, -1), lang)}</option>}
        {list.map((p, i) => <option key={p.id} value={i}>{t(p.id, p.en)}</option>)}
      </Select>
      <Input type="date" className="!w-auto" aria-label={t("Dari tanggal", "From date")} value={s.from} max={s.to ? addDays(s.to, -1) : undefined} onChange={(e) => e.target.value && s.set({ from: e.target.value, to: s.to || addDays(localDay(Date.now(), s.zone), 1) })} />
      <Input type="date" className="!w-auto" aria-label={t("Sampai tanggal", "To date")} value={s.to && addDays(s.to, -1)} min={s.from} onChange={(e) => e.target.value && s.set({ from: s.from || e.target.value, to: addDays(e.target.value, 1) })} />
      {instrument && <>
        <Select aria-label={t("Instrumen", "Instrument")} className="!w-auto" value={s.symbol} onChange={(e) => s.set({ symbol: e.target.value || null })}><option value="">{t("Semua instrumen", "All instruments")}</option>{d?.symbols.map((x) => <option key={x}>{x}</option>)}</Select>
        <Select aria-label={t("Strategi", "Strategy")} className="!w-auto max-w-56" value={s.strategy} onChange={(e) => s.set({ strategy: e.target.value || null })}><option value="">{t("Semua strategi", "All strategies")}</option>{strategies?.map((x) => <option key={x.id} value={x.id}>{x.name} v{x.version}</option>)}</Select>
        {(s.symbol || s.strategy) && <Button kind="ghost" onClick={() => s.set({ symbol: null, strategy: null })}>{t("Hapus filter", "Clear filters")}</Button>}
      </>}
    </div>
  )
}
