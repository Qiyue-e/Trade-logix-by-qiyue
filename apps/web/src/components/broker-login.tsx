"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Loader2 } from "lucide-react"
import { useEffect, useState } from "react"
import { BrokerTime } from "@/components/broker-time"
import { Button, Card, Field, Input, LinkButton, Notice, Segmented, Select, cx, useToast } from "@/components/ui"
import { api } from "@/lib/api"
import { num } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { exnessServers, kindOf, type ServerKind } from "@/lib/servers"
import { useT } from "@/lib/session"

export type LoginOptions = { available: boolean; servers: string[] }
export type LoginState = { state: "none" | "queued" | "starting" | "connecting" | "syncing" | "online" | "failed"; error: string | null; server: string | null; updatedAt: string | null }
export const useLoginOptions = () => useQuery({ queryKey: ["terminal-options"], queryFn: () => api<LoginOptions>("GET", "/terminal-logins/options"), refetchInterval: (q) => (q.state.data?.available ? 60_000 : 5000) })
export const useLoginState = (id: string) => useQuery({ queryKey: ["account", id, "terminal"], enabled: !!id, queryFn: () => api<LoginState>("GET", `/accounts/${id}/terminal`), refetchInterval: (q) => (["queued", "starting", "connecting", "syncing"].includes(q.state.data?.state ?? "") ? 1500 : false) })

const REASONS: Record<string, [string, string]> = {
  LOGIN_REJECTED: ["Broker menolak login ini. Periksa nomor akun, kata sandi investor, dan server.", "The broker rejected this login. Check the account number, investor password, and server."],
  MASTER_PASSWORD: ["Itu kata sandi trading utama, jadi kami menolaknya dan tidak menyimpannya. Isi kata sandi investor.", "That is the main trading password, so we refused it and did not store it. Enter the investor password."],
  SERVER_UNKNOWN: ["MT5 di komputer server belum mengenal server ini atau sedang tidak tersambung ke internet. Buka MT5, pilih File → Open an Account, cari nama broker, lalu tutup dan coba lagi.", "MT5 on the server computer does not know this server yet, or it is offline. Open MT5, choose File → Open an Account, search for the broker name, then close it and try again."],
  NO_CHART: ["Akun masuk, tetapi MT5 tidak bisa membuka chart untuk membaca data. Pakai cara pasang EA sendiri.", "The account signed in, but MT5 could not open a chart to read data. Install the EA yourself instead."],
  ACCOUNT_MISMATCH: ["Nomor atau server ini berbeda dari akun yang tersimpan. Buat akun baru untuk nomor tersebut.", "This number or server differs from the saved account. Create a new account for it."],
  ACCOUNT_ALREADY_CONNECTED: ["Akun broker ini sudah ada di daftar akun Anda.", "This broker account is already in your list."],
  QUOTA_EXCEEDED: ["Kuota akun MT5 aktif sudah terpakai. Putuskan akun lain lebih dulu.", "Your MT5 account quota is used up. Disconnect another account first."],
}

