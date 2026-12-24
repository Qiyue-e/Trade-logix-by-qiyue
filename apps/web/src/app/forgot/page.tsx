"use client"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { AuthFrame, TextLink } from "@/components/public"
import { Button, Field, Input } from "@/components/ui"
import { api } from "@/lib/api"
import { useT } from "@/lib/session"

export default function Forgot() {
  const { t } = useT()
  const [email, setEmail] = useState("")
  const send = useMutation({ mutationFn: () => api("POST", "/auth/forgot", { email }) })
  return (
    <AuthFrame title={t("Pulihkan sandi", "Reset your password")} foot={<TextLink href="/login">{t("Kembali ke halaman masuk", "Back to sign in")}</TextLink>}>
      {send.isSuccess ? <p role="status">{t("Bila email itu terdaftar, tautan pemulihan sudah dikirim. Tautan berlaku 30 menit.", "If that email has an account, a reset link is on its way. It is valid for 30 minutes.")}</p> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate() }}>
          <Field label="Email" error={send.error?.message}>{(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
          <Button type="submit" kind="primary" className="w-full" busy={send.isPending}>{t("Kirim tautan", "Send link")}</Button>
        </form>
      )}
    </AuthFrame>
  )
}
