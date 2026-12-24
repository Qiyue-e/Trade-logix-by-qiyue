# Diagram TradeLogix

Diagram disusun dalam sintaks Mermaid. File .mmd individual tersedia di direktori yang sama. Pada ERD, definisi kolom lengkap terdapat di kamus data.

## 01 sitemap

```mermaid
flowchart TB
  H["01 Beranda"] --> L["02 Masuk"]
  H --> R["03 Daftar"]
  R --> O["04 Panduan"]
  L --> D["05 Dashboard"]
  O --> A["16 Akun trading"]
  A --> C["17 Hubungkan MT5"]
  C --> D
  D --> J["06 Jurnal"]
  D --> K["08 Kalender"]
  D --> E["09 Analitik"]
  D --> P["19 Profil"]
  D --> N["18 Notifikasi"]
  J --> T["07 Detail"]
  K --> T
  J --> B["12 Strategi"]
  J --> Y["13 Psikologi"]
  E --> V["10 Posisi"]
  E --> X["11 Risiko"]
  E --> I["14 Wawasan AI"]
  E --> F["15 Laporan"]
  P --> A
  P --> S["20 Pengaturan"]
  S --> G["21 Langganan"]
  S -->|Admin MFA| M["22 Operasi"]
```

## 02 arsitektur

```mermaid
flowchart TB
  T["MT5 desktop atau VPS pengguna"] --> EA["EA MQL5 hanya-baca"]
  EA -->|HTTPS| API["NestJS REST"]
  W["Browser dan Next.js"] -->|Sesi HTTPS| API
  API --> AU["Supabase Auth"]
  API -->|Batch dan outbox| DB[("PostgreSQL")]
  DB -->|Relay outbox| Q["Redis dan BullMQ"]
  Q --> WK["Pekerja per akun"]
  WK -->|Commit proyeksi| DB
  WK --> O["Storage privat"]
  WK --> N["Notifikasi"]
  DB -->|Peristiwa tersimpan| WS["Gateway WebSocket"]
  WS -->|WSS| W
  API -->|Izin unggah| O
```

## 03 erd

