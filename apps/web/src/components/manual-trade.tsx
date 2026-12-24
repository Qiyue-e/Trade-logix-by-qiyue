"use client"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "@/lib/api"
import { isDecimal, parseNum, toLocalInput, toUtc } from "@/lib/format"
import { useMe, useT } from "@/lib/session"
import type { Trade } from "./metrics"
import { Button, Dialog, Field, Input, Segmented, useToast } from "./ui"

export function ManualTrade({ accountId, trade, open, onClose }: { accountId: string; trade?: Trade; open: boolean; onClose: () => void }) {
  const { t, lang } = useT()
  const { me } = useMe()
  const client = useQueryClient()
  const toast = useToast()
  const show = (v?: string) => (v && lang === "id" ? v.replace(".", ",") : (v ?? ""))
  const [f, setF] = useState(() => ({ symbol: trade?.symbol ?? "", side: trade?.side ?? "buy", lot: show(trade?.lot), entryPrice: show(trade?.entryPrice), exitPrice: show(trade?.exitPrice), openedAt: trade ? toLocalInput(trade.openedAt, me.timezone) : "", closedAt: trade?.closedAt ? toLocalInput(trade.closedAt, me.timezone) : "", gross: show(trade?.gross) || "0", commission: show(trade?.commission) || "0", swap: show(trade?.swap) || "0", fee: show(trade?.fee) || "0" }))
  const [key] = useState(() => crypto.randomUUID())
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const n = (k: keyof typeof f) => parseNum(f[k], lang)
  const bad = (k: keyof typeof f, positive = false) => (f[k] && (!isDecimal(n(k)) || (positive && Number(n(k)) <= 0)) ? (positive ? t("Isi angka lebih dari 0", "Enter a number above 0") : t("Angka tidak valid", "Not a valid number")) : null)
  const order = f.openedAt && f.closedAt && f.closedAt < f.openedAt ? t("Waktu keluar tidak boleh sebelum masuk", "Close time cannot be before open time") : null
  const pair = !f.closedAt !== !f.exitPrice ? t("Isi harga dan waktu keluar bersamaan", "Fill in close price and time together") : null
  const invalid = !f.symbol.trim() || !f.lot || !f.entryPrice || !f.openedAt || !!order || !!pair || !!(bad("lot", true) || bad("entryPrice", true) || bad("exitPrice", true) || bad("gross") || bad("commission") || bad("swap") || bad("fee"))
  const save = useMutation({
    mutationFn: () => {
      const body = { symbol: f.symbol.trim().toUpperCase(), side: f.side, lot: n("lot"), entryPrice: n("entryPrice"), ...(f.exitPrice ? { exitPrice: n("exitPrice") } : {}), openedAt: toUtc(f.openedAt, me.timezone), ...(f.closedAt ? { closedAt: toUtc(f.closedAt, me.timezone) } : {}), gross: n("gross") || "0", commission: n("commission") || "0", swap: n("swap") || "0", fee: n("fee") || "0" }
      return trade ? api("PATCH", `/trades/${trade.id}`, body) : api("POST", `/accounts/${accountId}/trades`, body, key)
    },
    onSuccess: () => { for (const k of ["account", "journal-list", "trade"]) void client.invalidateQueries({ queryKey: [k] }); toast(t("Trade tersimpan", "Trade saved")); onClose() },
  })
  const text = (k: keyof typeof f, label: string, positive = false, hint?: string) => <Field label={label} error={bad(k, positive)} hint={hint}>{(p) => <Input {...p} inputMode="decimal" value={f[k]} onChange={set(k)} />}</Field>
  return (
    <Dialog open={open} onClose={onClose} title={trade ? t("Ubah trade manual", "Edit manual trade") : t("Tambah trade manual", "Add a manual trade")} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind="primary" disabled={invalid} busy={save.isPending} onClick={() => save.mutate()}>{t("Simpan trade", "Save trade")}</Button></>}>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Instrumen", "Instrument")}>{(p) => <Input {...p} maxLength={64} value={f.symbol} onChange={set("symbol")} placeholder="EURUSD" />}</Field>
        <div><p className="mb-1 text-[13px] font-medium">{t("Arah", "Side")}</p><Segmented label={t("Arah", "Side")} value={f.side} onChange={(v) => setF({ ...f, side: v })} options={[["buy", t("Beli", "Buy")], ["sell", t("Jual", "Sell")]]} /></div>
        {text("lot", "Lot", true)}{text("entryPrice", t("Harga masuk", "Entry price"), true)}
        <Field label={t("Waktu masuk", "Open time")} hint={me.timezone}>{(p) => <Input {...p} type="datetime-local" value={f.openedAt} onChange={set("openedAt")} />}</Field>
        <Field label={t("Waktu keluar", "Close time")} error={order} hint={t("Kosongkan bila masih berjalan", "Leave empty while still open")}>{(p) => <Input {...p} type="datetime-local" value={f.closedAt} onChange={set("closedAt")} />}</Field>
        <Field label={t("Harga keluar", "Close price")} error={bad("exitPrice", true) ?? pair}>{(p) => <Input {...p} inputMode="decimal" value={f.exitPrice} onChange={set("exitPrice")} />}</Field>
        {text("gross", t("Hasil kotor", "Gross result"))}{text("commission", t("Komisi", "Commission"), false, t("Biaya diisi minus", "Enter costs as negative"))}{text("swap", "Swap")}{text("fee", t("Biaya lain", "Other fees"))}
      </div>
      {save.error && <p role="alert" className="mt-4 text-sm text-down">{save.error.message}</p>}
    </Dialog>
  )
}
