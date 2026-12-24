"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Download } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { Filters } from "@/components/filters"
import type { JournalRow } from "@/components/metrics"
import { TradesTable } from "@/components/bits"
import { Badge, Button, Card, Check, Empty, Field, Input, LinkButton, Load, Money, Notice, PageHead, Segmented, Select, Table, useToast } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { dateTime, num } from "@/lib/format"
import { busy, download, jobError, useJobs, type Job } from "@/lib/jobs"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

export default function Reports() {
  const { t } = useT()
  const s = useScope()
  const { data: d } = useDetails(s.accountId)
  const manual = d?.source === "manual"
  const wanted = useTab()
  const tab = manual && wanted === "import" ? "import" : "export"
  if (!s.accountId) return <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} action={<LinkButton kind="primary" href="/accounts">{t("Buka akun trading", "Open trading accounts")}</LinkButton>} />
  return (
    <>
      <PageHead title={t("Laporan", "Reports")}>{manual && <Segmented label={t("Jenis", "Type")} value={tab} onChange={(v) => s.set({ tab: v === "export" ? null : v })} options={[["export", t("Ekspor", "Export")], ["import", t("Impor CSV", "Import CSV")]]} />}</PageHead>
      {tab === "import" ? <Import accountId={s.accountId} /> : <Export />}
      <JobsCard />
    </>
  )
}
const useTab = () => useSearchParams().get("tab")

function Export() {
  const { t, lang } = useT()
  const { me, ctx } = useMe()
  const s = useScope()
  const client = useQueryClient()
  const toast = useToast()
  const [format, setFormat] = useState<"csv" | "xlsx" | "pdf">("csv")
  const [notes, setNotes] = useState(false)
  const allowed = ctx.limits.formats.includes(format)
  const preview = useQuery({ queryKey: ["journal-list", s.accountId, "preview", s.filters], queryFn: () => api<{ items: JournalRow[]; total: number; currency: string }>("GET", `/accounts/${s.accountId}/journal${qs({ ...s.filters, limit: 5 })}`) })
  const make = useMutation({
    mutationFn: () => api("POST", `/accounts/${s.accountId}/reports`, { from: s.range.from ?? "2000-01-01T00:00:00.000Z", to: s.range.to ?? new Date(Date.now() + 86_400_000).toISOString(), format, timezone: me.timezone, includeNotes: notes, ...(s.symbol ? { symbol: s.symbol } : {}), ...(s.strategy ? { strategyId: s.strategy } : {}) }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ["jobs"] }); toast(t("Laporan sedang dibuat", "Creating your report")) },
  })
  return (
    <>
      <Filters />
      <div className="mb-4 grid items-start gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-4" title={t("Buat laporan", "Create a report")}>
          <div className="space-y-4">
            <div><p className="mb-1 text-[13px] font-medium">Format</p><Segmented label="Format" value={format} onChange={setFormat} options={[["csv", "CSV"], ["xlsx", "Excel"], ["pdf", "PDF"]]} /></div>
            <Check checked={notes} onChange={(e) => setNotes(e.target.checked)} label={t("Sertakan catatan pribadi", "Include private notes")} hint={t("Kolom alasan, pelajaran, emosi, dan catatan ikut diekspor.", "Adds reasons, lessons, emotions, and notes.")} />
            {!allowed && <Notice tone="info" actions={<LinkButton small href="/billing">{t("Lihat paket", "View plans")}</LinkButton>}>{t("Format ini belum termasuk paket Anda.", "Your plan does not include this format.")}</Notice>}
            {make.error && <p role="alert" className="text-sm text-down">{make.error.message}</p>}
            <Button kind="primary" busy={make.isPending} disabled={!allowed} onClick={() => make.mutate()}>{t("Buat laporan", "Create report")}</Button>
          </div>
        </Card>
        <Card className="lg:col-span-8" title={t("Pratinjau", "Preview")} actions={preview.data && <span className="text-sm text-mute">{num(preview.data.total, lang)} trade</span>} note={t("Lima trade terbaru pada pilihan ini. Laporan memuat semua baris, zona waktu, dan versi rumus.", "The five latest trades in this selection. The report contains every row, the time zone, and the formula version.")}><Load q={preview}>{(p) => p.items.length ? <TradesTable rows={p.items} currency={p.currency} label={t("Pratinjau", "Preview")} /> : <Empty title={t("Tidak ada trade pada pilihan ini", "No trades in this selection")} />}</Load></Card>
      </div>
    </>
  )
}

