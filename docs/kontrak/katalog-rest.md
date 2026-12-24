# Katalog REST TradeLogix

Awalan /v1. Contoh data lengkap, tipe, aturan dan status tersedia dalam openapi.json. Semua ID internal adalah UUID. Properti berakhiran ? bersifat opsional. Parameter waktu memakai UTC RFC 3339. Kode sukses 200 selesai, 201 dibuat, 202 diterima. Semua operasi memiliki kontrak galat bersama. Header Idempotency-Key wajib pada POST kecuali otentikasi awal dan webhook yang memakai eventId. GET tidak memiliki body.

## Akses

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| POST /auth/register | Publik atau kode sekali pakai | 202 Daftar dan kirim verifikasi | Persetujuan harus memakai versi kebijakan aktif. Respons tidak membocorkan akun yang sudah ada. |
| POST /auth/verify | Publik atau kode sekali pakai | 200 Verifikasi email | Token harus belum dipakai dan belum kedaluwarsa. |
| POST /auth/login | Publik atau kode sekali pakai | 200 Mulai sesi | Sesi terbatas sampai faktor kedua terverifikasi. Kirim cookie melalui Set-Cookie. |
| POST /auth/forgot | Publik atau kode sekali pakai | 202 Kirim pemulihan | Batasi frekuensi dan selalu gunakan pesan generik. |
| POST /auth/reset | Publik atau kode sekali pakai | 200 Ganti sandi | Token sekali pakai. Cabut seluruh sesi lama. |
| GET /auth/google | Publik atau kode sekali pakai | 200 Mulai Google OAuth | Buat state dan PKCE server-side. Redirect hanya ke origin terdaftar. |
| GET /auth/callback | Publik atau kode sekali pakai | 200 Selesaikan Google OAuth | Verifikasi state, nonce dan PKCE. |
| POST /auth/mfa/enroll | Sesi milik pengguna | 201 Daftar TOTP | Perlu autentikasi ulang. Jangan catat rahasia TOTP. |
| POST /auth/mfa/verify | Sesi milik pengguna | 200 Verifikasi faktor | Terima sesi terbatas. Tolak kode berulang atau kedaluwarsa. |
| POST /auth/logout | Sesi milik pengguna | 200 Keluar | Cabut sesi dan tutup WSS. |
| GET /sessions | Sesi milik pengguna | 200 Daftar sesi | Hanya perangkat pengguna. |
| DELETE /sessions/{id} | Sesi milik pengguna | 200 Cabut sesi | Putus semua socket sesi tersebut. |
## Profil

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /me | Sesi milik pengguna | 200 Baca profil | Gunakan subjek sesi. |
| PATCH /me | Sesi milik pengguna | 200 Atur profil | Zona IANA valid dan mata uang harus dikenal. Bangun ulang kalender. |
| POST /me/export | Sesi milik pengguna | 202 Ekspor data pribadi | Wajib autentikasi ulang. |
| DELETE /me | Sesi milik pengguna | 202 Hapus akun | Harus true dan login ulang. Cabut token segera. |
## Akun

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /accounts | Sesi milik pengguna | 200 Daftar akun | Hanya akun milik subjek. |
| POST /accounts | Sesi milik pengguna | 201 Buat akun | Periksa kuota. Identitas MT5 final diverifikasi saat pairing. |
| PATCH /accounts/{accountId} | Sesi milik pengguna | 200 Ubah alias | Tidak boleh mengubah identitas sumber. |
| GET /accounts/{accountId}/overview | Sesi milik pengguna | 200 Baca dashboard | Rentang maksimum 366 hari. Saldo selalu tingkat akun. |
| POST /accounts/{accountId}/pairings | Sesi milik pengguna | 201 Buat kode pairing | Login ulang. Satu kode berlaku 5 menit. |
| POST /connector/claim | Publik atau kode sekali pakai | 200 Klaim kode dari terminal | Kode sekali pakai. Batasi 5 upaya dan tahan pengiriman sampai disetujui. |
| GET /pairings/{id} | Sesi milik pengguna | 200 Lihat calon perangkat | Cek pengguna pemilik kode. Tampilkan login tersamarkan. |
| POST /pairings/{id}/approve | Sesi milik pengguna | 200 Setujui identitas terminal | Tolak akun berbeda. Satu generasi aktif. |
| POST /connector/token | Publik atau kode sekali pakai | 200 Tukar persetujuan | Rahasia klaim sekali pakai. Kembalikan 409 saat belum disetujui. |
| POST /connector/rotate | Bearer EA per akun | 200 Rotasi token | Cabut token lama setelah penggantian aman. |
| POST /connector/heartbeat | Bearer EA per akun | 200 Kirim status terminal | Perintah hanya boleh meminta pembacaan ulang. Tolak perpindahan akun. |
| POST /connector/batches | Bearer EA per akun | 202 Terima batch MT5 | Maksimal total 100 objek dan 256 KiB. Periksa kunci dan checksum. Rentang wajib untuk histori. |
| GET /accounts/{accountId}/sync | Sesi milik pengguna | 200 Baca progres | Sertakan waktu rekonsiliasi terakhir bila ada. |
| POST /accounts/{accountId}/resync | Sesi milik pengguna | 202 Jadwalkan sinkronisasi ulang | Awal harus mendahului akhir. Satu pekerjaan aktif per rentang. |
| DELETE /accounts/{accountId}/connection | Sesi milik pengguna | 200 Putuskan perangkat | Cabut token, pertahankan histori dan jurnal. |
## Transaksi

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /accounts/{accountId}/orders | Sesi milik pengguna | 200 Daftar order | Jangan perlakukan pending order sebagai trade. |
| GET /accounts/{accountId}/deals | Sesi milik pengguna | 200 Daftar eksekusi | Pertahankan biaya bertanda dan cap waktu sumber. |
| GET /accounts/{accountId}/positions | Sesi milik pengguna | 200 Posisi aktif | Gunakan snapshot lengkap terakhir. |
| GET /accounts/{accountId}/trades | Sesi milik pengguna | 200 Daftar episode | Urutan stabil atas waktu dan ID. |
| GET /trades/{id} | Sesi milik pengguna | 200 Detail episode | Batasi semua relasi sesuai pemilik. |
| POST /accounts/{accountId}/trades | Sesi milik pengguna | 201 Tambah trade manual | Hanya akun manual. Volume positif. Waktu masuk tidak melebihi waktu keluar. |
| PATCH /trades/{id} | Sesi milik pengguna | 200 Perbarui trade manual | Tolak sumber MT5. Kedua kolom keluar harus berpasangan. |
| DELETE /trades/{id} | Sesi milik pengguna | 200 Hapus trade manual | Konfirmasi di UI. Hanya sumber manual. |
## Jurnal

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /trades/{id}/journal | Sesi milik pengguna | 200 Baca jurnal | Periksa akses trade. |
| PUT /trades/{id}/journal | Sesi milik pengguna | 200 Simpan jurnal | Revisi 0 membuat jurnal. Konflik menghasilkan 409. Ulasan final memerlukan pelajaran atau alasan keluar. |
| POST /uploads | Sesi milik pengguna | 201 Siapkan unggahan privat | Ukuran dan MIME harus sesuai tujuan. Pindai sesudah unggah. |
| POST /journals/{id}/screenshots | Sesi milik pengguna | 201 Lampirkan gambar | Berkas harus lulus pemindaian dan dimiliki subjek. |
| DELETE /screenshots/{id} | Sesi milik pengguna | 200 Hapus gambar | Hapus objek sesudah pelepasan referensi. |
| POST /reflections | Sesi milik pengguna | 201 Catat refleksi harian | Unik per hari dan pemilik. |
| GET /accounts/{accountId}/analytics | Sesi milik pengguna | 200 Hitung statistik | Sertakan jumlah dan alasan metrik yang tidak tersedia. |
| GET /accounts/{accountId}/calendar | Sesi milik pengguna | 200 Baca kalender | Gunakan zona tampilan dan awal pekan Senin. |
## Strategi

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /strategies | Sesi milik pengguna | 200 Daftar strategi | Sertakan versi dan status. |
| POST /strategies | Sesi milik pengguna | 201 Buat strategi | Nama dan versi unik per pemilik. |
| POST /strategies/{id}/versions | Sesi milik pengguna | 201 Terbitkan aturan | Versi lama tetap utuh. |
| DELETE /strategies/{id} | Sesi milik pengguna | 200 Arsipkan strategi | Pertahankan tautan jurnal yang sudah ada. |
## Risiko

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /accounts/{accountId}/risk | Sesi milik pengguna | 200 Baca aturan risiko | Gunakan versi efektif terakhir. |
| PUT /accounts/{accountId}/risk | Sesi milik pengguna | 200 Ganti aturan risiko | Persentase positif maksimal 100 dan jam reset valid. Buat versi baru. |
| GET /accounts/{accountId}/violations | Sesi milik pengguna | 200 Daftar pelanggaran | Pisahkan periode dan tahap peringatan. |
| POST /accounts/{accountId}/risk/estimate | Sesi milik pengguna | 200 Simulasi risiko | Wajib spesifikasi instrumen valid. Hentikan jika SL salah arah. Tidak ada eksekusi. |
## Laporan

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| POST /accounts/{accountId}/reports | Sesi milik pengguna | 202 Buat laporan | Bekukan revisi. Catatan hanya dengan persetujuan. |
| GET /jobs/{id} | Sesi milik pengguna | 200 Periksa pekerjaan | URL hanya untuk pekerjaan selesai dengan hak unduh. |
| POST /accounts/{accountId}/imports | Sesi milik pengguna | 202 Pratinjau impor | Hanya CSV akun manual. Hentikan di atas 50.000 baris atau 10 MB. |
| POST /imports/{id}/confirm | Sesi milik pengguna | 202 Simpan hasil impor | Sumber dan pemetaan harus identik dengan pratinjau. |
| PUT /me/ai-consent | Sesi milik pengguna | 200 Atur persetujuan AI | Simpan waktu dan hentikan pekerjaan saat dicabut. |
| POST /accounts/{accountId}/insights | Sesi milik pengguna | 202 Buat ringkasan AI | Periksa persetujuan, kuota dan 30 trade lengkap. |
| DELETE /insights/{id} | Sesi milik pengguna | 200 Hapus laporan AI | Hapus salinan terkait dan verifikasi kepemilikan. |
## Notifikasi

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /notifications | Sesi milik pengguna | 200 Daftar pesan | Urutkan waktu terbaru. |
| PATCH /notifications/{id} | Sesi milik pengguna | 200 Ubah status baca | Hanya pemilik pesan. |
| PUT /me/channels | Sesi milik pengguna | 200 Atur saluran | Wajib tujuan terverifikasi untuk pesan eksternal. |
## Langganan

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /subscription | Sesi milik pengguna | 200 Baca paket | Kuota berasal dari server. |
| POST /subscription/checkout | Sesi milik pengguna | 201 Buka checkout | Hitung harga dari katalog server. |
| POST /subscription/cancel | Sesi milik pengguna | 202 Batalkan perpanjangan | Hak berlaku sampai akhir siklus. |
| POST /billing/webhook | Tanda tangan penyedia pembayaran | 200 Perbarui paket | Verifikasi tanda tangan, timestamp, jumlah IDR dan keunikan event sebelum perubahan. |
## Operasi

| Operasi | Hak akses | Hasil | Aturan |
|---|---|---|---|
| GET /admin/connections | Admin dengan MFA | 200 Pantau status | MFA wajib. Metadata tersamarkan. |
| GET /admin/audit | Admin dengan MFA | 200 Baca audit | Batasi peran. Jangan tampilkan payload pribadi. |
| POST /admin/jobs/{id}/retry | Admin dengan MFA | 202 Jadwalkan ulang | Alasan wajib dan hanya untuk pekerjaan gagal. Catat audit. |