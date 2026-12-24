"use client"
import type { UseQueryResult } from "@tanstack/react-query"
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Info, Loader2, X } from "lucide-react"
import Link from "next/link"
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from "react"
import { money, num, signOf } from "@/lib/format"
import { useT } from "@/lib/session"

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ")

const styles = {
  primary: "bg-action text-white hover:brightness-110", plain: "border border-line bg-raised text-ink hover:border-field", ghost: "text-mute hover:bg-raised hover:text-ink", danger: "border border-down-mark text-down hover:bg-down-mark/10",
}
type Look = { kind?: keyof typeof styles; small?: boolean }
const look = ({ kind = "plain", small }: Look) => cx("inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition disabled:opacity-50 disabled:cursor-not-allowed", small ? "min-h-8 px-3 text-[13px]" : "min-h-10 px-4 text-sm", styles[kind])
export function Button({ kind, small, busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & Look & { busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={cx(look({ kind, small }), className)}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{children}</button>
}
export const LinkButton = ({ kind, small, className, ...p }: ComponentProps<typeof Link> & Look) => <Link {...p} className={cx(look({ kind, small }), className as string)} />
export const IconButton = ({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) =>
  <button type="button" aria-label={label} title={label} {...p} className={cx("grid size-10 shrink-0 place-items-center rounded-lg text-mute transition hover:bg-raised hover:text-ink disabled:opacity-40", className)} />

export function Card({ title, actions, children, className, note, as: Tag = "section" }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; note?: ReactNode; as?: "section" | "div" }) {
  const id = useId()
  return (
    <Tag className={cx("min-w-0 rounded-card border border-line bg-panel p-4 sm:p-5", className)} aria-labelledby={title ? id : undefined}>
      {(title || actions) && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id={id} className="text-base font-semibold">{title}</h2>{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}</div>}
      {children}
      {note && <p className="mt-3 text-xs text-mute">{note}</p>}
    </Tag>
  )
}
export const PageHead = ({ title, children, sub }: { title: string; sub?: ReactNode; children?: ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div className="min-w-0"><h1 className="text-xl font-semibold sm:text-2xl">{title}</h1>{sub && <p className="mt-1 max-w-[70ch] text-sm text-mute">{sub}</p>}</div>{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}</div>
)

const control = "w-full min-h-10 rounded-lg border border-field/70 bg-bg px-3 text-sm text-ink placeholder:text-mute/80 transition hover:border-field disabled:opacity-60 aria-invalid:border-down-mark"
export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode; className?: string }) {
  const id = useId()
  const describe = error || hint ? `${id}-d` : undefined
  return <div className={cx("min-w-0", className)}><label htmlFor={id} className="mb-1 block text-[13px] font-medium">{label}</label>{children({ id, "aria-describedby": describe, ...(error ? { "aria-invalid": true as const } : {}) })}{(error || hint) && <p id={describe} className={cx("mt-1 text-xs", error ? "text-down" : "text-mute")}>{error || hint}</p>}</div>
}
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input {...p} className={cx(control, className)} />
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select {...p} className={cx(control, "pr-8", className)} />
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea rows={3} {...p} className={cx(control, "py-2", className)} />
export const Check = ({ label, hint, ...p }: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }) => (
  <label className="flex min-h-10 cursor-pointer items-start gap-3 py-2"><input type="checkbox" {...p} className="mt-0.5 size-5 shrink-0 accent-action" /><span className="min-w-0"><span className="block">{label}</span>{hint && <span className="block text-xs text-mute">{hint}</span>}</span></label>
)
/** Pilihan tunggal yang berdampingan. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-raised p-0.5">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("min-h-8 rounded-md px-3 text-[13px] whitespace-nowrap transition", v === value ? "bg-panel font-medium text-ink shadow-sm" : "text-mute hover:text-ink")}>{l}</button>)}</div>
}

const tones = { neutral: "border-line text-mute", up: "border-up-mark/50 text-up", down: "border-down-mark/50 text-down", warn: "border-warn-mark/50 text-warn", info: "border-link/50 text-link" }
export type Tone = keyof typeof tones
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cx("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone])}>{children}</span>
export function Notice({ tone = "info", title, children, actions }: { tone?: Tone; title?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  const Icon = tone === "info" || tone === "neutral" ? Info : tone === "up" ? CheckCircle2 : AlertTriangle
  return <div role={tone === "down" ? "alert" : "status"} className={cx("flex flex-wrap items-start gap-3 rounded-card border bg-panel p-3 text-sm", tones[tone].split(" ")[0])}><Icon className={cx("mt-0.5 size-5 shrink-0", tones[tone].split(" ")[1])} aria-hidden /><div className="min-w-0 flex-1 basis-60">{title && <p className="font-medium">{title}</p>}{children && <div className="text-mute">{children}</div>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>
}

/** Nominal dengan tanda, ikon, dan warna. Warna tidak pernah menjadi satu-satunya penanda. */
export function Money({ value, currency, signed, className, icon }: { value: string; currency: string; signed?: boolean; className?: string; icon?: boolean }) {
  const { lang } = useT()
  const s = signOf(value)
  const Icon = s > 0 ? ArrowUp : s < 0 ? ArrowDown : null
  return <span className={cx("tabular-nums whitespace-nowrap", signed && (s > 0 ? "text-up" : s < 0 ? "text-down" : "text-ink"), className)}>{icon && signed && Icon && <Icon className="mr-0.5 inline size-[0.9em] align-[-0.08em]" aria-hidden />}{money(value, currency, lang, signed)}</span>
}
export const Num = ({ v, max }: { v: string | number; max?: number }) => { const { lang } = useT(); return <span className="tabular-nums">{num(v, lang, 0, max)}</span> }
export const Stat = ({ label, children, sub }: { label: ReactNode; children: ReactNode; sub?: ReactNode }) => (
  <div className="min-w-0 rounded-card border border-line bg-panel p-4"><p className="text-[13px] text-mute">{label}</p><p className="mt-1 text-lg font-semibold break-words sm:text-xl">{children}</p>{sub && <p className="mt-1 text-xs text-mute">{sub}</p>}</div>
)

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx("animate-pulse rounded-card bg-raised", className)} />
export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => <div className="px-4 py-10 text-center"><p className="font-medium">{title}</p>{children && <p className="mx-auto mt-1 max-w-[52ch] text-sm text-mute">{children}</p>}{action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}</div>
export function Failed({ error, retry }: { error: Error; retry?: () => void }) {
  const { t } = useT()
  return <Notice tone="down" title={t("Data gagal dimuat", "Could not load data")} actions={retry && <Button small onClick={retry}>{t("Coba lagi", "Try again")}</Button>}>{error.message}</Notice>
}
export function Load<T>({ q, children, skeleton }: { q: UseQueryResult<T, Error>; children: (d: T) => ReactNode; skeleton?: ReactNode }) {
  const { t } = useT()
  if (q.data !== undefined) return <div className={cx("contents", q.isPlaceholderData && "[&>*]:opacity-60")}>{children(q.data)}</div>
  if (q.error) return <Failed error={q.error} retry={() => void q.refetch()} />
  return <><span className="sr-only" role="status">{t("Memuat", "Loading")}</span>{skeleton ?? <Skeleton className="h-40" />}</>
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const { t } = useT()
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }} className={cx("m-auto max-h-[90dvh] w-[calc(100vw-2rem)] rounded-card border border-line bg-panel p-0 text-ink", wide ? "max-w-3xl" : "max-w-lg")}>
      {open && <div className="flex max-h-[90dvh] flex-col"><div className="flex items-center justify-between gap-2 border-b border-line py-2 pr-2 pl-5"><h2 id={id} className="text-base font-semibold">{title}</h2><IconButton label={t("Tutup", "Close")} onClick={onClose}><X className="size-5" aria-hidden /></IconButton></div><div className="min-h-0 overflow-y-auto p-5">{children}</div>{footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}</div>}
    </dialog>
  )
}
export function Confirm({ open, onClose, title, children, action, onConfirm, busy, danger = true, error }: { open: boolean; onClose: () => void; title: string; children: ReactNode; action: string; onConfirm: () => void; busy?: boolean; danger?: boolean; error?: Error | null }) {
  const { t } = useT()
  return <Dialog open={open} onClose={onClose} title={title} footer={<><Button onClick={onClose}>{t("Batal", "Cancel")}</Button><Button kind={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>{action}</Button></>}><div className="space-y-3 text-sm">{children}{error && <p role="alert" className="text-down">{error.message}</p>}</div></Dialog>
}

/** Tabel yang bergulir di dalam wadahnya sendiri. */
export const Table = ({ children, label }: { children: ReactNode; label: string }) => <div className="relative -mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5" tabIndex={0} role="region" aria-label={label}><table className="w-full border-collapse text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-2.5 [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th]:px-2 [&_th]:pb-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:whitespace-nowrap [&_th]:text-mute [&_th:first-child]:pl-0 [&_th:last-child]:pr-0">{children}</table></div>
export const Definition = ({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) => <dl className={cx("grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-4 gap-y-3", className)}>{items.map(([k, v], i) => <div key={i} className="min-w-0"><dt className="text-xs text-mute">{k}</dt><dd className="mt-0.5 font-medium break-words">{v}</dd></div>)}</dl>

type Toast = { id: number; text: string; tone: Tone }
const ToastContext = createContext<(text: string, tone?: Tone) => void>(() => {})
export const useToast = () => useContext(ToastContext)
export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([])
  const push = useCallback((text: string, tone: Tone = "up") => {
    const id = Date.now() + Math.random()
    setList((l) => [...l.slice(-2), { id, text, tone }])
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 5000)
  }, [])
  return <ToastContext value={push}>{children}<div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 lg:bottom-6">{list.map((x) => <div key={x.id} className="flex max-w-md items-center gap-2 rounded-lg border border-line bg-raised px-4 py-2.5 text-sm shadow-lg">{x.tone === "up" ? <CheckCircle2 className="size-4 text-up" aria-hidden /> : <AlertTriangle className="size-4 text-warn" aria-hidden />}{x.text}</div>)}</div></ToastContext>
}
export const Side = ({ side }: { side: string }) => { const { t } = useT(); return <>{side === "buy" ? t("Beli", "Buy") : t("Jual", "Sell")}</> }
