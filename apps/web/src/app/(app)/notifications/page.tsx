"use client"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { Badge, Button, Card, Empty, Load, PageHead, cx, type Tone } from "@/components/ui"
import { api, qs, safeNext } from "@/lib/api"
import { ago, dateTime } from "@/lib/format"
import { useMe, useT } from "@/lib/session"

type Note = { id: string; kind: string; message: string; read: boolean; createdAt: string }
type Page = { items: Note[]; pageCursor?: string }
export default function Notifications() {
  const { t, lang } = useT()
  const { me, ctx } = useMe()
  const router = useRouter()
  const client = useQueryClient()
  const q = useInfiniteQuery({ queryKey: ["notifications", "list"], initialPageParam: "", getNextPageParam: (p: Page) => p.pageCursor, queryFn: ({ pageParam }) => api<Page>("GET", `/notifications${qs({ limit: 50, cursor: pageParam })}`) })
  const meta = useQuery({ queryKey: ["notifications", "meta"], queryFn: () => api<{ items: { id: string; href?: string; urgency?: string }[] }>("GET", "/notifications/meta") })
  const refresh = () => { for (const k of ["notifications", "context"]) void client.invalidateQueries({ queryKey: [k] }) }
  const mark = useMutation({ mutationFn: (x: { id: string; read: boolean }) => api("PATCH", `/notifications/${x.id}`, { read: x.read }), onSuccess: refresh })
  const all = useMutation({ mutationFn: () => api("POST", "/notifications/read-all"), onSuccess: refresh })
  const by = new Map(meta.data?.items.map((m) => [m.id, m]))
  const kinds: Record<string, string> = { trade_opened: t("Posisi dibuka", "Position opened"), trade_closed: t("Trade selesai", "Trade closed"), risk_warning: t("Risiko", "Risk"), connection_lost: t("Koneksi", "Connection"), sync_failed: t("Sinkronisasi", "Sync"), journal_unlinked: t("Jurnal", "Journal"), report_ready: t("Laporan", "Report") }
  const urgency: Record<string, [string, Tone]> = { critical: [t("Mendesak", "Urgent"), "down"], warning: [t("Perlu perhatian", "Needs attention"), "warn"] }
  return (
    <>
      <PageHead title={t("Notifikasi", "Notifications")}>{ctx.unread > 0 && <Button busy={all.isPending} onClick={() => all.mutate()}>{t("Tandai semua dibaca", "Mark all as read")}</Button>}</PageHead>
      <Card><Load q={q}>{(r) => {
        // Peristiwa sejenis yang berurutan pada hari yang sama digabung.
        const groups: Note[][] = []
        for (const n of r.pages.flatMap((p) => p.items)) { const g = groups.at(-1); if (g && g[0].kind === n.kind && g[0].message === n.message && g[0].createdAt.slice(0, 10) === n.createdAt.slice(0, 10)) g.push(n); else groups.push([n]) }
        return groups.length ? <><ul className="divide-y divide-line">{groups.map((g) => {
          const n = g[0]
          const m = by.get(n.id)
          const unread = g.some((x) => !x.read)
          const u = urgency[m?.urgency ?? ""]
          return <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <span aria-hidden className={cx("size-2 shrink-0 rounded-full", unread ? "bg-action" : "bg-transparent")} />
            <div className="min-w-0 flex-1 basis-60">{m?.href ? <button type="button" className={cx("text-left underline-offset-2 hover:underline", unread && "font-medium")} onClick={() => { for (const x of g) if (!x.read) mark.mutate({ id: x.id, read: true }); router.push(safeNext(m.href!)) }}>{n.message}</button> : <span className={cx(unread && "font-medium")}>{n.message}</span>}{unread && <span className="sr-only"> ({t("belum dibaca", "unread")})</span>}
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-mute"><span>{kinds[n.kind] ?? n.kind}</span><time dateTime={n.createdAt} title={dateTime(n.createdAt, lang, me.timezone)}>{ago(n.createdAt, lang)}</time>{g.length > 1 && <span>{t(`${g.length} kali`, `${g.length} times`)}</span>}</p></div>
            {u && <Badge tone={u[1]}>{u[0]}</Badge>}
            <Button small kind="ghost" onClick={() => { for (const x of g) if (x.read !== unread) mark.mutate({ id: x.id, read: unread }) }}>{unread ? t("Tandai dibaca", "Mark as read") : t("Tandai belum dibaca", "Mark as unread")}</Button>
          </li>
        })}</ul>{q.hasNextPage && <div className="mt-3 text-center"><Button busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t("Muat lebih banyak", "Load more")}</Button></div>}</> : <Empty title={t("Belum ada notifikasi", "No notifications yet")}>{t("Trade selesai, peringatan risiko, dan gangguan koneksi muncul di sini.", "Closed trades, risk warnings, and connection problems appear here.")}</Empty>
      }}</Load></Card>
    </>
  )
}
