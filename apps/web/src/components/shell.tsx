"use client"
import { useQueryClient } from "@tanstack/react-query"
import { BarChart3, Bell, Brain, CalendarDays, CreditCard, FileText, Gauge, LayoutDashboard, Layers, LogOut, Menu, NotebookPen, PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldAlert, Sparkles, Target, UserRound, Wallet, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState, type ReactNode } from "react"
import { api, reauth } from "@/lib/api"
import { ago, dateTime } from "@/lib/format"
import { useLive } from "@/lib/live"
import { useDetails, useScope, type Details } from "@/lib/scope"
import { useMe, useSignOut, useT } from "@/lib/session"
import { Badge, Button, Dialog, Field, IconButton, Input, LinkButton, Notice, Select, cx, type Tone } from "./ui"

type Item = [href: string, id: string, en: string, icon: LucideIcon]
const groups: [string, string, Item[]][] = [
  ["Ringkasan", "Overview", [["/dashboard", "Dashboard", "Dashboard", LayoutDashboard], ["/positions", "Posisi", "Positions", Layers]]],
  ["Jurnal", "Journal", [["/journal", "Jurnal", "Journal", NotebookPen], ["/calendar", "Kalender", "Calendar", CalendarDays]]],
  ["Evaluasi", "Review", [["/analytics", "Analitik", "Analytics", BarChart3], ["/risk", "Risiko", "Risk", ShieldAlert], ["/playbook", "Strategi", "Playbook", Target], ["/mindset", "Psikologi", "Mindset", Brain], ["/insights", "Wawasan AI", "AI insights", Sparkles], ["/reports", "Laporan", "Reports", FileText]]],
  ["Akun", "Account", [["/accounts", "Akun trading", "Trading accounts", Wallet], ["/notifications", "Notifikasi", "Notifications", Bell], ["/profile", "Profil", "Profile", UserRound], ["/settings", "Pengaturan", "Settings", Settings], ["/billing", "Langganan", "Billing", CreditCard]]],
]
export const stateLabel: Record<Details["state"], [string, string, Tone]> = {
  pending: ["Menunggu", "Pending", "neutral"], importing: ["Mengimpor", "Importing", "info"], online: ["Tersambung", "Connected", "up"], stale: ["Tertunda", "Delayed", "warn"], offline: ["Terputus", "Offline", "down"], review: ["Perlu diperiksa", "Needs review", "warn"], manual: ["Manual", "Manual", "neutral"],
}
export const StateBadge = ({ state }: { state: string }) => { const { t } = useT(); const s = stateLabel[state as Details["state"]] ?? [state, state, "neutral"]; return <Badge tone={s[2]}>{t(s[0], s[1])}</Badge> }

function Nav({ collapsed, onGo }: { collapsed?: boolean; onGo?: () => void }) {
  const { t } = useT()
  const path = usePathname()
  const { ctx } = useMe()
  const { href } = useScope()
  const list = ctx.role === "trader" ? groups : [...groups, ["Operasi", "Operations", [["/admin", "Admin", "Admin", Gauge]]] as (typeof groups)[number]]
  return (
    <nav aria-label={t("Menu utama", "Main menu")} className="space-y-4">
      {list.map(([gid, gen, items]) => (
        <div key={gid}>
          {!collapsed && <p className="px-3 pb-1 text-xs text-mute">{t(gid, gen)}</p>}
          <ul>{items.map(([to, id, en, Icon]) => { const on = path === to || (to === "/journal" && path.startsWith("/trades/")); return (
            <li key={to}><Link href={href(to)} onClick={onGo} aria-current={on ? "page" : undefined} title={collapsed ? t(id, en) : undefined} className={cx("flex min-h-10 items-center gap-3 rounded-lg px-3 transition", collapsed && "justify-center", on ? "bg-raised font-medium text-ink" : "text-mute hover:bg-raised hover:text-ink")}>
              <Icon className="size-[18px] shrink-0" aria-hidden /><span className={collapsed ? "sr-only" : ""}>{t(id, en)}</span>{to === "/notifications" && ctx.unread > 0 && !collapsed && <span className="ml-auto text-xs tabular-nums">{ctx.unread}</span>}
            </Link></li>
          ) })}</ul>
        </div>
      ))}
    </nav>
  )
}

