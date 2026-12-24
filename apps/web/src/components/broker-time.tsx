"use client"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "@/lib/api"
import type { Details } from "@/lib/scope"
import { useT } from "@/lib/session"
import { Button, Dialog, Field, Input, Select, useToast } from "./ui"

/** MT5 menyimpan waktu server tanpa zona. Pemilik memilih aturan untuk deal lama. */
export function BrokerTime({ d, open, onClose }: { d: Details; open: boolean; onClose: () => void }) {
  const { t } = useT()
  const client = useQueryClient()
  const toast = useToast()
  const r = d.offsetRule
  const [kind, setKind] = useState(r?.type === "fixed" ? "fixed" : r?.type === "iana" ? "iana" : r && r.base !== 120 ? "us_other" : "us_dst")
  const [hours, setHours] = useState(String((r?.offset ?? r?.base ?? 120) / 60))
  const [zone, setZone] = useState(r?.zone ?? "Europe/Athens")
  const zones = Intl.supportedValuesOf("timeZone")
  const min = Math.round(Number(hours.replace(",", ".")) * 60)
  const bad = kind === "iana" ? !zone : kind !== "us_dst" && !(Math.abs(min) <= 840)
  const save = useMutation({
    mutationFn: () => api("PUT", `/accounts/${d.id}/broker-time`, { rule: kind === "iana" ? { type: "iana", zone } : kind === "fixed" ? { type: "fixed", offset: min } : { type: "us_dst", base: kind === "us_dst" ? 120 : min } }),
    onSuccess: () => { setTimeout(() => { for (const k of ["account", "journal-list", "jobs"]) void client.invalidateQueries({ queryKey: [k] }) }, 1500); toast(t("Waktu server disimpan. Tanggal sedang dihitung ulang.", "Server time saved. Dates are being recalculated.")); onClose() },
  })
  return (
    <Dialog open={open} onClose={onClose} title={t("Waktu server broker", "Broker server time")} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind="primary" disabled={bad} busy={save.isPending} onClick={() => save.mutate()}>{t("Simpan", "Save")}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-mute">{t("MetaTrader mencatat jam server tanpa zona waktu. Bandingkan jam di Market Watch dengan jam UTC, atau tanyakan ke broker.", "MetaTrader stores server time without a time zone. Compare the Market Watch clock with UTC, or ask your broker.")}</p>
        <Field label={t("Aturan", "Rule")}>{(p) => <Select {...p} value={kind} onChange={(e) => setKind(e.target.value)}><option value="us_dst">{t("UTC+2, menjadi UTC+3 saat DST Amerika (umum di broker forex)", "UTC+2, UTC+3 during US DST (common for forex brokers)")}</option><option value="us_other">{t("Selisih lain yang mengikuti DST Amerika", "Another offset that follows US DST")}</option><option value="fixed">{t("Selisih tetap sepanjang tahun", "Fixed offset all year")}</option><option value="iana">{t("Zona waktu kota", "City time zone")}</option></Select>}</Field>
        {(kind === "fixed" || kind === "us_other") && <Field label={t("Selisih dari UTC (jam)", "Offset from UTC (hours)")} error={bad ? t("Isi antara -14 dan 14", "Enter a value from -14 to 14") : null}>{(p) => <Input {...p} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />}</Field>}
        {kind === "iana" && <Field label={t("Zona waktu", "Time zone")}>{(p) => <Select {...p} value={zone} onChange={(e) => setZone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</Select>}</Field>}
        {save.error && <p role="alert" className="text-sm text-down">{save.error.message}</p>}
      </div>
    </Dialog>
  )
}
export const CURRENCIES = ["USD", "IDR", "EUR", "GBP", "JPY", "AUD", "SGD", "MYR", "CHF", "CAD", "NZD", "HKD", "CNY", "AED", "THB", "PHP", "INR"]
