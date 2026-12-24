"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { renderSVG } from "uqr"
import { Copyable } from "@/components/copyable"
import { Badge, Button, Card, Check, Confirm, Dialog, Field, Input, LinkButton, Load, Notice, PageHead, Segmented, useToast } from "@/components/ui"
import { api } from "@/lib/api"
import { ago } from "@/lib/format"
import { useMeta } from "@/lib/meta"
import { useMe, usePrefs, useT } from "@/lib/session"

export default function Settings() {
  const { t } = useT()
  return <><PageHead title={t("Pengaturan", "Settings")} /><div className="grid items-start gap-4 lg:grid-cols-2"><Theme /><Phone /><Mfa /><Sessions /><Channels /><DataCard /></div></>
}
const Err = ({ e }: { e: Error | null }) => (e ? <p role="alert" className="mt-2 text-sm text-down">{e.message}</p> : null)

function Theme() {
  const { t } = useT()
  const { me } = useMe()
  const { setTheme } = usePrefs()
  const client = useQueryClient()
  const save = useMutation({ mutationFn: (theme: "dark" | "light") => { setTheme(theme); return api("PATCH", "/me", { displayName: me.displayName, timezone: me.timezone, language: me.language, currency: me.currency, theme }) }, onSuccess: () => void client.invalidateQueries({ queryKey: ["me"] }), onError: () => setTheme(me.theme) })
  return <Card title={t("Tema", "Theme")}><Segmented label={t("Tema", "Theme")} value={save.isPending ? save.variables : me.theme} onChange={(v) => save.mutate(v)} options={[["dark", t("Gelap", "Dark")], ["light", t("Terang", "Light")]]} /><Err e={save.error} /></Card>
}

/** Hanya tampil saat server dijalankan dalam mode HP dan halaman dibuka dari komputer itu sendiri. */
function Phone() {
  const { t } = useT()
  const url = useMeta().data?.phoneUrl
  const [here, setHere] = useState(false)
  useEffect(() => setHere(["localhost", "127.0.0.1"].includes(location.hostname)), [])
  const qr = useMemo(() => (url ? `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(url))}` : ""), [url])
  if (!url || !here) return null
  return <Card title={t("Buka di HP", "Open on your phone")}><div className="flex flex-wrap items-start gap-5"><img src={qr} alt={t(`Kode QR menuju ${url}`, `QR code for ${url}`)} className="size-36 rounded-lg bg-white p-2" /><div className="min-w-52 flex-1 basis-52 space-y-3"><p>{t("Sambungkan HP ke Wi-Fi yang sama, lalu pindai kode ini dengan kamera.", "Connect your phone to the same Wi-Fi, then scan this code with the camera.")}</p><Copyable text={url} label={t("alamat", "address")} /><p className="text-sm text-mute">{t("Koneksi ini tidak terenkripsi. Pakai hanya di Wi-Fi rumah.", "This connection is not encrypted. Use it only on your home Wi-Fi.")}</p></div></div></Card>
}

function Mfa() {
  const { t } = useT()
  const { ctx } = useMe()
  const client = useQueryClient()
  const toast = useToast()
  const [code, setCode] = useState("")
  const [off, setOff] = useState(false)
  const enroll = useMutation({ mutationFn: () => api<{ factorId: string; url: string }>("POST", "/auth/mfa/enroll") })
  const refresh = () => client.invalidateQueries({ queryKey: ["context"] })
  const verify = useMutation({ mutationFn: () => api("POST", "/auth/mfa/verify", { factorId: enroll.data!.factorId, code: code.replace(/\D/g, "") }), onSuccess: () => { enroll.reset(); setCode(""); void refresh(); toast(t("Verifikasi dua langkah aktif", "Two-step verification is on")) } })
  const drop = useMutation({ mutationFn: () => api("DELETE", "/auth/mfa"), onSuccess: () => { setOff(false); void refresh() } })
  const secret = enroll.data ? new URL(enroll.data.url).searchParams.get("secret") ?? "" : ""
  const qr = useMemo(() => (enroll.data ? `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(enroll.data.url))}` : ""), [enroll.data])
  return (
    <Card title={t("Verifikasi dua langkah", "Two-step verification")} actions={<Badge tone={ctx.mfa ? "up" : "neutral"}>{ctx.mfa ? t("Aktif", "On") : t("Mati", "Off")}</Badge>}>
      <p className="mb-4 text-mute">{t("Kode dari aplikasi autentikator diminta setiap kali Anda masuk.", "A code from your authenticator app is required each time you sign in.")}</p>
      {ctx.mfa ? <Button kind="danger" onClick={() => setOff(true)}>{t("Matikan", "Turn off")}</Button> : <Button busy={enroll.isPending} onClick={() => enroll.mutate()}>{t("Aktifkan", "Turn on")}</Button>}
      <Err e={enroll.error} />
      <Dialog open={!!enroll.data} onClose={() => { enroll.reset(); setCode("") }} title={t("Aktifkan verifikasi dua langkah", "Turn on two-step verification")} footer={<><Button onClick={() => { enroll.reset(); setCode("") }}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={verify.isPending} disabled={code.replace(/\D/g, "").length !== 6} onClick={() => verify.mutate()}>{t("Aktifkan", "Turn on")}</Button></>}>
        <div className="space-y-4"><p className="text-sm text-mute">{t("Pindai kode ini dengan aplikasi autentikator, atau masukkan kuncinya.", "Scan this code with your authenticator app, or enter the key.")}</p>{qr && <img src={qr} alt={t("Kode QR untuk aplikasi autentikator", "QR code for your authenticator app")} className="mx-auto size-48 rounded-lg bg-white p-2" />}<Copyable text={secret} label={t("kunci", "key")} />
          <Field label={t("Kode 6 digit", "6-digit code")} error={verify.error?.message}>{(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} />}</Field></div>
      </Dialog>
      <Confirm open={off} onClose={() => setOff(false)} title={t("Matikan verifikasi dua langkah?", "Turn off two-step verification?")} action={t("Matikan", "Turn off")} onConfirm={() => drop.mutate()} busy={drop.isPending} error={drop.error}><p>{t("Akun Anda hanya akan dilindungi oleh sandi.", "Your account will be protected by your password only.")}</p></Confirm>
    </Card>
  )
}

