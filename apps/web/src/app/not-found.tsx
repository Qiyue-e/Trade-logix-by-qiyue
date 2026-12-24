"use client"
import { AuthFrame, TextLink } from "@/components/public"
import { useT } from "@/lib/session"
export default function NotFound() { const { t } = useT(); return <AuthFrame title={t("Halaman tidak ditemukan", "Page not found")}><TextLink href="/dashboard">{t("Buka dashboard", "Open dashboard")}</TextLink></AuthFrame> }
