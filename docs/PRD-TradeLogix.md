# TradeLogix — PRD jurnal trading full stack dengan sinkronisasi MetaTrader 5 secara real-time

Versi 1.0, 24 Desember 2026. Rancangan produk. Angka contoh bersifat ilustratif.

## 01. Keputusan rilis pertama

> TradeLogix membantu trader menjawab dua pertanyaan setelah sesi berakhir. Berapa hasil bersih yang benar-benar dibukukan broker? Keputusan mana yang sesuai dengan rencana trading?

Trader sering harus menyatukan laporan terminal, tangkapan layar, dan catatan pribadi. Saat posisi ditutup bertahap, satu keputusan bisa tercatat sebagai beberapa transaksi. Jika deposit ikut dijumlahkan sebagai profit, evaluasi strategi juga keliru.

### Pengalaman yang dituju

Seorang trader menutup 0,40 dari 1,00 lot di MT5. TradeLogix segera menunjukkan sisa 0,60 lot dan hasil yang sudah dibukukan. Trader menambahkan alasan keluar. Setelah sisa posisi ditutup, satu jurnal merangkum seluruh eksekusi, biaya dan catatan itu.

| Keputusan | Spesifikasi rilis |
|---|---|
| Pengguna awal | Trader ritel Indonesia yang memakai MT5 desktop dan mengevaluasi hasil pribadi setiap pekan. |
| Nilai utama | Setiap hasil dapat ditelusuri dari kalender ke jurnal, lalu ke eksekusi broker. Pengguna dapat memeriksa biaya dan sumber waktunya. |
| MVP privat | Satu akun aktif per pengguna, sinkronisasi hanya-baca, dashboard, jurnal, kalender, statistik inti, status koneksi dan ekspor CSV. |
| Pilihan teknis | Expert Advisor (EA) MQL5 di terminal pengguna mengirim data lewat HTTPS. Server menyimpan bukti transaksi sebelum memperbarui antarmuka melalui WebSocket. |
| Batas produk | TradeLogix tidak membuka, mengubah atau menutup order. Tidak ada salin transaksi, sinyal beli/jual, penyimpanan kata sandi broker atau jaminan hasil. |

### Keputusan untuk membuka beta

Tim produk dapat membuka beta setelah tim QA membuktikan bahwa hasil cocok dengan laporan broker pada akun demo netting dan hedging, jurnal tetap utuh setelah pemulihan, serta akses lintas pengguna tertolak. Angka target di dokumen ini masih perlu dibuktikan dalam uji lapangan.

## 02. Pengguna dan ukuran keberhasilan

> Visi produk adalah membuat evaluasi rutin semudah membuka histori akun, dengan rincian yang cukup bagi trader untuk memeriksa setiap angka.

### Tiga persona untuk diuji saat wawancara

| Persona hipotesis | Kendala utama | Tugas yang harus berhasil |
|---|---|---|
| Rani, trader intraday | Sering menutup sebagian posisi dan mencatat hasil dua kali. | Menyelesaikan satu jurnal berisi seluruh eksekusi dalam 60 detik. |
| Dimas, trader paruh waktu | Laptop mati setelah sesi. Ia tak tahu apakah histori terbaru sudah masuk. | Melihat waktu data terakhir, menyambung ulang, lalu memeriksa selisih. |
| Ayu, peserta prop firm | Mengelola lebih dari satu akun dengan jam reset berbeda. | Memisahkan batas rugi dan melihat sumber peringatan untuk setiap akun. |

### Indikator beta selama delapan minggu

| Indikator | Cara mengukur | Sasaran |
|---|---|---|
| Aktivasi 24 jam | Pengguna terverifikasi yang memasangkan akun dan melihat transaksi pertama, dibagi pengguna terverifikasi dengan histori. | ≥ 65% |
| Waktu pemasangan | Median dari buka panduan sampai heartbeat valid pertama, termasuk konfigurasi terminal. | ≤ 10 menit |
| Kebiasaan jurnal | Pengguna dengan transaksi tertutup yang mengulas sedikitnya 3 transaksi atau seluruhnya jika kurang dari 3, per minggu. | ≥ 45% |
| Retensi hari ke-30 | Pengguna aktif awal yang kembali membuka jurnal pada hari 28–34, per kohor yang sudah cukup umur. | ≥ 35% |
| Ketepatan data | Deal yang cocok dengan referensi lengkap dibagi seluruh deal referensi. Selisih materiil menahan rilis. | 100% di uji |

Gunakan peristiwa verified, pairing_started, sync_ready, journal_saved dan review_opened. Keluarkan staf serta data contoh. Ukur juga kegagalan, pengguna tanpa histori dan tingkat putus sambungan. Jangan masukkan komentar, tiket atau nominal ke pelacak produk.

## 03. Cakupan dan urutan rilis

> Prioritas MoSCoW berlaku untuk beta privat. Fitur berbayar dibuka setelah akurasi dan pemulihan terbukti dengan data referensi.

| Prioritas | Kemampuan | Fase |
|---|---|---|
| Must have | Email terverifikasi, pemulihan akun, sesi, profil, kontrol peran, MFA admin, pemisahan data pemilik. | 1 |
| Must have | Pairing, histori awal, posisi, order tertunda, saldo, ekuitas, koreksi, pemulihan, cabut koneksi dan status sinkronisasi. | 2 |
| Must have | Dashboard, detail biaya, jurnal otomatis dan manual, foto sebelum/sesudah, tag, strategi dasar, kalender, filter, CSV dan notifikasi aplikasi. | 3 |
| Should have | Google OAuth, MFA pengguna, beberapa akun simultan, statistik lanjutan, playbook, kalkulator, batas risiko, laporan PDF/XLSX dan impor. | 4 |
| Could have | Pelacakan kebiasaan, laporan AI opsional, Telegram, tantangan prop firm dan ringkasan terjadwal. | 5 |
| Should have | Pembayaran, pembatasan paket, panel operasi, redundansi dan pengujian pemulihan untuk rilis umum. | 6 |
| Won’t have | Eksekusi order, rekomendasi instrumen, aplikasi seluler native, dukungan MT4 dan akses investor untuk melihat jurnal orang lain. | Di luar v1 |

### Batas yang menentukan urutan kerja

Skema mendukung banyak akun sejak fase pertama. Beta membatasi koneksi aktif menjadi satu. Fase 4 menguji isolasi beberapa akun sebelum paket berbayar diaktifkan. Setiap koneksi simultan memakai instans terminal dan EA yang sesuai dengan akun tersebut.

> Jika hasil dari broker belum cocok, tampilkan status “Perlu diperiksa”. Pengguna tetap boleh menulis jurnal. Metrik terdampak, laporan final dan analisis AI ditahan sampai data terverifikasi.

## 04. Peta navigasi dan alur pengguna

> Halaman awal setelah masuk mengikuti keadaan akun. Pengguna baru melihat panduan sambungan. Pengguna lama kembali ke akun dan rentang tanggal terakhir yang masih bisa diakses.

![Ilustrasi flow](gambar/flow.png)

### Alur utama

| Kondisi | Langkah dan hasil |
|---|---|
| Akun baru | Daftar, verifikasi email, pilih bahasa dan zona waktu, lalu pasang EA. Jika belum memakai MT5, pilih jurnal manual dan lanjutkan pemasangan nanti. |
| Impor pertama | Periksa alias, server dan mata uang. Pilih rentang histori. Tampilkan progres per rentang, jumlah deal, data yang perlu diperiksa dan tombol lanjut. |
| Tinjauan harian | Pilih tanggal di kalender, buka transaksi yang belum diulas, baca biaya, unggah gambar, centang aturan dan simpan pelajaran. |
| Gangguan | Buka status akun, lihat tahap terakhir yang berhasil, perbaiki sambungan lalu minta pemeriksaan ulang. Catatan tetap bisa dibaca. |

### Navigasi konsisten

Kelompokkan menu menjadi Ringkasan, Jurnal, Evaluasi dan Akun. Tampilkan pencarian serta pemilih akun di kepala halaman. Di ponsel, gunakan tab Ringkasan, Jurnal, Kalender dan Lainnya. Tautan langsung harus mengembalikan filter setelah pengguna kembali.

## 05. Spesifikasi layar 01–08

> Setiap baris menjelaskan susunan layar dari atas ke bawah. Tindakan utama tersedia dengan papan ketik dan memiliki hasil yang jelas.

| Halaman | Susunan dan tindakan utama | Kondisi khusus |
|---|---|---|
| 01 Beranda / | Manfaat, contoh jurnal, cara kerja EA, privasi, paket, FAQ, lalu “Mulai gratis”. | Semua contoh diberi label ilustrasi. Tampilkan kebutuhan desktop. |
| 02 Masuk /login | Email, sandi, Google, lupa sandi dan tantangan autentikasi jika aktif. | Pesan gagal generik. Kembali ke halaman tujuan yang aman. |
| 03 Daftar /register | Email, sandi, persetujuan versi kebijakan, kirim ulang verifikasi. | Cegah klik ganda. Sediakan hitung mundur untuk kirim ulang. |
| 04 Panduan /start | Bahasa, zona waktu, pilih mode dan petunjuk sambungkan akun. | Simpan langkah terakhir. Akun kosong dapat memakai mode manual. |
| 05 Dashboard /dashboard | Status, pemilih akun, kartu angka, grafik, posisi, aktivitas terkini dan daftar ulasan. | Saat data terlambat, bekukan angka terakhir dan tunjukkan umur data. |
| 06 Jurnal /journal | Pencarian, filter, tabel, status ulasan, tambah manual dan ekspor. | Pisahkan impor broker dan data manual. Kosongkan filter dalam satu aksi. |
| 07 Detail /trades/{id} | Ringkasan, kronologi deal, biaya, gambar, formulir ulasan dan riwayat revisi. | Data broker terkunci. Konflik revisi menampilkan kedua versi. |
| 08 Kalender /calendar | Navigasi bulan, hasil harian, total pekan, peta aktivitas dan daftar tanggal terpilih. | Bedakan tanpa transaksi, impas dan histori belum lengkap. |

### Kriteria interaksi

Mode manual memiliki akun tersendiri. Menghubungkan MT5 tidak menggabungkan transaksi manual secara otomatis. Sebelum berpindah akun, simpan draf atau minta pengguna memilih apakah perubahan boleh dibuang.

