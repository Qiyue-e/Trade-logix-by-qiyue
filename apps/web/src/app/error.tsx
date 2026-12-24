"use client"
import { Button } from "@/components/ui"
import { useT } from "@/lib/session"
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) { const { t } = useT(); return <div className="mx-auto max-w-md p-8 text-center"><h1 className="mb-2 text-xl font-semibold">{t("Halaman ini gagal ditampilkan", "This page could not be shown")}</h1><p className="mb-4 text-mute">{t("Data Anda aman. Coba muat lagi.", "Your data is safe. Try loading it again.")}</p><Button kind="primary" onClick={reset}>{t("Coba lagi", "Try again")}</Button></div> }
