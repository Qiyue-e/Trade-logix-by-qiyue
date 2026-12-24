"use client"
import { Check as CheckIcon, Copy } from "lucide-react"
import { useState } from "react"
import { useT } from "@/lib/session"
import { Button } from "./ui"

/** Papan klip modern juga hanya ada pada HTTPS dan localhost. */
async function copy(text: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text)
  const el = Object.assign(document.createElement("textarea"), { value: text, readOnly: true })
  el.style.cssText = "position:fixed;top:0;opacity:0"
  document.body.append(el)
  el.select()
  const ok = document.execCommand("copy")
  el.remove()
  if (!ok) throw new Error("copy")
}

export function Copyable({ text, label }: { text: string; label: string }) {
  const { t } = useT()
  const [done, setDone] = useState(false)
  return <span className="flex items-center gap-2 rounded-lg border border-line bg-bg py-1 pr-1 pl-3"><code className="min-w-0 flex-1 text-sm break-all">{text}</code><Button small kind="ghost" aria-label={`${t("Salin", "Copy")} ${label}`} onClick={() => { void copy(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000) }, () => {}) }}>{done ? <CheckIcon className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{done ? t("Tersalin", "Copied") : t("Salin", "Copy")}</Button></span>
}
