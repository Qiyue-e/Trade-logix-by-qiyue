import { useQuery } from "@tanstack/react-query"
import { api } from "./api"

export type Job = { id: string; kind: string; state: "queued" | "running" | "done" | "failed"; errorCode: string | null; createdAt: string; available: boolean; accountId: string | null; format: string | null; from: string | null; to: string | null; phase: string | null }
export const busy = (j: Job) => j.state === "queued" || j.state === "running"
/** Selama ada pekerjaan berjalan, status dibaca tiap dua detik. */
export const useJobs = () => useQuery({ queryKey: ["jobs"], queryFn: () => api<{ items: Job[] }>("GET", "/jobs"), refetchInterval: (q) => (q.state.data?.items.some(busy) ? 2000 : false) })
/** Tautan bertanda tangan dibuat setelah pemeriksaan pemilik, dan berlaku lima menit. */
export async function download(id: string) {
  const r = await api<{ url?: string }>("GET", `/jobs/${id}`)
  if (!r.url) throw new Error("Berkas sudah dihapus. Buat laporan baru. / The file has expired. Create a new report.")
  const u = new URL(r.url)
  location.assign(u.pathname + u.search)
}
const text: Record<string, [string, string]> = {
  AI_DISABLED: ["Layanan AI belum aktif", "AI is not enabled"], AI_CONSENT_REVOKED: ["Persetujuan dicabut", "Consent was withdrawn"], AI_CONSENT_REQUIRED: ["Persetujuan belum diberikan", "Consent is missing"], AI_NO_USABLE_OUTPUT: ["Tidak ada temuan yang lolos pemeriksaan angka", "No finding passed the number check"], INSUFFICIENT_SAMPLE: ["Kurang dari 30 trade selesai", "Fewer than 30 closed trades"],
  DATA_ON_HOLD: ["Data akun sedang diperiksa", "Account data is under review"], CSV_UNREADABLE: ["Berkas tidak dapat dibaca", "The file cannot be read"], TOO_MANY_ROWS: ["Lebih dari 50.000 baris", "More than 50,000 rows"], SOURCE_CHANGED: ["Berkas berubah setelah pratinjau", "The file changed after preview"],
}
export const jobError = (code: string | null, t: (id: string, en: string) => string) => (code?.startsWith("COLUMN_MISSING_") ? t("Kolom wajib belum dipetakan", "A required column is not mapped") : code && text[code] ? t(...text[code]) : t("Terjadi gangguan. Coba lagi.", "Something went wrong. Try again."))
