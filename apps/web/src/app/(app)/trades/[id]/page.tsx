"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, ExternalLink, Link2, Lock, Trash2, Upload } from "lucide-react"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { TradeState } from "@/components/bits"
import { FieldText, JournalForm, SaveStatus, useFieldLabels, useJournal, type JournalState, type Saved } from "@/components/journal-form"
import { ManualTrade } from "@/components/manual-trade"
import type { Trade } from "@/components/metrics"
import { Badge, Button, Card, Confirm, Definition, Dialog, Empty, Field, IconButton, Input, LinkButton, Load, Money, Notice, Side, Skeleton, Table, cx, useToast } from "@/components/ui"
import { api } from "@/lib/api"
import { ago, dateTime, duration, isDecimal, num, parseNum } from "@/lib/format"
import { useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Deal = { ticket: string; positionRef?: string; entry: string; kind: string; symbol?: string; side?: string; volume?: string; price?: string; profit: string; commission: string; swap: string; fee: string; happenedAt?: string; revision: number }
type Alloc = { ticket: string; leg: string; volume: string; gross: string; commission: string; swap: string; fee: string; basis: string }
type Extras = { currency: string; alias: string; openLots: string; initialSl: string | null; initialTp: string | null; risk: string | null; reward: string | null; planRatio: string | null; actualR: string | null; durationMs: number | null; reviewReasons: string[]; discipline: { score: number | null; met: number; answered: number }; allocations: Alloc[]; screenshots: { id: string; phase: "before" | "after"; state: string; url: string; source: string | null }[]; revisions: { revision: number; at: string; content: Record<string, unknown> }[] }
type Data = { trade: Trade; deals: Deal[]; journal?: Saved }

export default function TradePage() {
  const { id } = useParams<{ id: string }>()
  const { t } = useT()
  const s = useScope()
  // Filter jurnal terakhir dipulihkan saat kembali.
  const [back, setBack] = useState(s.href("/journal"))
  useEffect(() => { const last = sessionStorage.getItem("tl.journal"); if (last !== null) setBack(`/journal${last}`) }, [])
  const q = useQuery({ queryKey: ["trade", id, "detail"], queryFn: () => api<Data>("GET", `/trades/${id}`) })
  const x = useQuery({ queryKey: ["trade", id, "extras"], queryFn: () => api<Extras>("GET", `/trades/${id}/extras`) })
  return (
    <>
      <LinkButton kind="ghost" small className="mb-3 -ml-3" href={back}><ArrowLeft className="size-4" aria-hidden />{t("Kembali ke jurnal", "Back to journal")}</LinkButton>
      <Load q={q} skeleton={<Skeleton className="h-96" />}>{(d) => <Load q={x} skeleton={<Skeleton className="h-96" />}>{(e) => <Detail key={id} d={d} x={e} />}</Load>}</Load>
    </>
  )
}

const LEG: Record<string, [string, string]> = { in: ["Masuk", "Entry"], out: ["Keluar", "Exit"], inout: ["Berbalik", "Reversal"], out_by: ["Ditutup lawan", "Closed by opposite"] }
function Detail({ d, x }: { d: Data; x: Extras }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const router = useRouter()
  const client = useQueryClient()
  const toast = useToast()
  const j = useJournal(d.trade.id, d.journal ?? null)
  const [edit, setEdit] = useState(false)
  const [remove, setRemove] = useState(false)
  const [plan, setPlan] = useState(false)
  const r = d.trade
  const c = x.currency
  const drop = useMutation({ mutationFn: () => api("DELETE", `/trades/${r.id}`), onSuccess: () => { for (const k of ["account", "journal-list"]) void client.invalidateQueries({ queryKey: [k] }); toast(t("Trade dihapus", "Trade deleted")); router.push(s.href("/journal")) } })
  const none = (text: string) => <span className="font-normal text-mute">{text}</span>
  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold sm:text-2xl">{r.symbol}<span className="text-base font-normal text-mute"><Side side={r.side} /> {num(r.lot, lang, 2)} lot</span><TradeState s={r.state} /></h1><p className="mt-1 text-sm text-mute">{x.alias} · {r.source === "mt5" ? <span className="inline-flex items-center gap-1"><Lock className="size-3.5" aria-hidden />{t("Data broker, tidak dapat diubah", "Broker data, locked")}</span> : t("Dicatat manual oleh Anda", "Logged manually by you")}</p></div>
        <div className="flex flex-wrap items-center gap-3"><SaveStatus j={j} />{r.source === "manual" && <><Button onClick={() => setPlan(true)}>{t("Risiko awal", "Initial risk")}</Button><Button onClick={() => setEdit(true)}>{t("Ubah", "Edit")}</Button><Button kind="danger" onClick={() => setRemove(true)}>{t("Hapus", "Delete")}</Button></>}</div>
      </div>
      {r.state === "review" && <div className="mb-4"><Notice tone="warn" title={t("Trade ini belum ikut statistik", "This trade is not in the statistics yet")}>{x.reviewReasons.includes("MISSING_ENTRY") ? t("Deal pembukanya belum ditemukan. Baca ulang histori dari halaman Akun trading.", "Its opening deal has not been found. Read history again from Trading accounts.") : t("Volume masuk dan keluar belum cocok.", "Entry and exit volumes do not match yet.")}</Notice></div>}
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-5 xl:col-span-5">
          <Card title={t("Hasil", "Result")}>
            <p className="mb-4 text-2xl font-semibold"><Money value={r.net} currency={c} signed icon /></p>
            <Definition items={[
              [t("Dibuka", "Opened"), dateTime(r.openedAt, lang, me.timezone)], [t("Ditutup", "Closed"), r.closedAt ? dateTime(r.closedAt, lang, me.timezone) : none(t("Masih berjalan", "Still open"))], [t("Durasi", "Duration"), x.durationMs !== null ? duration(x.durationMs, lang) : none(t("Masih berjalan", "Still open"))],
              [t("Harga masuk", "Entry price"), num(r.entryPrice, lang)], [t("Harga keluar", "Exit price"), r.exitPrice ? num(r.exitPrice, lang) : none(t("Belum ada", "None yet"))], [t("Sisa lot", "Lots still open"), num(x.openLots, lang, 2)],
              ["SL", x.initialSl ? num(x.initialSl, lang) : none(t("Tidak tercatat", "Not recorded"))], ["TP", x.initialTp ? num(x.initialTp, lang) : none(t("Tidak tercatat", "Not recorded"))], [t("Risiko awal", "Initial risk"), x.risk ? <Money key="r" value={x.risk} currency={c} /> : none(t("Belum diketahui", "Not known"))],
              [t("Imbalan : risiko", "Reward : risk"), x.planRatio ? num(x.planRatio, lang) : none(t("Belum tersedia", "Not available"))], [t("R aktual", "Actual R"), x.actualR ? `${num(x.actualR, lang)}R` : none(t("Belum tersedia", "Not available"))], [t("Skor disiplin", "Discipline"), x.discipline.score === null ? none(t("Belum dijawab", "Not answered")) : `${num(x.discipline.score, lang)} (${x.discipline.met}/${x.discipline.answered})`],
            ]} />
          </Card>
          <Card title={t("Biaya", "Costs")}><Table label={t("Biaya", "Costs")}><tbody>{([[t("Hasil kotor", "Gross result"), r.gross], [t("Komisi", "Commission"), r.commission], ["Swap", r.swap], [t("Biaya lain", "Other fees"), r.fee]] as [string, string][]).map(([l, v]) => <tr key={l}><th scope="row" className="border-t border-line !py-2.5 !text-sm">{l}</th><td className="text-right"><Money value={v} currency={c} signed /></td></tr>)}<tr className="font-semibold"><th scope="row" className="border-t border-line !py-2.5 !text-sm !text-ink">{t("Hasil bersih", "Net result")}</th><td className="text-right"><Money value={r.net} currency={c} signed /></td></tr></tbody></Table></Card>
          {r.source === "mt5" && <Card title={t("Kronologi deal", "Deal timeline")}>
            {d.deals.length ? <Table label={t("Kronologi deal", "Deal timeline")}><thead><tr>{[t("Aksi", "Action"), "Lot", t("Harga", "Price")].map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col" className="!text-right">{t("Bersih", "Net")}</th></tr></thead><tbody>{d.deals.map((e) => {
              const legs = x.allocations.filter((a) => a.ticket === e.ticket)
              const net = legs.length ? legs.reduce((n, a) => n + Number(a.gross) + Number(a.commission) + Number(a.swap) + Number(a.fee), 0) : Number(e.profit) + Number(e.commission) + Number(e.swap) + Number(e.fee)
              const leg = LEG[e.entry.toLowerCase()]
              return <tr key={e.ticket} className="tabular-nums"><td><span className="block">{leg ? t(...leg) : e.entry}</span><span className="block text-xs text-mute">{e.happenedAt ? dateTime(e.happenedAt, lang, me.timezone) : t("Waktu belum pasti", "Time uncertain")}</span><span className="block text-xs text-mute">#{e.ticket}{e.revision > 1 && ` · ${t("dikoreksi", "corrected")}`}</span></td><td>{num(legs.length ? String(legs.reduce((n, a) => n + Number(a.volume), 0)) : (e.volume ?? 0), lang, 2)}</td><td>{e.price ? num(e.price, lang) : ""}</td><td className="text-right"><Money value={net.toFixed(8)} currency={c} signed /></td></tr>
            })}</tbody></Table> : <Empty title={t("Belum ada deal", "No deals yet")} />}
          </Card>}
          <Screenshots j={j} x={x} tradeId={r.id} />
          <Revisions list={x.revisions} />
        </div>
        <div className="min-w-0 lg:col-span-7 xl:col-span-7"><JournalForm j={j} /></div>
      </div>
      {edit && <ManualTrade open accountId={r.accountId} trade={r} onClose={() => setEdit(false)} />}
      {plan && <Plan x={x} id={r.id} onClose={() => setPlan(false)} />}
      <Confirm open={remove} onClose={() => setRemove(false)} title={t("Hapus trade ini?", "Delete this trade?")} action={t("Hapus trade", "Delete trade")} onConfirm={() => drop.mutate()} busy={drop.isPending} error={drop.error}><p>{t("Trade manual dan catatannya tidak lagi muncul di jurnal maupun statistik.", "The manual trade and its notes will no longer appear in your journal or statistics.")}</p></Confirm>
    </>
  )
}