const deviceName = (ua: string) => {
  const os = [["Android", /Android/], ["iPhone", /iPhone/], ["iPad", /iPad/], ["Windows", /Windows/], ["macOS", /Mac OS X/], ["Linux", /Linux/]].find(([, re]) => (re as RegExp).test(ua))?.[0]
  const app = [["Edge", /Edg\//], ["Opera", /OPR\//], ["Firefox", /Firefox\//], ["Chrome", /Chrome\//], ["Safari", /Safari\//]].find(([, re]) => (re as RegExp).test(ua))?.[0]
  return [app, os].filter(Boolean).join(", ") || ua
}
function Sessions() {
  const { t, lang } = useT()
  const { ctx } = useMe()
  const client = useQueryClient()
  const q = useQuery({ queryKey: ["sessions"], queryFn: () => api<{ items: { id: string; device: string; lastSeen: string }[] }>("GET", "/sessions") })
  const drop = useMutation({ mutationFn: (ids: string[]) => Promise.all(ids.map((id) => api("DELETE", `/sessions/${id}`))), onSuccess: () => void client.invalidateQueries({ queryKey: ["sessions"] }) })
  return <Card title={t("Sesi aktif", "Active sessions")}><Load q={q}>{(r) => { const others = r.items.filter((x) => x.id !== ctx.sessionId); return <><ul className="divide-y divide-line">{r.items.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-2.5"><div className="min-w-0"><p className="truncate font-medium">{deviceName(x.device) || t("Perangkat tidak dikenal", "Unknown device")}</p><p className="text-xs text-mute">{x.id === ctx.sessionId ? t("Sesi ini", "This session") : ago(x.lastSeen, lang)}</p></div>{x.id !== ctx.sessionId && <Button small disabled={drop.isPending} onClick={() => drop.mutate([x.id])}>{t("Cabut", "Revoke")}</Button>}</li>)}</ul>{others.length > 1 && <Button className="mt-3" busy={drop.isPending} onClick={() => drop.mutate(others.map((x) => x.id))}>{t("Cabut semua sesi lain", "Revoke all other sessions")}</Button>}</> }}</Load><Err e={drop.error} /></Card>
}

function Channels() {
  const { t } = useT()
  const { ctx } = useMe()
  const { data: meta } = useMeta()
  const client = useQueryClient()
  const toast = useToast()
  const c = ctx.channels
  const [f, setF] = useState({ email: c.email, telegram: c.telegram, quiet: !!c.quietHours, start: c.quietHours?.start ?? "22:00", end: c.quietHours?.end ?? "07:00" })
  const refresh = () => client.invalidateQueries({ queryKey: ["context"] })
  const save = useMutation({ mutationFn: () => api("PUT", "/me/channels", { email: f.email, telegram: f.telegram, ...(f.quiet ? { quietHours: { start: f.start, end: f.end } } : {}) }), onSuccess: () => { void refresh(); toast(t("Saluran pesan tersimpan", "Channels saved")) } })
  const link = useMutation({ mutationFn: () => api<{ url: string }>("POST", "/me/telegram") })
  return (
    <Card title={t("Saluran pesan", "Notification channels")} note={t("Notifikasi di dalam aplikasi selalu aktif.", "In-app notifications are always on.")}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        <Check checked={f.email} disabled={!ctx.limits.email} onChange={(e) => setF({ ...f, email: e.target.checked })} label="Email" hint={ctx.limits.email ? undefined : t("Belum termasuk paket Anda", "Not included in your plan")} />
        <Check checked={f.telegram} disabled={!ctx.limits.telegram || !ctx.telegramLinked} onChange={(e) => setF({ ...f, telegram: e.target.checked })} label="Telegram" hint={!meta?.telegram ? t("Belum diaktifkan di server ini", "Not enabled on this server") : !ctx.limits.telegram ? t("Belum termasuk paket Anda", "Not included in your plan") : ctx.telegramLinked ? undefined : t("Tautkan akun Telegram lebih dulu", "Link your Telegram account first")} />
        {meta?.telegram && ctx.limits.telegram && !ctx.telegramLinked && <div className="mb-2 ml-8">{link.data ? <a className="font-medium text-link underline underline-offset-2" href={link.data.url} target="_blank" rel="noreferrer" onClick={() => setTimeout(refresh, 15_000)}>{t("Buka Telegram dan tekan Start", "Open Telegram and press Start")}</a> : <Button small busy={link.isPending} onClick={() => link.mutate()}>{t("Tautkan Telegram", "Link Telegram")}</Button>}<Err e={link.error} /></div>}
        <Check checked={f.quiet} onChange={(e) => setF({ ...f, quiet: e.target.checked })} label={t("Jam tenang", "Quiet hours")} hint={t("Email dan Telegram ditunda sampai jam tenang selesai.", "Email and Telegram wait until quiet hours end.")} />
        {f.quiet && <div className="mb-3 ml-8 grid max-w-xs grid-cols-2 gap-3"><Field label={t("Mulai", "Start")}>{(p) => <Input {...p} type="time" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />}</Field><Field label={t("Selesai", "End")}>{(p) => <Input {...p} type="time" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} />}</Field></div>}
        <Err e={save.error} /><Button type="submit" className="mt-2" busy={save.isPending}>{t("Simpan saluran", "Save channels")}</Button>
      </form>
    </Card>
  )
}

function DataCard() {
  const { t } = useT()
  const { ctx } = useMe()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const word = t("HAPUS", "DELETE")
  const pack = useMutation({ mutationFn: () => api("POST", "/me/export"), onSuccess: () => void client.invalidateQueries({ queryKey: ["jobs"] }) })
  const consent = useMutation({ mutationFn: () => api("PUT", "/me/ai-consent", { granted: false }), onSuccess: () => void client.invalidateQueries({ queryKey: ["context"] }) })
  const remove = useMutation({ mutationFn: () => api("DELETE", "/me", { confirm: true }), onSuccess: () => { client.clear(); location.assign("/") } })
  return (
    <Card title={t("Data dan akun", "Data and account")} className="lg:col-span-2">
      <div className="divide-y divide-line [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-3 [&>div]:py-4 [&>div:first-child]:pt-0 [&>div:last-child]:pb-0">
        <div><div className="min-w-0 flex-1 basis-60"><p className="font-medium">{t("Ekspor semua data", "Export all data")}</p><p className="text-sm text-mute">{t("Berkas JSON berisi profil, transaksi, jurnal, strategi, dan refleksi.", "A JSON file with your profile, trades, journal, strategies, and reflections.")}</p></div>{pack.isSuccess ? <LinkButton href="/reports">{t("Lihat status di Laporan", "See status in Reports")}</LinkButton> : <Button busy={pack.isPending} onClick={() => pack.mutate()}>{t("Siapkan ekspor", "Prepare export")}</Button>}<Err e={pack.error} /></div>
        <div><div className="min-w-0 flex-1 basis-60"><p className="font-medium">{t("Persetujuan analisis AI", "AI analysis consent")}</p><p className="text-sm text-mute">{ctx.aiConsent ? t("Diberikan. Hanya angka agregat yang dikirim.", "Given. Only aggregate figures are sent.") : t("Belum diberikan. Tidak ada data yang dikirim ke AI.", "Not given. No data is sent to AI.")}</p></div>{ctx.aiConsent ? <Button busy={consent.isPending} onClick={() => consent.mutate()}>{t("Cabut", "Withdraw")}</Button> : <LinkButton href="/insights">{t("Pelajari", "Learn more")}</LinkButton>}</div>
        <div><div className="min-w-0 flex-1 basis-60"><p className="font-medium">{t("Hapus akun", "Delete account")}</p><p className="text-sm text-mute">{t("Memutus semua koneksi, mengeluarkan semua sesi, lalu menghapus data.", "Disconnects everything, signs out all sessions, then deletes your data.")}</p></div><Button kind="danger" onClick={() => setOpen(true)}>{t("Hapus akun", "Delete account")}</Button></div>
      </div>
      <Dialog open={open} onClose={() => { setOpen(false); setTyped("") }} title={t("Hapus akun TradeLogix?", "Delete your TradeLogix account?")} footer={<><Button onClick={() => { setOpen(false); setTyped("") }}>{t("Batal", "Cancel")}</Button><Button kind="danger" busy={remove.isPending} disabled={typed.trim() !== word} onClick={() => remove.mutate()}>{t("Hapus akun selamanya", "Delete account for good")}</Button></>}>
        <div className="space-y-4"><Notice tone="warn">{t("Transaksi, jurnal, gambar, dan laporan dihapus dan tidak dapat dikembalikan. Siapkan ekspor lebih dulu bila perlu.", "Trades, journals, images, and reports are deleted and cannot be restored. Prepare an export first if you need one.")}</Notice><Field label={t(`Ketik ${word} untuk melanjutkan`, `Type ${word} to continue`)}>{(p) => <Input {...p} value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />}</Field><Err e={remove.error} /></div>
      </Dialog>
    </Card>
  )
}