## 06. Spesifikasi layar 09–15

| Halaman | Susunan dan tindakan utama | Kondisi khusus |
|---|---|---|
| 09 Analitik /analytics | Filter, ukuran sampel, distribusi, perbandingan segmen dan tabel sumber. | Kelompok kecil diberi peringatan. Pengguna bisa membuka transaksi penyusun angka. |
| 10 Posisi /positions | Posisi aktif, pending order, volume, SL/TP, harga, P/L berjalan dan waktu pembaruan. | Tanpa kontrol eksekusi. Tampilkan “belum diketahui” saat snapshot hilang. |
| 11 Risiko /risk | Batas, pemakaian, kalkulator, paparan terbuka, pelanggaran dan jam reset. | Tandai posisi tanpa SL. Jangan anggap risikonya nol. |
| 12 Strategi /playbook | Daftar strategi, aturan masuk dan keluar, batas risiko, contoh, versi dan hasil. | Versi lama tetap terbaca setelah strategi diperbarui atau diarsipkan. |
| 13 Psikologi /mindset | Suasana hati, kebiasaan, refleksi pra/pasca, pemicu dan ringkasan pekan. | Semua label bisa dikoreksi. Pengguna boleh melewati pertanyaan. |
| 14 Wawasan AI /insights | Persetujuan, pilih periode, jalankan laporan dan periksa transaksi pendukung. | Jika sampel kecil, tampilkan jumlah yang kurang. Sediakan hapus hasil. |
| 15 Laporan /reports | Periode, format, kolom, pratinjau, status pekerjaan dan unduhan. | Tautan kedaluwarsa dapat dibuat ulang setelah otorisasi. |

### Aturan filter bersama

Akun, tanggal, instrumen dan strategi menjadi parameter URL yang dapat dibagikan tanpa kredensial. Periksa akses ulang saat tautan dibuka. Simpan batas waktu sebagai interval yang menyertakan awal dan mengecualikan akhir. Pekan dimulai Senin menurut zona pengguna.

> Saldo, ekuitas dan floating adalah nilai akun. Filter strategi atau simbol hanya mengubah agregat transaksi. Beri label “Seluruh akun” pada kartu yang tidak ikut berubah.

## 07. Spesifikasi layar 16–22

| Halaman | Susunan dan tindakan utama | Kondisi khusus |
|---|---|---|
| 16 Akun trading /accounts | Alias, server tersamarkan, mode, mata uang, status, waktu sukses, sinkronkan dan putuskan. | Konfirmasi putus menyebutkan bahwa histori tetap ada. |
| 17 Hubungkan MT5 /connect | Unduh EA, cek versi, izinkan URL, buat kode, verifikasi identitas akun dan mulai impor. | Tampilkan panduan khusus jika URL ditolak, kode habis atau server berbeda. |
| 18 Notifikasi /notifications | Daftar peristiwa, jenis, tingkat urgensi, waktu dan tandai dibaca. | Klik menuju sumber yang diizinkan. Peristiwa berulang dikelompokkan. |
| 19 Profil /profile | Nama tampilan, bahasa, zona waktu, mata uang tampilan dan pratinjau tanggal. | Perubahan zona membangun ulang agregat kalender tanpa mengubah waktu sumber. |
| 20 Pengaturan /settings | Sesi aktif, MFA, tema, saluran pesan, ekspor data, persetujuan dan hapus akun. | Autentikasi ulang untuk tindakan sensitif. Cabut semua sesi saat reset. |
| 21 Langganan /billing | Kuota, paket, estimasi tagihan, faktur, ubah atau batalkan paket. | Status “menunggu” sampai webhook sah diterima. Histori lama tetap bisa dibaca. |
| 22 Operasi /admin | Antrean, koneksi bermasalah, tiket dukungan, audit dan kontrol fitur. | Akses administratif dengan MFA. Catatan dan gambar pengguna tersembunyi. |

### Peran dan kewenangan

Pemilik mengelola data dan paket sendiri. Petugas dukungan hanya membaca metadata operasional yang disamarkan. Admin operasi dapat menjadwalkan ulang pekerjaan gagal dengan alasan tercatat. Konektor memiliki hak mengirim untuk satu akun. Pekerja latar menjalankan tugas dengan konteks pemilik yang divalidasi ulang.

## 08. Dashboard dan bahasa visual

> Bagian teratas menjawab apakah data masih mutakhir. Setelah itu, pengguna melihat nilai akun, hasil periode dan transaksi yang perlu diulas.

![Ilustrasi dashboard](gambar/dashboard.png)

### Komponen dan perilaku

Ringkasan periode memuat P/L harian, pekanan, bulanan, jumlah trade, win rate, profit factor, rata-rata rasio imbalan terhadap risiko, drawdown maksimum, expectancy serta rentetan menang dan kalah. Grafik dapat beralih antara saldo, ekuitas dan hasil kumulatif.

| Elemen | Ketentuan desain |
|---|---|
| Tema | Inter, latar #0B0F19, panel #111827, aksi #3B82F6, teks #F9FAFB dan #9CA3AF. Tema terang memakai latar putih dan teks #111827. |
| Makna warna | Untung #10B981, rugi #EF4444, peringatan #F59E0B. Sertakan tanda +/−, ikon dan teks. Sesuaikan kontras untuk tulisan kecil. |
| Responsif | Grid 12 kolom di desktop, 4 di ponsel. Sidebar dapat dilipat. Kartu radius 12 px, skala jarak 8 px, animasi 150 ms dengan opsi kurangi gerak. |
| Keadaan layar | Kerangka saat memuat, panduan jika kosong, coba lagi jika gagal. Pesan singkat untuk sukses dan banner tetap untuk gangguan data. |

Gunakan bahasa Indonesia dan Inggris. Format nilai mengikuti lokal, sedangkan kode mata uang selalu terlihat. Sasaran aksesibilitas mengikuti WCAG 2.2 AA [18].

## 09. Jurnal, bukti dan kalender

> Di layar detail, kronologi eksekusi dan hasil broker tetap terbaca sambil pengguna menulis refleksi. Perubahan pada jurnal tidak boleh mengubah angka sumber.

![Ilustrasi journal](gambar/journal.png)

### Isi dan siklus jurnal

| Bagian | Persyaratan |
|---|---|
| Sebelum transaksi | Strategi dan versi, setup, kondisi pasar, sesi, alasan masuk, risiko awal, rencana keluar, daftar periksa, emosi dan gambar sebelum masuk. |
| Sesudah transaksi | Alasan keluar, kesalahan, emosi, label, nilai 1–5, pelajaran, catatan pribadi dan gambar sesudah. Semua opsional untuk draf. |
| Penyimpanan | Simpan otomatis setelah jeda 2 detik. Status “Diulas” memerlukan pelajaran atau alasan keluar. Nomor revisi mencegah tab lama menimpa perubahan. |
| Manual | Buat, ubah dan hapus dengan konfirmasi. Tolak volume ≤ 0 dan waktu keluar sebelum masuk. Tandai data buatan pengguna pada setiap ekspor. |

### Kalender sebagai pintu masuk

Setiap tanggal menampilkan P/L buku, jumlah trade selesai dan win rate menurut waktu setempat. Detail memisahkan biaya posisi aktif dan hasil trade tertutup. Tampilkan total pekan, ringkasan bulan serta peta intensitas berdasarkan jumlah trade. Hari impas diberi angka 0. Hari tanpa aktivitas ditandai dengan teks kosong yang dapat dibaca pembaca layar.

## 10. Pilihan konektor dan batas layanan

> Gunakan EA MQL5 di terminal milik pengguna untuk beta dan sebagai jalur utama produksi. Pengguna yang membutuhkan sinkronisasi terus-menerus dapat menjalankan terminal di VPS sendiri.

| Pilihan | Ketergantungan dan akses | Biaya dan latensi | Penerapan dan skala |
|---|---|---|---|
| EA MQL5 [1–3] | Terminal aktif. Token unggah per akun. Kredensial broker tetap lokal. | Tidak menganggarkan biaya API pihak ketiga. Potensi jeda saat HTTPS menunggu. | Perlu instalasi dan pembaruan EA. Beban terminal tersebar di pengguna. |
| Python MT5 [8] | Proses Python terhubung langsung ke terminal lokal. Harus mengisolasi setiap akun. | Tambahan proses dan interval polling. Biaya mengikuti host. | Mudah untuk pembanding uji. Lebih banyak komponen untuk dipasang pengguna. |
| MetaApi [9] | API vendor dengan REST dan WebSocket. Periksa hak akses, kebijakan data dan cakupan broker. | Harga per layanan perlu penawaran. Latensi perlu diuji per wilayah. | Mempermudah operasi terminal bagi pengguna. Terikat kuota dan ketersediaan vendor. |
| Terminal di VPS | VPS adalah lokasi menjalankan EA atau Python. Pengelola host mengamankan sesi terminal. | Biaya host berulang. Jarak ke server broker memengaruhi jeda. | Membantu operasi 24 jam. Perlu pemantauan, isolasi, restart dan pembaruan. |

### Kewajiban yang terlihat sejak awal

Untuk akses hanya-baca, anjurkan login investor di terminal khusus jika tersedia [7]. EA TradeLogix tidak mengirim order dan tidak menerima perintah trading. Audit kode rilis harus memastikan tidak ada pemanggilan fungsi eksekusi atau impor DLL.

> Menutup browser tidak menghentikan impor. Menutup terminal, melepas EA atau putus dari broker menghentikan pembaruan sumber. Server aplikasi yang aktif tidak dapat menggantikan terminal tersebut.

## 11. Pemasangan dan status koneksi

### Pemasangan satu akun

| No. | Tindakan pengguna | Respons sistem |
|---|---|---|
| 1 | Masuk, pilih Hubungkan MT5 dan beri alias. | Tampilkan versi EA, asal unduhan, checksum rilis dan prasyarat terminal desktop. |
| 2 | Pasang EA pada satu chart. Tambahkan domain HTTPS ke daftar WebRequest yang diizinkan di Tools, Options, Expert Advisors [2]. | Jalankan uji sambungan tanpa kredensial broker. Beri pesan khusus jika terminal tidak terhubung, URL belum diizinkan atau versi usang. |
| 3 | Salin kode sekali pakai yang berlaku 5 menit ke EA. | Cocokkan kode, batas percobaan, server dan akun. Tampilkan identitas tersamarkan untuk dikonfirmasi di web sebelum mengizinkan unggahan. |
| 4 | Konfirmasi akun dan periode. | Ikat token ke perangkat dan satu akun. Tarik histori yang tersedia, ambil posisi/order aktif dan saldo, lalu verifikasi ringkasan. |
| 5 | Periksa ringkasan dan buka jurnal. | Simpan cakupan histori, jumlah deal dan waktu terakhir cocok. Tawarkan impor lanjutan jika histori parsial. |

