export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly requestId?: string, readonly retryAfter?: number) { super(message) }
}
const cookie = (name: string) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(document.cookie)?.[1] ?? ""

/** crypto.randomUUID hanya ada pada HTTPS dan localhost, sedangkan mode HP memakai alamat Wi-Fi biasa. */
export const uuid = (): string => {
  if (crypto.randomUUID) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 15) | 64
  b[8] = (b[8] & 63) | 128
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0")).join("")
}

/** Dipasang oleh dialog autentikasi ulang. Mengembalikan true bila sandi sudah dibuktikan. */
export const reauth: { ask: (() => Promise<boolean>) | null } = { ask: null }

export async function api<T = any>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, key: string = uuid()): Promise<T> {
  const raw = body instanceof Blob
  let res: Response
  try {
    res = await fetch(`/v1${path}`, {
      method, credentials: "same-origin", body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      headers: { ...(body !== undefined && !raw ? { "Content-Type": "application/json" } : {}), ...(method === "GET" ? {} : { "X-CSRF-Token": cookie("tl_csrf") }), ...(method === "POST" ? { "Idempotency-Key": key } : {}) },
    })
  } catch { throw new ApiError(0, "NETWORK", "Tidak ada koneksi ke server. / No connection to the server.") }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null
  if (res.ok) return data as T
  if (data?.code === "REAUTH_REQUIRED" && reauth.ask && (await reauth.ask())) return api(method, path, body, uuid())
  throw new ApiError(res.status, data?.code ?? "UNKNOWN", data?.message ?? `HTTP ${res.status}`, data?.requestId, Number(res.headers.get("retry-after")) || undefined)
}
export const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => e[1] != null && e[1] !== "").map(([k, v]) => [k, String(v)]))
  return p.size ? `?${p}` : ""
}
/** Tujuan setelah masuk hanya boleh jalur internal. */
export const safeNext = (v: string | null) => (v && /^\/(?![/\\])/.test(v) ? v : "/dashboard")
