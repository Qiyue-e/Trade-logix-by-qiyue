# Kontrak real-time TradeLogix v1

Gunakan WSS /v1/live dengan sesi HttpOnly yang sama seperti REST. Tolak Origin tak dikenal dan sesi terbatas MFA. Satu kanal hanya untuk akun milik subjek yang telah diotorisasi. Batasi 64 KiB per pesan, 30 pesan kontrol per menit dan 10 langganan per pengguna atau kuota paket yang lebih rendah.

## Protokol

1. Muat GET /v1/accounts/{accountId}/overview dan simpan cursor numerik yang berasal dari snapshot konsisten. Cursor paginasi REST pada daftar terpisah dari nomor urut WSS.
2. Kirim subscribe. Server mengirim subscribed dan memutar ulang event setelah afterSeq. Buffer event baru selama replay. Pastikan nomor urut monoton tanpa celah dalam satu akun.
3. Abaikan seq yang telah diterapkan. Jika terjadi lompatan, minta replay dari nomor terakhir. Ketika buffer hilang, ikuti resync.required. Jangan terapkan pesan akun terdahulu sesudah pindah akun.
4. Pertahankan peristiwa 15 menit atau 10.000 terakhir, mana yang tercapai lebih dahulu. Ping protokol setiap 20 detik, tutup bila pong tidak datang dalam 10 detik. Sambungkan ulang dengan jeda eksponensial 1–60 detik dan jitter.
5. Tutup 1008 saat sesi berakhir atau izin dicabut, 1009 bila ukuran berlebih, dan 1013 bila layanan sibuk. Redaksi cookie serta nilai sensitif di log. Kanal ini hanya menyampaikan perubahan. Tidak ada pesan eksekusi trading.

## Pesan kontrol

```json
[
  {
    "type": "subscribe",
    "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
    "afterSeq": 100
  },
  {
    "type": "subscribed",
    "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
    "throughSeq": 101
  },
  {
    "type": "unsubscribe",
    "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37"
  },
  {
    "type": "error",
    "code": "ACCESS_DENIED",
    "requestId": "3f41ad83-a380-4d26-988f-5f5838188d37"
  }
]
```

## Katalog pesan server

Setiap contoh berdiri sendiri. Semua waktu berupa UTC dan nominal berupa string desimal. File events.schema.json memuat bentuk lengkap per tipe. Kirim resync.required sebagai instruksi pemulihan meskipun ada celah urutan.

### sync.started

Perbarui progres impor, jangan sembunyikan catatan.

```json
{
  "type": "sync.started",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 101,
  "eventId": "5867aa2d-08ad-52cf-a3a4-f419a9260be8",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "from": "2026-12-01T00:00:00Z",
    "to": "2026-12-24T07:30:00Z"
  }
}
```

### sync.progress

Tampilkan jumlah objek yang telah dicocokkan.

```json
{
  "type": "sync.progress",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 102,
  "eventId": "ff19bf8a-2e9f-576c-89da-72d03e95a865",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "processed": 500,
    "expected": 1000
  }
}
```

### sync.completed

Baca snapshot baru dan pertahankan label parsial jika perlu.

```json
{
  "type": "sync.completed",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 103,
  "eventId": "6774d98a-4bc2-5b8b-9a1b-78a8187a5f20",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "matchedThrough": "2026-12-24T07:30:00Z",
    "coverage": "full"
  }
}
```

### sync.failed

Tandai rentang bermasalah dan tawarkan coba lagi.

```json
{
  "type": "sync.failed",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 104,
  "eventId": "ebec79c8-c358-568c-b699-208058923a71",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "code": "HISTORY_UNAVAILABLE",
    "retryable": true
  }
}
```

### connection.changed

Saat offline, bekukan nilai terakhir.

```json
{
  "type": "connection.changed",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 105,
  "eventId": "a201d14a-a2c7-5959-b502-1995e759ebba",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "status": "offline",
    "lastSeen": "2026-12-24T07:30:00Z"
  }
}
```

### order.updated

Muat ulang order. Jangan menghitungnya sebagai trade.

