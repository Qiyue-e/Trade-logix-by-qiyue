"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Trash2 } from "lucide-react"
import { useEffect } from "react"
import { Filters } from "@/components/filters"
import type { Analytics } from "@/components/metrics"
import { Badge, Button, Card, Empty, IconButton, LinkButton, Load, Notice, PageHead, useToast } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { dateTime, dayLabel, localDay, num } from "@/lib/format"
import { busy, jobError, useJobs } from "@/lib/jobs"
import { useMeta } from "@/lib/meta"
import { useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Fact = { id: string; label: string; numbers: string[]; tradeIds: string[] }
type Report = { id: string; accountId: string; from: string; to: string; createdAt: string; evidence: { facts: Fact[]; count: number }; findings: { factIds: string[]; text: string }[] }
export default function Insights() {
  const { t, lang } = useT()
  const { me, ctx } = useMe()
  const s = useScope()
  const id = s.accountId
  const client = useQueryClient()
  const toast = useToast()
  const { data: meta } = useMeta()
  const jobs = useJobs()
  const last = jobs.data?.items.find((j) => j.kind === "insight")
  const reports = useQuery({ queryKey: ["insights"], queryFn: () => api<{ items: Report[] }>("GET", "/insights") })
  const sample = useQuery({ queryKey: ["account", id, "analytics", s.range, "sample"], enabled: !!id, queryFn: () => api<Analytics>("GET", `/accounts/${id}/analytics${qs({ ...s.range, timezone: me.timezone })}`) })
  useEffect(() => { if (last?.state === "done") void client.invalidateQueries({ queryKey: ["insights"] }) }, [last?.id, last?.state, client])
  const consent = useMutation({ mutationFn: (granted: boolean) => api("PUT", "/me/ai-consent", { granted }), onSuccess: () => { void client.invalidateQueries({ queryKey: ["context"] }) } })
  const run = useMutation({ mutationFn: () => api("POST", `/accounts/${id}/insights`, { from: s.range.from ?? "2000-01-01T00:00:00.000Z", to: s.range.to ?? new Date().toISOString() }), onSuccess: () => { void client.invalidateQueries({ queryKey: ["jobs"] }) } })
  const drop = useMutation({ mutationFn: (r: string) => api("DELETE", `/insights/${r}`), onSuccess: () => { void client.invalidateQueries({ queryKey: ["insights"] }); toast(t("Hasil dihapus", "Result deleted")) } })
  if (!id) return <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} />
  const n = sample.data?.sample ?? 0
  const short = Math.max(0, 30 - n)
  const list = reports.data?.items.filter((r) => r.accountId === id) ?? []
  return (
    <>
      <PageHead title={t("Wawasan AI", "AI insights")} sub={t("Ringkasan pola dari angka Anda sendiri. Bukan sinyal atau nasihat keuangan.", "A summary of patterns in your own figures. Not signals or financial advice.")} />
      <div className="space-y-4">
        {meta && !meta.ai && <Notice tone="info" title={t("Layanan AI belum diaktifkan di server ini", "AI is not enabled on this server")}>{t("Statistik di halaman Analitik tetap lengkap.", "All statistics remain available in Analytics.")}</Notice>}
        <Card title={t("Persetujuan", "Consent")} actions={ctx.aiConsent ? <Badge tone="up">{t("Diberikan", "Given")}</Badge> : <Badge>{t("Belum diberikan", "Not given")}</Badge>}>
          <p className="max-w-[70ch] text-mute">{t("Yang dikirim ke penyedia AI hanya angka agregat, misalnya jumlah trade dan win rate per instrumen. Identitas akun, catatan, dan gambar tidak dikirim.", "Only aggregate figures go to the AI provider, such as trade count and win rate per instrument. Account identity, notes, and images are never sent.")}</p>
          <Button className="mt-4" kind={ctx.aiConsent ? "plain" : "primary"} busy={consent.isPending} onClick={() => consent.mutate(!ctx.aiConsent)}>{ctx.aiConsent ? t("Cabut persetujuan", "Withdraw consent") : t("Izinkan analisis", "Allow analysis")}</Button>
          {consent.error && <p role="alert" className="mt-2 text-sm text-down">{consent.error.message}</p>}
        </Card>
        <div><Filters instrument={false} />
          <Card title={t("Jalankan laporan", "Run a report")} note={!meta?.ai ? undefined : ctx.limits.aiPerMonth ? t(`Kuota ${ctx.limits.aiPerMonth} laporan per 30 hari.`, `Quota of ${ctx.limits.aiPerMonth} reports per 30 days.`) : t("Laporan AI belum termasuk paket Anda.", "Your plan does not include AI reports.")}>
            <p>{sample.data && (short ? t(`Rentang ini berisi ${n} trade selesai. Perlu ${short} lagi untuk mencapai 30.`, `This range has ${n} closed trades. You need ${short} more to reach 30.`) : t(`${num(n, lang)} trade selesai siap dianalisis.`, `${num(n, lang)} closed trades are ready to analyse.`))}</p>
            <Button className="mt-3" kind="primary" disabled={!ctx.aiConsent || !meta?.ai || !ctx.limits.aiPerMonth || !!short || !sample.data} busy={run.isPending || (!!last && busy(last))} onClick={() => run.mutate()}>{t("Buat laporan AI", "Create AI report")}</Button>
            {run.error && <p role="alert" className="mt-2 text-sm text-down">{run.error.message}</p>}
            {last?.state === "failed" && <p role="status" className="mt-2 text-sm text-warn">{t("Laporan terakhir gagal", "The last report failed")}: {jobError(last.errorCode, t)}</p>}
          </Card></div>
        <Load q={reports}>{() => list.length ? <>{list.map((r) => <Card key={r.id} title={`${dayLabel(localDay(r.from, me.timezone), lang)} – ${dayLabel(localDay(r.to, me.timezone), lang)}`} note={`${t("Dibuat", "Created")} ${dateTime(r.createdAt, lang, me.timezone)}, ${r.evidence.count} trade`} actions={<IconButton label={t("Hapus hasil", "Delete result")} disabled={drop.isPending} onClick={() => drop.mutate(r.id)}><Trash2 className="size-4" aria-hidden /></IconButton>}>
          <ul className="divide-y divide-line">{r.findings.map((f, i) => { const facts = r.evidence.facts.filter((x) => f.factIds.includes(x.id)); const ids = [...new Set(facts.flatMap((x) => x.tradeIds))]; return <li key={i} className="py-3"><p className="max-w-[75ch]">{f.text.replaceAll(/\s*[([]?\bF\d+\b[)\]]?/g, "")}</p><div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-mute">{facts.map((x) => <span key={x.id} className="rounded-md border border-line px-2 py-1 tabular-nums">{x.label}: {x.numbers.join(", ")}</span>)}{ids.length > 0 && <LinkButton small kind="ghost" href={s.href("/journal", { ids: ids.slice(0, 100).join(",") })}>{t(`Periksa ${ids.length} trade`, `Check ${ids.length} trades`)}</LinkButton>}</div></li> })}</ul></Card>)}</> : <Card><Empty title={t("Belum ada laporan AI untuk akun ini", "No AI reports for this account yet")} /></Card>}</Load>
      </div>
    </>
  )
}
