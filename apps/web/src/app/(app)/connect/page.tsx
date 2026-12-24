"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Download } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useEffect, useState, type ReactNode } from "react"
import { BrokerLogin, useLoginOptions } from "@/components/broker-login"
import { BrokerTime } from "@/components/broker-time"
import { Copyable } from "@/components/copyable"
import { Button, Card, Definition, Field, Input, LinkButton, Load, Notice, PageHead, Segmented, Select, Skeleton, cx, useToast } from "@/components/ui"
import { api } from "@/lib/api"
import { num } from "@/lib/format"
import { useDetails, useScope, type Account } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Pairing = { state: "waiting" | "claimed" | "approved" | "connected" | "rejected" | "expired"; server: string; loginMask: string; device: string }
type Manifest = { version: string; compilerBuild: string; files: Record<string, { sha256: string; bytes: number }> }

const Step = ({ n, title, children, muted }: { n: number; title: string; children: ReactNode; muted?: boolean }) => <li className={cx("grid grid-cols-[2rem_1fr] gap-x-3", muted && "opacity-60")}><span aria-hidden className="grid size-8 place-items-center rounded-full border border-field text-sm font-medium tabular-nums">{n}</span><div className="min-w-0 pb-8"><h2 className="mb-2 pt-1 font-semibold">{title}</h2>{children}</div></li>

/** Login broker menjadi pilihan utama bila server punya penghubung MT5. Pasang EA sendiri selalu tersedia. */
export default function Connect() {
  const { t } = useT()
  const sp = useSearchParams()
  const options = useLoginOptions()
  const [way, setWay] = useState<"login" | "ea" | null>(null)
  if (options.isPending) return <Skeleton className="h-96 max-w-3xl" />
  const available = !!options.data?.available
  const shown = way ?? (available ? "login" : "ea")
  return (
    <div className="max-w-3xl">
      <PageHead title={t("Hubungkan MT5", "Connect MT5")} sub={t("TradeLogix hanya membaca data dan tidak memiliki fungsi untuk mengirim order.", "TradeLogix only reads data and has no function that sends orders.")} />
      <div className="mb-5"><Segmented label={t("Cara menghubungkan", "Connection method")} value={shown} onChange={setWay} options={[["login", t("Login broker", "Broker login")], ["ea", t("Pasang EA sendiri", "Install the EA yourself")]]} /></div>
      {shown === "ea" ? <InstallEa /> : available ? <BrokerLogin options={options.data!} initial={sp.get("new") ? null : sp.get("account")} />
        : <Notice tone="warn" title={t("Login broker belum tersedia di server ini", "Broker login is not available on this server")}>{t("Server TradeLogix harus berjalan di Windows dengan MetaTrader 5 terpasang. Anda tetap bisa memasang EA sendiri.", "The TradeLogix server must run on Windows with MetaTrader 5 installed. You can still install the EA yourself.")}</Notice>}
    </div>
  )
}

