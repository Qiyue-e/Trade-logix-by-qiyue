/** Teks yang dapat dibaca spreadsheet sebagai formula diberi apostrof. Angka negatif biasa dibiarkan. */
export function safeCell(v: unknown): string {
  const s = v == null ? "" : String(v)
  if (/^-?\d+(\.\d+)?$/.test(s)) return s
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}
export const csvCell = (v: unknown): string => { const s = safeCell(v); return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }
export const csvRow = (cells: unknown[]): string => cells.map(csvCell).join(",") + "\r\n"
