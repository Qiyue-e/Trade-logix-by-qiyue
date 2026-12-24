"use client"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Check as CheckIcon, Minus, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { ApiError, api } from "@/lib/api"
import { draft, useStrategies } from "@/lib/scope"
import { useT } from "@/lib/session"
import { Badge, Button, Card, Field, Input, Notice, Segmented, Select, Textarea, cx } from "./ui"

export type Content = { notes?: string; strategyId?: string; setup?: string; entryReason?: string; exitReason?: string; market?: string; sessionId?: string; beforeEmotion?: string; afterEmotion?: string; lesson?: string; mistakes?: string[]; rating?: number; checklist?: Record<string, boolean | null>; tags?: string[]; reviewed: boolean }
export type Saved = Content & { id: string; tradeId: string; revision: number }
const FIELDS = ["notes", "strategyId", "setup", "entryReason", "exitReason", "market", "sessionId", "beforeEmotion", "afterEmotion", "lesson", "mistakes", "rating", "checklist", "tags"] as const
const contentOf = (j?: Partial<Saved> | null): Content => ({ ...Object.fromEntries(FIELDS.flatMap((k) => { const v = j?.[k]; return v == null || v === "" || (Array.isArray(v) && !v.length) || (k === "checklist" && !Object.keys(v as object).length) ? [] : [[k, v]] })), reviewed: !!j?.reviewed })
const EMOTIONS: [string, string][] = [["Tenang", "Calm"], ["Percaya diri", "Confident"], ["Ragu", "Hesitant"], ["Cemas", "Anxious"], ["Takut tertinggal", "Fear of missing out"], ["Serakah", "Greedy"], ["Marah", "Angry"], ["Kecewa", "Disappointed"], ["Puas", "Satisfied"], ["Lelah", "Tired"]]
const MISTAKES: [string, string][] = [["Masuk terlalu cepat", "Entered too early"], ["Masuk terlambat", "Entered too late"], ["Lot terlalu besar", "Position too large"], ["SL digeser", "Moved the stop"], ["Keluar terlalu cepat", "Exited too early"], ["Di luar rencana", "Off plan"], ["Tanpa SL", "No stop loss"]]
type Status = "idle" | "dirty" | "saving" | "saved" | "error" | "conflict"

export function useJournal(tradeId: string, initial: Saved | null) {
  const client = useQueryClient()
  const [content, setContent] = useState(() => contentOf(initial))
  const [status, setStatus] = useState<Status>("idle")
  const [error, setError] = useState<Error | null>(null)
  const [theirs, setTheirs] = useState<Saved | null>(null)
  const [journalId, setJournalId] = useState(initial?.id ?? null)
  const live = useRef({ content, revision: initial?.revision ?? 0, version: 0, saved: 0, blocked: false, gone: false })
  const running = useRef<Promise<boolean> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /** Simpan berurutan. Perubahan yang masuk selagi menyimpan ikut pada putaran berikutnya. */
  const save = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current)
    const s = live.current
    if (running.current) return running.current.then(() => (s.saved === s.version ? true : save()))
    if (s.saved === s.version) return Promise.resolve(true)
    if (s.blocked) return Promise.resolve(false)
    const [version, body] = [s.version, contentOf(s.content)]
    setStatus("saving")
    running.current = api<Saved>("PUT", `/trades/${tradeId}/journal`, { revision: s.revision, content: body }).then((r) => {
      s.revision = r.revision
      s.saved = version
      if (!s.gone) { setJournalId(r.id); setError(null); setStatus(s.version === version ? "saved" : "dirty") }
      client.setQueryData(["trade", tradeId, "revision"], r.revision)
      for (const k of [["journal-list"], ["trade", tradeId, "extras"], ["account"]]) void client.invalidateQueries({ queryKey: k })
      return true
    }, async (e: Error) => {
      if (e instanceof ApiError && e.code === "REVISION_CONFLICT") {
        s.blocked = true
        setTheirs(await api<Saved>("GET", `/trades/${tradeId}/journal`).catch(() => null))
        setStatus("conflict")
      } else { setError(e); setStatus("error") }
      return false
    }).finally(() => { running.current = null })
    return running.current.then((ok) => (ok && s.saved !== s.version ? save() : ok))
  }, [tradeId, client])

  const update = useCallback((patch: Partial<Content>) => {
    const s = live.current
    s.content = { ...s.content, ...patch }
    s.version++
    setContent(s.content)
    if (s.blocked) return
    setStatus("dirty")
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save(), 2000)
  }, [save])
  const resolve = (keep: "mine" | "theirs") => {
    const s = live.current
    s.revision = theirs?.revision ?? 0
    s.blocked = false
    if (keep === "theirs") { s.content = contentOf(theirs); s.saved = s.version; setContent(s.content); setStatus("saved"); setJournalId(theirs?.id ?? null) } else { s.version++; void save() }
    setTheirs(null)
  }
  useEffect(() => {
    const s = live.current
    s.gone = false
    draft.flush = save
    const warn = (e: BeforeUnloadEvent) => { if (s.saved !== s.version) { void save(); e.preventDefault() } }
    addEventListener("beforeunload", warn)
    return () => { s.gone = true; removeEventListener("beforeunload", warn); if (draft.flush === save) draft.flush = null; void save() }
  }, [save])
  /** Gambar membutuhkan jurnal, jadi draf kosong dibuat lebih dulu bila belum ada. */
  const ensure = async () => { if (!journalId && live.current.revision === 0) { live.current.version++; if (!(await save())) throw new Error("Jurnal belum tersimpan / Journal not saved") } else await save() }
  return { content, update, status, error, save, theirs, resolve, journalId, ensure }
}
export type JournalState = ReturnType<typeof useJournal>

