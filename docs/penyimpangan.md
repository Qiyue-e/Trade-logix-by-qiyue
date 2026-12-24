# Perbedaan dari PRD

## Pilihan teknis

| PRD | Yang dibangun | Alasan dan akibatnya |
|---|---|---|
| Redis dan BullMQ | Antrean di PostgreSQL (`SKIP LOCKED`, `LISTEN/NOTIFY`) | Penulisan data dan antrean terjadi dalam satu transaksi, dan layanan yang dijalankan berkurang satu. Perlu ditinjau lagi bila beban mendekati target 500 batch per detik. |
| Supabase Auth | Identitas bawaan: scrypt, cookie sesi berotasi, TOTP, Google OAuth PKCE | Tidak bergantung pada akun pihak ketiga. Pemeliharaan keamanannya menjadi tanggung jawab tim sendiri. |
| Supabase Storage | Folder privat di server | Cukup untuk satu mesin. Beberapa mesin memerlukan volume bersama atau adaptor object storage di `packages/db/src/storage.ts`. |
| Kredensial broker tetap di terminal pengguna | Selain EA, ada login broker: nomor akun, kata sandi investor, dan server diisi di web | Lebih mudah bagi pengguna. Akibatnya server menyimpan kata sandi investor secara terenkripsi, dan harus berjalan di Windows dengan MT5. Kata sandi trading utama ditolak. |
| `packages/ui`, shadcn, React Hook Form | Komponen kecil di `apps/web/src/components` | Hanya satu aplikasi yang memakainya. |

## Belum dibangun

- Tiket dukungan. Peran `support` sudah ada dan bisa melihat antrean.
- Pengubahan feature flag dari halaman Admin. Nilainya hanya tampil dan diatur lewat variabel lingkungan.
- Pemindai malware untuk gambar. Gambar dibaca, diperiksa resolusinya, lalu ditulis ulang tanpa EXIF.
- Metrik dan pelacakan terpusat. Saat ini tersedia log JSON dan halaman antrean di Admin.
- Uji E2E otomatis dan uji beban.

## Perilaku yang perlu diketahui

- **Waktu broker.** EA mengirim selisih waktu hanya untuk deal berumur di bawah 24 jam. Untuk histori lama, pemilik akun memilih aturan waktu broker. Sampai dipilih, tanggalnya ditandai belum pasti.
- **Login broker** menjalankan satu salinan MT5 tersembunyi per akun, sekitar 150 MB di disk dan beberapa ratus MB memori. Sinkronisasi berhenti bila komputer atau TradeLogix mati, lalu menyusul sendiri setelah menyala.
- **Mengganti `SESSION_SECRET`** membuat login broker yang tersimpan tidak bisa dibuka. Pemilik akun perlu mengisinya lagi.
- **Token EA** disimpan sebagai teks di folder `MQL5/Files` milik terminal. Siapa pun yang bisa membaca folder itu bisa memakai token tersebut untuk mengirim data ke akun terkait. Cabut lewat **Akun trading → Putuskan**.
- **Batas laju** dihitung di memori setiap proses API. Dengan dua replika, batas efektifnya bisa dua kali lipat.
- **Saldo akun manual** adalah jumlah hasil bersih trade karena akun manual tidak memiliki saldo broker.

## Belum diuji dengan layanan sungguhan

- Login broker sudah diuji dengan satu akun demo Exness: deposit dan satu trade buka-tutup masuk ke jurnal, jumlah deal sama dengan saldo broker, dan sambungan pulih setelah server menyala ulang. Akun real, penutupan sebagian, dan pemasangan EA secara manual belum diuji dengan broker sungguhan.
- Gambar dari TradingView memakai pola alamat snapshot yang tidak didokumentasikan resmi. Bila TradingView mengubahnya, pengambilan gambar berhenti, tetapi gambar yang sudah disalin tetap ada.
- Google OAuth, Telegram, penyedia email, penyedia AI, dan pembayaran belum diuji dengan kredensial asli.
- Target latensi, beban, RPO, dan RTO pada bab 26 PRD belum diukur.
- Kebijakan privasi, ketentuan, dan harga memerlukan pemeriksaan hukum serta bisnis sebelum rilis umum.
