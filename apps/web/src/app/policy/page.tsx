"use client"
import Link from "next/link"
import { LangSwitch } from "@/components/public"
import { useMeta } from "@/lib/meta"
import { useT } from "@/lib/session"

export default function Policy() {
  const { t } = useT()
  const { data } = useMeta()
  const items: [string, string][] = [
    [t("Data yang dibaca", "What we read"), t("Konektor membaca histori deal, order, posisi, dan nilai akun dari terminal MetaTrader 5 Anda. Sandi broker tidak pernah diminta, dan nomor akun disimpan dalam bentuk tersamarkan serta hash.", "The connector reads deals, orders, positions, and account values from your MetaTrader 5 terminal. We never ask for your broker password, and the account number is stored only masked and hashed.")],
    [t("Tanpa akses eksekusi", "No execution access"), t("TradeLogix tidak dapat membuka, mengubah, atau menutup posisi. Satu-satunya perintah yang diterima konektor adalah membaca ulang histori.", "TradeLogix cannot open, change, or close positions. The only command the connector accepts is to read history again.")],
    [t("Catatan dan gambar", "Notes and images"), t("Jurnal, refleksi, dan gambar hanya dapat dibuka oleh Anda. Metadata lokasi pada gambar dibuang saat diunggah.", "Only you can open your journal, reflections, and images. Location metadata is removed from images on upload.")],
    [t("Analisis AI", "AI analysis"), t("Analisis AI mati sampai Anda menyetujuinya. Yang dikirim adalah angka agregat tanpa identitas akun, catatan, atau gambar. Persetujuan bisa dicabut kapan saja.", "AI analysis is off until you agree to it. Only aggregate figures are sent, without account identity, notes, or images. You can withdraw consent at any time.")],
    [t("Ekspor dan penghapusan", "Export and deletion"), t("Anda dapat mengekspor semua data dan menghapus akun dari halaman Pengaturan. Penghapusan mencabut akses konektor lebih dulu, lalu menghapus data.", "You can export all data and delete your account from Settings. Deletion revokes the connector first, then removes your data.")],
    [t("Bukan nasihat keuangan", "Not financial advice"), t("Statistik menjelaskan transaksi yang sudah terjadi. TradeLogix tidak memberi sinyal, anjuran beli atau jual, maupun janji hasil.", "Statistics describe trades that already happened. TradeLogix gives no signals, buy or sell recommendations, or promised results.")],
  ]
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <header className="mb-10 flex items-center justify-between"><Link href="/" className="text-base font-bold">TradeLogix</Link><LangSwitch /></header>
      <main><h1 className="text-2xl font-semibold">{t("Privasi dan ketentuan", "Privacy and terms")}</h1><p className="mt-1 text-sm text-mute">{data && `${t("Versi", "Version")} ${data.policyVersion}`}</p>
        <div className="mt-8 space-y-6">{items.map(([h, p]) => <section key={h}><h2 className="font-semibold">{h}</h2><p className="mt-1 max-w-[65ch] text-mute">{p}</p></section>)}</div></main>
    </div>
  )
}
