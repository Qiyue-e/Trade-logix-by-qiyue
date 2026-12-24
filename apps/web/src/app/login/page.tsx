"use client"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useState } from "react"
import { AuthFrame, TextLink } from "@/components/public"
import { Button, Field, Input, Notice } from "@/components/ui"
import { ApiError, api, safeNext } from "@/lib/api"
import { useMeta } from "@/lib/meta"
import { useT } from "@/lib/session"

function Login() {
  const { t } = useT()
  const sp = useSearchParams()
  const next = safeNext(sp.get("next"))
  const [mfa, setMfa] = useState(sp.get("mfa") === "1")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const { data: meta } = useMeta()
  const factors = useQuery({ queryKey: ["login-mfa"], queryFn: () => api<{ items: { id: string }[] }>("GET", "/auth/mfa"), enabled: mfa, retry: false })
  useEffect(() => { if (factors.error) setMfa(false) }, [factors.error])
  const go = () => location.assign(next)
  const login = useMutation({ mutationFn: () => api<{ mfaRequired: boolean }>("POST", "/auth/login", { email, password }), onSuccess: (r) => (r.mfaRequired ? setMfa(true) : go()) })
  const verify = useMutation({ mutationFn: () => api("POST", "/auth/mfa/verify", { factorId: factors.data!.items[0].id, code: code.replace(/\D/g, "") }), onSuccess: go })
  const google = useMutation({ mutationFn: () => api<{ url: string }>("GET", "/auth/google"), onSuccess: (r) => { sessionStorage.setItem("tl.next", next); location.assign(r.url) } })
  const resend = useMutation({ mutationFn: () => api("POST", "/auth/resend", { email }) })

  if (mfa) return (
    <AuthFrame title={t("Verifikasi dua langkah", "Two-step verification")} foot={<button type="button" className="font-medium text-link underline underline-offset-2" onClick={() => { void api("POST", "/auth/logout").catch(() => {}); setMfa(false) }}>{t("Masuk dengan akun lain", "Use a different account")}</button>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); verify.mutate() }}>
        <Field label={t("Kode 6 digit dari aplikasi autentikator", "6-digit code from your authenticator app")} error={verify.error?.message}>{(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} autoFocus required />}</Field>
        <Button type="submit" kind="primary" className="w-full" busy={verify.isPending} disabled={!factors.data}>{t("Verifikasi", "Verify")}</Button>
      </form>
    </AuthFrame>
  )
  const unverified = login.error instanceof ApiError && login.error.code === "EMAIL_NOT_VERIFIED"
  return (
    <AuthFrame title={t("Masuk", "Sign in")} foot={<>{t("Belum punya akun?", "No account yet?")} <TextLink href="/register">{t("Daftar", "Create one")}</TextLink></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); login.mutate() }}>
        {sp.get("reset") && <Notice tone="up">{t("Sandi sudah diganti. Masuk dengan sandi baru.", "Password changed. Sign in with the new one.")}</Notice>}
        {login.error && <Notice tone="down" actions={unverified && <Button small busy={resend.isPending} disabled={resend.isSuccess} onClick={() => resend.mutate()}>{resend.isSuccess ? t("Sudah dikirim", "Sent") : t("Kirim ulang tautan", "Resend link")}</Button>}>{login.error.message}</Notice>}
        <Field label="Email">{(p) => <Input {...p} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
        <Field label={t("Kata sandi", "Password")}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}</Field>
        <div className="text-right text-sm"><TextLink href="/forgot">{t("Lupa sandi?", "Forgot password?")}</TextLink></div>
        <Button type="submit" kind="primary" className="w-full" busy={login.isPending}>{t("Masuk", "Sign in")}</Button>
        {meta?.google && <Button className="w-full" busy={google.isPending} onClick={() => google.mutate()}>{t("Masuk dengan Google", "Continue with Google")}</Button>}
        {google.error && <p role="alert" className="text-sm text-down">{google.error.message}</p>}
      </form>
    </AuthFrame>
  )
}
export default function Page() { return <Suspense><Login /></Suspense> }