function Plan({ x, id, onClose }: { x: Extras; id: string; onClose: () => void }) {
  const { t, lang } = useT()
  const client = useQueryClient()
  const [risk, setRisk] = useState(x.risk ?? "")
  const [reward, setReward] = useState(x.reward ?? "")
  const bad = (v: string) => (v && (!isDecimal(parseNum(v, lang)) || Number(parseNum(v, lang)) < 0) ? t("Angka tidak valid", "Not a valid number") : null)
  const save = useMutation({ mutationFn: () => api("PUT", `/trades/${id}/plan`, { risk: risk ? parseNum(risk, lang) : null, reward: reward ? parseNum(reward, lang) : null }), onSuccess: () => { for (const k of ["trade", "account"]) void client.invalidateQueries({ queryKey: [k] }); onClose() } })
  return <Dialog open onClose={onClose} title={t("Risiko awal", "Initial risk")} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={save.isPending} disabled={!!bad(risk) || !!bad(reward)} onClick={() => save.mutate()}>{t("Simpan", "Save")}</Button></>}><div className="grid gap-4 sm:grid-cols-2"><Field label={`${t("Risiko", "Risk")} (${x.currency})`} error={bad(risk)}>{(p) => <Input {...p} inputMode="decimal" value={risk} onChange={(e) => setRisk(e.target.value)} />}</Field><Field label={`${t("Target imbalan", "Target reward")} (${x.currency})`} error={bad(reward)}>{(p) => <Input {...p} inputMode="decimal" value={reward} onChange={(e) => setReward(e.target.value)} />}</Field></div>{save.error && <p role="alert" className="mt-3 text-sm text-down">{save.error.message}</p>}</Dialog>
}

