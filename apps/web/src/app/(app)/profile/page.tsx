"use client"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { CURRENCIES } from "@/components/broker-time"
import { Button, Card, Definition, Field, Input, Money, PageHead, Segmented, Select, useToast } from "@/components/ui"
import { api } from "@/lib/api"
import { dateTime, dayLabel, localDay, weekStart } from "@/lib/format"
import { useMe, useT } from "@/lib/session"

export default function Profile() {
  const { t, lang } = useT()
  const { me, ctx } = useMe()
  const client = useQueryClient()
  const toast = useToast()
  const [f, setF] = useState({ displayName: me.displayName, language: me.language, timezone: me.timezone, currency: me.currency })
  const save = useMutation({ mutationFn: () => api("PATCH", "/me", { ...f, displayName: f.displayName.trim(), theme: me.theme }), onSuccess: async () => { await client.invalidateQueries({ queryKey: ["me"] }); void client.invalidateQueries({ queryKey: ["account"] }); toast(t("Profil tersimpan", "Profile saved")) } })
  const now = new Date().toISOString()
  return (
    <>
      <PageHead title={t("Profil", "Profile")} sub={ctx.email} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={t("Data profil", "Profile details")}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
          <Field label={t("Nama tampilan", "Display name")}>{(p) => <Input {...p} required maxLength={80} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />}</Field>
          <div><p className="mb-1 text-[13px] font-medium">{t("Bahasa", "Language")}</p><Segmented label={t("Bahasa", "Language")} value={f.language} onChange={(v) => setF({ ...f, language: v })} options={[["id", "Indonesia"], ["en", "English"]]} /></div>
          <Field label={t("Zona waktu", "Time zone")} hint={t("Kalender dan laporan dihitung ulang. Waktu asli transaksi tidak berubah.", "The calendar and reports are recalculated. Original trade times do not change.")}>{(p) => <Select {...p} value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>{[...new Set([f.timezone, ...Intl.supportedValuesOf("timeZone")])].map((z) => <option key={z}>{z}</option>)}</Select>}</Field>
          <Field label={t("Mata uang tampilan", "Display currency")} hint={t("Dipakai saat membuat akun baru. Nilai akun tetap dalam mata uang aslinya, tanpa konversi.", "Used when you create a new account. Account values stay in their own currency, without conversion.")}>{(p) => <Select {...p} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{[...new Set([f.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
          {save.error && <p role="alert" className="text-sm text-down">{save.error.message}</p>}
          <Button type="submit" kind="primary" busy={save.isPending} disabled={!f.displayName.trim()}>{t("Simpan profil", "Save profile")}</Button>
        </form></Card>
        <Card title={t("Pratinjau", "Preview")}><Definition items={[[t("Sekarang", "Now"), dateTime(now, f.language, f.timezone)], [t("Tanggal kalender", "Calendar date"), dayLabel(localDay(now, f.timezone), f.language)], [t("Awal pekan", "Week starts"), dayLabel(weekStart(localDay(now, f.timezone)), f.language, { weekday: "long", day: "numeric", month: "long" })], [t("Contoh nilai", "Sample amount"), <Money key="m" value="1234567.5" currency={f.currency} />]]} />{lang !== f.language && <p className="mt-3 text-xs text-mute">{t("Bahasa berganti setelah disimpan.", "The language changes after you save.")}</p>}</Card>
      </div>
    </>
  )
}
