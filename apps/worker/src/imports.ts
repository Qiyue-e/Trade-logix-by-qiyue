import { D, fitsNumeric, str } from "@tradelogix/domain"
import { asSystem, emit, sha256, storage } from "@tradelogix/db"
import { parse } from "csv-parse/sync"
import { DateTime } from "luxon"
import { JobError } from "./report.ts"

export const MAX_ROWS = 50_000
export const FIELDS = ["symbol", "side", "lot", "entryPrice", "exitPrice", "openedAt", "closedAt", "gross", "commission", "swap", "fee"] as const
type Mapping = Partial<Record<(typeof FIELDS)[number], string>> & { decimal?: "." | ","; delimiter?: string; dateFormat?: string }
type Valid = { line: number; hash: string; data: Record<string, any> }
export type Preview = { total: number; valid: number; errors: { line: number; message: string }[]; duplicates: { line: number; of: string }[]; sample: Record<string, any>[] }

/** Pemisah dibaca dari baris judul, sebab koma dan titik koma dapat muncul sebagai desimal di baris data. */
function detectDelimiter(csv: Buffer): string {
  const head = csv.subarray(0, 4096).toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0]
  return [";", "\t", ","].map((d) => ({ d, n: head.split(d).length })).sort((a, b) => b.n - a.n)[0].d
}

export function parseImport(csv: Buffer, mapping: Mapping, zone: string): { rows: Valid[]; preview: Preview } {
  let records: string[][]
  try {
    records = parse(csv, { bom: true, delimiter: mapping.delimiter || detectDelimiter(csv), relax_column_count: true, skip_empty_lines: true, trim: true, to: MAX_ROWS + 2 })
  } catch { throw new JobError("CSV_UNREADABLE") }
  if (records.length > MAX_ROWS + 1) throw new JobError("TOO_MANY_ROWS")
  const [head = [], ...body] = records
  const index = Object.fromEntries(FIELDS.map((f) => [f, mapping[f] ? head.indexOf(mapping[f]!) : -1]))
  for (const f of ["symbol", "side", "lot", "entryPrice", "openedAt", "gross"] as const) if (index[f] < 0) throw new JobError(`COLUMN_MISSING_${f.toUpperCase()}`)

  const preview: Preview = { total: body.length, valid: 0, errors: [], duplicates: [], sample: [] }
  const seen = new Map<string, number>()
  const rows: Valid[] = []
  body.forEach((cells, i) => {
    const line = i + 2
    const cell = (f: (typeof FIELDS)[number]) => (index[f] < 0 ? "" : (cells[index[f]] ?? "").trim())
    const fail = (m: string): never => { throw new Error(m) }
    const num = (f: (typeof FIELDS)[number], required = false): string | null => {
      let v = cell(f).replaceAll(/[\s\u00a0]/g, "")
      if (!v) return required ? fail(`${f}: kosong`) : null
      v = mapping.decimal === "," ? v.replaceAll(".", "").replace(",", ".") : v.replaceAll(",", "")
      return fitsNumeric(v) ? v : fail(`${f}: angka tidak valid`)
    }
    const date = (f: "openedAt" | "closedAt"): Date | null => {
      const v = cell(f)
      if (!v) return null
      const d = mapping.dateFormat ? DateTime.fromFormat(v, mapping.dateFormat, { zone }) : DateTime.fromISO(v.replace(" ", "T").replaceAll("/", "-"), { zone })
      return d.isValid ? d.toJSDate() : fail(`${f}: tanggal tidak valid`)
    }
    try {
      const side = cell("side").toLowerCase()
      const parsedSide = ["buy", "beli", "long"].includes(side) ? "buy" : ["sell", "jual", "short"].includes(side) ? "sell" : fail("side: gunakan buy atau sell")
      if (!cell("symbol")) fail("symbol: kosong")
      const lot = num("lot", true)!
      if (D(lot).lte(0)) fail("lot: harus lebih dari 0")
      const [openedAt, closedAt, exitPrice] = [date("openedAt") ?? fail("openedAt: kosong"), date("closedAt"), num("exitPrice")]
      if (!closedAt !== !exitPrice) fail("closedAt dan exitPrice harus berpasangan")
      if (closedAt && closedAt < openedAt) fail("closedAt: sebelum openedAt")
      const [gross, commission, swap, fee] = [num("gross", true)!, num("commission") ?? "0", num("swap") ?? "0", num("fee") ?? "0"]
      const data = { symbol: cell("symbol").slice(0, 64), side: parsedSide, lot, entryPrice: num("entryPrice", true)!, exitPrice, openedAt: openedAt.toISOString(), closedAt: closedAt?.toISOString() ?? null, gross, commission, swap, fee, net: str(D(gross).plus(commission).plus(swap).plus(fee)) }
      const hash = sha256(JSON.stringify(data)).slice(0, 32)
      if (seen.has(hash)) { preview.duplicates.push({ line, of: `baris ${seen.get(hash)}` }); return }
      seen.set(hash, line)
      rows.push({ line, hash, data })
    } catch (e) { preview.errors.push({ line, message: (e as Error).message }) }
  })
  return { rows, preview }
}

export type ImportParams = { accountId: string; uploadKey: string; mapping: Mapping; timezone: string; fileHash?: string; phase?: "commit" }

async function load(p: ImportParams) {
  const file = await storage.get(p.uploadKey)
  const { rows, preview } = parseImport(file, p.mapping, p.timezone)
  const existing = await asSystem((tx) => tx.trades.findMany({ where: { account_id: p.accountId, episode_key: { in: rows.map((r) => `csv:${r.hash}`) } }, select: { episode_key: true } }))
  const taken = new Set(existing.map((e) => e.episode_key))
  const fresh = rows.filter((r) => !taken.has(`csv:${r.hash}`) || !preview.duplicates.push({ line: r.line, of: "data tersimpan" }))
  preview.valid = fresh.length
  preview.sample = fresh.slice(0, 20).map((r) => ({ line: r.line, ...r.data }))
  return { fresh, preview, fileHash: sha256(file) }
}

/** Pratinjau tidak pernah menulis trade. */
export async function previewImport(jobId: string, p: ImportParams) {
  const { preview, fileHash } = await load(p)
  const key = `jobs/${jobId}.json`
  await storage.put(key, JSON.stringify(preview))
  return { key, params: { ...p, fileHash } }
}

export async function commitImport(p: ImportParams) {
  const { fresh, fileHash } = await load(p)
  if (fileHash !== p.fileHash) throw new JobError("SOURCE_CHANGED")
  await asSystem(async (tx) => {
    for (let i = 0; i < fresh.length; i += 1000) {
      await tx.trades.createMany({ skipDuplicates: true, data: fresh.slice(i, i + 1000).map(({ hash, data: d }) => ({
        account_id: p.accountId, source: "manual", episode_key: `csv:${hash}`, symbol: d.symbol, side: d.side, total_lots: d.lot, open_lots: d.closedAt ? 0 : d.lot, entry_price: d.entryPrice, exit_price: d.exitPrice,
        opened_at: d.openedAt, closed_at: d.closedAt, duration_ms: d.closedAt ? BigInt(Date.parse(d.closedAt) - Date.parse(d.openedAt)) : null,
        gross: d.gross, commission: d.commission, swap: d.swap, fee: d.fee, net: d.net, state: d.closedAt ? "closed" : "open", revision: 1,
      })) })
    }
    await emit(tx, p.accountId, "sync.completed", { matchedThrough: new Date().toISOString(), coverage: "full" })
  })
}