export function BrokerLogin({ options, initial }: { options: LoginOptions; initial: string | null }) {
  const { t, lang } = useT()
  const s = useScope()
  const client = useQueryClient()
  const toast = useToast()
  const [account, setAccount] = useState(initial)
  const [kind, setKind] = useState<ServerKind>("real")
  const [server, setServer] = useState("")
  const [custom, setCustom] = useState(false)
  const [login, setLogin] = useState("")
  const [password, setPassword] = useState("")
  const [alias, setAlias] = useState("")
  const [days, setDays] = useState("90")
  const [editing, setEditing] = useState(false)
  const [time, setTime] = useState(false)
  const [exposed, setExposed] = useState(false)
  useEffect(() => setExposed(location.protocol === "http:" && !["localhost", "127.0.0.1"].includes(location.hostname)), [])
  const state = useLoginState(account ?? "")
  const d = useDetails(account ?? "").data
  const now = state.data?.state ?? "none"
  const running = !!account && !["none", "failed"].includes(now)
  const send = useMutation({
    mutationFn: () => api<{ accountId: string }>("POST", "/terminal-logins", { ...(account ? { accountId: account } : { alias: alias.trim() || `${kind === "demo" ? "Demo" : "Real"} ${login.slice(-4)}` }), server: server.trim(), login: login.trim(), password, historyDays: Number(days) }),
    onSuccess: async (r) => { setPassword(""); setEditing(false); setAccount(r.accountId); await client.invalidateQueries({ queryKey: ["accounts"] }); void client.invalidateQueries({ queryKey: ["account", r.accountId] }) },
  })
  const connected = now === "syncing" || now === "online"
  useEffect(() => { if (connected) { for (const k of ["accounts", "account"]) void client.invalidateQueries({ queryKey: [k] }); toast(t("Akun tersambung", "Account connected")) } }, [connected]) // eslint-disable-line react-hooks/exhaustive-deps
  // Login yang gagal diperbaiki di tempat, jadi server terakhir tidak perlu diketik ulang.
  const last = state.data?.server
  useEffect(() => { if (last) { setServer((x) => x || last); setKind(kindOf(last)) } }, [last])
  const groups = exnessServers(kind)
  const used = options.servers.filter((x) => kindOf(x) === kind)
  const listed = [...used, ...groups.flatMap((g) => g.servers)]
  const typing = custom || (!!server && !listed.includes(server))
  const pick = (k: ServerKind) => { setKind(k); if (!typing) setServer("") }

  if (running && !editing) {
    const at = { queued: 0, starting: 0, connecting: 1, syncing: 2, online: d?.state === "online" ? 4 : 2 }[now as "queued"]
    const steps = [t("Menyalakan MT5 di latar belakang", "Starting MT5 in the background"), t(`Masuk ke ${state.data?.server ?? "broker"}`, `Signing in to ${state.data?.server ?? "the broker"}`), d?.processed ? t(`Membaca histori, ${num(d.processed, lang)} deal`, `Reading history, ${num(d.processed, lang)} deals`) : t("Membaca histori", "Reading history"), t("Tersambung", "Connected")]
    return (
      <Card title={d?.alias ?? t("Menyambungkan akun", "Connecting the account")}>
        <ol className="space-y-3" aria-live="polite">{steps.map((x, i) => <li key={i} className={cx("flex items-center gap-3", i > at && "text-mute")}><span aria-hidden className="grid size-6 place-items-center">{i < at ? <Check className="size-5 text-up" /> : i === at ? <Loader2 className="size-5 animate-spin text-link" /> : <span className="size-2 rounded-full bg-field" />}</span>{x}</li>)}</ol>
        <p className="mt-4 text-sm text-mute">{connected ? t("Anda boleh menutup halaman ini. Sinkronisasi berjalan selama TradeLogix menyala di komputer ini.", "You can leave this page. Syncing continues while TradeLogix runs on this computer.") : t("Biasanya kurang dari satu menit.", "This usually takes under a minute.")}</p>
        {connected && d && !d.offsetRule && <div className="mt-4"><Notice tone="warn" title={t("Pilih waktu server broker", "Choose your broker's server time")} actions={<Button small kind="primary" onClick={() => setTime(true)}>{t("Pilih waktu server", "Set server time")}</Button>}>{t("Ini diperlukan supaya deal lama masuk ke tanggal yang tepat.", "Needed so older deals land on the right date.")}</Notice></div>}
        <div className="mt-5 flex flex-wrap gap-2">{connected && <LinkButton kind="primary" href={`/dashboard?account=${account}`}>{t("Buka dashboard", "Open dashboard")}</LinkButton>}<Button onClick={() => setEditing(true)}>{t("Ganti login", "Change login")}</Button></div>
        {time && d && <BrokerTime d={d} open onClose={() => setTime(false)} />}
      </Card>
    )
  }
  const mt5 = s.accounts.filter((a) => a.mode !== "manual" && a.status !== "manual")
  const reason = now === "failed" && !send.isPending ? REASONS[state.data?.error ?? ""] ?? [`Sambungan gagal (${state.data?.error}).`, `Connection failed (${state.data?.error}).`] : null
  return (
    <Card title={t("Masuk ke akun broker", "Sign in to your broker account")}>
      <form className="space-y-5" autoComplete="off" onSubmit={(e) => { e.preventDefault(); send.mutate() }}>
        {exposed && <Notice tone="warn" title={t("Sebaiknya isi login ini dari komputer", "Better to enter this login on the computer")}>{t("HP tersambung lewat alamat Wi-Fi yang tidak terenkripsi. Setelah akun tersambung, semuanya bisa dibuka dari HP.", "Your phone uses an unencrypted Wi-Fi address. Once the account is connected, you can view everything on the phone.")}</Notice>}
        {reason && <Notice tone="down" title={t("Belum tersambung", "Not connected")}>{t(...reason)}</Notice>}
        {mt5.length > 0 && <Field label={t("Akun TradeLogix", "TradeLogix account")}>{(p) => <Select {...p} value={account ?? ""} onChange={(e) => { setAccount(e.target.value || null); setEditing(!!e.target.value) }}><option value="">{t("Buat akun baru", "Create a new account")}</option>{mt5.map((x) => <option key={x.id} value={x.id}>{x.alias}</option>)}</Select>}</Field>}
        <div><p className="mb-1.5 text-sm font-medium">{t("Tipe akun trading", "Trading account type")}</p><Segmented label={t("Tipe akun trading", "Trading account type")} value={kind} onChange={pick} options={[["real", "Real"], ["demo", "Demo"]]} /></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Login" hint={t("Nomor akun MT5", "MT5 account number")}>{(p) => <Input {...p} inputMode="numeric" pattern="\d{3,20}" autoComplete="off" required value={login} onChange={(e) => setLogin(e.target.value.replace(/\D/g, ""))} />}</Field>
          <Field label={t("Kata sandi investor", "Investor password")} hint={t("Bukan kata sandi trading", "Not your trading password")}>{(p) => <Input {...p} type="password" autoComplete="new-password" maxLength={64} required value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          <Field label="Server" hint={typing ? t("Tulis sama persis dengan yang tampil di MT5", "Type it exactly as shown in MT5") : t("Lihat nama server di MT5, pada akun yang sama", "Check the server name in MT5 for the same account")}>{(p) => <>
            <Select {...p} required value={typing ? "other" : server} onChange={(e) => { const other = e.target.value === "other"; setCustom(other); setServer(other ? "" : e.target.value) }}>
              <option value="" disabled>{t("Pilih server", "Choose a server")}</option>
              {used.length > 0 && <optgroup label={t("Pernah dibuka di komputer ini", "Opened on this computer before")}>{used.map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>}
              {groups.map((g) => ({ ...g, servers: g.servers.filter((x) => !used.includes(x)) })).filter((g) => g.servers.length).map((g) => <optgroup key={g.name} label={g.name}>{g.servers.map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>)}
              <optgroup label={t("Tidak ada di daftar", "Not in the list")}><option value="other">{t("Tulis nama server sendiri", "Type the server name")}</option></optgroup>
            </Select>
            {typing && <Input className="mt-2" aria-label={t("Nama server", "Server name")} autoComplete="off" maxLength={64} required value={server} onChange={(e) => { setCustom(true); setServer(e.target.value) }} />}
          </>}</Field>
          <Field label={t("Ambil histori", "Import history")}>{(p) => <Select {...p} value={days} onChange={(e) => setDays(e.target.value)}><option value="90">{t("90 hari terakhir", "Last 90 days")}</option><option value="365">{t("1 tahun terakhir", "Last year")}</option><option value="1825">{t("5 tahun terakhir", "Last 5 years")}</option></Select>}</Field>
          {!account && <Field label={t("Nama akun", "Account name")} hint={t("Boleh kosong", "Optional")}>{(p) => <Input {...p} maxLength={80} value={alias} onChange={(e) => setAlias(e.target.value)} />}</Field>}
        </div>
        {send.error && <p role="alert" className="text-sm text-down">{send.error.message}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" kind="primary" busy={send.isPending} disabled={!login || !password || !server.trim()}>{t("Sambungkan", "Connect")}</Button>{running && <Button type="button" onClick={() => setEditing(false)}>{t("Batal", "Cancel")}</Button>}</div>
      </form>
      <details className="mt-5 border-t border-line pt-3"><summary className="py-1 text-sm font-medium">{t("Cara membuat kata sandi investor", "How to create an investor password")}</summary><p className="mt-1 max-w-[65ch] text-sm text-mute">{t("Di MT5 desktop, masuk dengan kata sandi utama. Buka Tools → Options → Server, tekan Change, pilih “Change investor (read only) password”, lalu buat kata sandi baru. Kata sandi ini hanya bisa melihat akun dan tidak bisa membuka atau menutup order.", "In MT5 desktop, sign in with the main password. Open Tools → Options → Server, press Change, choose “Change investor (read only) password”, and set a new one. It can only view the account and cannot open or close orders.")}</p></details>
      <p className="mt-3 max-w-[65ch] text-sm text-mute">{t("Login disimpan terenkripsi di server TradeLogix dan dihapus saat Anda memutuskan akun.", "Your login is stored encrypted on the TradeLogix server and deleted when you disconnect the account.")}</p>
    </Card>
  )
}
