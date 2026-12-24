"use client"
import Link from "next/link"
import type { ReactNode } from "react"
import { usePrefs, useT } from "@/lib/session"
import { Segmented } from "./ui"

export function LangSwitch() {
  const { lang, setLang } = usePrefs()
  return <Segmented label="Bahasa / Language" value={lang} onChange={setLang} options={[["id", "ID"], ["en", "EN"]]} />
}
/** Bingkai halaman masuk, daftar, dan pemulihan. */
export function AuthFrame({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  const { t } = useT()
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between px-4 sm:px-6"><Link href="/" className="text-base font-bold">TradeLogix</Link><LangSwitch /></header>
      <main className="mx-auto w-full max-w-sm flex-1 px-4 pt-8 pb-16 sm:pt-16">
        <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
        {children}
        {foot && <div className="mt-6 text-sm text-mute">{foot}</div>}
      </main>
      <footer className="px-4 py-4 text-center text-xs text-mute"><Link href="/policy" className="underline underline-offset-2">{t("Privasi dan ketentuan", "Privacy and terms")}</Link></footer>
    </div>
  )
}
export const TextLink = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="font-medium text-link underline underline-offset-2">{children}</Link>
