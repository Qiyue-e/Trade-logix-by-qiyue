"use client"
import { useMutation } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { AuthFrame, TextLink } from "@/components/public"
import { Button, Field, Input, Notice } from "@/components/ui"
import { api } from "@/lib/api"
import { useT } from "@/lib/session"

function Reset() {
  const { t } = useT()
  const token = useSearchParams().get("token") ?? ""
  const [password, setPassword] = useState("")
  const save = useMutation({ mutationFn: () => api("POST", "/auth/reset", { token, password }), onSuccess: () => location.assign("/login?reset=1") })
  return (
    <AuthFrame title={t("Buat sandi baru", "Choose a new password")} foot={<TextLink href="/forgot">{t("Minta tautan baru", "Request a new link")}</TextLink>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        {save.error && <Notice tone="down">{save.error.message}</Notice>}
        <Field label={t("Kata sandi baru", "New password")} hint={t("Minimal 12 karakter. Semua sesi lain akan dikeluarkan.", "At least 12 characters. All other sessions will be signed out.")}>{(p) => <Input {...p} type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required />}</Field>
        <Button type="submit" kind="primary" className="w-full" busy={save.isPending} disabled={!token}>{t("Simpan sandi", "Save password")}</Button>
      </form>
    </AuthFrame>
  )
}
export default function Page() { return <Suspense><Reset /></Suspense> }
