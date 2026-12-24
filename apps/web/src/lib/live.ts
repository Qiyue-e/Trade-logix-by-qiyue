"use client"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

/**
 * Saluran langsung. Peristiwa hanya menandai data yang perlu dibaca ulang dari REST, sehingga angka di layar
 * selalu berasal dari satu sumber. Nomor urut dipakai untuk mendeteksi celah dan pemulihan.
 */
export function useLive(accountId: string): boolean {
  const client = useQueryClient()
  const [connected, setConnected] = useState(false)
  useEffect(() => {
    if (!accountId) return
    let ws: WebSocket | undefined
    let [closed, tries, seq] = [false, 0, -1]
    let retry: ReturnType<typeof setTimeout> | undefined
    let flush: ReturnType<typeof setTimeout> | undefined
    const dirty = new Set<string>()
    const touch = (...keys: string[]) => {
      for (const k of keys) dirty.add(k)
      flush ??= setTimeout(() => {
        flush = undefined
        for (const k of dirty) void client.invalidateQueries({ queryKey: k === "account" ? ["account", accountId] : [k] })
        dirty.clear()
      }, 400)
    }
    const subscribe = async () => {
      // Tanpa snapshot (akun baru atau manual), mulai dari posisi terakhir yang dilaporkan rincian akun.
      if (seq < 0) seq = await fetch(`/v1/accounts/${accountId}/details`).then((r) => (r.ok ? r.json() : null)).then((d) => d?.seq ?? 0, () => 0)
      if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "subscribe", accountId, afterSeq: seq }))
    }
    const open = () => {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/v1/live`)
      ws.onopen = () => { void subscribe() }
      ws.onmessage = (m) => {
        const e = JSON.parse(m.data)
        if (e.accountId && e.accountId !== accountId) return
        if (e.type === "subscribed") { tries = 0; setConnected(true); return }
        if (e.type === "error") return
        if (e.type === "resync.required") { seq = e.seq; touch("account", "context", "trade"); void subscribe(); return }
        if (e.seq <= seq) return
        if (e.seq !== seq + 1) { void subscribe(); return }
        seq = e.seq
        if (e.type === "report.ready") { touch("jobs"); return }
        if (e.type === "journal.updated") touch("journal-list")
        else touch("account")
        if (e.type === "trade.closed" || e.type === "deal.revised") touch("trade")
        if (e.type === "risk.warning" || e.type.startsWith("connection") || e.type === "sync.failed" || e.type === "trade.closed") touch("context", "notifications", "accounts")
      }
      ws.onclose = (ev) => {
        setConnected(false)
        if (closed) return
        if (ev.code === 1008) { touch("context"); return }
        const wait = Math.min(60, 2 ** tries++) * (0.7 + Math.random() * 0.6)
        retry = setTimeout(open, wait * 1000)
      }
    }
    open()
    return () => { closed = true; clearTimeout(retry); clearTimeout(flush); ws?.close(); setConnected(false) }
  }, [accountId, client])
  return connected
}