```mermaid
erDiagram
  users ||--o| user_profiles : "owner_id"
  users ||--o{ trading_accounts : "owner_id"
  trading_accounts ||--o| broker_connections : "account_id"
  broker_connections ||--o| mt5_connections : "broker_id"
  trading_accounts ||--o{ pairing_codes : "account_id"
  trading_accounts ||--o{ orders : "account_id"
  trading_accounts ||--o{ deals : "account_id"
  trading_accounts ||--o{ positions : "account_id"
  trading_accounts ||--o{ source_revisions : "account_id"
  trading_accounts ||--o{ trades : "account_id"
  trades ||--o{ trade_allocations : "trade_id"
  deals ||--o{ trade_allocations : "deal_id"
  users ||--o{ strategies : "owner_id"
  strategies ||--o{ strategy_rules : "strategy_id"
  users ||--o{ trading_sessions : "owner_id"
  users ||--o{ emotions : "owner_id"
  users ||--o{ trade_journals : "owner_id"
  trades o|--o| trade_journals : "trade_id"
  strategies o|--o{ trade_journals : "strategy_id"
  trading_sessions o|--o{ trade_journals : "session_id"
  emotions o|--o{ trade_journals : "before_emotion_id"
  emotions o|--o{ trade_journals : "after_emotion_id"
  trade_journals ||--o{ journal_revisions : "journal_id"
  trade_journals ||--o{ trade_screenshots : "journal_id"
  users ||--o{ tags : "owner_id"
  trades ||--o{ trade_tags : "trade_id"
  tags ||--o{ trade_tags : "tag_id"
  users ||--o{ daily_reflections : "owner_id"
  trading_accounts ||--o{ risk_settings : "account_id"
  risk_settings ||--o{ risk_violations : "rule_id"
  trading_accounts ||--o{ account_snapshots : "account_id"
  trading_accounts ||--o{ balance_transactions : "account_id"
  deals ||--o| balance_transactions : "deal_id"
  trading_accounts ||--o{ daily_statistics : "account_id"
  users ||--o{ notifications : "owner_id"
  mt5_connections ||--o{ synchronization_logs : "connection_id"
  mt5_connections ||--o{ synchronization_checkpoints : "connection_id"
  mt5_connections ||--o{ ingest_batches : "connection_id"
  trading_accounts ||--o{ outbox_events : "account_id"
  users ||--o| subscriptions : "owner_id"
  subscriptions ||--o{ billing_events : "subscription_id"
  users o|--o{ audit_logs : "actor_id"
  users ||--o{ jobs : "owner_id"
  users ||--o{ insight_reports : "owner_id"
  trading_accounts ||--o{ insight_reports : "account_id"
  users ||--o{ file_uploads : "owner_id"
  users ||--o{ idempotency_records : "owner_id"
  trading_accounts ||--o{ symbol_specs : "account_id"
  users {
    uuid id PK
    text email UK
  }
  user_profiles {
    uuid id PK
    uuid owner_id FK
  }
  trading_accounts {
    uuid id PK
    uuid owner_id FK
  }
  broker_connections {
    uuid id PK
    uuid account_id FK
  }
  mt5_connections {
    uuid id PK
    uuid broker_id FK
  }
  pairing_codes {
    uuid id PK
    uuid account_id FK
    text code_hash UK
  }
  orders {
    uuid id PK
    uuid account_id FK
  }
  deals {
    uuid id PK
    uuid account_id FK
  }
  positions {
    uuid id PK
    uuid account_id FK
  }
  source_revisions {
    uuid id PK
    uuid account_id FK
  }
  trades {
    uuid id PK
    uuid account_id FK
  }
  trade_allocations {
    uuid id PK
    uuid trade_id FK
    uuid deal_id FK
  }
  strategies {
    uuid id PK
    uuid owner_id FK
  }
  strategy_rules {
    uuid id PK
    uuid strategy_id FK
  }
  trading_sessions {
    uuid id PK
    uuid owner_id FK
  }
  emotions {
    uuid id PK
    uuid owner_id FK
  }
  trade_journals {
    uuid id PK
    uuid owner_id FK
    uuid trade_id FK
    uuid strategy_id FK
    uuid session_id FK
    uuid before_emotion_id FK
    uuid after_emotion_id FK
  }
  journal_revisions {
    uuid id PK
    uuid journal_id FK
  }
  trade_screenshots {
    uuid id PK
    uuid journal_id FK
    text object_key UK
  }
  tags {
    uuid id PK
    uuid owner_id FK
  }
  trade_tags {
    uuid id PK
    uuid trade_id FK
    uuid tag_id FK
  }
  daily_reflections {
    uuid id PK
    uuid owner_id FK
  }
  risk_settings {
    uuid id PK
    uuid account_id FK
  }
  risk_violations {
    uuid id PK
    uuid rule_id FK
  }
  account_snapshots {
    uuid id PK
    uuid account_id FK
  }
  balance_transactions {
    uuid id PK
    uuid account_id FK
    uuid deal_id FK
  }
  daily_statistics {
    uuid id PK
    uuid account_id FK
  }
  notifications {
    uuid id PK
    uuid owner_id FK
  }
  synchronization_logs {
    uuid id PK
    uuid connection_id FK
  }
  synchronization_checkpoints {
    uuid id PK
    uuid connection_id FK
  }
  ingest_batches {
    uuid id PK
    uuid connection_id FK
  }
  outbox_events {
    uuid id PK
    uuid account_id FK
  }
  subscriptions {
    uuid id PK
    uuid owner_id FK
    text provider_ref UK
  }
  billing_events {
    uuid id PK
    uuid subscription_id FK
    text event_ref UK
  }
  audit_logs {
    uuid id PK
    uuid actor_id FK
  }
  jobs {
    uuid id PK
    uuid owner_id FK
  }
  insight_reports {
    uuid id PK
    uuid owner_id FK
    uuid account_id FK
  }
  file_uploads {
    uuid id PK
    uuid owner_id FK
    text object_key UK
  }
  idempotency_records {
    uuid id PK
    uuid owner_id FK
  }
  symbol_specs {
    uuid id PK
    uuid account_id FK
  }
```

## 04 alur pengguna

```mermaid
flowchart TB
  A["Email terverifikasi"] --> B{"Sumber data"}
  B -->|Manual| M["Tambah trade manual"]
  B -->|MT5| C["Pasang EA dan buat kode"]
  C --> D{"Identitas cocok"}
  D -->|Tidak| X["Tolak dan cabut kode"]
  X --> C
  D -->|Ya| E["Impor dan cocokkan"]
  E --> F{"Data lengkap"}
  F -->|Tidak| G["Periksa celah dan sinkronkan ulang"]
  G --> E
  F -->|Ya| H["Tinjau kalender"]
  M --> H
  H --> I["Pilih trade dan tulis ulasan"]
  I --> J["Bandingkan strategi dan ekspor"]
```

## 05 urutan registrasi

```mermaid
sequenceDiagram
  autonumber
  participant U as Pengguna
  participant W as Web
  participant A as API
  participant S as Auth
  participant D as PostgreSQL
  U->>W: Daftar dan setujui kebijakan
  W->>A: POST /auth/register
  A->>S: Buat identitas
  S->>U: Kirim tautan verifikasi
  U->>W: Buka tautan
  W->>A: POST /auth/verify
  A->>S: Validasi token
  A->>D: Simpan profil unik menurut subjek
  A->>W: Buka panduan
```

## 06 urutan pairing

```mermaid
sequenceDiagram
  autonumber
  participant W as Web
  participant A as API
  participant T as Terminal MT5
  participant E as EA MQL5
  W->>A: POST /accounts/{accountId}/pairings
  A->>W: Kode satu kali untuk lima menit
  T->>E: Identitas server dan akun
  E->>A: POST /connector/claim
  A->>E: Token klaim berumur pendek
  W->>A: GET /pairings/{id}
  A->>W: Identitas tersamarkan
  W->>A: POST /pairings/{id}/approve
  E->>A: POST /connector/token
  A->>E: Token terbatas dan generasi
```

