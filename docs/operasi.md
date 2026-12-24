# Deployment dan panduan insiden

## Memasang pilot satu mesin

Perlu Linux dengan Docker Compose, satu domain, serta sertifikat TLS (`fullchain.pem` dan `privkey.pem`).

1. Salin `infra/.env.production.example` menjadi `infra/.env.production` dan isi nilainya. Rahasia acak bisa dibuat dengan `openssl rand -hex 32`.
2. Jalankan dari akar repositori:

   ```bash
   docker compose --env-file infra/.env.production -f infra/compose.yaml up -d --build
   ```

3. Buka `https://domain-anda/v1/health`. Jawabannya harus `{"ok":true}`.
4. Daftar lewat web, verifikasi email, lalu beri peran admin:

   ```bash
   docker compose --env-file infra/.env.production -f infra/compose.yaml exec api node --import tsx ../../scripts/grant-admin.ts nama@contoh.id admin "Admin pertama"
   ```

Sertifikat yang dibuat Certbot berupa tautan ke folder `archive`. Salin berkas aslinya ke satu folder dan arahkan `TLS_DIR` ke sana.

Compose ini untuk pilot. Produksi memerlukan dua replika API, PostgreSQL terkelola dengan failover, serta penyimpanan objek.

## Login broker di server Linux

Compose berjalan di Linux, sedangkan login broker memerlukan MT5 di Windows. Jalankan penghubungnya di satu mesin Windows yang bisa menjangkau basis data lewat jaringan privat:

1. Klon repositori, jalankan `pnpm install` dan `pnpm db:generate`, lalu pasang MetaTrader 5.
2. Isi `.env` dengan `DATABASE_URL`, `DATABASE_SYSTEM_URL`, `SESSION_SECRET`, dan `TOKEN_HASH_KEY` yang sama dengan server, serta `API_INTERNAL_URL=https://domain-anda`.
3. Jalankan `pnpm terminal`. Hanya satu penghubung yang boleh aktif per basis data.

Mesin itu bisa membuka kata sandi investor, jadi batasi siapa yang bisa masuk. Jangan membuka port PostgreSQL ke internet.

## Rilis dan pembatalan

1. Pastikan CI hijau dan buat cadangan.
2. Ganti `RELEASE`, lalu jalankan perintah `up -d --build`. Migrasi berjalan sebelum API dan worker.
3. Batalkan bila 5xx melewati 1% selama 5 menit, atau ada selisih uang. Kembalikan nilai `RELEASE` lama dan jalankan `up -d` tanpa `--build`.

Migrasi harus tetap cocok dengan versi sebelumnya supaya pembatalan aman. Hapus kolom lama pada rilis berikutnya. `TOKEN_HASH_KEY` tidak boleh diganti karena semua kode, token EA, dan sesi akan batal.

## Cadangan dan pemulihan

`infra/backup.sh /folder/cadangan` menyimpan basis data, berkas privat, dan daftar akun yang sudah dihapus. Jadwalkan setiap hari dan salin hasilnya ke mesin lain dalam keadaan terenkripsi.

Cadangan harian saja berarti kehilangan data sampai 24 jam. Target RPO 5 menit dari PRD memerlukan pengarsipan WAL atau PostgreSQL terkelola.

Untuk memulihkan:

1. Hentikan `nginx`, `api`, dan `worker`.
2. Pulihkan ke basis data kosong dengan `pg_restore --clean --if-exists`, lalu jalankan layanan `migrate`.
3. Kembalikan folder `storage` ke volume `/data`.
4. Jalankan `scripts/reapply-deletions.ts` dengan daftar akun terhapus **terbaru**, supaya akun yang sudah dihapus tidak hidup lagi.
5. Nyalakan layanan dan bandingkan saldo beberapa akun dengan terminalnya.

EA menyimpan antrean yang belum diterima. Bila deal hilang setelah pemulihan, pemilik akun menekan **Baca ulang histori**.

## Insiden

### Antrean melambat

Buka halaman Admin dan lihat **Antrean pekerjaan** serta **Pekerjaan gagal**. Satu akun yang bermasalah tidak menahan akun lain. Tambah worker dengan `up -d --scale worker=2`. Batch yang gagal lima kali pindah ke antrean gagal. Perbaiki penyebabnya sebelum menekan **Jadwalkan ulang**.

### Angka uang dipertanyakan

1. Jangan ubah tabel `trades` secara langsung. Tabel itu dibangun dari `deals`.
2. Bandingkan deal di MT5 dengan **Kronologi deal** pada trade tersebut.
3. Minta pemilik menekan **Baca ulang histori**. Selisih yang tersisa akan menahan laporan akun itu.
4. Bila rumusnya salah, perbaiki di `packages/domain`, tambahkan uji, dan naikkan versi rumus.

### Data terlihat oleh pengguna lain

1. Hentikan `nginx` agar akses berhenti.
2. Simpan log dan salinan basis data sebelum mengubah apa pun.
3. Cabut semua sesi, cari jalurnya, lalu tambahkan uji akses silang di `tests/access.test.ts`.
4. Beri tahu pengguna terdampak sesuai kewajiban hukum yang berlaku.

### Token EA bocor

Putuskan akun terkait dari halaman Akun trading. Token batal saat itu juga. Pemasangan ulang memakai kode baru.

Catat waktu deteksi, dampak, waktu pulih, dan tindakan pencegahan untuk setiap insiden.