### Status yang dihitung server

| Status | Pemicu dan tindakan |
|---|---|
| Menunggu / impor | Belum dikonfirmasi atau rekonsiliasi awal berjalan. Tampilkan kemajuan, hindari grafik seolah final. |
| Tersambung | Heartbeat setiap 5 detik, usia ≤ 15 detik, terminal tersambung ke broker [10], tidak ada celah aktif. |
| Tertunda | Usia heartbeat > 15 hingga 60 detik, data melewati ambang segar, atau backlog masih diproses. Tampilkan waktu data terbaru. |
| Terputus | Lebih dari 60 detik tanpa heartbeat atau terminal melaporkan broker terputus. Bekukan nilai dan beri panduan. |
| Perlu diperiksa | Identitas salah atau rekonsiliasi gagal. Karantina data terkait. Token dicabut selalu berarti terputus sampai pemasangan baru. |

## 12. Pengiriman dan pemulihan data

> Peristiwa MT5 dapat tiba di luar urutan dan antrean terminal hanya memuat 1.024 transaksi [1]. Jadikan notifikasi sebagai pemicu pemeriksaan. Simpan hasil pembacaan ulang sebagai bukti transaksi.

### Dari terminal sampai dashboard

| Tahap | Aturan implementasi |
|---|---|
| Tangkap | OnTradeTransaction hanya mencatat identitas yang berubah dan penanda perlu dibaca ulang. Jangan mengirim HTTP atau memindai histori di callback. |
| Baca dan kirim | OnTimer memeriksa antrean tiap 250 ms sebagai sasaran. Gabungkan perubahan akun maksimal sekali per detik. WebRequest bersifat sinkron [2, 3]. Batasi waktu tunggu normal 800 ms dan ukur penundaan. |
| Simpan | Kirim hingga 100 objek atau 256 KiB per batch. Server memvalidasi pemilik, versi, urutan dan isi. Simpan batch serta tugas outbox dalam satu transaksi sebelum memberi tanda terima. |
| Proses | Pekerja per akun memperbarui catatan sumber, menyusun trade, menghitung ulang hari terdampak dan menyimpan peristiwa keluaran. Terbitkan ke WSS hanya setelah commit. |
| Pulihkan | Simpan batch belum diakui dalam antrean lokal terbatas. Ulangi setelah 1, 2, 4, 8 hingga 60 detik dengan variasi acak. Hormati Retry-After. Hentikan saat token dicabut. |

### Histori awal dan pemeriksaan silang

Gunakan HistorySelect dalam rentang waktu server broker [4]. Impor 90 hari terakhir secara baku dalam potongan harian. Ambil histori lebih lama jika dipilih. Pindai ulang posisi yang dibuka sebelum jendela awal. Tandai awal yang tidak dapat ditemukan sebagai histori parsial.

Setelah tersambung kembali, baca dari checkpoint lengkap terakhir dikurangi 10 menit. Cocokkan daftar tiket, volume, hasil dan biaya terhadap sumber. Periksa ulang 24 jam setiap 15 menit, 30 hari setiap malam dan rentang pilihan saat pengguna meminta. Proses histori besar terpisah dari antrean perubahan terbaru.

> Checkpoint hanya bergerak setelah semua batch rentang berhasil diproses. Jika antrean lokal penuh, simpan penanda celah dan mulai rekonsiliasi. Jangan membuat ulang ekuitas intrahari yang tidak pernah direkam.

## 13. Identitas, urutan dan koreksi

### Model kebenaran transaksi

| Objek | Kunci, fungsi dan penanganan perubahan |
|---|---|
| Akun | Pemilik + identitas server broker + login. Simpan identitas sensitif terlindungi. Tolak unggahan jika terminal berganti akun. Satu pengirim aktif per akun. |
| Order [11] | Kunci akun dan order ticket. Simpan jenis, status, simbol, volume awal dan tersisa, harga, SL/TP, waktu dan magic. Order tertunda yang batal bukan trade. |
| Deal [5] | Kunci akun dan deal ticket. Rekam order ticket, position ID, entry, jenis, volume, harga, waktu milidetik, profit, komisi, swap, fee, magic dan komentar. |
| Posisi [6] | Kunci akun dan POSITION_IDENTIFIER. Simpan ticket terbaru terpisah, harga rata-rata, volume, arah, SL/TP dan floating. Ticket dapat berubah selama siklus posisi. |
| Trade jurnal | Episode eksposur dari nol sampai kembali nol atau berbalik arah. Ikat ke deal pembuka dan bagian eksekusi yang stabil. Satu deal dapat dialokasikan ke dua episode. |
| Snapshot [12] | Saldo, ekuitas, profit akun, kredit, mata uang, presisi dan waktu pengamatan. Status belum tersedia berbeda dari nilai nol. |

### Duplikasi, data terlambat dan pembatalan

Gabungkan batch menurut koneksi, generasi dan nomor urut. Kunci yang sama dengan isi sama mengembalikan tanda terima semula. Isi berbeda dengan kunci sama menghasilkan 409 dan pemeriksaan. Versi observasi lebih lama tidak boleh menimpa snapshot baru.

Untuk koreksi tiket yang sama, simpan revisi sumber beserta jejak audit. Tangani deal yang dibatalkan dan entri kompensasi secara terpisah. Hitung ulang sejak perubahan paling awal. Jangan menghapus catatan karena satu pembacaan kosong.

> Jika koreksi memecah trade yang sudah diulas, pertahankan catatan asli dan minta pemilik menautkannya ulang saat pemetaan tidak pasti. Simpan alasan dan riwayat perpindahan.

## 14. Posisi parsial dan pembalikan arah

> Dalam mode hedging, beberapa posisi pada simbol yang sama dapat hidup bersamaan. Dalam mode netting, satu simbol memiliki satu posisi bersih [13]. Simbol saja tidak cukup untuk mengaitkan jurnal.

### Contoh A. Satu trade dengan dua kali penutupan

| Deal ilustratif | Lot | Bruto USD | Biaya USD | Sisa dan hasil |
|---|---|---|---|---|
| Beli masuk | 1,00 | 0,00 | −2,00 | 1,00 terbuka |
| Jual sebagian | 0,40 | +40,00 | −1,00 | 0,60 terbuka |
| Jual sisanya | 0,60 | +60,00 | −3,00 | 0,00 selesai |
| Jumlah |   | +100,00 | −6,00 | +94,00 bersih |

Pada penutupan pertama, P/L buku kumulatif adalah −2 + 40 − 1 = USD 37. Jumlah trade tertutup masih nol. Setelah penutupan kedua, catat satu kemenangan USD 94. Biaya terakhir mencakup komisi USD 2 dan swap USD 1. Pengiriman ulang ketiga deal tidak mengubah hasil.

### Contoh B. Netting berbalik arah

Posisi beli 1,00 lot diikuti jual 1,40 lot dengan DEAL_ENTRY_INOUT. Alokasikan 1,00 lot sebagai penutupan, lalu 0,40 lot sebagai pembukaan jual pada episode baru. POSITION_IDENTIFIER dapat tetap sama [6]. Tautkan dua alokasi ke satu bukti deal.

Jika komisi USD 7 berlaku atas keseluruhan volume, alokasikan USD 5 dan USD 2. Tempatkan profit terealisasi pada bagian penutup. Gunakan rincian broker jika tersedia dan tandai biaya proporsional sebagai estimasi. Jumlah alokasi harus sama dengan nilai sumber.

### Contoh C. Hedging dan close-by

Dua posisi EURUSD berlawanan tetap memiliki jurnal terpisah. Pada OUT_BY, pertahankan setiap deal menurut ID posisinya. Gunakan P/L yang benar-benar dilaporkan untuk tiap sisi. Jangan membuat laba cermin. Bila urutan eksekusi tak bisa dipastikan, minta data pembanding sebelum merilis statistik.

## 15. Saldo, waktu dan dasar perhitungan

> Dua laporan memakai dasar waktu berbeda. P/L buku mengikuti kapan broker mencatat uang. Statistik trade mengikuti kapan seluruh episode berakhir. Keduanya perlu label yang jelas.

| Ukuran | Definisi yang mengikat implementasi |
|---|---|
| P/L buku periode | Jumlah profit + komisi + swap + fee bertanda dari deal trading pada periode, ditambah biaya trading mandiri yang terverifikasi sekali saja. Keluarkan arus modal. |
| Hasil trade tertutup | Jumlah seluruh alokasi bersih dari episode selesai, termasuk biaya masuk di hari lain. Agregasikan menurut waktu selesai dan tampilkan biaya belum teralokasi secara terpisah. |
| Saldo dan ekuitas | Baca nilai terakhir ACCOUNT_BALANCE dan ACCOUNT_EQUITY. Floating memakai ACCOUNT_PROFIT [12]. Tampilkan kredit terpisah. Jangan menambahkan floating ke ekuitas lagi. |
| Arus nontrading | Petakan deposit, penarikan, kredit, bonus, koreksi dan biaya berdasarkan jenis serta aturan broker terversi. BALANCE saja belum cukup untuk memastikan deposit. Minta konfirmasi untuk entri ambigu. |
| Rekonsiliasi | Saldo akhir dikurangi saldo awal harus cocok dengan P/L buku ditambah perubahan saldo nontrading. Bandingkan di waktu potong identik. Selisih lebih dari satu unit terkecil memicu pemeriksaan. |

### Contoh yang dapat direproduksi

Saldo awal USD 1.000, deposit USD 500, hasil bersih USD 94 dan penarikan USD 100 memberi saldo akhir USD 1.494. Jika floating −20 tanpa kredit atau penyesuaian lain, ekuitas ilustratif USD 1.474. Dashboard tetap menunjukkan P/L buku +94.

### Waktu dan presisi

