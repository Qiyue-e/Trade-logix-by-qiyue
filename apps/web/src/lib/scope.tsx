"use client"
import { useQuery } from "@tanstack/react-query"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react"
import { api, qs } from "./api"
import { addDays, localDay, monthStart, toUtc } from "./format"
import { useMe, useT } from "./session"

export type Account = { id: string; alias: string; currency: string; mode: "netting" | "hedging" | "manual"; status: string; loginMask?: string }
export type Details = {
  id: string; alias: string; source: "mt5" | "manual"; mode: string; currency: string; digits: number; server: string | null; loginMask: string | null; state: "pending" | "importing" | "online" | "stale" | "offline" | "review" | "manual"
  lastSeen: string | null; matchedThrough: string | null; lastError: string | null; processed: number; backlog: number; eaVersion: string | null; tokenExpiresAt: string | null
  snapshot: { at: string; balance: string; equity: string; floating: string; credit: string } | null; booked: { day: string; week: string; month: string; total: string }
  historyFrom: string | null; offsetRule: { type: string; offset?: number; base?: number; zone?: string } | null; symbols: string[]; seq: number
  attention: { uncertainDates: number; unconfirmedFlows: number; reviewTrades: number; unlinkedJournals: number }
}
/** Perubahan yang belum tersimpan. Diminta tersimpan sebelum akun berganti. */
export const draft: { flush: (() => Promise<boolean>) | null } = { flush: null }

type Scope = {
  accounts: Account[]; account: Account | null; accountId: string; symbol: string; strategy: string; from: string; to: string; zone: string
  /** Rentang [from, to) sebagai instan UTC, siap dikirim ke API. */
  range: { from?: string; to?: string }; filters: Record<string, string | undefined>
  set: (patch: Record<string, string | null>) => void; switchAccount: (id: string) => Promise<void>; href: (path: string, extra?: Record<string, string>) => string
}
const ScopeContext = createContext<Scope | null>(null)
export const useScope = () => useContext(ScopeContext)!
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* diabaikan */ } }
const recall = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function ScopeProvider({ children }: { children: ReactNode }) {
  const { me } = useMe()
  const { t } = useT()
  const [router, path, sp] = [useRouter(), usePathname(), useSearchParams()]
  const { data } = useQuery({ queryKey: ["accounts"], queryFn: () => api<{ items: Account[] }>("GET", "/accounts") })
  const zone = me.timezone
  const today = localDay(Date.now(), zone)
  const accounts = useMemo(() => data?.items ?? [], [data])
  const wanted = sp.get("account") ?? recall(`tl.account.${me.id}`)
  const account = accounts.find((a) => a.id === wanted) ?? (sp.get("account") ? null : (accounts[0] ?? null))
  const saved = recall(`tl.range.${me.id}`)?.split("|") ?? []
  const all = sp.get("from") === "all"
  const from = all ? "" : isDay(sp.get("from")) ? sp.get("from")! : isDay(saved[0]) ? saved[0] : addDays(today, -89)
  const to = all ? "" : isDay(sp.get("to")) ? sp.get("to")! : isDay(saved[1]) && isDay(saved[0]) && !sp.get("from") && saved[1] > today ? saved[1] : addDays(today, 1)
  const [symbol, strategy] = [sp.get("symbol") ?? "", sp.get("strategy") ?? ""]
  useEffect(() => { if (account) remember(`tl.account.${me.id}`, account.id) }, [account, me.id])

  const set = useCallback((patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(patch)) v ? p.set(k, v) : p.delete(k)
    if (patch.from && patch.to) remember(`tl.range.${me.id}`, `${patch.from}|${patch.to}`)
    router.replace(`${path}${p.size ? `?${p}` : ""}`, { scroll: false })
  }, [sp, path, router, me.id])
  const switchAccount = useCallback(async (id: string) => {
    if (draft.flush && !(await draft.flush()) && !confirm(t("Perubahan belum tersimpan. Pindah akun dan buang perubahan?", "Changes are not saved. Switch account and discard them?"))) return
    remember(`tl.account.${me.id}`, id)
    if (path.startsWith("/trades/")) router.push(`/journal?account=${id}`)
    else set({ account: id, symbol: null, strategy: null, ids: null, day: null })
  }, [t, me.id, path, router, set])
  const value = useMemo<Scope>(() => {
    const range = { from: from ? toUtc(from, zone) : undefined, to: to ? toUtc(to, zone) : undefined }
    const keep = { account: sp.get("account") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined, symbol: symbol || undefined, strategy: strategy || undefined }
    return { accounts, account, accountId: account?.id ?? "", symbol, strategy, from, to, zone, range, filters: { ...range, symbol: symbol || undefined, strategyId: strategy || undefined }, set, switchAccount, href: (p, extra = {}) => `${p}${qs({ ...keep, ...extra })}` }
  }, [accounts, account, symbol, strategy, from, to, zone, sp, set, switchAccount])
  if (!data) return null
  return <ScopeContext value={value}>{children}</ScopeContext>
}
export const presets = (today: string): { id: string; en: string; from: string; to: string }[] => [
  { id: "7 hari", en: "7 days", from: addDays(today, -6), to: addDays(today, 1) }, { id: "30 hari", en: "30 days", from: addDays(today, -29), to: addDays(today, 1) }, { id: "90 hari", en: "90 days", from: addDays(today, -89), to: addDays(today, 1) },
  { id: "Bulan ini", en: "This month", from: monthStart(today), to: monthStart(today, 1) }, { id: "Tahun ini", en: "This year", from: `${today.slice(0, 4)}-01-01`, to: `${+today.slice(0, 4) + 1}-01-01` }, { id: "Semua", en: "All", from: "all", to: "" },
]
export const useDetails = (id: string) => useQuery({ queryKey: ["account", id, "details"], queryFn: () => api<Details>("GET", `/accounts/${id}/details`), enabled: !!id, refetchInterval: 15_000 })
export type Strategy = { id: string; name: string; version: number; rules: string[]; archived?: boolean }
export const useStrategies = () => useQuery({ queryKey: ["strategies"], queryFn: () => api<{ items: Strategy[] }>("GET", "/strategies/history"), staleTime: 60_000, select: (d) => d.items })
