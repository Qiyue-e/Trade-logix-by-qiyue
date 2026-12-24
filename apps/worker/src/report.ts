import { FORMULA_VERSION, actualR, csvRow, safeCell, str } from "@tradelogix/domain"
import { accountMetrics, asSystem, closedTrades } from "@tradelogix/db"
import ExcelJS from "exceljs"
import { DateTime } from "luxon"
import PDFDocument from "pdfkit"

export type ReportParams = { accountId: string; from: string; to: string; format: "csv" | "xlsx" | "pdf"; timezone: string; symbol?: string; strategyId?: string; includeNotes: boolean }

/** Semua angka dibaca dalam satu transaksi repeatable read supaya total dan rincian berasal dari revisi yang sama. */
export const loadReport = (p: ReportParams) => asSystem(async (tx) => {
  const account = await tx.trading_accounts.findUniqueOrThrow({ where: { id: p.accountId } })
  const filter = { from: new Date(p.from), to: new Date(p.to), symbol: p.symbol, strategyId: p.strategyId }
  const trades = await closedTrades(tx, p.accountId, filter)
  const metrics = await accountMetrics(tx, account, filter, p.timezone)
  const conn = await tx.broker_connections.findUnique({ where: { account_id: p.accountId } })
  if (metrics.held) throw new JobError("DATA_ON_HOLD")
  const local = (d: Date) => DateTime.fromJSDate(d, { zone: p.timezone }).toFormat("yyyy-MM-dd HH:mm:ss")
  const head = ["trade_id", "data_source", "symbol", "side", "lot", "entry_price", "exit_price", "opened_at_utc", "closed_at_utc", "closed_at_local", "gross", "commission", "swap", "fee", "net", "currency", "r_multiple", "strategy", "reviewed",
    ...(p.includeNotes ? ["setup", "entry_reason", "exit_reason", "lesson", "notes"] : [])]
  const rows = trades.map((t) => {
    const j = t.inv_trade_journals_trade_id
    const r = actualR({ net: t.net, risk: t.risk_amount })
    return [t.id, t.source === "manual" ? "manual_user_entry" : "mt5", t.symbol, t.side, str(t.total_lots), str(t.entry_price), t.exit_price ? str(t.exit_price) : "", t.opened_at.toISOString(), t.closed_at!.toISOString(), local(t.closed_at!),
      str(t.gross), str(t.commission), str(t.swap), str(t.fee), str(t.net), account.currency, r ? r.toDecimalPlaces(4).toFixed() : "", j?.rel_strategy_id ? `${j.rel_strategy_id.name} v${j.rel_strategy_id.version}` : "", j?.reviewed_at ? "yes" : "no",
      ...(p.includeNotes ? [j?.setup, j?.entry_reason, j?.exit_reason, j?.lesson, j?.notes].map((x) => x ?? "") : [])]
  })
  const m = (x: { value: string | null; reason?: string }) => x.value ?? `n/a (${x.reason})`
  const s = metrics.stats!
  const summary: [string, string][] = [
    ["Akun / Account", account.alias], ["Mata uang / Currency", account.currency], ["Periode / Period", `${local(filter.from)} – ${local(filter.to)} (${p.timezone})`],
    ["Filter", [p.symbol, p.strategyId && "strategy"].filter(Boolean).join(", ") || "-"],
    ["Trade selesai / Closed trades", String(s.count)], ["Hasil trade tertutup / Closed net", s.net], ["P/L buku / Booked P/L", metrics.booked],
    ["Win rate %", m(s.winRate)], ["Impas / Breakeven", String(s.breakeven)], ["Profit factor", m(s.profitFactor)], ["Expectancy", m(s.expectancy)], ["Recovery factor", m(metrics.recoveryFactor)],
    ["Versi rumus / Formula version", FORMULA_VERSION], ["Revisi sumber / Source revision", String(account.stream_seq)],
    ["Histori cocok sampai / Matched through", conn?.matched_through?.toISOString() ?? "-"], ["Trade perlu diperiksa / In review", String(metrics.reviewCount)],
    ["Dibuat / Generated", new Date().toISOString()],
  ]
  return { account, head, rows, summary, metrics }
}, "RepeatableRead")

