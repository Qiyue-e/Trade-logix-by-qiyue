"use client"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { AuthFrame, TextLink } from "@/components/public"
import { Button, Check, Field, Input, Notice } from "@/components/ui"
import { api } from "@/lib/api"
import { useMeta } from "@/lib/meta"
import { useT } from "@/lib/session"

export default function Register() {
  const { t } = useT()
  const { data: meta, error: metaError } = useMeta()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [agree, setAgree] = useState(false)
  const [wait, setWait] = useState(0)
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(id) }, [wait])
  const register = useMutation({ mutationFn: () => api("POST", "/auth/register", { email, password, acceptedPolicy: meta!.policyVersion }), onSuccess: () => setWait(60) })
  const resend = useMutation({ mutationFn: () => api("POST", "/auth/resend", { email }), onSuccess: () => setWait(60) })
  const short = password.length > 0 && password.length < 12
  if (register.isSuccess) return (
    <AuthFrame title={t("Periksa email Anda", "Check your email")} foot={<TextLink href="/login">{t("Kembali ke halaman masuk", "Back to sign in")}</TextLink>}>
      <p>{t("Kami mengirim tautan verifikasi ke", "We sent a verification link to")} <strong className="break-all">{email}</strong>. {t("Tautan berlaku 24 jam.", "It is valid for 24 hours.")}</p>
      <Button className="mt-5" busy={resend.isPending} disabled={wait > 0} onClick={() => resend.mutate()}>{wait > 0 ? t(`Kirim ulang dalam ${wait} detik`, `Resend in ${wait} seconds`) : t("Kirim ulang tautan", "Resend link")}</Button>
      {resend.error && <p role="alert" className="mt-3 text-sm text-down">{resend.error.message}</p>}
    </AuthFrame>
  )
  return (
    <AuthFrame title={t("Buat akun", "Create an account")} foot={<>{t("Sudah punya akun?", "Already have an account?")} <TextLink href="/login">{t("Masuk", "Sign in")}</TextLink></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!short) register.mutate() }}>
        {(register.error ?? metaError) && <Notice tone="down">{(register.error ?? metaError)!.message}</Notice>}
        <Field label="Email">{(p) => <Input {...p} type="email" autoComplete="email" maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} required />}</Field>
        <Field label={t("Kata sandi", "Password")} hint={t("Minimal 12 karakter. Jangan pakai sandi akun broker.", "At least 12 characters. Do not reuse your broker password.")} error={short ? t(`Kurang ${12 - password.length} karakter lagi`, `${12 - password.length} more characters needed`) : null}>{(p) => <Input {...p} type="password" autoComplete="new-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} required />}</Field>
        <Check checked={agree} onChange={(e) => setAgree(e.target.checked)} required label={<>{t("Saya menyetujui", "I accept the")} <TextLink href="/policy">{t("privasi dan ketentuan", "privacy policy and terms")}</TextLink>{meta && <> ({t("versi", "version")} {meta.policyVersion})</>}</>} />
        <Button type="submit" kind="primary" className="w-full" busy={register.isPending} disabled={!agree || !meta || short}>{t("Buat akun", "Create account")}</Button>
      </form>
    </AuthFrame>
  )
}