Simpan waktu broker asli, offset yang berlaku saat itu, dasar konversi dan waktu UTC. Simpan zona tampilan IANA seperti Asia/Jakarta. Jika offset historis atau jam ganda DST belum jelas, minta pemetaan, tandai tanggal belum pasti dan tahan agregat harian terkait.

Kirim tiket dan desimal sebagai string. Hitung dengan desimal presisi tinggi. Bulatkan hanya saat menampilkan sesuai presisi mata uang. Pisahkan agregat lintas mata uang. Preferensi tampilan tidak mengubah mata uang sumber.

## 16. Statistik yang dapat dihitung ulang

> Contoh uji memakai lima trade selesai berurutan dengan hasil bersih dalam USD sebesar +100, −40, +60, 0 dan −20. Semua metrik menampilkan periode, jumlah sampel dan dasar hitung.

| Metrik | Rumus dan sumber | Hasil contoh |
|---|---|---|
| Jumlah dan hasil | N = jumlah episode selesai. Jumlahkan hasil bersih x dari setiap episode. | 5 trade, +100 USD |
| Win rate | 100 × jumlah x positif / N. Impas termasuk penyebut dan dilaporkan tersendiri. | 2 / 5 = 40%, 1 impas |
| Profit factor | Jumlah x positif dibagi nilai absolut jumlah x negatif. | 160 / 60 = 2,67 |
| Expectancy | Jumlah x dibagi N. Gunakan mata uang akun per trade. | 100 / 5 = 20 USD |
| Rata-rata untung dan rugi | Jumlah hasil tiap kelompok dibagi jumlah anggotanya. Pertahankan tanda rugi. | +80 dan −30 USD |
| Terbaik dan terburuk | Nilai terbesar dan terkecil. Buka semua trade yang seri. | +100 dan −40 USD |
| Rentetan | Urutkan menurut waktu tutup lalu ID. Hitung rentetan terpanjang per tanda. Impas memutus rentetan. | Menang 1, kalah 1 |
| Rasio rencana | Imbalan ke TP dibagi risiko ke SL saat masuk dalam mata uang akun. Rata-ratakan rasio yang valid. | Target 90, risiko 30 menghasilkan 3R |
| R aktual | Hasil bersih dibagi risiko uang awal yang tersimpan, sebelum SL diubah. | 60 / 30 = +2R |
| Durasi dan harga | Tutup terakhir dikurangi buka pertama. Harga rata-rata masuk atau keluar = jumlah (harga × lot) dibagi jumlah lot sisi tersebut. | 09.15–10.00 = 45 menit |

Tanpa sampel valid atau pembagi nol, tampilkan “Tidak tersedia” beserta alasan. Tanpa kerugian, profit factor bertuliskan “Belum ada rugi”. Jangan mengganti nilai hilang dengan nol. Definisi berbasis episode TradeLogix dapat berbeda dari ringkasan deal MT5 [14, 17].

## 17. Imbal hasil dan penurunan modal

### Kurva yang netral terhadap setoran

Gunakan nilai ekuitas tepat sebelum dan sesudah arus dana eksternal untuk memecah periode. Pada setiap subperiode tanpa arus, r = ekuitas akhir / ekuitas awal − 1. Gabungkan dengan mengalikan semua (1 + r) lalu kurangi 1. Jika titik potong hilang atau modal awal tidak positif, tandai hasil tidak tersedia.

Contoh, ekuitas 1.000 naik ke 1.100. Setelah deposit 500, ekuitas 1.600 naik ke 1.680. Imbal hasil periode = 1,10 × 1,05 − 1 = 15,5%. Indeks bernilai awal 100 menjadi 115,5. Gunakan cara yang sama untuk hasil bulanan.

| Metrik | Rumus yang dipakai produk | Contoh |
|---|---|---|
| Drawdown | Untuk indeks ekuitas I, puncak P adalah maksimum berjalan. DD = (P − I) / P. Ambil DD terbesar dan catat rentang waktunya. | 100, 120, 90, 110 memberi 25%. |
| Recovery factor | Hasil bersih buku / penurunan nominal maksimum kurva saldo bersih arus modal. Gunakan periode dan mata uang identik. | Profit 100 dan penurunan 40 memberi 2,5. |
| Sharpe | Rata-rata return harian berlebih / simpangan baku sampel × √252. Tetapkan tingkat bebas risiko harian 0 untuk v1. | Contoh 30 hari di bawah memberi 4,17. |
| Sortino | Rata-rata (r − target) × √252 dibagi akar rata-rata kuadrat min(0, r − target) di semua hari. Target baku 0. | Sampel yang sama memberi 9,17. |

### Syarat kualitas

Untuk kedua rasio, contoh uji mengulang +2%, −1%, 0% sebanyak 10 kali. Pakai minimal 30 hari perdagangan lengkap dengan kalender pasar terdefinisi. Hari tanpa observasi tidak otomatis bernilai nol. Rasio dengan penyebut nol tidak diterbitkan.

Grafik saldo dan ekuitas memakai titik aktual. Simpan nilai teramati setiap menit serta saat perubahan material. Tampilkan jeda dan resolusi. Drawdown teramati bisa melewatkan penurunan di antara dua sampel. Hindari klaim sebagai drawdown tick demi tick.

## 18. Strategi, segmentasi dan psikologi

### Perbandingan yang bisa ditelusuri

Kelompokkan episode selesai berdasarkan simbol, versi strategi, sesi pembukaan, hari, jam, arah long/short, emosi dan ukuran lot. Setiap kelompok menyajikan N, persentase sampel berlabel, P/L bersih, win rate, expectancy dan daftar sumber. Dua trade +100 dan −40 pada sesi yang sama menghasilkan N = 2, win rate 50% dan expectancy 30.

| Fitur | Aturan produk |
|---|---|
| Sesi dan waktu | Definisikan nama, zona IANA, jam mulai dan akhir termasuk sesi lintas tengah malam. Jika tumpang tindih, gunakan prioritas setelan. Sisakan kategori di luar sesi. |
| Lot dan durasi | Kelompokkan volume pembukaan menurut langkah instrumen. Histogram waktu tahan memakai < 5, 5–< 30, 30–< 120 dan ≥ 120 menit. Tampilkan median. |
| Distribusi R | Pisahkan R aktual dari rasio rencana. Buat kelas < −1R, −1 hingga < 0, 0 hingga < 1, 1 hingga < 2 dan ≥ 2. Pisahkan data tak lengkap. |
| Playbook | Versikan aturan masuk, keluar dan risiko, checklist serta gambar referensi. Bandingkan strategi pada akun dan periode yang sama. Urutkan menurut expectancy jika N ≥ 30 per versi. |
| Emosi dan kebiasaan | Pilih suasana sebelum/sesudah, takut, serakah, FOMO atau label sendiri. Catat refleksi harian dan berapa hari target kebiasaan dipenuhi. |

### Disiplin dan dugaan pola

Skor disiplin = 100 × aturan yang dipenuhi / aturan relevan yang terjawab. Jika 4 dari 5 dipenuhi, skor 80. Tampilkan pula jumlah belum dijawab. Checklist kosong tidak diberi skor.

Tandai kemungkinan trading balas dendam bila posisi baru muncul dalam 10 menit setelah rugi dan volumenya lebih dari 1,5 kali median 20 trade terakhir pada simbol yang sama. Jika sampel kurang, jangan simpulkan. Pengguna dapat menolak label. Overtrading mengacu pada batas frekuensi yang disetel sendiri.

## 19. Risiko dan tantangan prop firm

> Kalkulator menghasilkan simulasi. Seluruh batas risiko bersifat peringatan. Pengguna tetap mengendalikan keputusan dan eksekusi di terminal.

### Contoh perhitungan ukuran posisi

Dengan ekuitas USD 10.000 dan batas 0,5%, anggaran risiko USD 50. Perkiraan kerugian satu lot hingga SL sebesar USD 230 ditambah estimasi biaya USD 10. Dengan langkah 0,01 lot, bulatkan 50 / 240 ke bawah menjadi 0,20 lot. Estimasi risiko USD 48.

Gunakan metadata kontrak yang masih berlaku, nilai tick rugi dan jarak harga dalam tick untuk instrumen linear. Bandingkan dengan OrderCalcProfit pada terminal demo [15]. Batasi volume mengikuti minimum, maksimum dan langkah broker [16]. Tolak hasil di bawah minimum, arah SL salah, kurs hilang atau instrumen yang belum didukung. Jelaskan risiko gap dan slippage.

| Kontrol | Aturan dan contoh pemicu |
|---|---|
| Kerugian harian dan pekanan | Pilih dasar saldo atau ekuitas, jam reset dan zona. Kerugian = maks(0, nilai awal + arus eksternal bersih − nilai sekarang). Dari 10.000 ke 9.700 tanpa arus berarti 3%. |
| Drawdown maksimum | Pilih batas tetap dari modal awal atau mengikuti puncak terkoreksi arus. Simpan metode dan nilai acuan di setiap pelanggaran. |
| Jumlah dan paparan | Hitung episode dibuka per hari. Tambah volume dalam episode tidak membuat trade baru. Jumlahkan perkiraan risiko ke SL tanpa menghapus risiko posisi berlawanan. Tandai paparan parsial bila SL hilang. |
| Peringatan | Kirim sekali per aturan, periode dan ambang 80% serta 100%. Catat nilai, versi aturan, waktu, bukti dan status dibaca. Tunda jika data basi. |
| Tantangan prop firm | Pengguna menentukan target, hari minimum, zona, jam reset, biaya, floating dan formula batas. Simpan salinan aturan. Jika dasar tidak diketahui, status kelulusan tidak tersedia. |

## 20. Laporan, notifikasi dan AI

### Laporan dan impor

| Fungsi | Perilaku |
|---|---|
| Ekspor | Laporan harian, pekanan, bulanan atau khusus. CSV UTF-8 untuk data mentah, XLSX dengan lembar ringkasan dan detail, PDF dengan grafik dan asumsi. |
| Keandalan | Bekukan filter, zona, mata uang, revisi sumber dan versi rumus di awal pekerjaan. Cantumkan cakupan histori. Cocokkan total dengan dashboard pada revisi yang sama. |
| Impor | CSV maksimal 10 MB atau 50.000 baris. Petakan kolom, tanggal dan desimal. Tampilkan pratinjau serta kesalahan per baris. Impor hanya ke akun manual dan tolak baris duplikat. |
| Privasi | Sertakan catatan pribadi hanya atas pilihan pengguna. Netralisasi teks yang dapat memicu formula spreadsheet. Unduh melalui tautan privat 5 menit. Hapus berkas setelah 24 jam. |