```json
{
  "type": "order.updated",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 106,
  "eventId": "a5605278-8e70-5bac-929d-5c496c70aa18",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "ticket": "85000000000000001",
    "state": "placed"
  }
}
```

### deal.revised

Batalkan cache agregat terdampak dan periksa riwayat revisi.

```json
{
  "type": "deal.revised",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 107,
  "eventId": "6a154771-e481-52c0-a8b6-b767d38e3716",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "ticket": "85000000000000001",
    "revision": 1
  }
}
```

### position.opened

Tambahkan posisi berdasarkan identifier.

```json
{
  "type": "position.opened",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 108,
  "eventId": "9bb622e0-9545-5534-afea-051424b5402d",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "positionRef": "85000000000000001",
    "symbol": "EURUSD",
    "volume": "1.00"
  }
}
```

### position.updated

Perbarui posisi yang ada.

```json
{
  "type": "position.updated",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 109,
  "eventId": "2a18d9f8-268b-57aa-aeaf-9b819d5a503f",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "positionRef": "85000000000000001",
    "sl": "1.09800",
    "tp": "1.10400"
  }
}
```

### position.partial

Pertahankan episode aktif.

```json
{
  "type": "position.partial",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 110,
  "eventId": "1f652177-bab2-54d6-9821-c7c71e068635",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "positionRef": "85000000000000001",
    "remaining": "0.60",
    "bookedNet": "37.00"
  }
}
```

### trade.closed

Muat detail, kalender dan statistik setelah penutupan final.

```json
{
  "type": "trade.closed",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 111,
  "eventId": "5724d480-9300-5b5e-aaf2-82ff71a8d0fa",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "tradeId": "3f41ad83-a380-4d26-988f-5f5838188d37",
    "net": "94.00",
    "currency": "USD"
  }
}
```

### account.updated

Terapkan snapshot akun jika lebih baru.

```json
{
  "type": "account.updated",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 112,
  "eventId": "3c865d0e-796e-5fc8-b364-6dae873dcbb2",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "balance": "1494.00",
    "equity": "1474.00",
    "floating": "-20.00",
    "currency": "USD",
    "asOf": "2026-12-24T07:30:00Z"
  }
}
```

### journal.updated

Tandai konflik bila masih ada perubahan lokal.

```json
{
  "type": "journal.updated",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 113,
  "eventId": "3d5e2945-260c-5575-b1ab-dc0da4c20630",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "tradeId": "3f41ad83-a380-4d26-988f-5f5838188d37",
    "revision": 1
  }
}
```

### risk.warning

Tampilkan peringatan beserta aturan yang dipakai.

```json
{
  "type": "risk.warning",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 114,
  "eventId": "079ad6b3-e3b3-555a-8945-48b6e6e0e4c4",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "ruleId": "3f41ad83-a380-4d26-988f-5f5838188d37",
    "threshold": 100,
    "observed": "3.00"
  }
}
```

### report.ready

Ambil tautan dengan otorisasi baru melalui GET /jobs/{id}.

```json
{
  "type": "report.ready",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 115,
  "eventId": "607bb53a-dadf-5e60-b6eb-db7a125c8660",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "jobId": "3f41ad83-a380-4d26-988f-5f5838188d37"
  }
}
```

### notification.created

Muat pesan dalam aplikasi tanpa memasukkan isinya ke log.

```json
{
  "type": "notification.created",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 116,
  "eventId": "866e594d-d796-5c28-9fc9-9b8af9b8cefd",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "notificationId": "3f41ad83-a380-4d26-988f-5f5838188d37"
  }
}
```

### resync.required

Hentikan replay. Ambil snapshot dan cursor yang baru.

```json
{
  "type": "resync.required",
  "accountId": "3f41ad83-a380-4d26-988f-5f5838188d37",
  "seq": 117,
  "eventId": "dbc83680-8cdd-523f-9ed2-f75a5569f6b7",
  "at": "2026-12-24T07:30:00Z",
  "data": {
    "reason": "cursor_expired"
  }
}
```
