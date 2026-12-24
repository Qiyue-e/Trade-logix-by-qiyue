export type Snapshot = { id: string } | { error: "CHART_LINK" | "NOT_SNAPSHOT" }

/**
 * Kenali tautan snapshot TradingView: https://www.tradingview.com/x/ID/ atau alamat gambarnya langsung.
 * Teks di sekitar tautan, seperti yang ikut tersalin dari HP, diabaikan. Hanya ID yang keluar dari sini, jadi alamat yang dibuka server tidak pernah berasal dari teks pengguna.
 */
export function tradingViewSnapshot(text: string): Snapshot {
  const link = /https?:\/\/\S+/i.exec(text)?.[0] ?? `https://${text.trim()}`
  let u: URL
  try { u = new URL(link) } catch { return { error: "NOT_SNAPSHOT" } }
  if (!/^(?:[a-z0-9-]+\.)?tradingview\.com$/i.test(u.hostname)) return { error: "NOT_SNAPSHOT" }
  const id = /^\/x\/([A-Za-z0-9]{6,12})\/?$/.exec(u.pathname)?.[1] ?? /^\/snapshots\/[a-z0-9]\/([A-Za-z0-9]{6,12})\.png$/.exec(u.pathname)?.[1]
  return id ? { id } : { error: /^\/chart(\/|$)/.test(u.pathname) ? "CHART_LINK" : "NOT_SNAPSHOT" }
}
/** TradingView menyimpan gambar di folder huruf pertama ID, dalam huruf kecil. */
export const snapshotPath = (id: string) => `${id[0].toLowerCase()}/${id}.png`
export const snapshotPage = (id: string) => `https://www.tradingview.com/x/${id}/`