export class JobError extends Error { constructor(readonly code: string) { super(code) } }

export async function renderReport(p: ReportParams): Promise<Buffer> {
  const r = await loadReport(p)
  if (p.format === "csv") return Buffer.from("\uFEFF" + csvRow(r.head) + r.rows.map(csvRow).join(""), "utf8")
  return p.format === "xlsx" ? xlsx(r) : pdf(r)
}
type Loaded = Awaited<ReturnType<typeof loadReport>>

async function xlsx(r: Loaded) {
  const wb = new ExcelJS.Workbook()
  const a = wb.addWorksheet("Ringkasan")
  a.columns = [{ width: 42 }, { width: 60 }]
  a.addRows(r.summary.map((x) => x.map(safeCell)))
  a.getColumn(1).font = { bold: true }
  const b = wb.addWorksheet("Detail", { views: [{ state: "frozen", ySplit: 1 }] })
  b.columns = r.head.map((h) => ({ header: h, width: Math.max(12, h.length + 2) }))
  // Nominal tetap teks agar presisi sumber tidak berubah oleh floating point spreadsheet.
  b.addRows(r.rows.map((x) => x.map(safeCell)))
  b.getRow(1).font = { bold: true }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function pdf(r: Loaded): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: "TradeLogix" } })
    const chunks: Buffer[] = []
    doc.on("data", (c) => chunks.push(c)).on("end", () => resolve(Buffer.concat(chunks))).on("error", reject)
    doc.font("Helvetica-Bold").fontSize(18).fillColor("#111827").text("TradeLogix")
    doc.font("Helvetica").fontSize(9).fillColor("#4B5563").text("Laporan pribadi, bukan sertifikasi kinerja. / Personal report, not a performance certification.").moveDown()
    for (const [k, v] of r.summary) {
      const y = doc.y
      doc.font("Helvetica").fillColor("#4B5563").text(k, 40, y, { width: 200 })
      doc.font("Helvetica-Bold").fillColor("#111827").text(v.replaceAll("–", "-"), 250, y, { width: 300 })
    }
    const pts = r.metrics.series.booked.map((x) => Number(x.value))
    if (pts.length > 1) {
      doc.moveDown().font("Helvetica-Bold").fontSize(11).text(`P/L buku kumulatif / Cumulative booked P/L (${r.account.currency})`, 40)
      const [x0, y0, w, h] = [40, doc.y + 8, 515, 150]
      const [lo, hi] = [Math.min(0, ...pts), Math.max(0, ...pts)]
      const y = (v: number) => y0 + h - ((v - lo) / (hi - lo || 1)) * h
      doc.rect(x0, y0, w, h).lineWidth(0.5).stroke("#D1D5DB")
      doc.moveTo(x0, y(0)).lineTo(x0 + w, y(0)).stroke("#9CA3AF")
      pts.forEach((v, i) => { const x = x0 + (i / (pts.length - 1)) * w; i ? doc.lineTo(x, y(v)) : doc.moveTo(x, y(v)) })
      doc.lineWidth(1.2).stroke("#2563EB")
      doc.font("Helvetica").fontSize(8).fillColor("#4B5563").text(hi.toFixed(2), x0 + 4, y0 + 4).text(lo.toFixed(2), x0 + 4, y0 + h - 12)
      doc.y = y0 + h + 14
    }
    const cols: [string, number, number][] = [["symbol", 2, 70], ["side", 3, 40], ["lot", 4, 50], ["closed", 9, 120], ["gross", 10, 75], ["net", 14, 75]]
    const line = (cells: string[], bold = false) => {
      if (doc.y > 780) doc.addPage()
      const y = doc.y
      let x = 40
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8).fillColor("#111827")
      cells.forEach((c, i) => { doc.text(c, x, y, { width: cols[i][2], lineBreak: false }); x += cols[i][2] })
      doc.y = y + 13
    }
    doc.moveDown()
    line(cols.map((c) => c[0]), true)
    for (const row of r.rows) line(cols.map((c) => String(row[c[1]])))
    doc.end()
  })
}
