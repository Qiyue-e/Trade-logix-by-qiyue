"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { BrokerTime, CURRENCIES } from "@/components/broker-time"
import { StateBadge } from "@/components/shell"
import { Button, Card, Confirm, Definition, Dialog, Empty, Field, Input, LinkButton, Load, Money, Notice, PageHead, Select, Table, cx, useToast } from "@/components/ui"
import { api } from "@/lib/api"
import { addDays, ago, dateTime, localDay, num, toUtc } from "@/lib/format"
import { useDetails, useScope, type Account, type Details } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

export default function Accounts() {
  const { t } = useT()
  const s = useScope()
  const [adding, setAdding] = useState(useSearchParams().get("new") === "manual")
  const q = useDetails(s.accountId)
  return (
    <>
      <PageHead title={t("Akun trading", "Trading accounts")} sub={t("Akun manual dan akun MT5 selalu terpisah.", "Manual and MT5 accounts are always separate.")}><Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />{t("Akun manual", "Manual account")}</Button><LinkButton kind="primary" href="/connect?new=1">{t("Hubungkan MT5", "Connect MT5")}</LinkButton></PageHead>
      {!s.accounts.length ? <Card><Empty title={t("Belum ada akun", "No accounts yet")}>{t("Hubungkan MT5 agar transaksi masuk sendiri, atau buat akun manual.", "Connect MT5 to import trades automatically, or create a manual account.")}</Empty></Card> : <div className="grid items-start gap-4 lg:grid-cols-12">
        <ul className="space-y-2 lg:col-span-4">{s.accounts.map((a) => <li key={a.id}><button type="button" aria-pressed={a.id === s.accountId} onClick={() => void s.switchAccount(a.id)} className={cx("flex w-full items-center justify-between gap-3 rounded-card border bg-panel p-4 text-left transition", a.id === s.accountId ? "border-link" : "border-line hover:border-field")}><span className="min-w-0"><span className="block truncate font-medium">{a.alias}</span><span className="block text-xs text-mute">{a.currency}{a.loginMask && ` · ${a.loginMask}`}</span></span><StateBadge state={a.status} /></button></li>)}</ul>
        <div className="min-w-0 lg:col-span-8">{s.accountId && <Load q={q}>{(d) => <Detail key={d.id} d={d} />}</Load>}</div>
      </div>}
      {adding && <Manual onClose={() => { setAdding(false); s.set({ new: null }) }} />}
    </>
  )
}

