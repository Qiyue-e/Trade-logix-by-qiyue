# Aturan implementasi dan integritas data

Skema Prisma adalah contoh kontrak data. Terapkan kebijakan PostgreSQL dan validasi domain pada migrasi terpisah. Kolom kode berbentuk teks dipilih agar jenis transaksi dari versi broker yang belum dikenal bisa masuk karantina tanpa menghilangkan nilai aslinya.

## Kepemilikan dan input

- Isi users.id dari subjek autentikasi yang sudah diverifikasi. Semua layanan menurunkan identitas pemilik dari sesi atau konektor. Abaikan klaim tenant dalam payload.
- Untuk akun manual gunakan server_key khusus manual dan identitas acak per akun. Untuk MT5 yang belum terpasang gunakan identitas sementara unik per permintaan hingga pengguna mengonfirmasi perangkat. Perbarui server_key, login_hash, mata uang, digits dan mode dalam satu transaksi. Identitas asli tidak boleh berganti setelah ada deal. Rekam kode server kanonis, hash login terlindungi dan label tersamarkan. Jangan gunakan nomor login mentah di log.
- Server menyimpan hash token dan kode. Simpan sidik perangkat yang sedang diklaim serta hash claimToken dalam penyimpanan berumur pendek. Klaim, persetujuan, penolakan dan pencabutan harus atomik. Jangan menaruh rahasia ke antrean analitik.
- Periksa bahwa akun trade sama dengan akun deal untuk setiap alokasi, transaksi saldo sama akun dengan deal, serta pemilik tag, strategi, emosi, gambar dan jurnal sama dengan pemilik trade. Gunakan pemeriksaan basis data lintas tabel saat menulis dan uji negatif. Terapkan RLS pada semua tabel pengguna. Pastikan role aplikasi terpisah dari role migrasi. Setel konteks hanya di transaksi agar connection pool tidak membocorkan pemilik sebelumnya.
- Validasi volume, durasi, waktu masuk/keluar dan batas rating 1–5. Pastikan amount dan tiket dari JSON melewati validasi desimal serta panjang sebelum dikonversi. Presisi numeric(38,16) mendukung maksimal 22 angka sebelum titik. Tolak overflow tanpa pembulatan diam-diam.
- Ubah kolom status hanya melalui transisi yang dikenal. Event sumber tidak dikenal mengaktifkan status review. Gunakan update bersyarat atas revision untuk mencegah penimpaan. Pertahankan trade_journals.trade_id yang dapat kosong untuk koreksi dengan tautan ambigu. Simpan ID lama di riwayat revisi.

## Siklus data

1. Penerima memeriksa versi, generasi aktif dan nomor urut per konektor. Autentikasi dahulu sebelum menjawab retry. Kunci gabungan, checksum atas bentuk kanonis dan tanda terima tetap mencegah penerapan ulang. Verifikasi keunikan idempotency key berdasarkan pemilik, endpoint dan isi selama sedikitnya 24 jam. Kunci bisnis deal tetap berlaku setelah masa simpan batch berakhir.
2. Untuk transaksi pembukaan, tutup parsial, close-by dan reversal, susun ulang histori berdasarkan waktu sumber serta bukti hubungan ke order dan posisi. Jangan menyimpulkan urutan ekonomi dari angka tiket saja. Saat dua kemungkinan memberi hasil berbeda, tahan metrik episode dan baca ulang sumber.
3. Saat saldo atau komisi berdiri sendiri, simpan balance_transactions sebagai klasifikasi satu deal. P/L buku hanya menjumlah satu baris per kunci sumber. Jangan menjumlah sekaligus deals dan balance_transactions untuk bukti yang sama. Koreksi harus menandai revisi sebelumnya dan membangun ulang agregat. Komisi yang tidak bisa dipetakan ke trade muncul sebagai selisih berlabel.
4. Gunakan satu transaksi untuk menyimpan proyeksi serta outbox. Pisahkan topik pekerjaan internal dari urutan siaran WSS. Jika memakai tabel outbox yang sama, alokasikan urutan negatif menurun khusus tugas internal dan positif meningkat tanpa celah untuk WSS. Ambil nomor urut di bawah kunci per akun dan baru terbitkan setelah commit. Jangan gunakan sequence PostgreSQL tanpa mekanisme pemulihan celah untuk cursor WSS.
5. Daily statistics hanya menyimpan agregat akun pada versi rumus dan zona terpilih. Hitung segmen lain dari proyeksi terindeks. Snapshot ekuitas yang terlewat tetap kosong. Partisi snapshot dan batch menurut waktu bila pengukuran membutuhkannya. Pertahankan riwayat harian sebelum membersihkan data satu menit.
6. Gunakan field JSON terversi untuk checklist, batas prop firm dan preferensi saluran. Validasi skema sebelum tulis. Hubungkan insight_reports ke bukti terverifikasi. Simpan pekerjaan ekspor dan penghapusan dalam jobs. Hapus berkas fisik melalui worker, audit hasil dan pastikan file privat tidak lagi dapat diakses.

## Pemeriksaan sebelum membuat migrasi

Instal prisma dan @prisma/client mayor 7 dengan patch yang sama, @prisma/adapter-pg, pg, TypeScript dan dotenv pada workspace pengembangan. Salin file data ke packages/db. Gunakan alamat basis data PostgreSQL uji terisolasi. Dari direktori tersebut jalankan pemeriksaan berikut setelah dependensi terkunci.

```sh
pnpm exec prisma validate --config prisma.config.ts
pnpm exec prisma generate --config prisma.config.ts
pnpm exec prisma migrate dev --create-only --name init --config prisma.config.ts
```

Tinjau SQL yang dihasilkan, tambahkan pemeriksaan kepemilikan serta kebijakan akses, dan uji pada dua tenant sebelum memberi hak akses aplikasi. Rancangan ini belum menjalankan migrasi apa pun.
