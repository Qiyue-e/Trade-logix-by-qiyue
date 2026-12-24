"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, X } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { MetricValue } from "@/components/bits"
import type { Analytics } from "@/components/metrics"
import { Button, Card, Definition, Empty, Field, IconButton, Input, Load, Money, PageHead, Segmented, Table, Textarea, cx, useToast } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { addDays, dayLabel, localDay, num, toUtc, weekStart } from "@/lib/format"
import { useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Reflection = { id: string; day: string; mood: string; habits: Record<string, boolean | null>; notes: string | null; discipline: { score: number | null } }
const PRE = "[pra] ", POST = "[pasca] ", TRIGGER = "[pemicu] "
/** Catatan disimpan sebagai satu teks dengan tiga bagian berlabel. */
const parse = (n: string | null) => { const o = { pre: "", post: "", trigger: "" }; for (const p of (n ?? "").split(/\n(?=\[(?:pra|pasca|pemicu)\] )/)) { if (p.startsWith(PRE)) o.pre = p.slice(PRE.length); else if (p.startsWith(TRIGGER)) o.trigger = p.slice(TRIGGER.length); else o.post = p.startsWith(POST) ? p.slice(POST.length) : p } return o }
const join = (o: ReturnType<typeof parse>) => [o.pre.trim() && PRE + o.pre.trim(), o.trigger.trim() && TRIGGER + o.trigger.trim(), o.post.trim() && POST + o.post.trim()].filter(Boolean).join("\n")

export default function Mindset() {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const id = s.accountId
  const today = localDay(Date.now(), me.timezone)
  const wanted = useSearchParams().get("day")
  const day = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) && wanted <= today ? wanted : today
  const start = weekStart(day)
  const q = useQuery({ queryKey: ["reflections", start], queryFn: () => api<{ items: Reflection[] }>("GET", `/reflections${qs({ from: addDays(start, -21), to: addDays(start, 6) })}`) })
  const week = useQuery({ queryKey: ["account", id, "analytics", "week", start], enabled: !!id, queryFn: () => api<Analytics>("GET", `/accounts/${id}/analytics${qs({ from: toUtc(start, me.timezone), to: toUtc(addDays(start, 7), me.timezone), timezone: me.timezone })}`) })
  const emotions = useQuery({ queryKey: ["account", id, "analytics", "all", "emotion"], enabled: !!id, queryFn: () => api<Analytics>("GET", `/accounts/${id}/analytics${qs({ groupBy: "emotion", timezone: me.timezone })}`) })
  const c = s.account?.currency ?? "USD"
  const none = <span className="text-sm font-normal text-mute">{t("Belum dijawab", "Not answered")}</span>
  return (
    <>
      <PageHead title={t("Psikologi", "Mindset")} sub={t("Semua pertanyaan boleh dilewati. Jawaban bisa diubah kapan saja.", "You can skip any question and change answers at any time.")} />
      <Load q={q}>{(r) => {
        const inWeek = r.items.filter((x) => x.day >= start)
        const scores = inWeek.flatMap((x) => (x.discipline.score === null ? [] : [x.discipline.score]))
        return <div className="grid items-start gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7"><DayForm key={`${day}-${r.items.find((x) => x.day === day)?.id ?? "new"}`} day={day} today={today} entry={r.items.find((x) => x.day === day)} last={r.items.find((x) => Object.keys(x.habits).length)} go={(d) => s.set({ day: d === today ? null : d })} /></div>
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <Card title={t("Pekan ini", "This week")} note={`${dayLabel(start, lang)} – ${dayLabel(addDays(start, 6), lang)}`}>
              <ul className="mb-4 grid grid-cols-7 gap-1">{[0, 1, 2, 3, 4, 5, 6].map((i) => { const d = addDays(start, i); const x = inWeek.find((y) => y.day === d); return <li key={d}><button type="button" disabled={d > today} onClick={() => s.set({ day: d })} aria-label={`${dayLabel(d, lang)}: ${x?.mood || t("belum diisi", "not filled in")}`} className={cx("flex min-h-14 w-full flex-col items-center rounded-lg border px-0.5 py-1.5 text-xs transition disabled:opacity-40", d === day ? "border-link" : "border-line hover:border-field")}><span className="text-mute">{dayLabel(d, lang, { weekday: "short" })}</span><span className="mt-1 w-full truncate text-center">{x?.mood || "·"}</span></button></li> })}</ul>
              <Definition items={[[t("Refleksi", "Reflections"), `${inWeek.length}/7`], [t("Skor kebiasaan", "Habit score"), scores.length ? num(scores.reduce((a, b) => a + b, 0) / scores.length, lang, 0, 1) : none], ...(week.data?.metrics.stats ? [["Trade", num(week.data.sample, lang)], ["Win rate", <MetricValue key="w" m={week.data.metrics.stats.winRate} suffix="%" max={1} />], [t("P/L buku", "Booked P/L"), <Money key="n" value={week.data.metrics.booked} currency={c} signed />], [t("Disiplin aturan", "Rule discipline"), <MetricValue key="d" m={week.data.metrics.disciplineAvg} max={1} />]] as [string, React.ReactNode][] : [])]} />
            </Card>
            {id && <Card title={t("Hasil menurut emosi sebelum masuk", "Results by emotion before entry")} note={t("Hubungan ini bukan sebab akibat. Trade tanpa emosi tidak dihitung.", "This is a correlation, not a cause. Trades without an emotion are left out.")}><Load q={emotions}>{(a) => { const g = (a.metrics.groups ?? []).filter((x) => x.key !== "—"); return g.length ? <Table label={t("Hasil menurut emosi", "Results by emotion")}><thead><tr><th scope="col">{t("Emosi", "Emotion")}</th><th scope="col">Trade</th><th scope="col">Win rate</th><th scope="col" className="!text-right">Expectancy</th></tr></thead><tbody>{g.map((x) => <tr key={x.key}><td>{x.key}</td><td className="tabular-nums">{x.count}{x.small && <span className="text-xs text-mute"> ({t("kecil", "small")})</span>}</td><td><MetricValue m={x.winRate} suffix="%" max={1} /></td><td className="text-right"><MetricValue m={x.expectancy} currency={c} signed /></td></tr>)}</tbody></Table> : <Empty title={t("Belum ada emosi yang dicatat", "No emotions logged yet")}>{t("Isi emosi pada ulasan trade.", "Add an emotion in a trade review.")}</Empty> }}</Load></Card>}
          </div>
        </div>
      }}</Load>
    </>
  )
}