function Manual({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const { me } = useMe()
  const s = useScope()
  const client = useQueryClient()
  const [alias, setAlias] = useState("")
  const [currency, setCurrency] = useState(me.currency)
  const make = useMutation({ mutationFn: () => api<Account>("POST", "/accounts", { alias: alias.trim(), source: "manual", currency }), onSuccess: async (a) => { await client.invalidateQueries({ queryKey: ["accounts"] }); onClose(); void s.switchAccount(a.id) } })
  return <Dialog open onClose={onClose} title={t("Buat akun manual", "Create a manual account")} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind="primary" disabled={!alias.trim()} busy={make.isPending} onClick={() => make.mutate()}>{t("Buat akun", "Create account")}</Button></>}><div className="space-y-4"><Field label={t("Nama akun", "Account name")}>{(p) => <Input {...p} maxLength={80} value={alias} onChange={(e) => setAlias(e.target.value)} />}</Field><Field label={t("Mata uang", "Currency")} hint={t("Tidak dapat diganti setelah akun dibuat.", "This cannot be changed later.")}>{(p) => <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>{[...new Set([me.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>{make.error && <p role="alert" className="text-sm text-down">{make.error.message}</p>}</div></Dialog>
}

function Detail({ d }: { d: Details }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const client = useQueryClient()
  const toast = useToast()
  const [time, setTime] = useState(useSearchParams().get("time") === "1")
  const [cut, setCut] = useState(false)
  const [sync, setSync] = useState(false)
  const [alias, setAlias] = useState(d.alias)
  const refresh = () => { for (const k of ["account", "accounts"]) void client.invalidateQueries({ queryKey: [k] }) }
  const rename = useMutation({ mutationFn: () => api("PATCH", `/accounts/${d.id}`, { alias: alias.trim() }), onSuccess: () => { refresh(); toast(t("Nama tersimpan", "Name saved")) } })
  const revoke = useMutation({ mutationFn: () => api("DELETE", `/accounts/${d.id}/connection`), onSuccess: () => { refresh(); setCut(false); toast(t("Koneksi diputus", "Disconnected")) } })
  const none = (x = t("Belum ada", "None yet")) => <span className="font-normal text-mute">{x}</span>
  const when = (v: string | null) => (v ? <>{dateTime(v, lang, me.timezone)} <span className="font-normal text-mute">({ago(v, lang)})</span></> : none())
  const r = d.offsetRule
  const connected = !!d.tokenExpiresAt && d.lastError !== "REVOKED_BY_OWNER"
  return (
    <div className="space-y-4">
      <Card title={d.alias} actions={<StateBadge state={d.state} />}>
        <form className="mb-5 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); rename.mutate() }}><Field label={t("Nama akun", "Account name")} className="flex-1 basis-52" error={rename.error?.message}>{(p) => <Input {...p} maxLength={80} value={alias} onChange={(e) => setAlias(e.target.value)} />}</Field><Button type="submit" busy={rename.isPending} disabled={!alias.trim() || alias.trim() === d.alias}>{t("Simpan nama", "Save name")}</Button></form>
        <Definition items={[[t("Mata uang", "Currency"), d.currency], [t("Mode", "Mode"), { netting: "Netting", hedging: "Hedging", manual: "Manual" }[d.mode] ?? d.mode], ...(d.source === "mt5" ? [["Server", d.server ?? none()], [t("Nomor akun", "Account number"), d.loginMask ?? none()], [t("Terakhir terlihat", "Last seen"), when(d.lastSeen)], [t("Cocok sampai", "Matched through"), when(d.matchedThrough)], [t("Versi EA", "EA version"), d.eaVersion ?? none()], [t("Izin berlaku sampai", "Access valid until"), d.tokenExpiresAt ? dateTime(d.tokenExpiresAt, lang, me.timezone) : none()], [t("Waktu server", "Server time"), r ? (r.type === "iana" ? r.zone : `UTC${(r.offset ?? r.base ?? 0) >= 0 ? "+" : "−"}${num(Math.abs(r.offset ?? r.base ?? 0) / 60, lang)}${r.type === "us_dst" ? t(", DST Amerika", ", US DST") : ""}`) : none(t("Belum dipilih", "Not set"))]] as [string, React.ReactNode][] : [])]} />
        {d.source === "mt5" && <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">{connected ? <><Button onClick={() => setSync(true)}>{t("Baca ulang histori", "Read history again")}</Button><Button onClick={() => setTime(true)}>{t("Atur waktu server", "Set server time")}</Button><LinkButton href={`/connect?account=${d.id}`}>{t("Sambungkan ulang", "Reconnect")}</LinkButton><Button kind="danger" className="ml-auto" onClick={() => setCut(true)}>{t("Putuskan", "Disconnect")}</Button></> : <><LinkButton kind="primary" href={`/connect?account=${d.id}`}>{t("Hubungkan MT5", "Connect MT5")}</LinkButton>{d.historyFrom && <Button onClick={() => setTime(true)}>{t("Atur waktu server", "Set server time")}</Button>}</>}</div>}
      </Card>
      {d.source === "mt5" && <Flows d={d} />}
      {time && <BrokerTime d={d} open onClose={() => { setTime(false); s.set({ time: null }) }} />}
      {sync && <Resync d={d} onClose={() => setSync(false)} />}
      <Confirm open={cut} onClose={() => setCut(false)} title={t("Putuskan akun ini?", "Disconnect this account?")} action={t("Putuskan", "Disconnect")} onConfirm={() => revoke.mutate()} busy={revoke.isPending} error={revoke.error}><p>{t("Data langsung berhenti masuk dan login broker yang tersimpan dihapus. Histori, jurnal, dan gambar tetap tersimpan, dan akun bisa dihubungkan lagi kapan saja.", "Data stops arriving at once and any saved broker login is deleted. Your history, journal, and images stay, and you can reconnect at any time.")}</p></Confirm>
    </div>
  )
}

function Resync({ d, onClose }: { d: Details; onClose: () => void }) {
  const { t } = useT()
  const { me } = useMe()
  const toast = useToast()
  const today = localDay(Date.now(), me.timezone)
  const [from, setFrom] = useState(addDays(today, -30))
  const [to, setTo] = useState(today)
  const go = useMutation({ mutationFn: () => api("POST", `/accounts/${d.id}/resync`, { from: toUtc(from, me.timezone), to: toUtc(addDays(to, 1), me.timezone) }), onSuccess: () => { toast(t("Permintaan dikirim ke EA", "Request sent to the EA")); onClose() } })
  return <Dialog open onClose={onClose} title={t("Baca ulang histori", "Read history again")} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={go.isPending} disabled={!from || !to || from > to} onClick={() => go.mutate()}>{t("Baca ulang", "Read again")}</Button></>}><p className="mb-4 text-sm text-mute">{t("EA mengirim ulang deal pada rentang ini saat terminal menyala. Data yang sama tidak tercatat dua kali, dan jurnal Anda tidak berubah.", "The EA sends the deals in this range again while the terminal is running. Nothing is counted twice, and your journal does not change.")}</p><div className="grid grid-cols-2 gap-4"><Field label={t("Dari", "From")}>{(p) => <Input {...p} type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field><Field label={t("Sampai", "To")}>{(p) => <Input {...p} type="date" min={from} max={today} value={to} onChange={(e) => setTo(e.target.value)} />}</Field></div>{go.error && <p role="alert" className="mt-3 text-sm text-down">{go.error.message}</p>}</Dialog>
}

type Flow = { id: string; kind: string; state: string; amount: string; currency: string; bookedAt: string | null; ticket: string; brokerKind: string; comment: string | null; voided: boolean }
function Flows({ d }: { d: Details }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const client = useQueryClient()
  const q = useQuery({ queryKey: ["account", d.id, "flows"], queryFn: () => api<{ items: Flow[] }>("GET", `/accounts/${d.id}/flows`) })
  const set = useMutation({ mutationFn: (x: { id: string; kind: string }) => api("PATCH", `/flows/${x.id}`, { kind: x.kind }), onSuccess: () => void client.invalidateQueries({ queryKey: ["account", d.id] }) })
  const kinds: Record<string, string> = { deposit: t("Deposit", "Deposit"), withdrawal: t("Penarikan", "Withdrawal"), credit: t("Kredit", "Credit"), bonus: "Bonus", correction: t("Koreksi", "Correction"), trading_cost: t("Biaya trading", "Trading cost"), other: t("Lainnya", "Other") }
  return (
    <Card title={t("Arus dana", "Cash flows")} note={t("Deposit dan penarikan tidak dihitung sebagai untung atau rugi. Koreksi jenisnya bila broker memakai kode umum.", "Deposits and withdrawals never count as profit or loss. Correct the type if your broker uses a generic code.")}>
      {d.attention.unconfirmedFlows > 0 && <div className="mb-3"><Notice tone="warn">{t(`${d.attention.unconfirmedFlows} arus dana perlu dipastikan jenisnya.`, `${d.attention.unconfirmedFlows} cash flows need their type confirmed.`)}</Notice></div>}
      {set.error && <p role="alert" className="mb-2 text-sm text-down">{set.error.message}</p>}
      <Load q={q}>{(r) => r.items.length ? <Table label={t("Arus dana", "Cash flows")}><thead><tr>{[t("Waktu", "Time"), t("Jenis", "Type"), t("Komentar broker", "Broker comment")].map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col" className="!text-right">{t("Jumlah", "Amount")}</th></tr></thead><tbody>{r.items.map((f) => <tr key={f.id} className={f.voided ? "text-mute line-through" : ""}><td className="text-xs whitespace-nowrap">{f.bookedAt ? dateTime(f.bookedAt, lang, me.timezone) : t("Belum pasti", "Uncertain")}</td><td className="min-w-40"><Select aria-label={`${t("Jenis", "Type")} #${f.ticket}`} className="!min-h-9" value={f.state === "unconfirmed" ? "" : f.kind} disabled={set.isPending || f.voided} onChange={(e) => set.mutate({ id: f.id, kind: e.target.value })}>{f.state === "unconfirmed" && <option value="">{t("Pilih jenis", "Choose type")}</option>}{Object.entries(kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td><td className="text-xs text-mute">{f.comment}</td><td className="text-right"><Money value={f.amount} currency={f.currency} signed /></td></tr>)}</tbody></Table> : <p className="text-mute">{t("Belum ada arus dana.", "No cash flows yet.")}</p>}</Load>
    </Card>
  )
}