export function SaveStatus({ j }: { j: JournalState }) {
  const { t } = useT()
  const m: Record<Status, string> = { idle: "", dirty: t("Belum tersimpan", "Not saved yet"), saving: t("Menyimpan…", "Saving…"), saved: t("Tersimpan", "Saved"), error: t("Gagal menyimpan", "Could not save"), conflict: t("Ada dua versi", "Two versions") }
  return <span role="status" aria-live="polite" className={cx("text-[13px]", j.status === "error" || j.status === "conflict" ? "text-down" : "text-mute")}>{m[j.status]}</span>
}

function Chips({ value, onChange, options, label, max = 20, placeholder }: { value: string[]; onChange: (v: string[]) => void; options: [string, string][]; label: string; max?: number; placeholder: string }) {
  const { t } = useT()
  const [text, setText] = useState("")
  const add = () => { const v = text.trim().slice(0, 60); if (v && !value.includes(v) && value.length < max) onChange([...value, v]); setText("") }
  return (
    <div>
      <Field label={label}>{(p) => <Input {...p} value={text} maxLength={60} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add() } }} />}</Field>
      <div className="mt-2 flex flex-wrap gap-2">
        {value.map((v) => <button key={v} type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`${t("Hapus", "Remove")} ${v}`} className="inline-flex min-h-8 items-center gap-1 rounded-md bg-action px-2.5 text-[13px] text-white">{v}<X className="size-3.5" aria-hidden /></button>)}
        {options.map((o) => t(...o)).filter((o) => !value.includes(o)).map((o) => <button key={o} type="button" onClick={() => onChange([...value, o])} className="min-h-8 rounded-md border border-line px-2.5 text-[13px] text-mute transition hover:border-field hover:text-ink">{o}</button>)}
      </div>
    </div>
  )
}

