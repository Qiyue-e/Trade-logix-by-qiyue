"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { useState } from "react"
import { MetricValue } from "@/components/bits"
import type { Analytics } from "@/components/metrics"
import { Badge, Button, Card, Confirm, Definition, Dialog, Empty, Field, Input, LinkButton, Load, Money, PageHead, Textarea, useToast } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { dateTime } from "@/lib/format"
import { useScope, type Strategy } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Row = Strategy & { archived: boolean; createdAt: string; trades: number }
const SECTIONS = ["entry", "exit", "risk"] as const
type Section = (typeof SECTIONS)[number]
const split = (rules: string[]) => Object.fromEntries(SECTIONS.map((s) => [s, rules.filter((r) => r.startsWith(`[${s}]`)).map((r) => r.replace(/^\[\w+\]\s*/, ""))])) as Record<Section, string[]>
const useNames = () => { const { t } = useT(); return { entry: t("Aturan masuk", "Entry rules"), exit: t("Aturan keluar", "Exit rules"), risk: t("Batas risiko", "Risk limits") } }

export default function Playbook() {
  const { t, lang } = useT()
  const { me } = useMe()
  const s = useScope()
  const id = s.accountId
  const client = useQueryClient()
  const toast = useToast()
  const names = useNames()
  const q = useQuery({ queryKey: ["strategies"], queryFn: () => api<{ items: Row[] }>("GET", "/strategies/history") })
  const stats = useQuery({ queryKey: ["account", id, "analytics", "all", "strategy"], enabled: !!id, queryFn: () => api<Analytics>("GET", `/accounts/${id}/analytics${qs({ groupBy: "strategy", timezone: me.timezone })}`) })
  const [edit, setEdit] = useState<Row | "new" | null>(null)
  const [archive, setArchive] = useState<Row | null>(null)
  const drop = useMutation({ mutationFn: () => api("DELETE", `/strategies/${archive!.id}`), onSuccess: () => { void client.invalidateQueries({ queryKey: ["strategies"] }); setArchive(null); toast(t("Strategi diarsipkan", "Strategy archived")) } })
  const results = new Map(stats.data?.metrics.groups?.map((g) => [g.key, g]))
  const c = s.account?.currency ?? "USD"
  return (
    <>
      <PageHead title={t("Strategi", "Playbook")} sub={t("Aturan menjadi daftar periksa di jurnal. Mengubah aturan membuat versi baru.", "Rules become the journal checklist. Changing them creates a new version.")}><Button kind="primary" onClick={() => setEdit("new")}><Plus className="size-4" aria-hidden />{t("Tambah strategi", "Add strategy")}</Button></PageHead>
      <Load q={q}>{(r) => {
        const byName = new Map<string, Row[]>()
        for (const x of r.items) byName.set(x.name, [...(byName.get(x.name) ?? []), x])
        const list = [...byName.values()].sort((a, b) => +a[0].archived - +b[0].archived)
        if (!list.length) return <Card><Empty title={t("Belum ada strategi", "No strategies yet")} action={<Button kind="primary" onClick={() => setEdit("new")}>{t("Tambah strategi", "Add strategy")}</Button>}>{t("Contoh: “Breakout sesi London” dengan aturan masuk “tunggu candle M15 tutup di luar rentang”.", "Example: “London breakout” with the entry rule “wait for an M15 close outside the range”.")}</Empty></Card>
        return <div className="grid items-start gap-4 xl:grid-cols-2">{list.map(([now, ...old]) => {
          const g = results.get(`${now.name} v${now.version}`)
          const rules = split(now.rules)
          return <Card key={now.name} title={<span className="flex flex-wrap items-center gap-2">{now.name}<Badge>v{now.version}</Badge>{now.archived && <Badge tone="warn">{t("Arsip", "Archived")}</Badge>}</span>} actions={!now.archived && <><Button small onClick={() => setEdit(now)}>{t("Versi baru", "New version")}</Button><Button small kind="ghost" onClick={() => setArchive(now)}>{t("Arsipkan", "Archive")}</Button></>}>
            <div className="space-y-3">{SECTIONS.filter((k) => rules[k].length).map((k) => <div key={k}><h3 className="text-[13px] font-medium text-mute">{names[k]}</h3><ul className="mt-1 list-disc space-y-1 pl-5">{rules[k].map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>
            {id && <div className="mt-4 border-t border-line pt-4">{g ? <><Definition items={[["Trade", g.count], ["Win rate", <MetricValue key="w" m={g.winRate} suffix="%" />], ["Expectancy", <MetricValue key="e" m={g.expectancy} currency={c} signed />], [t("P/L bersih", "Net P/L"), <Money key="n" value={g.net} currency={c} signed />]]} /><p className="mt-2 text-xs text-mute">{t(`Versi ${now.version} pada akun ${s.account?.alias}.`, `Version ${now.version} on account ${s.account?.alias}.`)}{g.small && ` ${t("Sampel masih kecil.", "Small sample.")}`}</p><LinkButton small className="mt-3" href={s.href("/journal", { strategy: now.id, from: "all" })}>{t("Lihat trade", "View trades")}</LinkButton></> : <p className="text-sm text-mute">{t("Belum ada trade selesai yang ditautkan ke versi ini.", "No closed trades are linked to this version yet.")}</p>}</div>}
            {old.length > 0 && <details className="mt-3 border-t border-line pt-2"><summary className="py-1.5 text-sm font-medium">{t(`${old.length} versi lama`, `${old.length} older versions`)}</summary><ul className="space-y-4 pt-2">{old.map((o) => <li key={o.id}><p className="text-sm font-medium">v{o.version} <span className="font-normal text-mute">{dateTime(o.createdAt, lang, me.timezone)}, {o.trades} trade</span></p><ul className="mt-1 list-disc pl-5 text-sm text-mute">{o.rules.map((x) => <li key={x}>{x.replace(/^\[\w+\]\s*/, "")}</li>)}</ul></li>)}</ul></details>}
          </Card>
        })}</div>
      }}</Load>
      {edit && <Editor row={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      <Confirm open={!!archive} onClose={() => setArchive(null)} title={t("Arsipkan strategi ini?", "Archive this strategy?")} action={t("Arsipkan", "Archive")} danger={false} onConfirm={() => drop.mutate()} busy={drop.isPending} error={drop.error}><p>{t("Strategi tidak lagi ditawarkan untuk jurnal baru. Jurnal lama dan semua versinya tetap terbaca.", "It will no longer be offered for new journals. Existing journals and all versions stay readable.")}</p></Confirm>
    </>
  )
}

function Editor({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const { t } = useT()
  const names = useNames()
  const client = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState(row?.name ?? "")
  const [text, setText] = useState(() => { const x = split(row?.rules ?? []); return { entry: x.entry.join("\n"), exit: x.exit.join("\n"), risk: x.risk.join("\n") } })
  const rules = SECTIONS.flatMap((k) => text[k].split("\n").map((l) => l.trim()).filter(Boolean).map((l) => `[${k}] ${l}`))
  const save = useMutation({ mutationFn: () => (row ? api("POST", `/strategies/${row.id}/versions`, { rules }) : api("POST", "/strategies", { name: name.trim(), rules })), onSuccess: () => { void client.invalidateQueries({ queryKey: ["strategies"] }); toast(t("Strategi tersimpan", "Strategy saved")); onClose() } })
  return (
    <Dialog open onClose={onClose} title={row ? `${row.name} v${row.version + 1}` : t("Tambah strategi", "Add strategy")} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={save.isPending} disabled={!name.trim() || !rules.length} onClick={() => save.mutate()}>{row ? t("Terbitkan versi", "Publish version") : t("Simpan strategi", "Save strategy")}</Button></>}>
      <div className="space-y-4">
        {!row && <Field label={t("Nama", "Name")}>{(p) => <Input {...p} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />}</Field>}
        {SECTIONS.map((k) => <Field key={k} label={names[k]} hint={k === "entry" ? t("Satu aturan per baris", "One rule per line") : undefined}>{(p) => <Textarea {...p} rows={3} value={text[k]} onChange={(e) => setText({ ...text, [k]: e.target.value })} />}</Field>)}
        {save.error && <p role="alert" className="text-sm text-down">{save.error.message}</p>}
      </div>
    </Dialog>
  )
}