/** Banner tetap selama data tidak mutakhir. Angka terakhir tetap ditampilkan bersama umurnya. */
function DataBanner() {
  const { t, lang } = useT()
  const { me } = useMe()
  const { accountId } = useScope()
  const path = usePathname()
  const { data: d } = useDetails(accountId)
  if (!d || path === "/connect" || path === "/start") return null
  const age = d.snapshot ? t(`Angka terakhir dari ${dateTime(d.snapshot.at, lang, me.timezone)} (${ago(d.snapshot.at, lang)}).`, `Last values are from ${dateTime(d.snapshot.at, lang, me.timezone)} (${ago(d.snapshot.at, lang)}).`) : t("Nilai akun belum pernah diterima.", "No account values received yet.")
  const check = <LinkButton small href={`/accounts?account=${d.id}`}>{t("Periksa akun", "Check account")}</LinkButton>
  if (d.state === "offline") return <Notice tone="down" title={t("Terminal terputus", "Terminal offline")} actions={check}>{age} {t("Catatan tetap bisa dibaca dan ditulis.", "You can still read and write notes.")}</Notice>
  if (d.state === "stale") return <Notice tone="warn" title={t("Data tertunda", "Data delayed")}>{age}</Notice>
  if (d.state === "importing") return <Notice tone="info" title={t("Histori sedang dicocokkan", "Reconciling history")}>{t(`${d.processed} deal sudah dibaca. Angka dapat berubah sampai selesai.`, `${d.processed} deals read. Figures may change until this finishes.`)}</Notice>
  if (d.state === "review") return <Notice tone="warn" title={t("Data akun perlu diperiksa", "Account data needs review")} actions={check}>{d.lastError === "ACCOUNT_SWITCHED" ? t("Terminal memakai akun lain. Data barunya tidak digabung.", "The terminal is using a different account. Its data was not merged.") : t("Saldo dan histori belum cocok. Statistik ditahan supaya tidak menyesatkan.", "Balance and history do not match. Statistics are on hold so they do not mislead.")}</Notice>
  if (d.state === "pending") return <Notice tone="info" title={t("Akun belum tersambung", "Account not connected yet")} actions={<LinkButton small kind="primary" href={`/connect?account=${d.id}`}>{t("Hubungkan MT5", "Connect MT5")}</LinkButton>} />
  if (d.attention.uncertainDates > 0) return <Notice tone="warn" title={t("Waktu server broker belum dipilih", "Broker server time is not set")} actions={<LinkButton small href={`/accounts?account=${d.id}&time=1`}>{t("Pilih waktu server", "Set server time")}</LinkButton>}>{t(`${d.attention.uncertainDates} deal belum masuk kalender dan hasil periode.`, `${d.attention.uncertainDates} deals are not in the calendar or period results yet.`)}</Notice>
  return null
}

