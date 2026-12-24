"use client"
import { useMutation } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { AuthFrame, TextLink } from "@/components/public"
import { Button, LinkButton, Notice } from "@/components/ui"
import { api } from "@/lib/api"
import { useT } from "@/lib/session"

/** Token baru dipakai setelah tombol ditekan, supaya pemindai tautan email tidak menghabiskannya. */
function Verify() {
  const { t } = useT()
  const token = useSearchParams().get("token") ?? ""
  const verify = useMutation({ mutationFn: () => api("POST", "/auth/verify", { token }) })
  return (
    <AuthFrame title={t("Verifikasi email", "Verify your email")} foot={verify.isSuccess ? undefined : <TextLink href="/login">{t("Kembali ke halaman masuk", "Back to sign in")}</TextLink>}>
      {verify.isSuccess ? <><p role="status" className="mb-5">{t("Email terverifikasi. Akun Anda siap dipakai.", "Email verified. Your account is ready.")}</p><LinkButton kind="primary" href="/login?next=/start">{t("Masuk", "Sign in")}</LinkButton></> : <>
        {verify.error && <div className="mb-4"><Notice tone="down">{verify.error.message}</Notice></div>}
        <Button kind="primary" busy={verify.isPending} disabled={!token} onClick={() => verify.mutate()}>{t("Aktifkan akun", "Activate account")}</Button>
      </>}
    </AuthFrame>
  )
}
export default function Page() { return <Suspense><Verify /></Suspense> }