## 07 urutan impor awal

```mermaid
sequenceDiagram
  autonumber
  participant E as EA MQL5
  participant T as Terminal MT5
  participant A as API
  participant D as PostgreSQL
  participant K as Pekerja
  E->>T: HistorySelect per rentang waktu server
  T->>E: Daftar order dan deal
  E->>T: Baca posisi dan akun saat ini
  T->>E: Snapshot lengkap
  E->>A: POST /connector/batches per potongan
  A->>D: Simpan batch dan outbox
  A->>E: 202 dan nomor bukti
  D->>K: Jadwalkan pemrosesan
  K->>D: Upsert dan periksa rentang utuh
  K->>D: Majukan checkpoint dan simpan sync.completed
```

## 08 urutan buka posisi

```mermaid
sequenceDiagram
  autonumber
  participant T as Terminal MT5
  participant E as EA MQL5
  participant A as API
  participant K as Pekerja
  participant D as PostgreSQL
  T->>E: OnTradeTransaction
  E->>E: Tandai posisi untuk dibaca ulang
  E->>T: OnTimer membaca order dan deal
  T->>E: Posisi baru 1 lot
  E->>A: Batch perubahan
  A->>D: Simpan bukti
  A->>E: ACK
  D->>K: Jadwalkan normalisasi
  K->>D: Buat episode dan position.opened
```

## 09 urutan ubah posisi

```mermaid
sequenceDiagram
  autonumber
  participant T as Terminal MT5
  participant E as EA MQL5
  participant A as API
  participant K as Pekerja
  participant D as PostgreSQL
  T->>E: Notifikasi SL atau TP berubah
  E->>T: Ambil ulang snapshot posisi
  T->>E: Identifier sama dengan SL terbaru
  E->>A: Batch posisi dan nomor urut
  A->>D: Simpan setelah validasi
  A->>E: ACK
  D->>K: Proses per akun
  K->>D: Perbarui posisi tanpa menambah trade
  K->>D: Simpan position.updated
```

## 10 urutan tutup parsial

```mermaid
sequenceDiagram
  autonumber
  participant T as Terminal MT5
  participant E as EA MQL5
  participant A as API
  participant K as Pekerja
  participant D as PostgreSQL
  T->>E: Eksekusi keluar 0,40 lot
  E->>T: Baca ulang histori dan posisi
  T->>E: Sisa 0,60 lot
  E->>A: Kirim deal dan snapshot
  A->>D: Simpan bukti idempoten
  A->>E: ACK
  D->>K: Proses per akun
  K->>D: Alokasikan hasil ke episode lama
  K->>D: Simpan position.partial tanpa menambah kemenangan
```

## 11 urutan tutup penuh

```mermaid
sequenceDiagram
  autonumber
  participant T as Terminal MT5
  participant E as EA MQL5
  participant A as API
  participant K as Pekerja
  participant D as PostgreSQL
  T->>E: Eksekusi keluar 0,60 lot
  E->>T: Baca deal penutup dan posisi aktif
  T->>E: Tidak ada sisa volume
  E->>A: Kirim snapshot lengkap dan deal
  A->>D: Simpan dan jadwalkan
  A->>E: ACK
  D->>K: Cocokkan seluruh alokasi
  K->>D: Tutup episode dan perbarui hari terkait
  K->>D: Terbitkan trade.closed setelah commit
```

## 12 urutan pemulihan

```mermaid
sequenceDiagram
  autonumber
  participant W as Web
  participant E as EA MQL5
  participant A as API
  participant T as Terminal MT5
  participant K as Pekerja
  A->>W: Status terputus setelah heartbeat habis
  T->>E: Terminal tersambung kembali
  E->>A: Kirim heartbeat dan identitas
  A->>E: Baca ulang dari checkpoint dikurangi overlap
  E->>T: Ambil histori dan snapshot
  T->>E: Deal tersisa serta revisi
  E->>A: Unggah ulang dengan kunci stabil
  A->>K: Cocokkan sumber dan bangun ulang agregat
  K->>A: Hasil rekonsiliasi
  A->>W: GET status dan waktu cocok terakhir
```

## 13 urutan dashboard

```mermaid
sequenceDiagram
  autonumber
  participant W as Web
  participant A as API
  participant D as PostgreSQL
  participant K as Pekerja
  participant G as Gateway WSS
  W->>A: GET overview
  A->>D: Baca snapshot konsisten beserta cursor
  A->>W: Snapshot dan cursor
  W->>G: Subscribe dengan afterSeq
  G->>A: Periksa sesi dan kepemilikan
  K->>D: Commit proyeksi dan outbox
  D->>G: Relay event baru
  G->>W: account.updated dengan seq
  W->>W: Terapkan jika berurutan
  W->>A: Baca ulang bila ada celah di luar retensi
```
