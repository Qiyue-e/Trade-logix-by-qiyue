# TradeLogix

Jurnal trading dengan sinkronisasi MetaTrader 5. EA di terminal membaca deal, order, posisi, dan saldo, lalu mengirimkannya ke server. TradeLogix tidak pernah mengirim order.

Aplikasi dibangun dari [PRD](docs/PRD-TradeLogix.md). Bagian yang sengaja dibuat berbeda dari PRD dicatat di [docs/penyimpangan.md](docs/penyimpangan.md).

## Menjalankan di komputer sendiri

Perlu Node.js 24 dan pnpm 10 (`npm install -g pnpm@10`). Docker dan PostgreSQL tidak perlu dipasang karena PostgreSQL 17 ikut terunduh sebagai paket pengembangan.

```powershell
pnpm install
```

```powershell
pnpm db:generate
```

```powershell
pnpm dev
```

Buka http://localhost:3000. Perintah `pnpm dev` membuat `.env` dengan rahasia acak, menyalakan basis data di port 54330, menjalankan migrasi, lalu menyalakan API, worker, dan web. Tanpa penyedia email, tautan verifikasi dan reset sandi tampil di terminal.

Untuk mengisi data ilustrasi, biarkan `pnpm dev` berjalan dan buka terminal kedua:

```powershell
pnpm seed:demo
```

Email dan sandi akun ilustrasi tertulis di `scripts/seed-demo.ts`. Akun itu hanya untuk pengembangan.

### Membuka dari HP

Sambungkan HP ke Wi-Fi yang sama dengan komputer, lalu jalankan:

```powershell
pnpm dev:hp
```

Alamatnya tampil di terminal, dan kode QR-nya ada di **Pengaturan → Buka di HP**. Komputer harus tetap menyala. Koneksinya memakai HTTP tanpa enkripsi, jadi pakai hanya di Wi-Fi rumah. Untuk membukanya dari mana saja, pasang TradeLogix di server dengan HTTPS. Langkahnya ada di [docs/operasi.md](docs/operasi.md).

Tanpa mode ini, TradeLogix hanya bisa dibuka dari komputer itu sendiri.

Halaman Admin memerlukan peran khusus dan verifikasi dua langkah:

```powershell
pnpm admin:grant nama@contoh.id admin "Alasan pemberian peran"
```

## Menghubungkan MT5

Ada dua cara di **Akun trading → Hubungkan MT5**.

### Login broker

Isi tipe akun, nomor login, **kata sandi investor**, dan nama server, misalnya server Exness. TradeLogix menjalankan salinan MT5 tersendiri di latar belakang dan tidak mengubah MT5 yang Anda pakai.

- Server TradeLogix harus berjalan di Windows dengan MetaTrader 5 terpasang.
- Server broker harus pernah dibuka di MT5 komputer itu. Kalau belum, buka MT5, cari nama broker di File → Open an Account, lalu coba lagi.
- Kata sandi trading utama ditolak. Kata sandi investor dibuat di Tools → Options → Server → Change.

### Pasang EA sendiri

1. Buka **Akun trading → Hubungkan MT5** dan unduh EA.
2. Simpan berkas `.ex5` ke `MQL5/Experts` pada folder data terminal.
3. Di MT5 buka Tools → Options → Expert Advisors, izinkan WebRequest, lalu tambahkan alamat TradeLogix.
4. Buat kode pemasangan, pasang EA pada satu chart, dan isikan kodenya.
5. Cocokkan server dan nomor akun yang disamarkan, lalu setujui.

EA hanya menerima HTTPS, kecuali untuk localhost. Kode sumbernya ada di `connectors/mt5/TradeLogix.mq5`. Untuk mengompilasi ulang di Windows:

```powershell
powershell -File connectors/mt5/build.ps1
```

## Struktur

| Folder | Isi |
|---|---|
| `apps/web` | Antarmuka Next.js |
| `apps/api` | API NestJS dan WebSocket `/v1/live` |
| `apps/worker` | Pengolahan data MT5, laporan, impor, notifikasi, AI |
| `apps/terminal` | Penghubung login broker, menjalankan MT5 di Windows |
| `packages/domain` | Rumus uang, trade, statistik, dan risiko |
| `packages/contracts` | OpenAPI dan validasi permintaan |
| `packages/db` | Skema Prisma, migrasi, dan kebijakan RLS |
| `connectors/mt5` | EA MetaTrader 5 |
| `infra` | Docker Compose, Nginx, dan cadangan |
| `tests` | Uji integrasi TL-01 sampai TL-24 |

## Pemeriksaan

| Perintah | Yang diperiksa |
|---|---|
| `pnpm typecheck` | Tipe pada seluruh kode |
| `pnpm test:unit` | Rumus, termasuk angka contoh dari PRD |
| `pnpm test:integration` | API, worker, dan RLS terhadap PostgreSQL sungguhan |
| `pnpm build` | Build produksi web |
| `pnpm check:ea` | EA tidak memuat fungsi eksekusi dan cocok dengan manifest |

## Dokumen lain

- [Deployment, cadangan, dan panduan insiden](docs/operasi.md)
- [Rute API di luar kontrak PRD](docs/api-tambahan.md)
- [Katalog REST](docs/kontrak/katalog-rest.md) dan [kontrak WebSocket](docs/kontrak/websocket.md)
