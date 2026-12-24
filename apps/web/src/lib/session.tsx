"use client"
import { MutationCache, QueryCache, QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query"
import { usePathname, useRouter } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { ApiError, api } from "./api"
import type { Lang } from "./format"

export type Me = { id: string; displayName: string; timezone: string; language: Lang; currency: string; theme: "dark" | "light" }
export type Limits = { priceIdr: number; mt5Accounts: number; imageBytes: number; formats: string[]; aiPerMonth: number; email: boolean; telegram: boolean }
export type Ctx = {
  sessionId: string; email: string; role: string; mfa: boolean; mfaSession: boolean; hasPassword: boolean; aiConsent: boolean; onboardingStep: number; unread: number; limits: Limits
  channels: { email: boolean; telegram: boolean; quietHours: { start: string; end: string } | null }; telegramLinked: boolean
}
type Prefs = { lang: Lang; theme: "dark" | "light"; setLang: (l: Lang) => void; setTheme: (t: "dark" | "light") => void }
const PrefsContext = createContext<Prefs | null>(null)

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* penyimpanan diblokir */ } }

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    queryCache: new QueryCache({ onError: onAuthError }), mutationCache: new MutationCache({ onError: onAuthError }),
    defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: true, retry: (n, e) => n < 2 && (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) } },
  }))
  const [lang, setLangState] = useState<Lang>("id")
  const [theme, setThemeState] = useState<"dark" | "light">("dark")
  const setLang = useCallback((l: Lang) => { setLangState(l); write("tl.lang", l); document.documentElement.lang = l }, [])
  const setTheme = useCallback((t: "dark" | "light") => { setThemeState(t); write("tl.theme", t); document.documentElement.dataset.theme = t }, [])
  useEffect(() => {
    setLang(read("tl.lang") === "en" || (!read("tl.lang") && !navigator.language.toLowerCase().startsWith("id") && navigator.language.toLowerCase().startsWith("en")) ? "en" : "id")
    setTheme(read("tl.theme") === "light" ? "light" : "dark")
  }, [setLang, setTheme])
  const value = useMemo(() => ({ lang, theme, setLang, setTheme }), [lang, theme, setLang, setTheme])
  return <PrefsContext value={value}><QueryClientProvider client={client}>{children}</QueryClientProvider></PrefsContext>
}
function onAuthError(e: Error) {
  if (!(e instanceof ApiError) || !["UNAUTHENTICATED", "SESSION_EXPIRED", "MFA_REQUIRED"].includes(e.code)) return
  if (location.pathname.startsWith("/login") || (e.code === "MFA_REQUIRED" && location.pathname.startsWith("/admin"))) return
  location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}${e.code === "MFA_REQUIRED" ? "&mfa=1" : ""}`)
}

export const usePrefs = () => useContext(PrefsContext)!
/** Terjemahan ditulis berdampingan di tempat pemakaian. */
export function useT() {
  const { lang } = usePrefs()
  const t = useCallback((id: string, en: string) => (lang === "en" ? en : id), [lang])
  return { t, lang }
}

const MeContext = createContext<{ me: Me; ctx: Ctx } | null>(null)
export function MeGate({ children, fallback, failed }: { children: ReactNode; fallback: ReactNode; failed: (e: Error, retry: () => void) => ReactNode }) {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/me"), staleTime: 60_000 })
  const ctx = useQuery({ queryKey: ["context"], queryFn: () => api<Ctx>("GET", "/me/context") })
  const { setLang, setTheme } = usePrefs()
  const path = usePathname()
  const router = useRouter()
  useEffect(() => { if (me.data) { setLang(me.data.language); setTheme(me.data.theme) } }, [me.data, setLang, setTheme])
  const fresh = ctx.data && ctx.data.onboardingStep < 5 && path === "/dashboard"
  useEffect(() => { if (fresh) router.replace("/start") }, [fresh, router])
  const value = useMemo(() => (me.data && ctx.data ? { me: me.data, ctx: ctx.data } : null), [me.data, ctx.data])
  if (value && !fresh) return <MeContext value={value}>{children}</MeContext>
  const error = me.error ?? ctx.error
  return error && !(error instanceof ApiError && error.status === 401) ? failed(error, () => { void me.refetch(); void ctx.refetch() }) : fallback
}
export const useMe = () => useContext(MeContext)!
export function useSignOut() {
  const client = useQueryClient()
  return async () => { await api("POST", "/auth/logout").catch(() => {}); client.clear(); location.assign("/login") }
}