function DayForm({ day, today, entry, last, go }: { day: string; today: string; entry?: Reflection; last?: Reflection; go: (d: string) => void }) {
  const { t, lang } = useT()
  const client = useQueryClient()
  const toast = useToast()
  const moods = [t("Tenang", "Calm"), t("Semangat", "Energised"), t("Biasa", "Neutral"), t("Cemas", "Anxious"), t("Lelah", "Tired"), t("Kesal", "Frustrated")]
  const defaults = [t("Memeriksa kalender ekonomi", "Checked the economic calendar"), t("Tidur cukup", "Slept enough"), t("Menulis rencana sebelum masuk", "Wrote a plan before entering"), t("Berhenti saat batas tercapai", "Stopped at my limit")]
  const [mood, setMood] = useState(entry?.mood ?? "")
  const [habits, setHabits] = useState<Record<string, boolean | null>>(() => entry?.habits ?? Object.fromEntries((last ? Object.keys(last.habits) : defaults).map((k) => [k, null])))
  const [notes, setNotes] = useState(() => parse(entry?.notes ?? null))
  const [label, setLabel] = useState("")
  const save = useMutation({ mutationFn: () => { const n = join(notes); return api("POST", "/reflections", { day, mood: mood.trim() || "-", habits: Object.fromEntries(Object.entries(habits).filter(([, v]) => v !== null)), ...(n ? { notes: n } : {}) }) }, onSuccess: () => { void client.invalidateQueries({ queryKey: ["reflections"] }); toast(t("Refleksi tersimpan", "Reflection saved")) } })
  const add = () => { const l = label.trim(); if (l && !(l in habits)) setHabits({ ...habits, [l]: null }); setLabel("") }
  const area = (k: "pre" | "post" | "trigger", l: string, hint: string) => <Field label={l} hint={hint}>{(p) => <Textarea {...p} maxLength={3000} value={notes[k]} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} />}</Field>
  return (
    <Card title={dayLabel(day, lang, { weekday: "long", day: "numeric", month: "long" })} actions={<><IconButton label={t("Hari sebelumnya", "Previous day")} onClick={() => go(addDays(day, -1))}><ChevronLeft className="size-5" aria-hidden /></IconButton><IconButton label={t("Hari berikutnya", "Next day")} disabled={day >= today} onClick={() => go(addDays(day, 1))}><ChevronRight className="size-5" aria-hidden /></IconButton></>}>
      <div className="space-y-5">
        <div><Field label={t("Suasana hati", "Mood")}>{(p) => <Input {...p} maxLength={60} value={mood === "-" ? "" : mood} onChange={(e) => setMood(e.target.value)} placeholder={t("Pilih atau tulis sendiri", "Choose one or write your own")} />}</Field><div className="mt-2 flex flex-wrap gap-2">{moods.map((m) => <button key={m} type="button" aria-pressed={mood === m} onClick={() => setMood(mood === m ? "" : m)} className={cx("min-h-8 rounded-md border px-2.5 text-[13px] transition", mood === m ? "border-link text-ink" : "border-line text-mute hover:text-ink")}>{m}</button>)}</div></div>
        {area("pre", t("Sebelum mulai", "Before you start"), t("Rencana hari ini dan hal yang perlu diwaspadai", "Today's plan and what to watch out for"))}
        <fieldset><legend className="text-[13px] font-medium">{t("Kebiasaan", "Habits")}</legend><ul className="divide-y divide-line">{Object.entries(habits).map(([k, v]) => <li key={k} className="flex flex-wrap items-center gap-2 py-2"><span className="min-w-0 flex-1 basis-40">{k}</span><Segmented label={k} value={v === null ? "none" : v ? "yes" : "no"} onChange={(x) => setHabits({ ...habits, [k]: x === "none" ? null : x === "yes" })} options={[["yes", t("Ya", "Yes")], ["no", t("Tidak", "No")], ["none", t("Lewati", "Skip")]]} /><IconButton label={`${t("Hapus", "Remove")} ${k}`} className="size-8" onClick={() => setHabits(Object.fromEntries(Object.entries(habits).filter(([x]) => x !== k)))}><X className="size-4" aria-hidden /></IconButton></li>)}</ul>
          <div className="mt-2 flex items-center gap-2"><Input aria-label={t("Kebiasaan baru", "New habit")} placeholder={t("Kebiasaan baru", "New habit")} maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add() } }} /><Button onClick={add} disabled={!label.trim()}>{t("Tambah", "Add")}</Button></div></fieldset>
        {area("trigger", t("Pemicu", "Triggers"), t("Kejadian yang membuat Anda keluar dari rencana", "Anything that pulled you off plan"))}
        {area("post", t("Sesudah selesai", "After you finish"), t("Yang berjalan baik dan yang perlu diubah", "What went well and what to change"))}
        {save.error && <p role="alert" className="text-sm text-down">{save.error.message}</p>}
        <Button kind="primary" busy={save.isPending} onClick={() => save.mutate()}>{t("Simpan refleksi", "Save reflection")}</Button>
      </div>
    </Card>
  )
}
