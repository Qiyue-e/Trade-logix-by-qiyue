"use client"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus, X } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { TradesTable } from "@/components/bits"
import { Filters } from "@/components/filters"
import { ManualTrade } from "@/components/manual-trade"
import type { JournalRow } from "@/components/metrics"
import { Button, Card, Dialog, Empty, Field, Input, LinkButton, Load, Notice, PageHead, Select } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { dateTime, num } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Page = { currency: string; total: number; pageCursor: string | null; items: JournalRow[] }
export default function Journal() {
  const { t, lang } = useT()
  const s = useScope()
  const sp = useSearchParams()
  const id = s.accountId
  const { data: d } = useDetails(id)
  const [adding, setAdding] = useState(false)
  const own = { q: sp.get("q") ?? "", reviewed: sp.get("reviewed") ?? "", state: sp.get("state") ?? "", result: sp.get("result") ?? "", tag: sp.get("tag") ?? "", ids: sp.get("ids") ?? "" }
  useEffect(() => sessionStorage.setItem("tl.journal", sp.size ? `?${sp}` : ""), [sp])
  const [q, setQ] = useState(own.q)
  useEffect(() => setQ(own.q), [own.q])
  useEffect(() => { if (q === own.q) return; const h = setTimeout(() => s.set({ q: q.trim() || null }), 400); return () => clearTimeout(h) }, [q, own.q, s])
  const list = useInfiniteQuery({
    queryKey: ["journal-list", id, s.filters, own], enabled: !!id, initialPageParam: "", getNextPageParam: (p: Page) => p.pageCursor ?? undefined,
    // Daftar transaksi pendukung menampilkan semuanya, tanpa dibatasi rentang tanggal.
    queryFn: ({ pageParam }) => api<Page>("GET", `/accounts/${id}/journal${qs({ ...(own.ids ? {} : s.filters), ...own, cursor: pageParam })}`),
  })
  const active = Object.values(own).some(Boolean) || !!s.symbol || !!s.strategy
  const clear = () => { setQ(""); s.set({ q: null, reviewed: null, state: null, result: null, tag: null, ids: null, symbol: null, strategy: null }) }
  const pick = (k: "reviewed" | "state" | "result", label: string, options: [string, string][]) => <Select aria-label={label} className="!w-auto" value={own[k]} onChange={(e) => s.set({ [k]: e.target.value || null })}><option value="">{label}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
  if (!id) return <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} action={<LinkButton kind="primary" href="/accounts">{t("Buka akun trading", "Open trading accounts")}</LinkButton>} />
  return (
    <>
      <PageHead title={t("Jurnal", "Journal")} sub={d?.source === "mt5" ? t("Transaksi berasal dari broker. Catatan Anda tersimpan terpisah.", "Trades come from your broker. Your notes are stored separately.") : t("Transaksi yang Anda catat sendiri.", "Trades you logged yourself.")}>
        {d?.source === "manual" && <><LinkButton href={s.href("/reports", { tab: "import" })}>{t("Impor CSV", "Import CSV")}</LinkButton><Button kind="primary" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />{t("Tambah trade", "Add trade")}</Button></>}
        <LinkButton href={s.href("/reports")}>{t("Ekspor", "Export")}</LinkButton>
      </PageHead>
      {!!d?.attention.unlinkedJournals && <Unlinked accountId={id} openNow={sp.get("unlinked") === "1"} />}
      {own.ids && <div className="mb-4"><Notice tone="info" title={t(`Menampilkan ${own.ids.split(",").length} transaksi penyusun angka`, `Showing the ${own.ids.split(",").length} trades behind that figure`)} actions={<Button small onClick={clear}>{t("Tampilkan semua", "Show all")}</Button>} /></div>}
      <Filters />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input type="search" className="w-full sm:w-64" aria-label={t("Cari instrumen, catatan, atau label", "Search instrument, notes, or tags")} placeholder={t("Cari instrumen, catatan, label", "Search instrument, notes, tags")} value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
        {pick("reviewed", t("Semua ulasan", "Any review"), [["yes", t("Sudah diulas", "Reviewed")], ["no", t("Belum diulas", "Not reviewed")]])}
        {pick("state", t("Semua status", "Any status"), [["open", t("Berjalan", "Open")], ["partial", t("Sebagian ditutup", "Partly closed")], ["closed", t("Selesai", "Closed")], ["review", t("Perlu diperiksa", "Needs review")]])}
        {pick("result", t("Semua hasil", "Any result"), [["win", t("Untung", "Win")], ["loss", t("Rugi", "Loss")], ["even", t("Impas", "Breakeven")]])}
        {active && <Button kind="ghost" onClick={clear}><X className="size-4" aria-hidden />{t("Kosongkan filter", "Clear all filters")}</Button>}
      </div>
      <Card title={list.data ? t(`${num(list.data.pages[0].total, lang)} trade`, `${num(list.data.pages[0].total, lang)} trades`) : t("Daftar trade", "Trades")}>
        <Load q={list}>{(r) => {
          const rows = r.pages.flatMap((p) => p.items)
          return rows.length ? <><TradesTable journal rows={rows} currency={r.pages[0].currency} label={t("Daftar trade", "Trades")} />{list.hasNextPage && <div className="mt-4 text-center"><Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t("Muat lebih banyak", "Load more")}</Button></div>}</>
            : active ? <Empty title={t("Tidak ada trade yang cocok", "No trades match")} action={<Button onClick={clear}>{t("Kosongkan filter", "Clear all filters")}</Button>} /> : <Empty title={t("Belum ada trade pada rentang ini", "No trades in this range")} action={d?.source === "manual" ? <Button kind="primary" onClick={() => setAdding(true)}>{t("Tambah trade", "Add trade")}</Button> : <Button onClick={() => s.set({ from: "all", to: null })}>{t("Tampilkan semua tanggal", "Show all dates")}</Button>} />
        }}</Load>
      </Card>
      {adding && <ManualTrade open accountId={id} onClose={() => setAdding(false)} />}
    </>
  )
}