function InstallEa() {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const sp = useSearchParams()
  const client = useQueryClient()
  const toast = useToast()
  const [origin, setOrigin] = useState("")
  useEffect(() => setOrigin(location.origin), [])
  const [chosen, setChosen] = useState<string | null>(sp.get("new") ? null : sp.get("account"))
  const [alias, setAlias] = useState("")
  const [pair, setPair] = useState<{ pairingId: string; code: string; expiresAt: string } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [time, setTime] = useState(false)
  useEffect(() => { if (!pair) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [pair])
  const manifest = useQuery({ queryKey: ["ea"], queryFn: async () => { const r = await fetch("/ea/manifest.json"); if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.json()) as Manifest }, staleTime: Infinity })
  const details = useDetails(chosen ?? "")
  const mt5 = s.accounts.filter((a) => a.mode !== "manual" && a.status !== "manual")
  const code = useMutation({
    mutationFn: async () => {
      let id = chosen
      if (!id) { const a = await api<Account>("POST", "/accounts", { alias: alias.trim(), source: "mt5", currency: me.currency }); id = a.id; setChosen(id); await client.invalidateQueries({ queryKey: ["accounts"] }) }
      return api<{ pairingId: string; code: string; expiresAt: string }>("POST", `/accounts/${id}/pairings`)
    }, onSuccess: (r) => { setPair(r); setNow(Date.now()) },
  })
  const status = useQuery({ queryKey: ["pairing", pair?.pairingId], enabled: !!pair, queryFn: () => api<Pairing>("GET", `/pairings/${pair!.pairingId}`), refetchInterval: (q) => (["connected", "rejected", "expired"].includes(q.state.data?.state ?? "") ? false : 2000) })
  const p = status.data
  const answer = useMutation({ mutationFn: (ok: boolean) => (ok ? api("POST", `/pairings/${pair!.pairingId}/approve`, { confirmed: true }) : api("POST", `/pairings/${pair!.pairingId}/reject`)), onSuccess: () => { void client.invalidateQueries({ queryKey: ["pairing"] }); void client.invalidateQueries({ queryKey: ["accounts"] }) } })
  const done = p?.state === "connected"
  useEffect(() => { if (done) { for (const k of ["accounts", "account"]) void client.invalidateQueries({ queryKey: [k] }); toast(t("Akun tersambung", "Account connected")) } }, [done, client, t, toast])
  const left = pair ? Math.max(0, Math.round((Date.parse(pair.expiresAt) - now) / 1000)) : 0
  const expired = p?.state === "expired" || (!!pair && left === 0 && p?.state === "waiting")
  const d = details.data
  return (
    <>
      <ol>
        <Step n={1} title={t("Pilih akun", "Choose an account")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {mt5.length > 0 && <Field label={t("Akun TradeLogix", "TradeLogix account")}>{(a) => <Select {...a} value={chosen ?? ""} disabled={!!pair && !expired && !done} onChange={(e) => { setChosen(e.target.value || null); setPair(null) }}><option value="">{t("Buat akun baru", "Create a new account")}</option>{mt5.map((x) => <option key={x.id} value={x.id}>{x.alias}</option>)}</Select>}</Field>}
            {!chosen && <Field label={t("Nama akun baru", "New account name")} hint={t("Mata uang dan mode mengikuti broker.", "Currency and mode follow the broker.")}>{(a) => <Input {...a} maxLength={80} value={alias} onChange={(e) => setAlias(e.target.value)} />}</Field>}
          </div>
        </Step>
        <Step n={2} title={t("Pasang EA", "Install the EA")}>
          <Load q={manifest}>{(m) => <div className="space-y-3"><div className="flex flex-wrap gap-2"><a href="/ea/TradeLogix.ex5" download className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-action px-4 text-sm font-medium text-white hover:brightness-110"><Download className="size-4" aria-hidden />{t("Unduh EA", "Download EA")} v{m.version}</a><a href="/ea/TradeLogix.mq5" download className="inline-flex min-h-10 items-center rounded-lg border border-line bg-raised px-4 text-sm font-medium hover:border-field">{t("Unduh kode sumber", "Download source code")}</a></div>
            <p className="text-sm text-mute">{t(`Dikompilasi dengan MetaEditor ${m.compilerBuild}. Perbarui MetaTrader 5 bila EA tidak mau dimuat. Simpan berkas di File → Open Data Folder → MQL5 → Experts, lalu klik kanan Navigator → Refresh.`, `Compiled with MetaEditor ${m.compilerBuild}. Update MetaTrader 5 if the EA will not load. Save the file in File → Open Data Folder → MQL5 → Experts, then right-click Navigator → Refresh.`)}</p>
            {d?.eaVersion && d.eaVersion !== m.version && <Notice tone="warn">{t(`Terminal Anda memakai EA versi ${d.eaVersion}. Ganti dengan versi ${m.version}.`, `Your terminal runs EA version ${d.eaVersion}. Replace it with version ${m.version}.`)}</Notice>}
            <details><summary className="py-1 text-sm font-medium">{t("Periksa keaslian berkas", "Verify the file")}</summary><p className="mt-1 text-xs break-all text-mute">SHA-256: <code>{m.files["TradeLogix.ex5"].sha256}</code></p></details></div>}</Load>
        </Step>
        <Step n={3} title={t("Izinkan alamat server", "Allow the server address")}>
          <p className="mb-2 text-sm text-mute">{t("Di MT5 buka Tools → Options → Expert Advisors, centang “Allow WebRequest for listed URL”, lalu tambahkan:", "In MT5 open Tools → Options → Expert Advisors, tick “Allow WebRequest for listed URL”, then add:")}</p>
          <Copyable text={origin} label={t("alamat server", "server address")} />
          {origin.startsWith("http://") && <p className="mt-2 text-sm text-warn">{t("Alamat ini bukan HTTPS. EA hanya menerima HTTP untuk uji lokal.", "This address is not HTTPS. The EA accepts HTTP only for local testing.")}</p>}
        </Step>
        <Step n={4} title={t("Buat kode dan pasang EA ke chart", "Create a code and attach the EA to a chart")}>
          {!pair || expired || p?.state === "rejected" ? <>
            {expired && <div className="mb-3"><Notice tone="warn" title={t("Kode sudah habis", "The code expired")}>{t("Buat kode baru, lalu ganti isinya di input EA.", "Create a new code and update the EA input.")}</Notice></div>}
            {p?.state === "rejected" && <div className="mb-3"><Notice tone="warn" title={t("Sambungan ditolak", "Connection rejected")}>{t("Masuk ke akun yang benar di MT5, lalu buat kode baru.", "Sign in to the right account in MT5, then create a new code.")}</Notice></div>}
            <Button kind="primary" busy={code.isPending} disabled={!chosen && !alias.trim()} onClick={() => code.mutate()}>{pair ? t("Buat kode baru", "Create a new code") : t("Buat kode", "Create code")}</Button>
            {!chosen && !alias.trim() && <p className="mt-2 text-sm text-mute">{t("Isi nama akun di langkah 1 lebih dulu.", "Name the account in step 1 first.")}</p>}
            {code.error && <p role="alert" className="mt-2 text-sm text-down">{code.error.message}</p>}
          </> : p?.state === "waiting" || !p ? <div className="space-y-3">
            <Copyable text={pair.code} label={t("kode", "code")} />
            <p className="text-sm text-mute" aria-live="off">{t(`Berlaku ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} lagi.`, `Valid for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}.`)} {t("Seret EA TradeLogix ke satu chart, isi InpServerUrl dengan alamat di atas dan InpPairingCode dengan kode ini.", "Drag the TradeLogix EA onto one chart, set InpServerUrl to the address above and InpPairingCode to this code.")}</p>
            <p role="status" className="text-sm">{t("Menunggu EA…", "Waiting for the EA…")}</p>
          </div> : <p className="text-sm text-mute">{t("Kode sudah dipakai oleh EA.", "The EA has used the code.")}</p>}
        </Step>
        <Step n={5} title={t("Pastikan akunnya benar", "Confirm it is the right account")} muted={!p || p.state === "waiting" || expired}>
          {p && ["claimed", "approved", "connected"].includes(p.state) ? <div className="space-y-4"><Definition items={[["Server", p.server], [t("Nomor akun", "Account number"), p.loginMask], [t("Perangkat", "Device"), p.device]]} />
            {p.state === "claimed" && <><p className="text-sm text-mute">{t("Cocokkan dengan jendela Navigator di MT5. Data baru dikirim setelah Anda menyetujui.", "Compare with the Navigator window in MT5. No data is sent until you approve.")}</p><div className="flex flex-wrap gap-2"><Button kind="primary" busy={answer.isPending} onClick={() => answer.mutate(true)}>{t("Ya, ini akun saya", "Yes, this is my account")}</Button><Button kind="danger" disabled={answer.isPending} onClick={() => answer.mutate(false)}>{t("Bukan akun saya", "Not my account")}</Button></div></>}
            {p.state === "approved" && <p role="status">{t("Disetujui. Menunggu EA mengambil izinnya…", "Approved. Waiting for the EA to collect its access…")}</p>}
            {answer.error && <p role="alert" className="text-sm text-down">{answer.error.message}</p>}</div> : <p className="text-sm text-mute">{t("Server dan nomor akun yang disamarkan muncul di sini setelah EA memakai kode.", "The server and masked account number appear here once the EA uses the code.")}</p>}
        </Step>
        <Step n={6} title={t("Impor histori", "Import history")} muted={!done && !d?.historyFrom}>
          {done || d?.historyFrom ? <div className="space-y-3">
            <p role="status">{d ? d.state === "importing" || d.state === "pending" ? t(`${num(d.processed, lang)} deal sudah dibaca. Anda boleh menutup halaman ini.`, `${num(d.processed, lang)} deals read. You can leave this page.`) : t(`${num(d.processed, lang)} deal sudah dibaca.`, `${num(d.processed, lang)} deals read.`) : ""}</p>
            {d && !d.offsetRule && <Notice tone="warn" title={t("Pilih waktu server broker", "Choose your broker's server time")} actions={<Button small kind="primary" onClick={() => setTime(true)}>{t("Pilih waktu server", "Set server time")}</Button>}>{t("Ini diperlukan supaya deal lama masuk ke tanggal yang tepat.", "Needed so older deals land on the right date.")}</Notice>}
            <LinkButton kind="primary" href={`/dashboard?account=${chosen}`}>{t("Buka dashboard", "Open dashboard")}</LinkButton>
          </div> : <p className="text-sm text-mute">{t("Dimulai sendiri setelah akun disetujui.", "Starts by itself after you approve the account.")}</p>}
        </Step>
      </ol>
      <Card title={t("Bila sambungan gagal", "If the connection fails")}><div className="divide-y divide-line">{([
        [t("EA menulis “URL belum diizinkan” atau galat 4014", "The EA says the URL is not allowed, or error 4014"), t("Ulangi langkah 3. Alamat harus sama persis, tanpa garis miring di akhir, lalu tekan OK dan pasang ulang EA.", "Repeat step 3. The address must match exactly with no trailing slash. Press OK and attach the EA again.")],
        [t("Kode ditolak atau habis", "The code is rejected or expired"), t("Kode hanya sekali pakai dan berlaku lima menit. Buat kode baru, lalu isi ulang input EA lewat F7.", "Codes work once and last five minutes. Create a new one and update the EA input with F7.")],
        [t("Server atau nomor akun berbeda", "The server or account number is different"), t("Tekan “Bukan akun saya”, pindah ke akun yang benar di MT5, lalu buat kode baru. Satu EA melayani satu akun.", "Press “Not my account”, switch to the right account in MT5, and create a new code. One EA serves one account.")],
        [t("EA terpasang tetapi tidak berjalan", "The EA is attached but not running"), t("Nyalakan tombol Algo Trading di toolbar MT5. EA memerlukannya untuk berjalan, meskipun tidak pernah mengirim order.", "Turn on Algo Trading in the MT5 toolbar. The EA needs it to run, even though it never sends orders.")],
      ] as [string, string][]).map(([q, a]) => <details key={q} className="py-1"><summary className="py-2 text-sm font-medium">{q}</summary><p className="pb-3 text-sm text-mute">{a}</p></details>)}</div></Card>
      {time && d && <BrokerTime d={d} open onClose={() => setTime(false)} />}
    </>
  )
}