### Notifikasi yang dapat dikendalikan

Pemberitahuan dalam aplikasi mencakup pembukaan, penutupan, pelanggaran, koneksi putus, sinkronisasi gagal dan pulih. Email dan Telegram memerlukan persetujuan per saluran serta verifikasi tujuan. Hormati jam tenang dan sediakan putus tautan. Sembunyikan nominal di luar aplikasi secara baku. Jangan memutar ulang notifikasi historis saat impor.

### Wawasan AI opsional

Gunakan agregat yang telah dihitung server dan referensi trade tersamarkan. Perlu persetujuan terpisah dan minimal 30 trade selesai terverifikasi. Kecualikan gambar, identitas, teks bebas dan data pihak lain. Tampilkan periode, N, kelompok pembanding dan bukti untuk setiap klaim.

Contoh keluaran yang dapat diterima adalah “Dari 40 trade, 12 dibuka setelah batas frekuensi harian terlampaui. Tinjau 12 entri tersebut sebelum memperbarui checklist.” Tolak angka yang tidak cocok, arahan transaksi dan jaminan profit. Saat layanan AI gagal, laporan statistik tetap tersedia.

## 21. Batas sistem dan aliran data

> Backend memakai satu aplikasi modular, satu proses pekerja terpisah dan satu basis data utama. Pemisahan ini menjaga penerimaan transaksi tetap tersedia ketika pembuatan laporan memakan waktu.

![Ilustrasi arch](gambar/arch.png)

### Tanggung jawab layanan

| Komponen | Kontrak |
|---|---|
| Web dan identitas | Next.js menampilkan data dan meneruskan sesi melalui domain yang sama. Supabase Auth menangani identitas. NestJS memvalidasi subjek, status sesi dan hak akses pada setiap permintaan. |
| API dan basis data | Simpan batch dan outbox secara atomik. PostgreSQL adalah sumber data permanen. Redis membantu antrean dan distribusi pesan. Kehilangan cache tidak boleh menghilangkan deal. |
| Pekerja | BullMQ menjadwalkan normalisasi, rekonsiliasi, agregasi, ekspor dan notifikasi. Serialisasi penulisan per akun. Pulihkan pekerjaan yang belum selesai dari outbox. |
| Distribusi | Gateway WSS meneruskan perubahan per akun. Jika nomor urut melompat, ambil keadaan terbaru lewat REST. Berkas berada di penyimpanan privat. |

### Batas kepercayaan

Semua data terminal berasal dari klien pengguna. Validasi dan rekonsiliasi membuat jurnal lebih konsisten, tetapi tidak membuktikan independensi laporan broker. Jangan gunakan ekspor sebagai sertifikasi kinerja pihak ketiga.

## 22. Teknologi dan struktur repositori

| Lapisan | Pilihan dan alasan |
|---|---|
| Runtime | Node.js 24 LTS, TypeScript 5.9, ESM dan pnpm workspace. Pasang patch keamanan yang masih didukung. Kunci semua versi di lockfile [19–21]. |
| Antarmuka | Next.js 16 App Router, React 19, Tailwind CSS 4, shadcn/ui dan Lucide. Gunakan TanStack Query 5 untuk data server, React Hook Form 7 dan Zod 4 untuk validasi. |
| Visualisasi | Recharts 3 untuk kurva, batang dan distribusi. URL menyimpan filter. Tunda pustaka grafik harga dan store global sampai dibutuhkan. |
| API dan tugas | NestJS 11 dengan adaptor WebSocket ws, REST JSON berversi, Redis 7.4 dan BullMQ 5. Proses API dan worker dibangun dari paket domain yang sama. |
| Data | PostgreSQL 17, Prisma ORM 7 dengan adapter pg, konfigurasi terpisah dan keluaran klien eksplisit [21, 22]. Supabase Auth dan Storage privat mengurangi komponen terpisah. |
| Konektor | EA MQL5 untuk jalur produksi. Catat build terminal dan kompilator pada setiap rilis. Python MT5 hanya alat validasi opsional di host uji. |
| Operasi | Docker Compose untuk lokal dan pilot, Nginx untuk HTTPS dan upgrade WSS, GitHub Actions untuk pemeriksaan serta rilis. Frontend dan API memakai satu domain. |

### Monorepo yang disarankan

apps/web, apps/api dan apps/worker memisahkan antarmuka, endpoint dan pekerjaan latar. connectors/mt5 memuat EA serta kontrak versi. packages/domain, packages/contracts dan packages/ui berbagi rumus, tipe dan komponen. packages/db menyimpan skema serta migrasi.

infra memuat Compose, Nginx dan konfigurasi deploy. tests memisahkan fixture broker, kontrak, integrasi, beban dan E2E. docs menyimpan PRD, diagram dan panduan insiden.

> Versi tersebut merupakan baseline desain. Sebelum rilis, jalankan build bersih, validasi Prisma, migrasi uji, kontrak API, pemeriksaan dependensi dan E2E lintas browser pada kombinasi versi yang dikunci.

## 23. Model data dan retensi

![Ilustrasi model](gambar/model.png)

| Kumpulan data | Kunci dan ketentuan |
|---|---|
| Identitas | users.id sama dengan subjek penyedia identitas. Satu profil per pemilik. Nomor akun tersamarkan di UI. Setiap akses objek diuji terhadap pemilik. |
| Sumber | orders dan deals unik per akun dan tiket. positions unik per akun dan identifier. Simpan revisi sumber untuk membedakan pembatalan dan pengiriman ulang. |
| Turunan | trade_allocations menghubungkan deals dan trades. Statistik harian unik per akun, tanggal, zona dan versi rumus. Perbarui hari lama dan baru saat waktu dikoreksi. |
| Catatan | Kunci trade_journals permanen. Satu ulasan aktif per trade. Tag banyak-ke-banyak. Gambar disimpan sebagai object key privat. Jangan ikut menghapus catatan saat proyeksi diganti. |
| Operasi | Catat generasi pengirim, urutan batch, waktu berhasil terakhir, kesalahan tersamarkan dan cursor WSS. Jadwalkan ulang dari checkpoint terakhir yang lengkap. |

### Retensi awal yang perlu disahkan sebelum rilis umum

Riwayat dan jurnal mengikuti masa aktif akun. Simpan snapshot satu menit selama 90 hari dan ringkasan harian sesudahnya. Batch mentah 30 hari, log teknis 30 hari dan audit terbatas 180 hari. Tinjau aturan pajak, penghapusan dan lokasi penyimpanan dengan penasihat yang relevan sebelum menagih pengguna.

Kamus data pada lampiran menjabarkan kolom, default, relasi, indeks dan batas unik. Gunakan migrasi SQL tambahan untuk kebijakan baris, batas nilai dan kepemilikan lintas relasi.

## 24. Kontrak REST dan WebSocket

> Semua rute berawalan /v1 adalah rancangan API TradeLogix. Terminal MT5 menggunakan fungsi MQL5 yang didokumentasikan untuk membaca data lokal.

| Kontrak | Ketentuan |
|---|---|
| Permintaan | HTTPS JSON, UUID untuk ID internal, tiket dan desimal berbentuk string. Waktu RFC 3339 dalam UTC. Daftar menggunakan cursor buram dan limit 1–100. |
| Sesi | Cookie Secure, HttpOnly dan SameSite. Validasi Origin dan token CSRF untuk mutasi dari web. Konektor memakai bearer token terbatas dan tidak menerima sesi web. |
| Mutasi | Gunakan Idempotency-Key pada pembuatan dan pekerjaan asinkron. Nomor revisi untuk perubahan jurnal. Status 201 berarti dibuat, 202 berarti diterima untuk diproses. |
| Kesalahan | 400 format, 401 sesi, 403 hak, 404 objek tak terlihat, 409 konflik, 413 ukuran, 422 aturan data, 429 kuota dan 503 sementara. Respons berisi code, message dan requestId. |
| Pembacaan | GET /accounts/{accountId}/overview mengembalikan ringkasan, asOf, status, currency dan cursor. Filter diotorisasi pada server. Klien membuang data akun lama saat beralih. |
| Unggahan | POST /connector/batches dengan kunci unik, generasi, nomor batch, jenis perubahan dan daftar objek. Tanda terima menyatakan tersimpan. Tunggu sync.completed untuk hasil rekonsiliasi. |

### Protokol siaran

Buka /v1/live melalui WSS setelah sesi valid. Kirim subscribe dengan accountId dan afterSeq dari snapshot. Server mengecek kepemilikan sebelum berlangganan dan setiap kali izin berubah. Urutan event keluar berbeda dari urutan batch masuk.

Klien mengabaikan duplikat dan meminta ulang jika ada celah. Simpan peristiwa 15 menit atau 10.000 pesan terakhir per akun, mana yang tercapai dahulu. Jika cursor terlalu lama, kirim resync.required dan baca ulang snapshot. Tutup kanal saat sesi dicabut.

> Contoh pesan dan skema setiap operasi REST, termasuk parameter, body, status dan galat, tersedia dalam kontrak OpenAPI serta katalog peristiwa di lampiran teknis.

## 25. Identitas, privasi dan isolasi

### Perlindungan berlapis

| Area | Kontrol wajib |
|---|---|
| Identitas | Gunakan penyedia autentikasi untuk verifikasi email, Google OAuth dengan PKCE, reset sekali pakai dan TOTP [23]. Wajibkan MFA untuk admin. Reset membatalkan sesi lama. |
| Sesi dan akses | Token akses 15 menit, rotasi refresh dengan deteksi penggunaan ulang. Batas sesi 30 hari. Minta login ulang untuk penghapusan, ganti MFA, ekspor lengkap dan pembuatan token. |
| Pemisahan akun | Periksa pemilik di setiap rute dan topik WSS [24, 25]. Aktifkan RLS dengan kebijakan tolak bawaan. Gunakan peran runtime tanpa BYPASSRLS dan tanpa kepemilikan tabel [26]. |
| Konektor | Kode pasangan sekali pakai, token acak per perangkat, simpan hanya hash di server. Rotasi 30 hari dan pencabutan segera. Batasi akses berkas token pada OS. Redaksi kode, login dan komentar di log. |
| Masukan | Query berparameter, daftar kolom yang boleh diubah, batas ukuran, enkode teks pengguna, CSP dan larangan HTML bebas. Cegah CSRF dan XSS. Tolak properti eksekusi pada konektor. |
| Gambar [27] | JPEG, PNG atau WebP hingga 5 MB per berkas dan 10 gambar per jurnal. Validasi isi, resolusi, pindai, hapus EXIF dan terbitkan ulang gambar aman. Blokir akses saat karantina. |
| Rahasia | TLS untuk koneksi, enkripsi disk, objek dan cadangan. Simpan kunci di pengelola rahasia per lingkungan. Rotasi dan catat perubahan. Jangan menyimpan rahasia di source control. |