function Screenshots({ j, x, tradeId }: { j: JournalState; x: Extras; tradeId: string }) {
  const { t } = useT()
  const client = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const phase = useRef<"before" | "after">("before")
  const [view, setView] = useState<Extras["screenshots"][number] | null>(null)
  const refresh = () => { for (const k of [["trade", tradeId], ["context"], ["subscription"]]) void client.invalidateQueries({ queryKey: k }) }
  const add = useMutation({
    mutationFn: async (file: File) => {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error(t("Gunakan JPEG, PNG, atau WebP.", "Use JPEG, PNG, or WebP."))
      if (file.size > 5 * 1024 * 1024) throw new Error(t("Ukuran maksimal 5 MB.", "The maximum size is 5 MB."))
      await j.ensure()
      const u = await api<{ id: string }>("POST", "/uploads", { mime: file.type, bytes: file.size, purpose: "journal" })
      await api("PUT", `/uploads/${u.id}/content`, file)
      const saved = await api<Saved>("GET", `/trades/${tradeId}/journal`)
      await api("POST", `/journals/${saved.id}/screenshots`, { uploadId: u.id, phase: phase.current })
    },
    onSuccess: refresh,
  })
  const drop = useMutation({ mutationFn: (id: string) => api("DELETE", `/screenshots/${id}`), onSuccess: refresh })
  const [linking, setLinking] = useState<"before" | "after" | null>(null)
  const [link, setLink] = useState("")
  const fetchLink = useMutation({
    mutationFn: async () => {
      await j.ensure()
      const saved = await api<Saved>("GET", `/trades/${tradeId}/journal`)
      await api("POST", `/journals/${saved.id}/screenshots/tradingview`, { url: link, phase: linking })
    },
    onSuccess: () => { refresh(); closeLink() },
  })
  const closeLink = () => { setLinking(null); setLink(""); fetchLink.reset() }
  const pick = (p: "before" | "after") => { phase.current = p; input.current?.click() }
  return (
    <Card title={t("Gambar", "Images")} note={t("Hanya Anda yang dapat membuka gambar ini. Maksimal 10 gambar, masing-masing 5 MB.", "Only you can open these images. Up to 10 images, 5 MB each.")}>
      <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) add.mutate(f) }} />
      <div className="grid gap-4 sm:grid-cols-2">{(["before", "after"] as const).map((p) => <div key={p} className="space-y-2"><p className="text-[13px] font-medium">{p === "before" ? t("Sebelum masuk", "Before entry") : t("Sesudah keluar", "After exit")}</p>
        {x.screenshots.filter((s) => s.phase === p).map((s) => <div key={s.id} className="group relative overflow-hidden rounded-lg border border-line"><button type="button" className="block w-full" onClick={() => setView(s)} aria-label={t("Perbesar gambar", "Enlarge image")}><img src={s.url} alt={p === "before" ? t("Grafik sebelum masuk", "Chart before entry") : t("Grafik sesudah keluar", "Chart after exit")} className="aspect-video w-full object-cover" loading="lazy" /></button><IconButton label={t("Hapus gambar", "Delete image")} className="absolute top-1 right-1 bg-panel/90" onClick={() => drop.mutate(s.id)} disabled={drop.isPending}><Trash2 className="size-4" aria-hidden /></IconButton>{s.source && <a href={s.source} target="_blank" rel="noopener noreferrer" className="absolute bottom-1 left-1 inline-flex min-h-7 items-center gap-1 rounded-md bg-panel/90 px-2 text-xs font-medium hover:text-link">TradingView<ExternalLink className="size-3" aria-hidden /><span className="sr-only"> {t("(buka di tab baru)", "(opens in a new tab)")}</span></a>}</div>)}
        <Button small className="w-full" busy={add.isPending && phase.current === p} disabled={add.isPending} onClick={() => pick(p)}><Upload className="size-4" aria-hidden />{t("Tambah gambar", "Add image")}</Button>
        <Button small className="w-full" aria-label={t("Tambah dari tautan TradingView", "Add from a TradingView link")} onClick={() => setLinking(p)}><Link2 className="size-4 shrink-0" aria-hidden />TradingView</Button></div>)}</div>
      {(add.error ?? drop.error) && <p role="alert" className="mt-3 text-sm text-down">{(add.error ?? drop.error)!.message}</p>}
      <Dialog open={!!view} onClose={() => setView(null)} title={t("Gambar", "Image")} wide>{view && <><img src={view.url} alt="" className="w-full" />{view.source && <a href={view.source} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-link underline underline-offset-2">{t("Buka di TradingView", "Open in TradingView")}<ExternalLink className="size-3.5" aria-hidden /></a>}</>}</Dialog>
      <Dialog open={!!linking} onClose={closeLink} title={linking === "after" ? t("Snapshot sesudah keluar", "Snapshot after exit") : t("Snapshot sebelum masuk", "Snapshot before entry")} footer={<><Button onClick={closeLink}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={fetchLink.isPending} disabled={!link.trim()} onClick={() => fetchLink.mutate()}>{t("Ambil gambar", "Get image")}</Button></>}>
        <form onSubmit={(e) => { e.preventDefault(); if (link.trim() && !fetchLink.isPending) fetchLink.mutate() }}><Field label={t("Tautan snapshot TradingView", "TradingView snapshot link")} error={fetchLink.error?.message} hint={t("Contoh: https://www.tradingview.com/x/AbCd1234/", "Example: https://www.tradingview.com/x/AbCd1234/")}>{(p) => <Input {...p} inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={500} value={link} onChange={(e) => { setLink(e.target.value); if (fetchLink.error) fetchLink.reset() }} autoFocus />}</Field></form>
        <p className="mt-4 text-sm text-mute">{t("Di TradingView, tekan ikon kamera lalu pilih Copy link to the chart image. Gambarnya disalin ke jurnal, jadi tetap ada walau tautan aslinya hilang.", "In TradingView, press the camera icon and choose Copy link to the chart image. The image is copied into your journal, so it stays even if the original link disappears.")}</p>
      </Dialog>
    </Card>
  )
}

function Revisions({ list }: { list: Extras["revisions"] }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const labels = useFieldLabels()
  if (!list.length) return null
  return <Card title={t("Riwayat revisi", "Revision history")}><ul className="divide-y divide-line">{list.map((r) => <li key={r.revision}><details><summary className={cx("flex items-center gap-2 py-2.5 text-sm")}><span className="font-medium">{t("Revisi", "Revision")} {r.revision}</span><span className="text-mute">{dateTime(r.at, lang, me.timezone)} ({ago(r.at, lang)})</span>{!!r.content.reviewed && <Badge tone="up">{t("Diulas", "Reviewed")}</Badge>}</summary><dl className="space-y-2 pb-3 text-sm">{Object.entries(r.content).filter(([k]) => labels[k] && k !== "reviewed").map(([k, v]) => <div key={k}><dt className="text-xs text-mute">{labels[k]}</dt><dd><FieldText k={k} v={v} /></dd></div>)}</dl></details></li>)}</ul></Card>
}