/** Jurnal yang tautannya putus karena koreksi broker. Pemilik memilih sendiri trade penggantinya. */
function Unlinked({ accountId, openNow }: { accountId: string; openNow: boolean }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const client = useQueryClient()
  const [open, setOpen] = useState(openNow)
  const [picked, setPicked] = useState<Record<string, string>>({})
  const q = useQuery({ queryKey: ["journal-list", "unlinked"], queryFn: () => api<{ items: { id: string; lesson: string | null; exitReason: string | null; link: { symbol?: string; openedAt?: string } | null }[] }>("GET", "/journals/unlinked") })
  const free = useQuery({ queryKey: ["journal-list", accountId, "free"], enabled: open, queryFn: () => api<Page>("GET", `/accounts/${accountId}/journal${qs({ reviewed: "no", limit: 100 })}`) })
  const link = useMutation({ mutationFn: (id: string) => api("POST", `/journals/${id}/link`, { tradeId: picked[id] }), onSuccess: () => { void client.invalidateQueries({ queryKey: ["journal-list"] }); void client.invalidateQueries({ queryKey: ["account"] }) } })
  return (
    <div className="mb-4"><Notice tone="warn" title={t("Ada jurnal yang perlu ditautkan ulang", "Some journals need to be relinked")} actions={<Button small onClick={() => setOpen(true)}>{t("Pilih transaksi", "Choose trades")}</Button>}>{t("Koreksi broker mengubah transaksi asalnya. Catatan Anda tetap utuh.", "A broker correction changed the original trade. Your notes are intact.")}</Notice>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("Tautkan jurnal", "Link journals")} wide><Load q={q}>{(r) => <ul className="space-y-6">{r.items.map((j) => <li key={j.id} className="space-y-2"><p className="font-medium">{j.link?.symbol} {j.link?.openedAt && dateTime(j.link.openedAt, lang, me.timezone)}</p><p className="text-sm text-mute">{j.lesson ?? j.exitReason ?? t("Tanpa pelajaran tertulis", "No written lesson")}</p>
        <div className="flex flex-wrap items-end gap-2"><Field label={t("Trade pengganti", "Replacement trade")} className="flex-1 basis-60">{(p) => <Select {...p} value={picked[j.id] ?? ""} onChange={(e) => setPicked({ ...picked, [j.id]: e.target.value })}><option value="">{t("Pilih", "Choose")}</option>{free.data?.items.filter((x) => !x.draft).map((x) => <option key={x.id} value={x.id}>{x.symbol} {x.lot} · {dateTime(x.openedAt, lang, me.timezone)}</option>)}</Select>}</Field><Button kind="primary" disabled={!picked[j.id]} busy={link.isPending} onClick={() => link.mutate(j.id)}>{t("Tautkan", "Link")}</Button></div></li>)}</ul>}</Load>{link.error && <p role="alert" className="mt-3 text-sm text-down">{link.error.message}</p>}</Dialog></div>
  )
}
