import "@fontsource-variable/inter"
import type { Metadata, Viewport } from "next"
import { headers } from "next/headers"
import type { ReactNode } from "react"
import { Providers } from "@/lib/session"
import "./globals.css"

export const metadata: Metadata = { title: { default: "TradeLogix", template: "%s · TradeLogix" }, description: "Jurnal trading yang membaca transaksi MetaTrader 5 tanpa akses eksekusi." }
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0f19" }

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return (
    <html lang="id" data-theme="dark" suppressHydrationWarning>
      <head><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("tl.theme");if(t==="light")document.documentElement.dataset.theme=t}catch(e){}` }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  )
}