### Batas laju dan penghapusan

Target awal per menit adalah 5 percobaan pairing per akun dan alamat IP, 120 permintaan baca per sesi, 300 batch per konektor dan 10 ekspor per jam per pengguna. Sesuaikan setelah uji beban.

Setelah konfirmasi penghapusan, cabut sesi dan token seketika. Hapus data aktif serta objek privat dalam 30 hari. Simpan daftar penghapusan agar pemulihan cadangan tidak menghidupkan akun lama. Jelaskan pengecualian tagihan yang wajib disimpan.

## 26. Target layanan yang bisa diuji

> Angka di bawah merupakan sasaran penerimaan. Uji setiap target dengan konfigurasi tercatat dan simpan hasil per broker, wilayah serta versi EA.

| Indikator | Target | Metode verifikasi |
|---|---|---|
| Perubahan transaksi | p95 ≤ 3 detik, p99 ≤ 8 detik. | Dari callback EA sampai perubahan terlihat pada tab aktif. Ukur ≥ 10.000 perubahan, pisahkan impor dan pemulihan. |
| Keadaan akun | p95 ≤ 3 detik sejak EA mengamati perubahan saldo atau ekuitas. | Catat usia snapshot secara terpisah, termasuk jeda pembacaan terminal. Jangan mengklaim setiap tick terekam. |
| API dan tampilan | GET ringkasan p95 ≤ 400 ms. LCP p75 ≤ 2,5 detik. | Uji cache hangat dan dingin pada dashboard 90 hari. Laporkan seluler dan desktop terpisah. |
| Beban produksi awal | 500 konektor, 1.000 tab, 500 batch/detik selama 30 menit. Lonjakan 2× selama 60 detik. | Simulasikan data campuran. Tidak ada kehilangan batch yang diakui pada uji operasi normal. Pantau umur antrean. |
| Ketersediaan | API dan WSS 99,9% per bulan untuk rilis umum. | Probe dari dua wilayah. Laporkan putus broker dan terminal pada seri yang berbeda. |
| Pemulihan bencana | RPO ≤ 5 menit dan RTO ≤ 60 menit pada produksi. | Cadangan harian, pengarsipan WAL berkelanjutan dan pemulihan ke titik waktu. Latih pemulihan per kuartal. |
| Kompatibilitas | Dua versi stabil terakhir Chrome, Firefox, Edge dan Safari. Lebar 360–1.440 px. | Papan ketik, pembaca layar, kontras, pembesaran 200% dan dua bahasa. Uji dasbor tanpa mengandalkan warna. |

### Ketentuan pengukuran latensi

Jam host uji diselaraskan dengan galat ≤ 100 ms, RTT terminal ke API ≤ 150 ms dan broker tersambung. Gunakan trace ID yang sama sampai render. Hitung peristiwa hilang sebagai kegagalan. Publikasikan pula persentase waktu di luar kondisi normal.

## 27. Deployment dan pemulihan insiden

### Rilis yang bisa dibatalkan

| Tahap | Langkah dan bukti |
|---|---|
| Pengembangan | Pisahkan konfigurasi lokal, staging dan produksi. Gunakan fixture berlabel di lokal. Staging memakai akun demo terisolasi. Tolak mode contoh pada produksi. |
| Integrasi | Jalankan lint, pemeriksaan tipe, pengujian rumus, validasi kontrak, migrasi dari versi sebelumnya, pemindaian rahasia dan dependensi. Kompilasi EA pada host Windows khusus. |
| Penerapan | Bangun image bertanda versi, cadangkan basis data, jalankan migrasi tambahan yang kompatibel dan alihkan 5% pengguna selama 30 menit sebelum 25% lalu 100%. |
| Batal rilis | Hentikan perluasan bila 5xx > 1% selama 5 menit, p95 di atas 3 detik selama 10 menit pada kondisi uji, atau ditemukan selisih uang. Kembalikan image dan putar ulang outbox yang tertahan. |
| Produksi | Minimal dua replika API di belakang penyeimbang beban, pekerja terpisah, PostgreSQL terkelola dengan failover, Redis persisten, objek privat dan uji pemulihan. Pertahankan dukungan satu versi EA sebelumnya. |

### Panduan insiden

Saat antrean melambat, beri status tertunda, hentikan ekspor berat, tambah pekerja dan telusuri akun yang memblokir. Setelah lima kegagalan pemrosesan, pindahkan tugas ke antrean gagal. Gunakan kunci asli saat diproses ulang.

Jika total dipertanyakan, tahan laporan, bandingkan ledger sumber dan snapshot pada waktu yang sama, perbaiki pemetaan terversi lalu bangun ulang agregat. Jika data lintas pengguna terlihat, isolasi jalur terkait, cabut akses, amankan bukti dan aktifkan penanganan insiden.

### Observabilitas

Ukur usia heartbeat, keterlambatan terminal, waktu ACK, backlog, rasio duplikat, selisih rekonsiliasi, koneksi WSS dan durasi ekspor. Tetapkan petugas jaga dan catat waktu deteksi, dampak, pemulihan serta tindakan pencegahan.

## 28. Strategi pengujian

> Tim QA menyiapkan bukti pembanding dari terminal demo yang sah. Contoh angka di dokumen berfungsi untuk menguji rumus. Keberhasilan uji tersebut belum membuktikan koneksi broker.

| Lapisan | Kasus dan hasil wajib |
|---|---|
| Unit dan properti | Uji tanda biaya, impas, nol penyebut, pembulatan lot, zona DST, penutupan parsial dan pembalikan. Jumlah semua alokasi sama dengan nilai sumber untuk tiap komponen. |
| Basis data dan API | Uji transaksi terputus sebelum dan sesudah commit, konflik versi, batas unik, isolasi dua pemilik, batas payload, cursor dan pencabutan token di tengah antrean. |
| Terminal demo | Dua broker bila tersedia, satu mode netting dan satu hedging. Uji beberapa posisi, pending dibatalkan, perubahan SL/TP, OUT_BY dan komisi terpisah. Bandingkan tiket per tiket. |
| Jaringan dan WSS | Putuskan internet, matikan terminal dan simulasikan server broker offline secara terpisah. Acak urutan, kirim duplikat, lewatkan nomor urut dan paksa replay kedaluwarsa. |
| Ketahanan | Matikan pekerja setelah commit, hilangkan cache uji, pulihkan basis data di lingkungan terpisah. Verifikasi jurnal, objek, audit dan daftar akun yang dihapus. |
| Keamanan | Uji penolakan akses silang, masa berlaku sesi, CSRF, unggahan tak sesuai tipe, formula CSV, sanitasi teks dan validasi Origin pada kanal WSS. |
| Ujung ke ujung | Daftar, hubungkan akun, impor, ulas, filter, ekspor dan putus. Ulangi pada ponsel dan desktop dengan dua bahasa. Periksa akses papan ketik serta pesan kesalahan. |
| UAT dan beban | Minimal 10 peserta beta. Sedikitnya 8 dapat menyelesaikan alur tanpa pendampingan. Jalankan uji p95, lonjakan dan pemulihan dengan rekaman waktu terpisah. |

> WebRequest tidak bisa dijalankan di Strategy Tester [2]. Gunakan fixture untuk logika lokal dan terminal demo aktif untuk jalur jaringan. Simpan bukti uji yang menyamarkan identitas akun.

## 29. Kriteria penerimaan akses dan koneksi

> Setiap baris adalah satu skenario Given, When, Then. Kode M, S dan C menunjukkan Must, Should dan Could untuk beta. F menandai fase pengerjaan.

| ID dan kebutuhan | Given (awal) | When (aksi) | Then (hasil) |
|---|---|---|---|
| TL-01  M  F1  Identitas — Sebagai pengguna, saya ingin memulihkan akses tanpa membiarkan sesi lama terbuka. | Akun terverifikasi dan dua sesi aktif. | Sandi direset dengan tautan valid. | Kedua sesi dicabut. Tautan kedua kali ditolak. |
| TL-02  M  F1  Profil — Sebagai pemilik, saya ingin memilih zona waktu laporan. | Deal pukul 18.30 UTC, 1 Juli. | Saya memilih Asia/Jakarta. | Kalender memuat 2 Juli pukul 01.30. Waktu asli utuh. |
| TL-03  M  F1  Isolasi — Sebagai pemilik, saya ingin data akun tetap privat. | Dua pemilik dan sebuah ID milik orang lain. | ID itu diminta lewat REST dan WSS. | REST menjawab 404, kanal ditolak dan data tidak bocor. |
| TL-04  M  F2  Koneksi — Sebagai trader, saya ingin menghubungkan akun yang benar. | Kode valid dan terminal terhubung. | Saya menyetujui akun yang ditampilkan. | Satu konektor aktif. Kode bekas tidak dapat digunakan lagi. |
| TL-05  M  F2  Histori — Sebagai trader, saya ingin impor tanpa duplikasi. | 1.000 deal unik dan 50 salinan. | Impor dijalankan dua kali. | Tetap ada 1.000 deal dengan total uang yang cocok. |
| TL-06  M  F2  Posisi — Sebagai trader, saya ingin melihat perubahan posisi segera. | Posisi aktif dan tab terbuka. | SL berubah di terminal. | Harga SL terbaru tampil satu kali. Tidak ada trade tambahan. |

### Bukti pengujian yang disimpan

Rekam jejak sesi yang telah dicabut, pasangan waktu UTC dan lokal, respons akses silang serta hasil pencocokan tiket. Gunakan tangkapan layar terminal demo sebelum dan sesudah perubahan SL. Samarkan identitas akun.

## 30. Kriteria penerimaan data dan jurnal

