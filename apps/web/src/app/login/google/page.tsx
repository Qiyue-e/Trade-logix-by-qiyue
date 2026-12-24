"use client"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { Suspense, useEffect } from "react"
import { AuthFrame, TextLink } from "@/components/public"
import { Notice } from "@/components/ui"
import { api, qs, safeNext } from "@/lib/api"
import { useT } from "@/lib/session"

function Google() {
  const { t } = useT()
  const sp = useSearchParams()
  const [code, state] = [sp.get("code"), sp.get("state")]
  const q = useQuery({ queryKey: ["google", state], queryFn: () => api("GET", `/auth/callback${qs({ code, state })}`), enabled: !!code && !!state, retry: false, refetchOnWindowFocus: false, staleTime: Infinity })
  useEffect(() => { if (q.data) location.assign(safeNext(sessionStorage.getItem("tl.next"))) }, [q.data])
  const failed = q.error ?? (!code || !state ? new Error(t("Google tidak mengirim izin masuk.", "Google did not grant access.")) : null)
  return <AuthFrame title={t("Masuk dengan Google", "Continue with Google")}>{failed ? <Notice tone="down" actions={<TextLink href="/login">{t("Kembali", "Back")}</TextLink>}>{failed.message}</Notice> : <p role="status" className="text-mute">{t("Memeriksa…", "Checking…")}</p>}</AuthFrame>
}
export default function Page() { return <Suspense><Google /></Suspense> }