function ReauthDialog() {
  const { t } = useT()
  const { ctx } = useMe()
  const [resolve, setResolve] = useState<((ok: boolean) => void) | null>(null)
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => { reauth.ask = () => new Promise((ok) => { setError(""); setPassword(""); setResolve(() => ok) }); return () => { reauth.ask = null } }, [])
  const finish = (ok: boolean) => { resolve?.(ok); setResolve(null); setPassword("") }
  const submit = async () => { setBusy(true); setError(""); try { await api("POST", "/auth/reauth", { password }); finish(true) } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  return (
    <Dialog open={!!resolve} onClose={() => finish(false)} title={t("Konfirmasi bahwa ini Anda", "Confirm it is you")} footer={ctx.hasPassword ? <><Button onClick={() => finish(false)}>{t("Batal", "Cancel")}</Button><Button kind="primary" busy={busy} disabled={!password} onClick={submit}>{t("Konfirmasi", "Confirm")}</Button></> : undefined}>
      {ctx.hasPassword
        ? <form onSubmit={(e) => { e.preventDefault(); void submit() }}><Field label={t("Kata sandi TradeLogix", "TradeLogix password")} error={error} hint={t("Sandi untuk masuk ke aplikasi ini, bukan sandi broker.", "The password for this app, not your broker password.")}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />}</Field></form>
        : <p className="text-sm">{t("Akun ini masuk lewat Google. Keluar, lalu masuk lagi untuk melanjutkan tindakan ini.", "This account signs in with Google. Sign out and back in to continue.")}</p>}
    </Dialog>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useT()
  const { ctx } = useMe()
  const { accounts, account, accountId, switchAccount, href } = useScope()
  const [router, path] = [useRouter(), usePathname()]
  const signOut = useSignOut()
  const client = useQueryClient()
  const [collapsed, setCollapsed] = useState(false)
  const [more, setMore] = useState(false)
  const [find, setFind] = useState("")
  const live = useLive(accountId)
  useEffect(() => { try { setCollapsed(localStorage.getItem("tl.side") === "1") } catch { /* diabaikan */ } }, [])
  // Saat WSS terputus, data tetap diperbarui lewat REST tiap 15 detik.
  useEffect(() => { if (live || !accountId) return; const id = setInterval(() => { if (!document.hidden) void client.invalidateQueries({ queryKey: ["account", accountId] }) }, 15_000); return () => clearInterval(id) }, [live, accountId, client])
  const tab = (to: string, id: string, en: string, Icon: LucideIcon) => <Link href={href(to)} aria-current={path === to ? "page" : undefined} className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px]", path === to ? "font-medium text-ink" : "text-mute")}><Icon className="size-5" aria-hidden />{t(id, en)}</Link>
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded-lg bg-action px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">{t("Lewati ke isi", "Skip to content")}</a>
      <aside className={cx("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-panel lg:flex", collapsed ? "w-16" : "w-56")}>
        <div className={cx("flex h-14 items-center", collapsed ? "justify-center" : "justify-between pr-2 pl-5")}>
          {!collapsed && <Link href={href("/dashboard")} className="text-base font-bold">TradeLogix</Link>}
          <IconButton label={collapsed ? t("Lebarkan menu", "Expand menu") : t("Lipat menu", "Collapse menu")} onClick={() => { setCollapsed(!collapsed); try { localStorage.setItem("tl.side", collapsed ? "0" : "1") } catch { /* diabaikan */ } }}>{collapsed ? <PanelLeftOpen className="size-5" aria-hidden /> : <PanelLeftClose className="size-5" aria-hidden />}</IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2"><Nav collapsed={collapsed} /></div>
        <div className="border-t border-line p-2"><button type="button" onClick={signOut} title={t("Keluar", "Sign out")} className={cx("flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-mute transition hover:bg-raised hover:text-ink", collapsed && "justify-center")}><LogOut className="size-[18px]" aria-hidden /><span className={collapsed ? "sr-only" : ""}>{t("Keluar", "Sign out")}</span></button></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg px-4 sm:gap-3 sm:px-6">
          {accounts.length > 0 && <Select aria-label={t("Akun trading", "Trading account")} className="max-w-56 min-w-0" value={accountId} onChange={(e) => void switchAccount(e.target.value)}>{!account && <option value="">{t("Pilih akun", "Choose account")}</option>}{accounts.map((a) => <option key={a.id} value={a.id}>{a.alias} ({a.currency})</option>)}</Select>}
          {account && <span className="hidden sm:block"><StateBadge state={account.status} /></span>}
          <form role="search" className="ml-auto hidden w-full max-w-xs items-center md:flex" onSubmit={(e) => { e.preventDefault(); router.push(href("/journal", find.trim() ? { q: find.trim() } : {})) }}>
            <div className="relative w-full"><Search className="absolute top-3 left-3 size-4 text-mute" aria-hidden /><Input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("Cari jurnal", "Search journal")} aria-label={t("Cari jurnal", "Search journal")} className="pl-9" /></div>
          </form>
          <Link href="/notifications" aria-label={ctx.unread ? t(`Notifikasi, ${ctx.unread} belum dibaca`, `Notifications, ${ctx.unread} unread`) : t("Notifikasi", "Notifications")} className="relative ml-auto grid size-10 shrink-0 place-items-center rounded-lg text-mute transition hover:bg-raised hover:text-ink md:ml-0"><Bell className="size-5" aria-hidden />{ctx.unread > 0 && <span className="absolute top-1 right-0.5 min-w-4 rounded-full bg-action px-1 text-center text-[10px] leading-4 font-medium text-white">{ctx.unread > 99 ? "99+" : ctx.unread}</span>}</Link>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 pb-24 outline-none sm:px-6 lg:pb-10">
          <div className="mb-4 empty:hidden"><DataBanner /></div>
          {children}
        </main>
      </div>
      <nav aria-label={t("Menu bawah", "Bottom menu")} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {tab("/dashboard", "Ringkasan", "Overview", LayoutDashboard)}{tab("/journal", "Jurnal", "Journal", NotebookPen)}{tab("/calendar", "Kalender", "Calendar", CalendarDays)}
        <button type="button" onClick={() => setMore(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-mute"><Menu className="size-5" aria-hidden />{t("Lainnya", "More")}</button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title={t("Menu", "Menu")} footer={<Button kind="ghost" onClick={signOut}><LogOut className="size-4" aria-hidden />{t("Keluar", "Sign out")}</Button>}><Nav onGo={() => setMore(false)} /></Dialog>
      <ReauthDialog />
    </div>
  )
}