> Setiap baris adalah satu skenario Given, When, Then. Kode M, S dan C menunjukkan Must, Should dan Could untuk beta. F menandai fase pengerjaan.

| ID dan kebutuhan | Given (awal) | When (aksi) | Then (hasil) |
|---|---|---|---|
| TL-07  M  F2  Parsial — Sebagai trader, saya ingin satu jurnal untuk dua kali keluar. | Contoh beli 1,00 lot pada bab MT5. | Saya menutup 0,40 lalu 0,60 lot. | Sisa 0,60 lalu 0. Satu trade selesai bernilai +94. |
| TL-08  M  F2  Pemulihan — Sebagai trader, saya ingin mengejar histori yang tertinggal. | Terminal mati dan ada catatan lama. | Terminal tersambung kembali. | Status melewati impor hingga cocok. Catatan dan gambar tetap ada. |
| TL-09  M  F2  Putus — Sebagai pemilik, saya ingin menghentikan akses EA. | Token aktif dan histori tersedia. | Saya memutus koneksi. | Unggahan berikutnya ditolak. Data lama tetap dapat dibaca. |
| TL-10  M  F3  Ringkasan — Sebagai trader, saya ingin memisahkan modal dari profit. | Contoh saldo awal 1.000 dan arus bersih +400. | Dashboard dimuat. | Saldo 1.494, hasil +94 dan tidak ada kemenangan dari deposit. |
| TL-11  M  F3  Jurnal — Sebagai trader, saya ingin melindungi hasil ulasan. | Dua tab memiliki revisi jurnal yang sama. | Keduanya menyimpan perubahan. | Versi kedua menerima 409 dan bisa dibandingkan tanpa menimpa. |
| TL-12  M  F3  Manual — Sebagai trader, saya ingin memperbaiki input pribadi. | Satu trade manual dan satu dari MT5. | Saya mencoba mengubah keduanya. | Trade manual berubah. Nominal broker tidak bisa diedit. |

### Bukti pengujian yang disimpan

Simpan rincian per deal untuk posisi parsial, hasil sesudah pengiriman ulang, dan nomor revisi jurnal. Pastikan pencabutan koneksi bertahan setelah restart dan riwayat tetap dapat dibaca tanpa token aktif.

## 31. Kriteria penerimaan evaluasi dan ekspor

> Setiap baris adalah satu skenario Given, When, Then. Kode M, S dan C menunjukkan Must, Should dan Could untuk beta. F menandai fase pengerjaan.

| ID dan kebutuhan | Given (awal) | When (aksi) | Then (hasil) |
|---|---|---|---|
| TL-13  M  F3  Kalender — Sebagai trader, saya ingin memeriksa total suatu tanggal. | Hari dengan biaya masuk dan satu penutupan. | Saya memilih sel tanggal. | Daftar sumber dan total P/L buku cocok. Impas berbeda dari kosong. |
| TL-14  M  F3  Ekspor — Sebagai pemilik, saya ingin memeriksa hasil secara mandiri. | Filter untuk satu akun USD. | Saya meminta CSV. | Nominal, jumlah dan periode sama dengan layar. URL lama kedaluwarsa. |
| TL-15  M  F3  Pesan — Sebagai trader, saya ingin tahu kapan sinkronisasi berhenti. | Heartbeat terakhir 61 detik lalu. | Sistem mengecek dua kali. | Satu notifikasi putus. Saat pulih, satu pemberitahuan pemulihan. |
| TL-16  S  F4  Multiakun — Sebagai pemilik, saya ingin mengelola beberapa akun. | Akun USD dan EUR bertiket sama. | Saya membuka kedua ringkasan. | Kedua data terpisah, tanpa jumlah nominal lintas mata uang. |
| TL-17  S  F4  Analitik — Sebagai trader, saya ingin menguji strategi dengan bukti. | Lima trade contoh statistik. | Saya membuka analitik. | Win rate 40%, PF 2,67, expectancy 20 dan 1 impas. |
| TL-18  S  F4  Playbook — Sebagai trader, saya ingin menyimpan versi aturan lama. | Trade memakai strategi versi 1. | Saya menerbitkan versi 2. | Trade lama tetap merujuk versi 1. Versi baru tersedia untuk pilihan berikut. |

### Bukti pengujian yang disimpan

Bandingkan filter layar dengan metadata ekspor, hitung ulang statistik, dan catat bukti bahwa koneksi kedua tidak menerima peristiwa milik akun pertama. Verifikasi tautan yang kedaluwarsa dan versi strategi yang lama.

## 32. Kriteria penerimaan risiko dan operasi

> Setiap baris adalah satu skenario Given, When, Then. Kode M, S dan C menunjukkan Must, Should dan Could untuk beta. F menandai fase pengerjaan.

| ID dan kebutuhan | Given (awal) | When (aksi) | Then (hasil) |
|---|---|---|---|
| TL-19  S  F4  Risiko — Sebagai trader, saya ingin diperingatkan jika batas terlewati. | Batas harian 3% dari 10.000. | Ekuitas menjadi 9.700 tanpa arus. | Satu peringatan 100% dan catatan pelanggaran, tanpa order broker. |
| TL-20  S  F4  Impor — Sebagai pemilik, saya ingin memeriksa CSV dahulu. | Satu baris tidak valid dan dua salinan identik. | Saya melihat pratinjau. | Kesalahan dan duplikat jelas. Belum ada penulisan sebelum konfirmasi. |
| TL-21  C  F5  Psikologi — Sebagai trader, saya ingin meninjau disiplin sendiri. | Empat dari lima aturan dipenuhi. | Saya menyimpan refleksi. | Skor 80. Koreksi label tersimpan tanpa mengubah hasil uang. |
| TL-22  C  F5  AI — Sebagai pemilik, saya ingin mengontrol analisis AI. | Persetujuan belum diberikan. | Laporan pekanan dijalankan. | Tidak ada data dikirim ke penyedia AI. Laporan biasa tersedia. |
| TL-23  S  F6  Tagihan — Sebagai pelanggan, saya ingin kuota sesuai pembayaran. | Dua webhook sah dengan ID sama. | Keduanya diterima. | Hanya satu perubahan paket dan satu catatan tagihan. |
| TL-24  S  F6  Operasi — Sebagai admin, saya ingin memulihkan tugas gagal dengan aman. | Admin MFA aktif dan tugas di antrean gagal. | Saya memberi alasan dan mencoba ulang. | Satu tugas tercatat di audit. Tidak ada akses ke isi jurnal. |

### Bukti pengujian yang disimpan

Simpan bukti pengiriman peringatan satu kali, jumlah baris impor sebelum konfirmasi dan jumlah panggilan AI saat izin mati. Verifikasi catatan audit untuk webhook duplikat serta tugas yang dicoba ulang.

## 33. Paket dan asumsi harga

> Harga berikut adalah hipotesis untuk diuji dengan calon pelanggan setelah beta. Semua paket tetap memperoleh koreksi data, kontrol privasi, ekspor dasar dan akses ke hasil sendiri.

| Hak penggunaan | Free | Pro | Premium |
|---|---|---|---|
| Harga per bulan | Rp0 | Rp149.000 | Rp299.000 |
| Setara USD¹ | 0 | 9,31 | 18,69 |
| Akun MT5 aktif | 1 | 3 | 10 |
| Ruang gambar | 250 MB | 5 GB | 20 GB |
| Analitik | Dasar | Lanjutan | Lanjutan dan multiakun |
| Penyajian laporan | CSV | CSV, XLSX, PDF | Semua dan terjadwal |
| Peringatan | Aplikasi | Aplikasi dan email | Semua dan Telegram |
| AI per bulan | Tidak ada | 4 laporan | 20 laporan |

¹ Nilai tukar perencanaan Rp16.000/USD. Tagih dalam rupiah untuk pasar awal. Nilai USD hanya pembanding. Biaya VPS terminal pengguna, pajak dan biaya pemrosesan pembayaran belum termasuk.

### Siklus langganan

Tampilkan harga, manfaat, tanggal penagihan dan cara membatalkan sebelum checkout. Gunakan halaman pembayaran terkelola. Cocokkan tanda tangan webhook, ID unik, mata uang, jumlah dan status faktur. Konfirmasi dari browser saja tidak mengaktifkan paket.

Saat pembayaran gagal, beri masa tenggang 7 hari. Pembatalan berlaku pada akhir periode. Saat turun paket, minta pengguna memilih koneksi aktif. Jika tidak memilih, pertahankan akun utama lalu akun tertua sesuai kuota. Hentikan unggahan berlebih tanpa menghapus file lama.

### Uji kelayakan

Uji dengan 20 calon pengguna. Ukur tingkat aktivasi, konversi, biaya dukungan per akun dan biaya AI per laporan. Tinjau kuota sebelum penjualan umum jika penggunaan pelanggan aktif melampaui alokasi biaya.

## 34. Anggaran operasional bulanan

> Angka berikut adalah alokasi perencanaan dalam USD per bulan untuk menentukan anggaran uji. Minta penawaran dan ukur kapasitas sebelum membeli infrastruktur produksi.

| Komponen | Pilot privat | Produksi awal |
|---|---|---|
| Web, API, worker dan jaringan | 48 | 240 |
| PostgreSQL, Auth dan pencadangan | 25 | 250 |
| Redis dan antrean | 15 | 60 |
| Objek, bandwidth dan arsip | 10 | 80 |
| Email, log dan pemantauan | 20 | 100 |
| AI dengan kuota biaya | 0 | 150 |
| Subtotal | 118 | 880 |
| Cadangan 20% | 23,60 | 176 |
| Total USD per bulan | 141,60 | 1.056 |
| Total rupiah per bulan | Rp2.265.600 | Rp16.896.000 |

### Dasar estimasi

Pilot mengasumsikan 50 akun aktif bulanan, 20 terminal bersamaan, satu wilayah dan penyimpanan gambar terpakai 5 GB. Produksi awal mengasumsikan 1.000 akun aktif bulanan, hingga 500 terminal pada jam sibuk, dua replika API dan gambar terpakai 250 GB. Estimasi bukan hasil uji kapasitas.

Gunakan harga dasar Supabase Pro dan opsi mesin virtual sebagai pembanding [28, 29]. Tambahan kapasitas, pemulihan titik waktu, egress, redundansi dan layanan lain harus dihitung ulang. Biaya pengembangan, dukungan, biaya gateway, pajak, lisensi vendor dan VPS pengguna dikecualikan.

