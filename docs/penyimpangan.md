# Perbedaan dari PRD

## Pilihan teknis

| PRD | Yang dibangun | Alasan dan akibatnya |
|---|---|---|
| Redis dan BullMQ | Antrean di PostgreSQL (`SKIP LOCKED`, `LISTEN/NOTIFY`) | Penulisan data dan antrean terjadi dalam satu transaksi, dan layanan yang dijalankan berkurang satu. Perlu ditinjau lagi bila beban mendekati target 500 batch per detik. |
| Supabase Auth | Identitas bawaan: scrypt, cookie sesi berotasi, TOTP, Google OAuth PKCE | Tidak bergantung pada akun pihak ketiga. Pemeliharaan keamanannya menjadi tanggung jawab tim sendiri. |
| Supabase Storage | Folder privat di server | Cukup untuk satu mesin. Beberapa mesin memerlukan volume bersama atau adaptor object storage di `packages/db/src/storage.ts`. |
| `packages/ui`, shadcn, React Hook Form | Komponen kecil di `apps/web/src/components` | Hanya satu aplikasi yang memakainya. |

## Belum dibangun

- Tiket dukungan. Peran `support` sudah ada dan bisa melihat antrean.
- Pengubahan feature flag dari halaman Admin. Nilainya hanya tampil dan diatur lewat variabel lingkungan.
- Pemindai malware untuk gambar. Gambar dibaca, diperiksa resolusinya, lalu ditulis ulang tanpa EXIF.
- Metrik dan pelacakan terpusat. Saat ini tersedia log JSON dan halaman antrean di Admin.
- Uji E2E otomatis dan uji beban.

## Perilaku yang perlu diketahui

- **Waktu broker.** EA mengirim selisih waktu hanya untuk deal berumur di bawah 24 jam. Untuk histori lama, pemilik akun memilih aturan waktu broker. Sampai dipilih, tanggalnya ditandai belum pasti.
- **Token EA** disimpan sebagai teks di folder `MQL5/Files` milik terminal. Siapa pun yang bisa membaca folder itu bisa memakai token tersebut untuk mengirim data ke akun terkait. Cabut lewat **Akun trading → Putuskan**.
- **Batas laju** dihitung di memori setiap proses API. Dengan dua replika, batas efektifnya bisa dua kali lipat.
- **Saldo akun manual** adalah jumlah hasil bersih trade karena akun manual tidak memiliki saldo broker.

## Belum diuji dengan layanan sungguhan

- EA sudah dikompilasi tanpa galat, tetapi belum dijalankan pada terminal yang tersambung ke broker.
- Google OAuth, Telegram, penyedia email, penyedia AI, dan pembayaran belum diuji dengan kredensial asli.
- Target latensi, beban, RPO, dan RTO pada bab 26 PRD belum diukur.
- Kebijakan privasi, ketentuan, dan harga memerlukan pemeriksaan hukum serta bisnis sebelum rilis umum.
