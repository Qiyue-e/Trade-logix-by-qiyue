"use client"
import Link from "next/link"
import { LangSwitch } from "@/components/public"
import { Badge, LinkButton, Money, Table } from "@/components/ui"
import { bytes, num } from "@/lib/format"
import { useMeta, type PlanId } from "@/lib/meta"
import { useT } from "@/lib/session"

export default function Home() {
  const { t, lang } = useT()
  const { data: meta } = useMeta()
  const rows: [string, string, string][] = [[t("Beli", "Buy"), "1,00", "-2"], [t("Jual", "Sell"), "0,40", "39"], [t("Jual", "Sell"), "0,60", "57"]]
  const steps: [string, string][] = [
    [t("Pasang EA di terminal Anda", "Install the EA in your terminal"), t("Expert Advisor berjalan di MetaTrader 5 desktop. Izinkan satu alamat HTTPS, lalu masukkan kode yang berlaku lima menit.", "The Expert Advisor runs in MetaTrader 5 on desktop. Allow one HTTPS address, then enter a code that lasts five minutes.")],
    [t("Setujui akun di web", "Approve the account on the web"), t("Anda melihat server dan nomor akun yang disamarkan sebelum data apa pun dikirim.", "You see the server and masked account number before any data is sent.")],
    [t("Tulis alasan, bukan angka", "Write reasons, not numbers"), t("Deal, biaya, dan swap masuk sendiri. Anda cukup menambahkan alasan, emosi, gambar, dan pelajaran.", "Deals, costs, and swap arrive on their own. You add the reasons, emotions, images, and lessons.")],
  ]
  const faq: [string, string][] = [
    [t("Apakah TradeLogix bisa membuka posisi?", "Can TradeLogix open positions?"), t("Tidak. Konektor hanya membaca, dan kode sumbernya dapat Anda periksa sebelum dipasang. Untuk pengamanan tambahan, masuklah ke terminal dengan sandi investor.", "No. The connector only reads, and you can inspect its source before installing. For extra safety, sign in to the terminal with the investor password.")],
    [t("Apakah komputer harus terus menyala?", "Does my computer have to stay on?"), t("Data baru masuk selama terminal menyala. Setelah terminal dibuka lagi, histori yang terlewat dibaca ulang. Untuk pembaruan sepanjang hari, jalankan terminal di VPS Anda.", "New data arrives while the terminal is running. When you reopen it, missed history is read again. For all-day updates, run the terminal on your own VPS.")],
    [t("Bagaimana kalau tidak memakai MT5?", "What if I do not use MT5?"), t("Buat akun manual, catat transaksi sendiri, atau impor dari CSV.", "Create a manual account, enter trades yourself, or import a CSV.")],
    [t("Bisakah dipakai di ponsel?", "Does it work on a phone?"), t("Jurnal, kalender, dan statistik bisa dibuka di ponsel. Pemasangan konektor membutuhkan MetaTrader 5 desktop.", "The journal, calendar, and statistics work on a phone. Installing the connector needs MetaTrader 5 on desktop.")],
  ]
  const names: Record<PlanId, string> = { free: "Free", pro: "Pro", premium: "Premium" }
  return (
    <div>
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6"><span className="text-lg font-bold">TradeLogix</span><div className="flex items-center gap-2 sm:gap-3"><LangSwitch /><LinkButton kind="ghost" href="/login">{t("Masuk", "Sign in")}</LinkButton></div></header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-10 pb-20 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div>
            <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">{t("Transaksi MT5 tercatat sendiri. Anda menulis alasannya.", "Your MT5 trades log themselves. You write the reasons.")}</h1>
            <p className="mt-5 max-w-[52ch] text-base text-mute">{t("Jurnal trading yang membaca deal, biaya, dan swap langsung dari terminal Anda, lalu menunjukkan keputusan mana yang berulang.", "A trading journal that reads deals, costs, and swap straight from your terminal, then shows which decisions keep repeating.")}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3"><LinkButton kind="primary" href="/register">{t("Mulai gratis", "Start free")}</LinkButton><span className="text-sm text-mute">{t("Perlu MetaTrader 5 desktop untuk sambungan otomatis.", "Automatic sync needs MetaTrader 5 on desktop.")}</span></div>
          </div>
          <figure className="rounded-card border border-line bg-panel p-5">
            <figcaption className="mb-4 flex items-center justify-between gap-2"><span className="font-semibold">EURUSD</span><Badge>{t("Data ilustrasi", "Illustrative data")}</Badge></figcaption>
            <Table label={t("Contoh eksekusi", "Example executions")}><thead><tr><th scope="col">{t("Eksekusi", "Execution")}</th><th scope="col">Lot</th><th scope="col" className="!text-right">{t("Hasil bersih", "Net result")}</th></tr></thead><tbody>
              {rows.map(([s, l, v], i) => <tr key={i}><td>{s}</td><td className="tabular-nums">{lang === "id" ? l : l.replace(",", ".")}</td><td className="text-right"><Money value={v} currency="USD" signed /></td></tr>)}
              <tr className="font-semibold"><td colSpan={2}>{t("Satu trade selesai", "One closed trade")}</td><td className="text-right"><Money value="94" currency="USD" signed /></td></tr></tbody></Table>
            <blockquote className="mt-4 border-t border-line pt-4 text-sm"><p className="text-mute">{t("Pelajaran", "Lesson")}</p><p className="mt-1">{t("Keluar bertahap sesuai rencana. Entri berikutnya tunggu candle tutup.", "Scaled out as planned. Next time, wait for the candle to close before entering.")}</p></blockquote>
          </figure>
        </section>
        <section className="border-y border-line bg-panel"><div className="mx-auto max-w-6xl px-4 py-16 sm:px-6"><h2 className="text-2xl font-semibold">{t("Cara kerjanya", "How it works")}</h2><ol className="mt-8 grid gap-8 md:grid-cols-3">{steps.map(([h, p], i) => <li key={h}><p className="text-sm text-mute tabular-nums">{i + 1}</p><h3 className="mt-1 font-semibold">{h}</h3><p className="mt-2 text-mute">{p}</p></li>)}</ol></div></section>
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6"><h2 className="text-2xl font-semibold">{t("Data Anda tetap milik Anda", "Your data stays yours")}</h2>
          <div className="mt-6 grid gap-x-10 gap-y-4 text-mute md:grid-cols-2"><p>{t("Kami tidak pernah meminta sandi broker. Token konektor hanya bisa mengirim data untuk satu akun, dan Anda dapat memutusnya kapan saja tanpa kehilangan histori.", "We never ask for your broker password. The connector token can only send data for one account, and you can cut it off at any time without losing history.")}</p><p>{t("Analisis AI mati secara bawaan. Semua data bisa diekspor atau dihapus dari halaman Pengaturan.", "AI analysis is off by default. You can export or delete all data from Settings.")} <Link href="/policy" className="font-medium text-link underline underline-offset-2">{t("Baca kebijakan", "Read the policy")}</Link></p></div>
        </section>
        <section className="border-y border-line bg-panel"><div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold">{t("Paket", "Plans")}</h2>
          {meta && <><div className="mt-6"><Table label={t("Perbandingan paket", "Plan comparison")}><thead><tr><th scope="col"><span className="sr-only">{t("Fitur", "Feature")}</span></th>{(Object.keys(names) as PlanId[]).map((p) => <th key={p} scope="col"><span className="text-base font-semibold text-ink">{names[p]}</span></th>)}</tr></thead><tbody>
            {([[t("Harga per bulan", "Price per month"), (p) => (meta.catalog[p].priceIdr ? `${num(meta.catalog[p].priceIdr, lang)} IDR` : t("Gratis", "Free"))], [t("Akun MT5 aktif", "Active MT5 accounts"), (p) => meta.catalog[p].mt5Accounts], [t("Ruang gambar", "Image storage"), (p) => bytes(meta.catalog[p].imageBytes, lang)], [t("Format laporan", "Report formats"), (p) => meta.catalog[p].formats.join(", ").toUpperCase()], [t("Laporan AI per bulan", "AI reports per month"), (p) => meta.catalog[p].aiPerMonth || "0"]] as [string, (p: PlanId) => string | number][]).map(([l, f]) => <tr key={l}><th scope="row" className="!pt-2.5 border-t border-line !text-sm !whitespace-normal">{l}</th>{(Object.keys(names) as PlanId[]).map((p) => <td key={p} className="tabular-nums">{f(p)}</td>)}</tr>)}
          </tbody></Table></div>{!meta.billing && <p className="mt-4 text-sm text-mute">{t("Paket berbayar belum dibuka. Selama beta, satu akun MT5 aktif tersedia gratis.", "Paid plans are not open yet. During the beta, one active MT5 account is free.")}</p>}</>}
        </div></section>
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><h2 className="text-2xl font-semibold">{t("Pertanyaan umum", "Questions")}</h2><div className="mt-6 divide-y divide-line border-y border-line">{faq.map(([q, a]) => <details key={q} className="py-1"><summary className="py-3 font-medium">{q}</summary><p className="pb-4 text-mute">{a}</p></details>)}</div><LinkButton kind="primary" href="/register" className="mt-8">{t("Mulai gratis", "Start free")}</LinkButton></section>
      </main>
      <footer className="border-t border-line px-4 py-8 text-center text-xs text-mute">{t("TradeLogix mencatat dan menjelaskan transaksi yang sudah terjadi. Bukan nasihat keuangan.", "TradeLogix records and explains past trades. It is not financial advice.")}</footer>
    </div>
  )
}