function JobsCard() {
  const { t, lang } = useT()
  const { me } = useMe()
  const { accounts } = useScope()
  const q = useJobs()
  const get = useMutation({ mutationFn: download })
  const kinds: Record<string, string> = { report: t("Laporan", "Report"), export_data: t("Ekspor semua data", "Full data export"), import: t("Impor CSV", "CSV import"), insight: t("Wawasan AI", "AI insights"), remap_time: t("Penyesuaian waktu server", "Server time update") }
  const states: Record<Job["state"], [string, "neutral" | "info" | "up" | "down"]> = { queued: [t("Antre", "Queued"), "neutral"], running: [t("Diproses", "Running"), "info"], done: [t("Selesai", "Done"), "up"], failed: [t("Gagal", "Failed"), "down"] }
  return (
    <Card title={t("Riwayat pekerjaan", "Job history")} note={t("Tautan unduhan dibuat saat Anda menekan Unduh dan berlaku lima menit. Berkas disimpan sampai masa simpannya habis.", "A download link is created when you press Download and lasts five minutes. Files are kept until their retention ends.")}>
      {get.error && <p role="alert" className="mb-3 text-sm text-down">{get.error.message}</p>}
      <Load q={q}>{(r) => r.items.length ? <Table label={t("Riwayat pekerjaan", "Job history")}><thead><tr><th scope="col">{t("Dibuat", "Created")}</th><th scope="col">{t("Jenis", "Type")}</th><th scope="col">{t("Akun", "Account")}</th><th scope="col">Status</th><th scope="col"><span className="sr-only">{t("Tindakan", "Action")}</span></th></tr></thead><tbody>{r.items.map((j) => <tr key={j.id}><td className="text-xs whitespace-nowrap">{dateTime(j.createdAt, lang, me.timezone)}</td><td>{kinds[j.kind] ?? j.kind}{j.format && ` ${j.format.toUpperCase()}`}</td><td>{accounts.find((a) => a.id === j.accountId)?.alias ?? ""}</td><td><Badge tone={states[j.state][1]}>{states[j.state][0]}</Badge>{j.state === "failed" && <span className="ml-2 text-xs text-mute">{jobError(j.errorCode, t)}</span>}</td><td className="text-right">{j.state === "done" && (j.kind === "report" || j.kind === "export_data") && (j.available ? <Button small busy={get.isPending && get.variables === j.id} onClick={() => get.mutate(j.id)}><Download className="size-4" aria-hidden />{t("Unduh", "Download")}</Button> : <span className="text-xs text-mute">{t("Kedaluwarsa", "Expired")}</span>)}</td></tr>)}</tbody></Table> : <Empty title={t("Belum ada pekerjaan", "No jobs yet")} />}</Load>
    </Card>
  )
}

