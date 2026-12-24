"use client"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { NotebookPen, PlugZap } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { CURRENCIES } from "@/components/broker-time"
import { Button, Card, Field, Input, LinkButton, PageHead, Segmented, Select } from "@/components/ui"
import { api } from "@/lib/api"
import type { Account } from "@/lib/scope"
import { useMe, usePrefs, useT } from "@/lib/session"

/** Langkah: 1 bahasa dan zona, 2 mode, 3 sambungkan akun, 5 selesai. Posisi terakhir disimpan di server. */
export default function Start() {
  const { t } = useT()
  const { me, ctx } = useMe()
  const { setLang } = usePrefs()
  const router = useRouter()
  const client = useQueryClient()
  const [step, setStep] = useState(ctx.onboardingStep >= 5 ? 1 : ctx.onboardingStep)
  const guess = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [f, setF] = useState({ displayName: me.displayName, language: me.language, timezone: ctx.onboardingStep === 1 ? guess : me.timezone, currency: me.currency })
  const [alias, setAlias] = useState("")
  const go = async (n: number) => { await api("PUT", "/me/onboarding", { step: n }); setStep(n); if (n === 5) await client.invalidateQueries({ queryKey: ["context"] }) }
  const save = useMutation({ mutationFn: async () => { await api("PATCH", "/me", { ...f, displayName: f.displayName.trim() || me.displayName, theme: me.theme }); await client.invalidateQueries({ queryKey: ["me"] }); await go(2) } })
  const manual = useMutation({ mutationFn: async () => { const a = await api<Account>("POST", "/accounts", { alias: alias.trim(), source: "manual", currency: f.currency }); await client.invalidateQueries({ queryKey: ["accounts"] }); await go(5); router.push(`/journal?account=${a.id}`) } })
  const leave = useMutation({ mutationFn: async (to: string) => { await go(5); router.push(to) } })
  const error = save.error ?? manual.error ?? leave.error
  return (
    <div className="max-w-2xl">
      <PageHead title={t("Siapkan TradeLogix", "Set up TradeLogix")} sub={t(`Langkah ${Math.min(step, 3)} dari 3`, `Step ${Math.min(step, 3)} of 3`)} />
      {step === 1 && <Card title={t("Bahasa dan waktu", "Language and time")}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
          <div><p className="mb-1 text-[13px] font-medium">Bahasa / Language</p><Segmented label="Bahasa / Language" value={f.language} onChange={(v) => { setF({ ...f, language: v }); setLang(v) }} options={[["id", "Indonesia"], ["en", "English"]]} /></div>
          <Field label={t("Nama tampilan", "Display name")}>{(p) => <Input {...p} maxLength={80} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />}</Field>
          <Field label={t("Zona waktu", "Time zone")} hint={t("Menentukan tanggal di kalender dan awal pekan.", "Sets calendar dates and when the week starts.")}>{(p) => <Select {...p} value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>{[...new Set([f.timezone, ...Intl.supportedValuesOf("timeZone")])].map((z) => <option key={z}>{z}</option>)}</Select>}</Field>
          <Field label={t("Mata uang", "Currency")}>{(p) => <Select {...p} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{[...new Set([f.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
          <Button type="submit" kind="primary" busy={save.isPending}>{t("Lanjut", "Continue")}</Button>
        </form>
      </Card>}
      {step === 2 && <div className="grid gap-4 sm:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><PlugZap className="size-5 text-link" aria-hidden />{t("Otomatis dari MT5", "Automatic from MT5")}</span>}><p className="mb-4 text-mute">{t("Deal, biaya, dan swap masuk sendiri dari akun broker Anda, misalnya Exness.", "Deals, costs, and swap arrive by themselves from your broker account, such as Exness.")}</p><Button kind="primary" onClick={() => void go(3)}>{t("Pakai MT5", "Use MT5")}</Button></Card>
        <Card title={<span className="flex items-center gap-2"><NotebookPen className="size-5 text-link" aria-hidden />{t("Catat manual", "Log by hand")}</span>}><p className="mb-4 text-mute">{t("Tulis trade sendiri atau impor CSV. MT5 bisa dihubungkan nanti sebagai akun terpisah.", "Enter trades yourself or import a CSV. You can connect MT5 later as a separate account.")}</p><Button onClick={() => void go(4)}>{t("Pakai manual", "Use manual")}</Button></Card>
      </div>}
      {step === 3 && <Card title={t("Sambungkan terminal", "Connect your terminal")}><ol className="mb-5 list-decimal space-y-1 pl-5 text-mute"><li>{t("Siapkan nomor akun, nama server, dan kata sandi investor.", "Have your account number, server name, and investor password ready.")}</li><li>{t("Isi di halaman berikutnya, lalu tekan Sambungkan.", "Enter them on the next page, then press Connect.")}</li><li>{t("Tidak mau mengisi login? Di sana juga ada cara memasang EA sendiri.", "Prefer not to enter a login? You can install the EA yourself there too.")}</li></ol><div className="flex flex-wrap gap-2"><Button kind="primary" busy={leave.isPending} onClick={() => leave.mutate("/connect?new=1")}>{t("Lanjut menyambungkan", "Continue to connect")}</Button><Button kind="ghost" onClick={() => void go(2)}>{t("Kembali", "Back")}</Button></div></Card>}
      {step === 4 && <Card title={t("Buat akun manual", "Create a manual account")}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); manual.mutate() }}><Field label={t("Nama akun", "Account name")}>{(p) => <Input {...p} maxLength={80} required value={alias} onChange={(e) => setAlias(e.target.value)} />}</Field><p className="text-sm text-mute">{t("Mata uang", "Currency")}: {f.currency}</p><div className="flex flex-wrap gap-2"><Button type="submit" kind="primary" busy={manual.isPending} disabled={!alias.trim()}>{t("Buat dan buka jurnal", "Create and open journal")}</Button><Button kind="ghost" onClick={() => void go(2)}>{t("Kembali", "Back")}</Button></div></form></Card>}
      {step === 5 && <Card><p className="mb-4">{t("Pengaturan awal selesai.", "Setup is complete.")}</p><LinkButton kind="primary" href="/dashboard">{t("Buka dashboard", "Open dashboard")}</LinkButton></Card>}
      {error && <p role="alert" className="mt-4 text-sm text-down">{error.message}</p>}
      {step < 5 && <Button kind="ghost" className="mt-4 -ml-3" busy={leave.isPending} onClick={() => leave.mutate("/accounts")}>{t("Lewati untuk sekarang", "Skip for now")}</Button>}
    </div>
  )
}
