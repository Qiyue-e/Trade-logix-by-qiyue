import type { NextConfig } from "next"

const api = process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`

export default {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  // API dan WSS berbagi origin dengan web supaya cookie sesi tetap HttpOnly dan SameSite.
  rewrites: async () => [{ source: "/v1/:path*", destination: `${api}/v1/:path*` }],
} satisfies NextConfig
