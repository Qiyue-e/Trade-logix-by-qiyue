import { cfg } from "@tradelogix/db"
import { ApiError } from "./http.ts"

const windows = new Map<string, { n: number; until: number }>()
setInterval(() => { const now = Date.now(); for (const [k, w] of windows) if (w.until < now) windows.delete(k) }, 60_000).unref()

/** Jendela tetap per proses. Dengan beberapa replika, batas efektif dikalikan jumlah replika. */
export function limit(key: string, max: number, seconds: number): void {
  const now = Date.now()
  let w = windows.get(key)
  if (!w || w.until <= now) windows.set(key, (w = { n: 0, until: now + seconds * 1000 }))
  if (++w.n > max * cfg.rateLimitScale) throw new ApiError(429, undefined, undefined, Math.ceil((w.until - now) / 1000))
}