### Sensitivitas dan biaya satuan

Pada 1.000 akun aktif, alokasi infrastruktur rata-rata Rp16.896 per akun per bulan. Jika seluruh pendapatan berasal dari Pro, perlu 114 langganan untuk menutup alokasi infrastruktur Rp16.896.000 sebelum biaya lainnya. Ini belum menunjukkan titik impas bisnis.

> Pantau GB per akun, batch per detik dan ukuran baris. Jangan menyimpan semua perubahan harga sebagai snapshot permanen. Tetapkan alarm belanja pada 70% dan 90% anggaran.

## 35. Roadmap enam fase

> Estimasi berurutan untuk tim yang terdiri dari dua pengembang full stack, satu pengembang integrasi, satu QA serta dukungan paruh waktu produk, desain dan operasi.

| Fase | Durasi dan beban | Dependensi dan risiko | Bukti selesai |
|---|---|---|---|
| 1 Fondasi | 2–3 minggu, sedang | Akses proyek, identitas dan lingkungan demo. Risiko isolasi pemilik. | CI, sesi, profil, migrasi, RLS, prototipe dashboard dan uji konsep EA. |
| 2 Integrasi | 4–6 minggu, tinggi | Fase 1 dan akun demo. Risiko histori tidak lengkap atau ganda. | Pairing, rekonsiliasi, dua mode posisi, laporan perbandingan dan uji putus sambung. |
| 3 Jurnal | 3–4 minggu, tinggi | Definisi episode stabil. Risiko biaya berulang dan revisi bentrok. | Beta privat dengan jurnal, gambar, filter, kalender, CSV dan KPI inti. |
| 4 Analitik | 3–5 minggu, tinggi | Data beta memenuhi ambang mutu. Risiko bias statistik. | Multiakun, playbook, risiko, impor, XLSX/PDF dan pengujian formula. |
| 5 Otomasi | 2–4 minggu, sedang | Persetujuan dan biaya vendor. Risiko klaim tanpa bukti. | Refleksi, Telegram, laporan AI berkuota dan kontrol opt-out. |
| 6 Produksi | 3–4 minggu, tinggi | Kesiapan dukungan, pembayaran dan pemulihan. Risiko tagihan ganda. | Paket, admin, failover, audit, uji beban dan peluncuran bertahap. |

### Perkiraan waktu

Beta privat memerlukan 9–13 minggu. Seluruh enam fase memerlukan 17–26 minggu tanpa pekerjaan paralel atau waktu tunggu eksternal. Fase AI bersifat opsional. Jangan menunda koreksi data atau perlindungan privasi demi fitur laporan.

### Pekerjaan pertama

Pada minggu pertama, uji EA pada satu terminal demo dengan login investor, kirim satu perubahan melalui HTTPS dan cocokkan satu siklus terbuka hingga tertutup dengan histori. Simpan baseline waktu dan catat persyaratan instalasi yang gagal.

## 36. Risiko, keputusan dan definisi selesai

| Risiko | Pemilik | Mitigasi dan kondisi penghentian |
|---|---|---|
| Koreksi broker atau biaya ganda | Data | Bandingkan per tiket, hitung ulang dan karantina hari bermasalah. Tahan rilis jika selisih uang belum terjelaskan. |
| Jeda EA atau broker | Integrasi | Awasi heartbeat dan antrean, ulangi histori, tampilkan waktu sumber. Putuskan pengiriman jika identitas berganti. |
| Kebocoran akun | Keamanan | Uji isolasi REST, WSS, objek dan pekerja. Satu akses lintas pemilik yang sahih memblokir rilis. |
| Kehilangan ulasan | Backend | Pisahkan catatan dan proyeksi. Latih pemulihan, rekam versi dan simpan tautan yang belum dapat dipetakan. |
| Peringatan menyesatkan | Produk | Perlihatkan dasar aturan, cakupan, periode dan usia data. Tunda kesimpulan jika data tidak cukup. |
| Biaya dan layanan pihak ketiga | Operasi | Batasi penggunaan, sediakan penghentian fitur per layanan dan uji operasi inti tanpa AI atau saluran eksternal. |

### Definition of Done

Setiap item memiliki pemilik, skenario lulus dan gagal, tinjauan kode serta bukti uji. Perbarui kontrak, migrasi, panduan pemulihan dan teks dua bahasa. Tidak ada temuan kritis atau tinggi yang belum ditutup pada jalur rilis.

Untuk beta, seluruh item Must harus lulus pada akun demo, termasuk uji rekonsiliasi, duplikasi dan putus sambung. Untuk rilis umum, tambahkan uji beban, pemulihan cadangan, pembayaran dan peninjauan privasi. Produk, QA dan operasi mencatat persetujuan berdasarkan bukti.

### Keputusan yang perlu divalidasi tim

Tetapkan dua broker pilot, kebijakan offset historis, wilayah data, penyedia pembayaran dan biaya per VPS bila kelak ditawarkan. Uji harga dan kebutuhan multiakun dengan pengguna sebelum memfinalkan paket. Asumsi ini tidak menghalangi pembuatan prototipe hanya-baca.

## 37. Dokumentasi MT5 dan konektor

Pilih judul referensi untuk membuka sumber primer. Ketentuan produk, sasaran waktu dan angka ilustrasi merupakan keputusan desain TradeLogix.

| No. | Sumber | Bagian yang digunakan |
|---|---|---|
| [1] | [MetaQuotes — OnTradeTransaction](https://www.mql5.com/en/docs/event_handlers/ontradetransaction) | Urutan dan batas antrean transaksi |
| [2] | [MetaQuotes — WebRequest](https://www.mql5.com/en/docs/network/webrequest) | Izin URL, perilaku sinkron dan batas Strategy Tester |
| [3] | [MetaQuotes — OnTimer](https://www.mql5.com/en/docs/event_handlers/ontimer) | Jadwal timer dan peristiwa yang bisa terlewat |
| [4] | [MetaQuotes — HistorySelect](https://www.mql5.com/en/docs/trading/historyselect) | Rentang histori berbasis waktu server |
| [5] | [MetaQuotes — Deal Properties](https://www.mql5.com/en/docs/constants/tradingconstants/dealproperties) | Jenis eksekusi, biaya, pembatalan dan entry |
| [6] | [MetaQuotes — Position Properties](https://www.mql5.com/en/docs/constants/tradingconstants/positionproperties) | Identifier, ticket dan pembalikan netting |
| [7] | [MetaTrader 5 — Connect to an Account](https://www.metatrader5.com/en/terminal/help/startworking/authorization) | Hak akses investor pada terminal |
| [8] | [MetaQuotes — Python Integration](https://www.mql5.com/en/docs/python_metatrader5) | Koneksi paket Python ke terminal MT5 |
| [9] | [MetaApi — Client API](https://metaapi.cloud/docs/client/) | Pilihan REST dan WebSocket dari vendor |
| [10] | [MetaQuotes — Client Terminal Properties](https://www.mql5.com/en/docs/constants/environment_state/terminalstatus) | Status koneksi terminal ke server broker |
| [11] | [MetaQuotes — Order Properties](https://www.mql5.com/en/docs/constants/tradingconstants/orderproperties) | Properti order dan hubungan ke posisi |
| [12] | [MetaQuotes — Account Properties](https://www.mql5.com/en/docs/constants/environment_state/accountinformation) | Balance, profit, equity dan presisi akun |
| [13] | [MetaQuotes — Netting or Hedging](https://www.mql5.com/en/book/automation/account/account_netting_hedge) | Jumlah posisi dan mode akun per simbol |
| [14] | [MetaTrader 5 — Testing Report](https://www.metatrader5.com/en/terminal/help/algotrading/testing_report) | Acuan statistik, profit factor dan drawdown |
| [15] | [MetaQuotes — OrderCalcProfit](https://www.mql5.com/en/docs/trading/ordercalcprofit) | Pembanding simulasi dalam mata uang akun |
| [16] | [MetaQuotes — Symbol Properties](https://www.mql5.com/en/docs/constants/environment_state/marketinfoconstants) | Batas dan langkah volume instrumen |

## 38. Teknologi, keamanan dan biaya

Pilih judul referensi untuk membuka sumber primer. Ketentuan produk, sasaran waktu dan angka ilustrasi merupakan keputusan desain TradeLogix.

| No. | Sumber | Bagian yang digunakan |
|---|---|---|
| [17] | [MetaQuotes — Testing Statistics](https://www.mql5.com/en/docs/constants/environment_state/statistics) | Perbedaan ukuran berbasis saldo dan ekuitas |
| [18] | [W3C — WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Aksesibilitas antarmuka web |
| [19] | [Node.js — Releases](https://nodejs.org/en/about/previous-releases) | Siklus dukungan runtime |
| [20] | [Next.js — Support Policy](https://nextjs.org/support-policy) | Dukungan versi utama frontend |
| [21] | [Prisma — Upgrade to v7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) | Generator, adapter dan konfigurasi basis data |
| [22] | [PostgreSQL — Versioning Policy](https://www.postgresql.org/support/versioning/) | Siklus dukungan PostgreSQL 17 |
| [23] | [Supabase Auth — MFA](https://supabase.com/docs/guides/auth/auth-mfa) | Faktor autentikasi tambahan |
| [24] | [OWASP — API Object Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) | Hak akses atas setiap objek |
| [25] | [OWASP — WebSocket Security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) | Origin, otorisasi dan siklus koneksi |
| [26] | [PostgreSQL — Row Security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) | Peran, kebijakan baris dan hak pemilik tabel |
| [27] | [OWASP — File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) | Validasi berkas, penyimpanan dan batas ukuran |
| [28] | [Supabase — Pricing](https://supabase.com/pricing) | Pembanding biaya dasar paket dan tambahan |
| [29] | [DigitalOcean — Droplets](https://www.digitalocean.com/pricing/droplets) | Pembanding biaya mesin virtual |

### Lampiran yang menyertai PRD

Paket teknis memuat skema dan kamus 40 model data, 72 operasi REST, kontrak WebSocket, diagram Mermaid, backlog, konfigurasi contoh dan pengujian rumus. Kontrak merupakan rancangan untuk dikembangkan. Validasi pada terminal broker masih menjadi syarat rilis.
