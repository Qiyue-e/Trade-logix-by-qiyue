import type { NextConfig } from "next"

const api = process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 4000}`

export default {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // Mode HP: server pengembangan hanya melayani alamat Wi-Fi yang didaftarkan skrip dev.
  allowedDevOrigins: (process.env.LAN_ORIGINS ?? "").split(",").filter(Boolean).map((x) => new URL(x).hostname),
  agentRules: false,
  experimental: { agentUpgrade: false },
  // API dan WSS berbagi origin dengan web supaya cookie sesi tetap HttpOnly dan SameSite.
  rewrites: async () => [{ source: "/v1/:path*", destination: `${api}/v1/:path*` }],
} satisfies NextConfig
