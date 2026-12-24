"use client"
import { useQuery } from "@tanstack/react-query"
import type { Position } from "@/components/metrics"
import { Badge, Card, Empty, LinkButton, Load, Money, PageHead, Side, Skeleton, Table } from "@/components/ui"
import { api, qs } from "@/lib/api"
import { ago, dateTime, num, priceFormat } from "@/lib/format"
import { useDetails, useScope } from "@/lib/scope"
import { useMe, useT } from "@/lib/session"

type Order = { ticket: string; symbol: string; kind: string; side: string; state: string; lot: string; remaining: string; price: string; sl?: string; tp?: string; placedAt: string }
export default function Positions() {
  const { t, lang } = useT()
  const { me } = useMe()
  const { accountId: id } = useScope()
  const details = useDetails(id)
  const d = details.data
  const positions = useQuery({ queryKey: ["account", id, "positions"], enabled: !!id, queryFn: () => api<{ items: Position[]; asOf: string }>("GET", `/accounts/${id}/positions`) })
  const orders = useQuery({ queryKey: ["account", id, "orders"], enabled: !!id, queryFn: () => api<{ items: Order[] }>("GET", `/accounts/${id}/orders${qs({ limit: 100 })}`) })
  if (!id) return <Empty title={t("Pilih atau buat akun lebih dulu", "Choose or create an account first")} action={<LinkButton kind="primary" href="/connect">{t("Hubungkan MT5", "Connect MT5")}</LinkButton>} />
  // Mata uang berasal dari detail akun, jadi tabel menunggu detail itu tiba.
  if (!d) return <><PageHead title={t("Posisi", "Positions")} /><Load q={details} skeleton={<Skeleton className="h-64" />}>{() => null}</Load></>
  if (d.source === "manual") return <><PageHead title={t("Posisi", "Positions")} /><Empty title={t("Akun manual tidak memiliki posisi langsung", "Manual accounts have no live positions")}>{t("Trade yang masih berjalan dapat dilihat di Jurnal dengan filter status Berjalan.", "Trades still running appear in the Journal under the Open filter.")}</Empty></>
  const unknown = !d.snapshot
  const Unknown = <Empty title={t("Belum diketahui", "Not known yet")}>{t("Terminal belum mengirim keadaan posisi. Ini tidak berarti posisinya kosong.", "The terminal has not reported positions yet. This does not mean there are none.")}</Empty>
  const none = t("Tidak ada", "None")
  const kinds: Record<string, string> = { buy_limit: "Buy Limit", sell_limit: "Sell Limit", buy_stop: "Buy Stop", sell_stop: "Sell Stop", buy_stop_limit: "Buy Stop Limit", sell_stop_limit: "Sell Stop Limit" }
  return (
    <>
      <PageHead title={t("Posisi", "Positions")} sub={<>{t("Hanya tampilan. Ubah atau tutup posisi dari terminal MT5.", "View only. Change or close positions in your MT5 terminal.")}{d.snapshot && <> {t("Diperbarui", "Updated")} {ago(d.snapshot.at, lang)}.</>}</>} />
      <div className="space-y-4">
        <Card title={t("Posisi aktif", "Active positions")}>{unknown ? Unknown : <Load q={positions}>{(p) => p.items.length ? <Table label={t("Posisi aktif", "Active positions")}><thead><tr>{[t("Instrumen", "Instrument"), "Lot", t("Harga masuk", "Entry"), t("Harga kini", "Current"), "SL", "TP", "Swap", t("Dibuka", "Opened"), t("Pembaruan", "Updated")].map((h) => <th key={h} scope="col">{h}</th>)}<th scope="col" className="!text-right">{t("P/L berjalan", "Floating P/L")}</th></tr></thead><tbody>{p.items.map((x) => { const price = priceFormat(lang, x.entryPrice, x.price, x.sl, x.tp); return <tr key={x.positionRef} className="tabular-nums"><td className="whitespace-nowrap"><span className="font-medium">{x.symbol}</span> <span className="text-mute"><Side side={x.side} /></span></td><td>{num(x.volume, lang, 2)}</td><td>{price(x.entryPrice)}</td><td>{price(x.price)}</td><td>{x.sl ? price(x.sl) : <Badge tone="warn">{t("Tanpa SL", "No SL")}</Badge>}</td><td>{x.tp ? price(x.tp) : none}</td><td><Money value={x.swap} currency={d.currency} signed /></td><td className="text-xs whitespace-nowrap">{dateTime(x.openedAt, lang, me.timezone)}</td><td className="text-xs whitespace-nowrap">{ago(x.observedAt, lang)}</td><td className="text-right"><Money value={x.floating} currency={d.currency} signed icon /></td></tr> })}</tbody></Table> : <Empty title={t("Tidak ada posisi aktif", "No active positions")} />}</Load>}</Card>
        <Card title={t("Order menunggu", "Pending orders")}>{unknown ? Unknown : <Load q={orders}>{(o) => { const rows = o.items.filter((x) => x.state === "placed"); return rows.length ? <Table label={t("Order menunggu", "Pending orders")}><thead><tr>{[t("Instrumen", "Instrument"), t("Jenis", "Type"), "Lot", t("Harga", "Price"), "SL", "TP", t("Dipasang", "Placed")].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((x) => { const price = priceFormat(lang, x.price, x.sl, x.tp); return <tr key={x.ticket} className="tabular-nums"><td className="font-medium">{x.symbol}</td><td className="whitespace-nowrap">{kinds[x.kind.toLowerCase()] ?? x.kind}</td><td>{num(x.remaining, lang, 2)}</td><td>{price(x.price)}</td><td>{x.sl ? price(x.sl) : none}</td><td>{x.tp ? price(x.tp) : none}</td><td className="text-xs whitespace-nowrap">{dateTime(x.placedAt, lang, me.timezone)}</td></tr> })}</tbody></Table> : <Empty title={t("Tidak ada order menunggu", "No pending orders")} /> }}</Load>}</Card>
      </div>
    </>
  )
}