const FIELDS = [["symbol", "Instrumen", "Instrument", true, /symbol|instrumen|pair/i], ["side", "Arah", "Side", true, /side|arah|type|jenis/i], ["lot", "Lot", "Lot", true, /lot|volume|size/i], ["entryPrice", "Harga masuk", "Entry price", true, /entry.?price|harga.?masuk|open.?price/i], ["openedAt", "Waktu masuk", "Open time", true, /open(ed)?.?(at|time)|waktu.?masuk|entry.?time/i], ["exitPrice", "Harga keluar", "Close price", false, /exit.?price|harga.?keluar|close.?price/i], ["closedAt", "Waktu keluar", "Close time", false, /close(d)?.?(at|time)|waktu.?keluar|exit.?time/i], ["gross", "Hasil kotor", "Gross result", true, /gross|profit|p\/?l|hasil/i], ["commission", "Komisi", "Commission", false, /commission|komisi/i], ["swap", "Swap", "Swap", false, /swap/i], ["fee", "Biaya lain", "Other fees", false, /fee|biaya/i]] as const
type Preview = { state: Job["state"]; errorCode: string | null; committed: boolean; preview: { total: number; valid: number; errors: { line: number; message: string }[]; duplicates: { line: number; of: string }[]; sample: Record<string, string>[] } | null }
function Import({ accountId }: { accountId: string }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const client = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [head, setHead] = useState<string[]>([])
  const [map, setMap] = useState<Record<string, string>>({})
  const [decimal, setDecimal] = useState<"." | ",">(".")
  const [dateFormat, setDateFormat] = useState("")
  const [id, setId] = useState<string | null>(null)
  const pick = async (f: File) => {
    const line = (await f.slice(0, 8192).text()).replace(/^\uFEFF/, "").split(/\r?\n/)[0]
    const sep = [";", "\t", ","].map((x) => [x, line.split(x).length] as const).sort((a, b) => b[1] - a[1])[0][0]
    const cols = line.split(sep).map((x) => x.trim().replace(/^"|"$/g, "")).filter(Boolean)
    setFile(f); setHead(cols); setId(null); setDecimal(sep === ";" ? "," : ".")
    const used = new Set<string>()
    setMap(Object.fromEntries(FIELDS.flatMap(([k, , , , re]) => { const c = cols.find((x) => !used.has(x) && re.test(x)); if (!c) return []; used.add(c); return [[k, c]] })))
  }
  const start = useMutation({
    mutationFn: async () => {
      const u = await api<{ id: string }>("POST", "/uploads", { mime: "text/csv", bytes: file!.size, purpose: "import" })
      await api("PUT", `/uploads/${u.id}/content`, new Blob([file!], { type: "text/csv" }))
      return api<{ id: string }>("POST", `/accounts/${accountId}/imports`, { uploadId: u.id, timezone: me.timezone, mapping: { ...Object.fromEntries(Object.entries(map).filter(([, v]) => v)), decimal, ...(dateFormat.trim() ? { dateFormat: dateFormat.trim() } : {}) } })
    }, onSuccess: (r) => setId(r.id),
  })
  const job = useQuery({ queryKey: ["import", id], enabled: !!id, queryFn: () => api<Preview>("GET", `/imports/${id}`), refetchInterval: (q) => (["queued", "running"].includes(q.state.data?.state ?? "queued") ? 1000 : false) })
  const confirm = useMutation({ mutationFn: () => api("POST", `/imports/${id}/confirm`, { confirm: true }), onSuccess: () => { for (const k of [["import", id], ["jobs"]]) void client.invalidateQueries({ queryKey: k }) } })
  const p = job.data?.preview
  const working = !!id && (!job.data || job.data.state === "queued" || job.data.state === "running")
  const missing = FIELDS.some(([k, , , need]) => need && !map[k])
  if (job.data?.committed) return <Card className="mb-4"><Empty title={t(`${p?.valid ?? 0} trade diimpor`, `${p?.valid ?? 0} trades imported`)} action={<><LinkButton kind="primary" href={s.href("/journal", { from: "all" })} onClick={() => { for (const k of ["account", "journal-list"]) void client.invalidateQueries({ queryKey: [k] }) }}>{t("Buka jurnal", "Open journal")}</LinkButton><Button onClick={() => { setFile(null); setHead([]); setId(null) }}>{t("Impor berkas lain", "Import another file")}</Button></>} /></Card>
  return (
    <div className="mb-4 space-y-4">
      <Card title={t("Pilih berkas CSV", "Choose a CSV file")} note={t("Baris pertama harus berisi judul kolom. Maksimal 10 MB dan 50.000 baris.", "The first row must hold column names. Up to 10 MB and 50,000 rows.")}><Input type="file" accept=".csv,text/csv" aria-label={t("Berkas CSV", "CSV file")} className="py-2" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f) }} /></Card>
      {file && <Card title={t("Cocokkan kolom", "Match columns")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{FIELDS.map(([k, idn, en, need]) => <Field key={k} label={`${t(idn, en)}${need ? "" : ` (${t("opsional", "optional")})`}`}>{(a) => <Select {...a} value={map[k] ?? ""} onChange={(e) => { setMap({ ...map, [k]: e.target.value }); setId(null) }}><option value="">{need ? t("Pilih kolom", "Choose a column") : t("Tidak ada", "None")}</option>{head.map((h) => <option key={h}>{h}</option>)}</Select>}</Field>)}
          <Field label={t("Tanda desimal", "Decimal mark")}>{(a) => <Select {...a} value={decimal} onChange={(e) => { setDecimal(e.target.value as "."); setId(null) }}><option value=".">1,234.56</option><option value=",">1.234,56</option></Select>}</Field>
          <Field label={t("Format tanggal", "Date format")} hint={t(`Kosongkan untuk 2026-12-31 14:30. Zona ${me.timezone}.`, `Leave empty for 2026-12-31 14:30. Zone ${me.timezone}.`)}>{(a) => <Input {...a} placeholder="dd/MM/yyyy HH:mm" value={dateFormat} onChange={(e) => { setDateFormat(e.target.value); setId(null) }} />}</Field></div>
        {start.error && <p role="alert" className="mt-4 text-sm text-down">{start.error.message}</p>}
        <Button className="mt-4" kind={p ? "plain" : "primary"} busy={start.isPending || (working && !confirm.isSuccess)} disabled={missing} onClick={() => start.mutate()}>{t("Periksa berkas", "Check file")}</Button>
      </Card>}
      {job.data?.state === "failed" && <Notice tone="down" title={t("Berkas tidak dapat diproses", "The file could not be processed")}>{jobError(job.data.errorCode, t)}</Notice>}
      {p && <Card title={t("Pratinjau impor", "Import preview")} note={t("Belum ada data yang disimpan sampai Anda menekan Impor.", "Nothing is saved until you press Import.")}>
        <p className="mb-3">{t(`${num(p.valid, lang)} dari ${num(p.total, lang)} baris siap diimpor. ${p.duplicates.length} duplikat dilewati, ${p.errors.length} baris bermasalah.`, `${num(p.valid, lang)} of ${num(p.total, lang)} rows are ready. ${p.duplicates.length} duplicates skipped, ${p.errors.length} rows with problems.`)}</p>
        {p.sample.length > 0 && <Table label={t("Contoh baris", "Sample rows")}><thead><tr>{[t("Baris", "Row"), t("Instrumen", "Instrument"), t("Arah", "Side"), "Lot", t("Dibuka", "Opened"), t("Ditutup", "Closed")].map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col" className="!text-right">{t("Bersih", "Net")}</th></tr></thead><tbody>{p.sample.slice(0, 8).map((r) => <tr key={r.line} className="tabular-nums"><td>{r.line}</td><td>{r.symbol}</td><td>{r.side}</td><td>{num(r.lot, lang)}</td><td className="text-xs whitespace-nowrap">{dateTime(r.openedAt, lang, me.timezone)}</td><td className="text-xs whitespace-nowrap">{r.closedAt && dateTime(r.closedAt, lang, me.timezone)}</td><td className="text-right"><Money value={r.net} currency={s.account?.currency ?? "USD"} signed /></td></tr>)}</tbody></Table>}
        {p.errors.length > 0 && <details className="mt-3"><summary className="py-1 text-sm font-medium">{t("Baris bermasalah", "Rows with problems")}</summary><ul className="mt-1 max-h-48 overflow-y-auto text-sm text-mute">{p.errors.slice(0, 200).map((e) => <li key={e.line}>{t("Baris", "Row")} {e.line}: {e.message}</li>)}</ul></details>}
        {confirm.error && <p role="alert" className="mt-3 text-sm text-down">{confirm.error.message}</p>}
        <Button className="mt-4" kind="primary" disabled={!p.valid || working} busy={confirm.isPending || (confirm.isSuccess && working)} onClick={() => confirm.mutate()}>{t(`Impor ${num(p.valid, lang)} trade`, `Import ${num(p.valid, lang)} trades`)}</Button>
      </Card>}
    </div>
  )
}
