import { NextResponse, type NextRequest } from "next/server"

/** CSP per permintaan. Hanya skrip bernonce yang boleh berjalan. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const dev = process.env.NODE_ENV !== "production"
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:",
    "font-src 'self'", `connect-src 'self' ${dev ? "ws:" : "wss:"}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ")
  const headers = new Headers(req.headers)
  headers.set("x-nonce", nonce)
  headers.set("Content-Security-Policy", csp)
  const res = NextResponse.next({ request: { headers } })
  res.headers.set("Content-Security-Policy", csp)
  res.headers.set("X-Content-Type-Options", "nosniff")
  res.headers.set("Referrer-Policy", "same-origin")
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  if (!dev) res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
  return res
}
export const config = { matcher: ["/((?!v1/|_next/static|_next/image|ea/|icon.svg).*)"] }
