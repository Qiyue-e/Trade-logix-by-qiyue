"use client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Badge, Button, Card, Confirm, Definition, Load, Money, Notice, PageHead, Table, cx } from "@/components/ui"
import { api } from "@/lib/api"
import { bytes, dateTime, num } from "@/lib/format"
import type { PlanId } from "@/lib/meta"
import { useMe, useT, type Limits } from "@/lib/session"

type Sub = { plan: PlanId; state: string; quota: Limits & { usedImageBytes: number; usedMt5Accounts: number; validTo: string | null; pendingPlan: PlanId | null; billingEnabled: boolean; catalog: Record<PlanId, Limits> } }
const names: Record<PlanId, string> = { free: "Free", pro: "Pro", premium: "Premium" }
export default function Billing() {
  const { t, lang } = useT()
  const { me } = useMe()
  const client = useQueryClient()
  const [cancel, setCancel] = useState(false)
  const q = useQuery({ queryKey: ["subscription"], queryFn: () => api<Sub>("GET", "/subscription"), refetchInterval: (x) => (x.state.data?.quota.pendingPlan ? 5000 : false) })
  const invoices = useQuery({ queryKey: ["subscription", "invoices"], queryFn: () => api<{ items: { id: string; invoice: string; amount: string; currency: string; status: string; at: string }[] }>("GET", "/subscription/invoices") })
  const buy = useMutation({ mutationFn: (plan: PlanId) => api<{ url: string }>("POST", "/subscription/checkout", { plan }), onSuccess: (r) => location.assign(r.url) })
  const stop = useMutation({ mutationFn: () => api("POST", "/subscription/cancel"), onSuccess: () => { setCancel(false); void client.invalidateQueries({ queryKey: ["subscription"] }) } })
  const states: Record<string, string> = { active: t("Aktif", "Active"), grace: t("Pembayaran tertunda", "Payment overdue"), canceling: t("Berhenti di akhir periode", "Ends after this period"), expired: t("Berakhir", "Expired") }
  const meter = (label: string, used: number, max: number, show: (n: number) => string) => <div><div className="flex justify-between gap-2 text-sm"><span>{label}</span><span className="tabular-nums">{show(used)} / {show(max)}</span></div><div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(used, max)} className="mt-1.5 h-2 overflow-hidden rounded-full bg-raised"><div className={cx("h-full rounded-full", used >= max ? "bg-warn-mark" : "bg-[var(--c-series)]")} style={{ width: `${max ? Math.min(100, (100 * used) / max) : 0}%` }} /></div></div>
  return (
    <>
      <PageHead title={t("Langganan", "Billing")} />
      <Load q={q}>{(s) => { const u = s.quota; return <div className="space-y-4">
        {u.pendingPlan && <Notice tone="info" title={t(`Menunggu pembayaran paket ${names[u.pendingPlan]}`, `Waiting for payment of the ${names[u.pendingPlan]} plan`)}>{t("Paket berubah setelah konfirmasi resmi dari penyedia pembayaran diterima.", "Your plan changes once the payment provider confirms it.")}</Notice>}
        {s.state === "grace" && <Notice tone="warn" title={t("Pembayaran terakhir gagal", "The last payment failed")}>{t("Fitur paket tetap aktif selama masa tenggang. Histori Anda selalu bisa dibaca.", "Plan features stay on during the grace period. Your history is always readable.")}</Notice>}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title={t("Paket saat ini", "Current plan")} actions={<Badge tone={s.state === "active" ? "up" : "warn"}>{states[s.state] ?? s.state}</Badge>}><p className="mb-4 text-xl font-semibold">{names[s.plan]}</p><Definition items={[[t("Berlaku sampai", "Valid until"), u.validTo ? dateTime(u.validTo, lang, me.timezone) : t("Tanpa batas", "No end date")], [t("Tagihan berikutnya", "Next bill"), s.plan !== "free" && s.state === "active" ? <Money key="b" value={String(u.priceIdr)} currency="IDR" /> : <Money key="b" value="0" currency="IDR" />]]} />{s.plan !== "free" && s.state !== "canceling" && <Button className="mt-5" kind="danger" onClick={() => setCancel(true)}>{t("Batalkan langganan", "Cancel subscription")}</Button>}</Card>
          <Card title={t("Pemakaian kuota", "Quota usage")}><div className="space-y-4">{meter(t("Akun MT5 aktif", "Active MT5 accounts"), u.usedMt5Accounts, u.mt5Accounts, (n) => num(n, lang))}{meter(t("Ruang gambar", "Image storage"), u.usedImageBytes, u.imageBytes, (n) => bytes(n, lang))}</div></Card>
        </div>
        <Card title={t("Pilihan paket", "Plans")} note={!u.billingEnabled ? t("Pembayaran belum dibuka selama beta.", "Payments are not open during the beta.") : t("Harga per bulan. Penurunan paket tidak menghapus histori.", "Monthly prices. Downgrading never deletes history.")}>
          <Table label={t("Pilihan paket", "Plans")}><thead><tr><th scope="col"><span className="sr-only">{t("Fitur", "Feature")}</span></th>{(Object.keys(names) as PlanId[]).map((p) => <th key={p} scope="col"><span className="text-sm font-semibold text-ink">{names[p]}</span></th>)}</tr></thead><tbody>
            {([[t("Harga", "Price"), (l) => (l.priceIdr ? `${num(l.priceIdr, lang)} IDR` : t("Gratis", "Free"))], [t("Akun MT5", "MT5 accounts"), (l) => String(l.mt5Accounts)], [t("Gambar", "Images"), (l) => bytes(l.imageBytes, lang)], [t("Laporan", "Reports"), (l) => l.formats.join(", ").toUpperCase()], [t("AI per bulan", "AI per month"), (l) => String(l.aiPerMonth)], ["Email", (l) => (l.email ? t("Ya", "Yes") : t("Tidak", "No"))], ["Telegram", (l) => (l.telegram ? t("Ya", "Yes") : t("Tidak", "No"))]] as [string, (l: Limits) => string][]).map(([l, f]) => <tr key={l}><th scope="row" className="border-t border-line !py-2.5 !text-sm">{l}</th>{(Object.keys(names) as PlanId[]).map((p) => <td key={p} className="tabular-nums">{f(u.catalog[p])}</td>)}</tr>)}
            <tr><td /><td>{s.plan === "free" && <Badge>{t("Paket Anda", "Your plan")}</Badge>}</td>{(["pro", "premium"] as const).map((p) => <td key={p}>{s.plan === p && s.state === "active" ? <Badge>{t("Paket Anda", "Your plan")}</Badge> : <Button small kind="primary" disabled={!u.billingEnabled || !!u.pendingPlan} busy={buy.isPending && buy.variables === p} onClick={() => buy.mutate(p)}>{t("Pilih", "Choose")}</Button>}</td>)}</tr>
          </tbody></Table>{buy.error && <p role="alert" className="mt-3 text-sm text-down">{buy.error.message}</p>}
        </Card>
        <Card title={t("Faktur", "Invoices")}><Load q={invoices}>{(r) => r.items.length ? <Table label={t("Faktur", "Invoices")}><thead><tr>{[t("Tanggal", "Date"), t("Nomor", "Number"), "Status"].map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col" className="!text-right">{t("Jumlah", "Amount")}</th></tr></thead><tbody>{r.items.map((x) => <tr key={x.id}><td className="text-xs whitespace-nowrap">{dateTime(x.at, lang, me.timezone)}</td><td className="text-xs break-all">{x.invoice}</td><td>{{ paid: t("Lunas", "Paid"), pending: t("Menunggu", "Pending"), failed: t("Gagal", "Failed"), refunded: t("Dikembalikan", "Refunded") }[x.status] ?? x.status}</td><td className="text-right"><Money value={x.amount} currency={x.currency} /></td></tr>)}</tbody></Table> : <p className="text-mute">{t("Belum ada faktur.", "No invoices yet.")}</p>}</Load></Card>
        <Confirm open={cancel} onClose={() => setCancel(false)} title={t("Batalkan langganan?", "Cancel your subscription?")} action={t("Batalkan langganan", "Cancel subscription")} onConfirm={() => stop.mutate()} busy={stop.isPending} error={stop.error}><p>{t("Paket tetap aktif sampai akhir periode yang sudah dibayar. Sesudah itu akun kembali ke Free dan histori tetap bisa dibaca.", "Your plan stays on until the end of the paid period. After that the account returns to Free and your history stays readable.")}</p></Confirm>
      </div> }}</Load>
    </>
  )
}