const rule = (r: string) => r.replace(/^\[(entry|exit|risk)\]\s*/, "")
export function JournalForm({ j }: { j: JournalState }) {
  const { t } = useT()
  const { data: strategies } = useStrategies()
  const sessions = useQuery({ queryKey: ["trading-sessions"], queryFn: () => api<{ items: { id: string; name: string }[] }>("GET", "/trading-sessions") })
  const c = j.content
  const s = strategies?.find((x) => x.id === c.strategyId)
  const checks = [...new Set([...(s?.rules.map(rule) ?? []), ...Object.keys(c.checklist ?? {})])]
  const long = (k: "market" | "setup" | "entryReason" | "exitReason" | "lesson" | "notes", label: string, hint?: string) => <Field label={label} hint={hint}>{(p) => <Textarea {...p} maxLength={10000} value={c[k] ?? ""} onChange={(e) => j.update({ [k]: e.target.value })} />}</Field>
  const emotion = (k: "beforeEmotion" | "afterEmotion", label: string) => <Field label={label}>{(p) => <><Input {...p} list={`${k}-list`} maxLength={60} value={c[k] ?? ""} onChange={(e) => j.update({ [k]: e.target.value })} /><datalist id={`${k}-list`}>{EMOTIONS.map((o) => <option key={o[0]} value={t(...o)} />)}</datalist></>}</Field>
  const ready = !!(c.lesson?.trim() || c.exitReason?.trim())
  return (
    <div className="space-y-4">
      {j.status === "error" && <Notice tone="down" title={t("Perubahan belum tersimpan", "Changes are not saved")} actions={<Button small onClick={() => void j.save()}>{t("Simpan lagi", "Save again")}</Button>}>{j.error?.message}</Notice>}
      {j.status === "conflict" && <Conflict j={j} />}
      <Card title={t("Sebelum transaksi", "Before the trade")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Strategi", "Strategy")}>{(p) => <Select {...p} value={c.strategyId ?? ""} onChange={(e) => { const next = strategies?.find((x) => x.id === e.target.value); const kept = Object.fromEntries(Object.entries(c.checklist ?? {}).filter(([, v]) => v !== null)); j.update({ strategyId: e.target.value || undefined, checklist: { ...Object.fromEntries((next?.rules ?? []).map((r) => [rule(r), null])), ...kept } }) }}><option value="">{t("Tanpa strategi", "No strategy")}</option>{strategies?.filter((x) => !x.archived || x.id === c.strategyId).map((x) => <option key={x.id} value={x.id}>{x.name} v{x.version}{x.archived ? ` (${t("arsip", "archived")})` : ""}</option>)}</Select>}</Field>
          <Field label={t("Sesi", "Session")} hint={!c.sessionId ? t("Kosong berarti ditentukan dari jam masuk", "Empty means it follows the entry time") : undefined}>{(p) => <Select {...p} value={c.sessionId ?? ""} onChange={(e) => j.update({ sessionId: e.target.value || undefined })}><option value="">{t("Otomatis", "Automatic")}</option>{sessions.data?.items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
          {long("setup", "Setup")}{long("market", t("Kondisi pasar", "Market conditions"))}{long("entryReason", t("Alasan masuk", "Reason to enter"))}{emotion("beforeEmotion", t("Emosi sebelum masuk", "Emotion before entry"))}
        </div>
        {checks.length > 0 && <fieldset className="mt-5"><legend className="text-[13px] font-medium">{t("Daftar periksa aturan", "Rule checklist")}</legend><p className="text-xs text-mute">{t("Yang dikosongkan tidak memengaruhi skor disiplin.", "Blank answers do not affect the discipline score.")}</p>
          <ul className="mt-2 divide-y divide-line">{checks.map((k) => { const v = c.checklist?.[k] ?? null; const set = (x: boolean | null) => j.update({ checklist: { ...c.checklist, [k]: x } }); return <li key={k} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 flex-1 basis-48">{k}</span><Segmented label={k} value={v === null ? "none" : v ? "yes" : "no"} onChange={(x) => set(x === "none" ? null : x === "yes")} options={[["yes", t("Ya", "Yes")], ["no", t("Tidak", "No")], ["none", t("Kosong", "Blank")]]} /></li> })}</ul></fieldset>}
      </Card>
      <Card title={t("Sesudah transaksi", "After the trade")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {long("exitReason", t("Alasan keluar", "Reason to exit"))}{long("lesson", t("Pelajaran", "Lesson"))}{emotion("afterEmotion", t("Emosi sesudah keluar", "Emotion after exit"))}
          <div><p className="mb-1 text-[13px] font-medium">{t("Nilai eksekusi", "Execution rating")}</p><Segmented label={t("Nilai eksekusi", "Execution rating")} value={c.rating ? String(c.rating) : "0"} onChange={(v) => j.update({ rating: +v || undefined })} options={[["0", t("Kosong", "None")], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"]]} /></div>
          <Chips label={t("Kesalahan", "Mistakes")} value={c.mistakes ?? []} onChange={(v) => j.update({ mistakes: v })} options={MISTAKES} placeholder={t("Tulis lalu tekan Enter", "Type and press Enter")} />
          <Chips label={t("Label", "Tags")} value={c.tags ?? []} onChange={(v) => j.update({ tags: v })} options={[]} placeholder={t("Tulis lalu tekan Enter", "Type and press Enter")} />
          <div className="sm:col-span-2">{long("notes", t("Catatan pribadi", "Private notes"))}</div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          {c.reviewed ? <><Badge tone="up"><CheckIcon className="size-3.5" aria-hidden />{t("Diulas", "Reviewed")}</Badge><Button small kind="ghost" onClick={() => { j.update({ reviewed: false }); void j.save() }}>{t("Kembalikan ke draf", "Return to draft")}</Button></>
            : <Button kind="primary" disabled={!ready} onClick={() => { j.update({ reviewed: true }); void j.save() }}>{t("Tandai sudah diulas", "Mark as reviewed")}</Button>}
          {!ready && !c.reviewed && <span className="text-[13px] text-mute">{t("Isi pelajaran atau alasan keluar lebih dulu.", "Write a lesson or an exit reason first.")}</span>}
          <span className="ml-auto"><SaveStatus j={j} /></span>
        </div>
      </Card>
    </div>
  )
}

export function useFieldLabels(): Record<string, string> {
  const { t } = useT()
  return { notes: t("Catatan pribadi", "Private notes"), strategyId: t("Strategi", "Strategy"), setup: "Setup", entryReason: t("Alasan masuk", "Reason to enter"), exitReason: t("Alasan keluar", "Reason to exit"), market: t("Kondisi pasar", "Market conditions"), sessionId: t("Sesi", "Session"), beforeEmotion: t("Emosi sebelum", "Emotion before"), afterEmotion: t("Emosi sesudah", "Emotion after"), lesson: t("Pelajaran", "Lesson"), mistakes: t("Kesalahan", "Mistakes"), rating: t("Nilai", "Rating"), checklist: t("Daftar periksa", "Checklist"), tags: t("Label", "Tags"), reviewed: t("Status ulasan", "Review status") }
}
export function FieldText({ k, v }: { k: string; v: unknown }) {
  const { t } = useT()
  const { data: strategies } = useStrategies()
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return <span className="text-mute">{t("Kosong", "Empty")}</span>
  if (k === "reviewed") return <>{v ? t("Diulas", "Reviewed") : t("Draf", "Draft")}</>
  if (k === "strategyId") { const s = strategies?.find((x) => x.id === v); return <>{s ? `${s.name} v${s.version}` : String(v).slice(0, 8)}</> }
  if (k === "checklist") return <ul>{Object.entries(v as Record<string, boolean | null>).map(([l, x]) => <li key={l} className="flex items-start gap-1.5">{x === true ? <CheckIcon className="mt-0.5 size-4 shrink-0 text-up" aria-label={t("Ya", "Yes")} /> : x === false ? <X className="mt-0.5 size-4 shrink-0 text-down" aria-label={t("Tidak", "No")} /> : <Minus className="mt-0.5 size-4 shrink-0 text-mute" aria-label={t("Kosong", "Blank")} />}{l}</li>)}</ul>
  return <span className="whitespace-pre-wrap">{Array.isArray(v) ? v.join(", ") : String(v)}</span>
}
function Conflict({ j }: { j: JournalState }) {
  const { t } = useT()
  const labels = useFieldLabels()
  const [mine, other] = [contentOf(j.content) as Record<string, unknown>, contentOf(j.theirs) as Record<string, unknown>]
  const diff = [...FIELDS, "reviewed"].filter((k) => JSON.stringify(mine[k]) !== JSON.stringify(other[k]))
  return (
    <Card title={t("Jurnal ini diubah di tempat lain", "This journal was changed elsewhere")} note={t("Versi yang tidak dipilih tetap ada di riwayat revisi bila pernah tersimpan.", "A version you do not pick stays in the revision history if it was saved.")} className="border-warn-mark/60">
      <div className="space-y-4">{diff.map((k) => <div key={k}><p className="text-xs text-mute">{labels[k]}</p><div className="mt-1 grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-raised p-3 text-sm"><p className="mb-1 text-xs font-medium">{t("Versi Anda di sini", "Your version here")}</p><FieldText k={k} v={mine[k]} /></div><div className="rounded-lg bg-raised p-3 text-sm"><p className="mb-1 text-xs font-medium">{t(`Versi tersimpan (revisi ${j.theirs?.revision ?? "?"})`, `Saved version (revision ${j.theirs?.revision ?? "?"})`)}</p><FieldText k={k} v={other[k]} /></div></div></div>)}</div>
      <div className="mt-4 flex flex-wrap gap-2"><Button kind="primary" onClick={() => j.resolve("mine")}>{t("Simpan versi saya", "Save my version")}</Button><Button onClick={() => j.resolve("theirs")}>{t("Pakai versi tersimpan", "Use the saved version")}</Button></div>
    </Card>
  )
}
