"use client"
import { useMemo, useState, type ReactNode } from "react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { dateTime, money, num, signOf } from "@/lib/format"
import { useMe, useT } from "@/lib/session"
import { Button, Card, Empty, Table } from "./ui"

const axis = { stroke: "var(--c-line)", tick: { fill: "var(--c-mute)", fontSize: 11 }, tickLine: false } as const
const compact = (v: number, lang: string) => new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-GB", { notation: Math.abs(v) >= 10_000 ? "compact" : "standard", maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 }).format(v).replace("-", "−")
const Tip = ({ value, label }: { value: string; label: string }) => <div className="rounded-lg border border-line bg-raised px-3 py-2 text-xs shadow-lg"><p className="text-sm font-semibold tabular-nums">{value}</p><p className="text-mute">{label}</p></div>

/** Setiap grafik punya tampilan tabel dengan nilai yang sama. */
export function ChartCard({ title, note, actions, head, rows, children, empty, className }: { title: string; note?: ReactNode; actions?: ReactNode; head: string[]; rows: ReactNode[][]; children: ReactNode; empty?: ReactNode; className?: string }) {
  const { t } = useT()
  const [table, setTable] = useState(false)
  return (
    <Card title={title} note={note} className={className} actions={<>{actions}{rows.length > 0 && <Button small kind="ghost" aria-pressed={table} onClick={() => setTable(!table)}>{table ? t("Lihat grafik", "Show chart") : t("Lihat tabel", "Show table")}</Button>}</>}>
      {!rows.length ? (empty ?? <Empty title={t("Belum ada data pada rentang ini", "No data in this range")} />) : table
        ? <div className="max-h-72 overflow-y-auto"><Table label={title}><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="tabular-nums">{c}</td>)}</tr>)}</tbody></Table></div>
        : <div className="h-64 w-full min-w-0" role="img" aria-label={`${title}. ${t("Nilai lengkap tersedia di tabel.", "Full values are available in the table.")}`}>{children}</div>}
    </Card>
  )
}

/** Rentang sumbu pada kelipatan 1, 2, 2,5, atau 5 supaya label mudah dibaca. */
export function ticks(values: number[], zero: boolean, n = 4): number[] {
  let [lo, hi] = values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], zero ? [0, 0] : [Infinity, -Infinity])
  if (!(hi > lo)) [lo, hi] = [lo - 1, hi + 1]
  const raw = (hi - lo) / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find((m) => m * mag >= raw)! * mag
  const start = Math.floor(lo / step)
  return Array.from({ length: Math.ceil(hi / step) - start + 1 }, (_, i) => +((start + i) * step).toPrecision(12))
}

export type Point = { at: string; value: string }
/** Deret panjang dipadatkan untuk digambar: nilai pertama, terendah, tertinggi, dan terakhir tiap ember tetap ada. */
export function thin(points: Point[], max = 600): Point[] {
  if (points.length <= max) return points
  const size = Math.ceil((points.length * 4) / max)
  const out: Point[] = []
  for (let i = 0; i < points.length; i += size) {
    const b = points.slice(i, i + size)
    const by = [...b].sort((x, y) => Number(x.value) - Number(y.value))
    out.push(...[...new Set([b[0], by[0], by[by.length - 1], b[b.length - 1]])].sort((x, y) => (x.at < y.at ? -1 : 1)))
  }
  return out
}
export function SeriesChart({ points, currency, zeroLine }: { points: Point[]; currency: string; zeroLine?: boolean }) {
  const { lang } = useT()
  const { me } = useMe()
  const data = useMemo(() => thin(points).map((p) => ({ t: Date.parse(p.at), y: Number(p.value), raw: p })), [points])
  const ys = useMemo(() => ticks(data.map((d) => d.y), !!zeroLine), [data, zeroLine])
  const day = (t: number) => new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", { timeZone: me.timezone, day: "numeric", month: "short" }).format(t)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--c-line)" strokeWidth={1} />
        <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={day} minTickGap={48} {...axis} />
        <YAxis ticks={ys} domain={[ys[0], ys[ys.length - 1]]} interval={0} tickFormatter={(v) => compact(v, lang)} width={56} {...axis} axisLine={false} />
        {zeroLine && <ReferenceLine y={0} stroke="var(--c-field)" />}
        <Tooltip cursor={{ stroke: "var(--c-field)", strokeWidth: 1 }} isAnimationActive={false} content={({ active, payload }) => active && payload?.[0] ? <Tip value={money(payload[0].payload.raw.value, currency, lang, zeroLine)} label={dateTime(payload[0].payload.raw.at, lang, me.timezone)} /> : null} />
        <Area dataKey="y" type="stepAfter" stroke="var(--c-series)" strokeWidth={2} fill="var(--c-series)" fillOpacity={0.1} dot={false} activeDot={{ r: 4, stroke: "var(--c-panel)", strokeWidth: 2 }} isAnimationActive={false} baseValue={zeroLine ? 0 : ys[0]} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export type BarRow = { key: string; label: string; value: string | number; detail?: string }
/** money: untung dan rugi dibedakan lewat arah dari garis nol, warna, dan tanda. count: satu warna. */
export function BarsChart({ rows, currency, onPick }: { rows: BarRow[]; currency?: string; onPick?: (key: string) => void }) {
  const { lang } = useT()
  const data = rows.map((r) => ({ ...r, y: Number(r.value) }))
  const ys = ticks(data.map((d) => d.y), true).filter((v) => currency || Number.isInteger(v))
  const show = (r: BarRow) => (currency ? money(String(r.value), currency, lang, true) : num(r.value, lang))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke="var(--c-line)" />
        <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={8} {...axis} />
        <YAxis tickFormatter={(v) => compact(v, lang)} width={56} ticks={ys} domain={[ys[0], ys[ys.length - 1]]} interval={0} {...axis} axisLine={false} />
        {currency && <ReferenceLine y={0} stroke="var(--c-field)" />}
        <Tooltip cursor={{ fill: "var(--c-raised)", opacity: 0.6 }} isAnimationActive={false} content={({ active, payload }) => active && payload?.[0] ? <Tip value={show(payload[0].payload)} label={[payload[0].payload.label, payload[0].payload.detail].filter(Boolean).join(" · ")} /> : null} />
        <Bar dataKey="y" maxBarSize={36} radius={[4, 4, 0, 0]} isAnimationActive={false} onClick={onPick ? (d: any) => onPick(d.payload?.key ?? d.key) : undefined} cursor={onPick ? "pointer" : undefined}>
          {data.map((r) => <Cell key={r.key} fill={!currency ? "var(--c-series)" : signOf(r.y) < 0 ? "var(--c-down-mark)" : signOf(r.y) > 0 ? "var(--c-up-mark)" : "var(--c-field)"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
