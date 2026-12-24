"use client"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { StateBadge } from "@/components/shell"
import { Badge, Button, Card, Definition, Dialog, Empty, Field, Input, LinkButton, Load, Notice, PageHead, Table, useToast } from "@/components/ui"
import { ApiError, api, qs } from "@/lib/api"
import { ago, dateTime } from "@/lib/format"
import { useMe, useT } from "@/lib/session"

type Jobs = { counts: Record<string, number>; batches: Record<string, number>; failed: { id: string; kind: string; errorCode: string | null; attempts: number; at: string }[]; features: Record<string, boolean> }
type Conn = { items: { id: string; alias: string; state: string; lastSeen?: string }[]; pageCursor?: string }
type Audit = { items: { id: string; action: string; requestId: string; createdAt: string }[]; pageCursor?: string }
export default function Admin() {
  const { t, lang } = useT()
  const { me, ctx } = useMe()
  const client = useQueryClient()
  const toast = useToast()
  const staff = ctx.role !== "trader"
  const ready = staff && ctx.mfaSession
  const jobs = useQuery({ queryKey: ["admin", "jobs"], enabled: ready, queryFn: () => api<Jobs>("GET", "/admin/jobs"), refetchInterval: 15_000 })
  const conns = useInfiniteQuery({ queryKey: ["admin", "connections"], enabled: ready, initialPageParam: "", getNextPageParam: (p: Conn) => p.pageCursor, queryFn: ({ pageParam }) => api<Conn>("GET", `/admin/connections${qs({ limit: 50, cursor: pageParam })}`) })
  const audit = useInfiniteQuery({ queryKey: ["admin", "audit"], enabled: ready && ctx.role === "admin", initialPageParam: "", getNextPageParam: (p: Audit) => p.pageCursor, queryFn: ({ pageParam }) => api<Audit>("GET", `/admin/audit${qs({ limit: 50, cursor: pageParam })}`) })
  const [pick, setPick] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const retry = useMutation({ mutationFn: () => api("POST", `/admin/jobs/${pick}/retry`, { reason: reason.trim() }), onSuccess: () => { setPick(null); setReason(""); void client.invalidateQueries({ queryKey: ["admin"] }); toast(t("Pekerjaan dijadwalkan ulang", "Job rescheduled")) } })
  if (!staff) return <Empty title={t("Halaman ini tidak tersedia untuk akun Anda", "This page is not available for your account")} action={<LinkButton href="/dashboard">{t("Kembali ke dashboard", "Back to dashboard")}</LinkButton>} />
  if (!ctx.mfaSession || (jobs.error instanceof ApiError && jobs.error.code === "MFA_REQUIRED")) return <Notice tone="warn" title={t("Verifikasi dua langkah diperlukan", "Two-step verification required")} actions={<LinkButton small kind="primary" href="/settings">{t("Buka pengaturan", "Open settings")}</LinkButton>}>{ctx.mfa ? t("Keluar, lalu masuk lagi dengan kode autentikator.", "Sign out and back in with your authenticator code.") : t("Aktifkan verifikasi dua langkah pada akun Anda lebih dulu.", "Turn on two-step verification for your account first.")}</Notice>
  const n = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => [k, v] as [string, number])
  return (
    <>
      <PageHead title={t("Operasi", "Operations")} sub={t("Catatan, gambar, dan nama akun pengguna tidak pernah ditampilkan di sini.", "User notes, images, and account names are never shown here.")} />
      <div className="space-y-4">
        <Load q={jobs}>{(j) => <><div className="grid gap-4 lg:grid-cols-3"><Card title={t("Antrean pekerjaan", "Job queue")}>{n(j.counts).length ? <Definition items={n(j.counts)} /> : <p className="text-mute">{t("Kosong", "Empty")}</p>}</Card><Card title={t("Paket data masuk", "Ingest batches")}>{n(j.batches).length ? <Definition items={n(j.batches)} /> : <p className="text-mute">{t("Kosong", "Empty")}</p>}</Card><Card title={t("Fitur", "Features")} note={t("Diatur lewat variabel lingkungan server.", "Controlled by server environment variables.")}><div className="flex flex-wrap gap-2">{Object.entries(j.features).map(([k, v]) => <Badge key={k} tone={v ? "up" : "neutral"}>{k}: {v ? t("nyala", "on") : t("mati", "off")}</Badge>)}</div></Card></div>
          <Card title={t("Pekerjaan gagal", "Failed jobs")}>{j.failed.length ? <Table label={t("Pekerjaan gagal", "Failed jobs")}><thead><tr>{["ID", t("Jenis", "Type"), t("Kode", "Code"), t("Percobaan", "Attempts"), t("Waktu", "Time"), ""].map((h, i) => <th key={i} scope="col">{h || <span className="sr-only">{t("Tindakan", "Action")}</span>}</th>)}</tr></thead><tbody>{j.failed.map((x) => <tr key={x.id}><td className="text-xs">{x.id.slice(0, 8)}</td><td>{x.kind}</td><td className="text-xs">{x.errorCode}</td><td>{x.attempts}</td><td className="text-xs whitespace-nowrap">{ago(x.at, lang)}</td><td className="text-right">{ctx.role === "admin" && <Button small onClick={() => setPick(x.id)}>{t("Jadwalkan ulang", "Reschedule")}</Button>}</td></tr>)}</tbody></Table> : <p className="text-mute">{t("Tidak ada pekerjaan gagal.", "No failed jobs.")}</p>}</Card></>}</Load>
        <Card title={t("Koneksi", "Connections")}><Load q={conns}>{(r) => { const items = r.pages.flatMap((p) => p.items); return items.length ? <><Table label={t("Koneksi", "Connections")}><thead><tr>{[t("Akun", "Account"), "Status", t("Catatan", "Note"), t("Terakhir terlihat", "Last seen")].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{items.map((c) => { const [st, err] = c.state.split(":"); return <tr key={c.id}><td>{c.alias}</td><td><StateBadge state={st} /></td><td className="text-xs">{err}</td><td className="text-xs whitespace-nowrap">{c.lastSeen && ago(c.lastSeen, lang)}</td></tr> })}</tbody></Table>{conns.hasNextPage && <Button small className="mt-3" busy={conns.isFetchingNextPage} onClick={() => void conns.fetchNextPage()}>{t("Muat lebih banyak", "Load more")}</Button>}</> : <p className="text-mute">{t("Belum ada koneksi.", "No connections yet.")}</p> }}</Load></Card>
        {ctx.role === "admin" && <Card title={t("Jejak audit", "Audit log")}><Load q={audit}>{(r) => { const items = r.pages.flatMap((p) => p.items); return <><Table label={t("Jejak audit", "Audit log")}><thead><tr>{[t("Waktu", "Time"), t("Tindakan", "Action"), "Request ID"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{items.map((a) => <tr key={a.id}><td className="text-xs whitespace-nowrap">{dateTime(a.createdAt, lang, me.timezone)}</td><td>{a.action}</td><td className="text-xs text-mute">{a.requestId}</td></tr>)}</tbody></Table>{audit.hasNextPage && <Button small className="mt-3" busy={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>{t("Muat lebih banyak", "Load more")}</Button>}</> }}</Load></Card>}
      </div>
      <Dialog open={!!pick} onClose={() => setPick(null)} title={t("Jadwalkan ulang pekerjaan", "Reschedule job")} footer={<><Button onClick={() => setPick(null)}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={retry.isPending} disabled={reason.trim().length < 5} onClick={() => retry.mutate()}>{t("Jadwalkan ulang", "Reschedule")}</Button></>}><Field label={t("Alasan", "Reason")} hint={t("Tercatat di jejak audit.", "Recorded in the audit log.")} error={retry.error?.message}>{(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field></Dialog>
    </>
  )
}
