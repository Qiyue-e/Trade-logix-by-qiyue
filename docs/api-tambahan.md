# Rute API di luar kontrak PRD

Kontrak utama ada di `packages/contracts/openapi.json`. Rute berikut ditambahkan karena layar pada PRD memerlukannya. Semua memakai awalan `/v1` dan memerlukan sesi pemilik, kecuali yang ditandai publik.

| Rute | Kegunaan |
|---|---|
| GET /health | Publik. Pemeriksaan API dan basis data. |
| GET /meta | Publik. Fitur yang aktif, versi kebijakan, dan daftar paket. |
| POST /auth/resend | Publik. Kirim ulang tautan verifikasi. |
| POST /auth/reauth | Masukkan sandi lagi sebelum tindakan peka. |
| GET /auth/mfa | Daftar faktor. Dapat dibuka oleh sesi yang belum lolos MFA. |
| DELETE /auth/mfa | Matikan MFA. Perlu autentikasi ulang dan ditolak untuk akun operasi. |
| GET /me/context | Profil, paket, batas, dan daftar akun untuk kerangka aplikasi. |
| PUT /me/onboarding | Simpan langkah persiapan. |
| POST /me/telegram | Buat kode penghubung Telegram. |
| GET /unsubscribe | Publik dengan tanda tangan. Berhenti menerima email. |
| GET /accounts/{accountId}/details | Status koneksi, instrumen, dan cakupan histori. |
| PUT /accounts/{accountId}/broker-time | Pilih aturan waktu server broker. |
| GET /accounts/{accountId}/flows | Daftar deposit, penarikan, dan biaya. |
| PATCH /flows/{id} | Koreksi jenis arus dana. |
| GET /terminal-logins/options | Ketersediaan login broker dan nama server yang dikenal MT5 di mesin server. |
| POST /terminal-logins | Simpan login investor terenkripsi dan mulai menyambung. Perlu autentikasi ulang. |
| GET /accounts/{accountId}/terminal | Kemajuan login broker dan alasan bila gagal. Tidak memuat login atau kata sandi. |
| POST /pairings/{id}/reject | Tolak terminal yang tidak dikenal. |
| GET /accounts/{accountId}/journal | Daftar jurnal dengan filter dan pencarian. |
| GET /accounts/{accountId}/day | Baris penyusun hasil satu tanggal. |
| GET /accounts/{accountId}/risk/usage | Pemakaian batas risiko. |
| GET /trades/{id}/extras | Kronologi deal, gambar, dan riwayat revisi. |
| PUT /trades/{id}/plan | Risiko dan target untuk trade tanpa SL. |
| GET /journals/unlinked | Jurnal yang kehilangan trade asalnya. |
| POST /journals/{id}/link | Tautkan jurnal ke trade yang benar. |
| PUT /uploads/{id}/content | Isi berkas untuk unggahan yang sudah dipesan. |
| POST /journals/{id}/screenshots/tradingview | Salin gambar dari tautan snapshot TradingView. |
| GET /screenshots/{id}/content | Gambar jurnal. |
| GET /files/{id} | Unduhan bertanda tangan yang berlaku lima menit. |
| GET /reflections | Refleksi pada rentang tanggal. |
| GET, POST /trading-sessions | Daftar dan buat sesi perdagangan sendiri. |
| DELETE /trading-sessions/{id} | Hapus sesi perdagangan. |
| GET /strategies/history | Semua versi strategi. |
| GET /jobs | Riwayat laporan, ekspor, dan impor. |
| GET /imports/{id} | Pratinjau impor CSV. |
| GET /insights | Daftar laporan AI. |
| GET /notifications/meta | Jenis dan tautan notifikasi. |
| POST /notifications/read-all | Tandai semua notifikasi dibaca. |
| GET /subscription/invoices | Daftar faktur. |
| GET /admin/jobs | Keadaan antrean. Perlu peran admin atau support dengan MFA. |
