# ProjectSOA — Final Kenneth 29

Versi 13 Desember 2026, disiapkan untuk milestone **SOA-20261214-29** pada 14 Desember 2026. Dasar pengembangan: **ProjectSOA_Automatic_v2_Lengkap.zip**. Paket ini memuat backend Express, web Laravel/Blade, migrasi, data demo, Postman, dan bukti pengujian.

## Cakupan aplikasi

| Menu | Fungsi |
| --- | --- |
| Ringkasan | Pemasukan, pengeluaran, selisih, grafik, serta jadwal pengeluaran sesuai bulan WIB |
| Transaksi | Tambah income/expense, filter periode/kategori/jenis, riwayat dan PDF pengeluaran |
| Transaksi berulang | Aturan otomatis pemasukan/pengeluaran; interval kustom; edit, jeda, lanjutkan, arsip, dan histori |
| Wish & cicilan | Rencana cash/cicilan, tenor bulan/tahun, DP, pembayaran aktual, dan sisa pembayaran |
| Kategori | Kategori bersama dan kategori pribadi per akun |
| AI & Token | Analisis melalui provider, kuota, pemakaian, pembelian paket sekali bayar, dan subscription bulanan |
| Administrator → Kelola pengguna | Cari nama atau email, lihat status akun dan langganan AI terakhir, blokir atau buka blokir pengguna |
| Pengaturan akun | Nama tampilan, mode terang/malam/ikuti perangkat, dan ganti password |

**Tips keuangan gratis, Anggaran, serta Rekening & target telah dihapus.** Menu, halaman aktif, demo seed, dan API fungsionalnya tidak lagi tersedia. URL lama merespons **410 Gone** setelah autentikasi. Tabel lama tetap disimpan untuk menjaga data dan migrasi; tabel tersebut tidak lagi menjadi sumber perhitungan dashboard.

## Instalasi di Windows / Laragon

1. Ekstrak ZIP **utuh ke folder baru**. `js`, `laravel`, `sql`, `postman`, dan `RUN_SOA.bat` harus sejajar. Pertahankan `js/src`; jangan menyalin `index.js` sendirian atau meratakan folder.
2. Aktifkan MySQL di Laragon. Gunakan Node.js 24 (versi uji), PHP 8.3+, Composer, dan npm pada PATH.
3. Untuk database lama, salin konfigurasi `js/.env` dan `laravel/.env` milik Anda ke folder yang sesuai. Untuk instalasi baru, setup menyalinnya dari `.env.example` jika belum tersedia. Isi koneksi MySQL di `js/.env`.
4. Jalankan dari folder utama:
   ```bat
   RUN_SOA.bat --setup
   ```
   Setup memeriksa dependency, membuat kunci yang belum tersedia, menjalankan migrasi, lalu membuka backend dan web. Konfigurasi yang sudah ada tidak ditimpa. Migrasi tidak melakukan reset database.
5. Buka terminal baru pada folder utama untuk data demo:
   ```bat
   ISI_DATA_DEMO.bat
   ```
6. Buka **http://127.0.0.1:8000**. Untuk menjalankan berikutnya gunakan `RUN_SOA.bat`. Hentikan server lama sebelum membuka server baru agar port 3001/8000 tidak bentrok.

`node_modules`, `vendor`, `.env`, kunci pribadi, cache sesi, dan log tidak disertakan dalam ZIP. Dependency dipasang pada setup pertama. Jika hanya menjalankan backend, masuk folder `js` lalu `npm start` atau `npm run dev`.

## Konfigurasi yang diperlukan

| File | Nilai |
| --- | --- |
| `js/.env` | `NODE_ENV=development`, koneksi `DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD`, `PORT=3001`, `HOST=127.0.0.1`, `JWT_ACCESS_SECRET` dari `npm run auth:keys` |
| `laravel/.env` | `APP_ENV=local`, `APP_KEY` dari `php artisan key:generate`, `SESSION_DRIVER=file`, `CACHE_STORE=file`, `SOA_API_BASE_URL=http://127.0.0.1:3001/api/v1` |
| Provider opsional | Isi key AI/Midtrans hanya jika hendak menguji provider; mode pembayaran tetap sandbox untuk pengembangan. Subscription otomatis memerlukan fitur Midtrans Recurring/One Click, kartu kredit, endpoint HTTPS publik, dan URL notifikasi recurring di Dashboard. Kunci backend tidak ditempatkan pada JavaScript browser |

Panduan setup dan batasan subscription kuota AI: [docs/AI_SUBSCRIPTION.md](docs/AI_SUBSCRIPTION.md).

Jalankan `npm run db:migrate` dari `js` setelah mengganti source, termasuk bila tetap memakai database Automatic v2. Migrasi menambah `users.theme` dengan default `system`. Data, password, dan riwayat transaksi lama dipertahankan. Setelah mengubah konfigurasi Laravel jalankan `php artisan optimize:clear` dari `laravel`, lalu restart server.

## Kontrol akses admin

Setelah memperbarui kode, jalankan `RUN_SOA.bat --setup` untuk instalasi lokal Sandbox, atau jalankan `npm run db:migrate` dari `js` lalu restart aplikasi. Migrasi menambahkan `users.banned_at` dan `users.banned_by`. Jika diperlukan, daftarkan akun dahulu lalu gunakan `npm run user:admin -- email-akun` dari `js` dengan alamat akun tepercaya.

Buka **Administrator → Kelola pengguna**. Cari akun, periksa status langganan, lalu pilih **Blokir** atau **Buka blokir** dan konfirmasi. Pemblokiran mencabut semua sesi. Pengguna harus masuk ulang setelah blokir dibuka. Admin lain dan akun sendiri dilindungi. Riwayat dan saldo dipertahankan.

**Tagihan otomatis tetap dapat berjalan selama akun diblokir.** Periksa langganan aktif di Midtrans sebelum memblokir. Pengguna yang sudah diblokir membutuhkan bantuan operator untuk menghentikan tagihan.

- `GET /api/v1/admin/users?status=all&search=&limit=15&offset=0` menampilkan pengguna dan langganan terakhir. Filter status akun menerima `active`, `banned` atau `all`.
- `PATCH /api/v1/admin/users/:id/ban` menerima `{"banned":true}` atau `{"banned":false}`. Kedua endpoint memerlukan JWT admin. Login dengan kredensial benar saat diblokir menghasilkan HTTP 403 dan `ACCOUNT_BANNED`.

## Akun demo

Password awal seluruh akun: **DemoSOA2026!**

| Email | Peran |
| --- | --- |
| admin.soa.demo@example.com | admin |
| kenneth.soa.demo@example.com | user |
| dana.soa.demo@example.com | user |
| rafael.soa.demo@example.com | user |

Seeder hanya berjalan pada `NODE_ENV=development`, tidak mengisi akun pribadi, dan tidak mengatur ulang password yang telah diganti. Nama tampilan serta mode malam pada akun demo yang dikenal juga dipertahankan ketika seed diulang. Petunjuk data dan urutan demonstrasi ada di [PANDUAN_DEMO.md](PANDUAN_DEMO.md).

## Aturan angka dan tanggal

- **Pemasukan** = jumlah transaksi `income` pada owner dan periode terpilih.
- **Pengeluaran** = jumlah transaksi `expense` pada owner dan periode terpilih.
- **Selisih tercatat** = pemasukan − pengeluaran. Ini bukan saldo rekening bank dan tidak memakai saldo awal rekening.
- PDF pengeluaran memakai filter kalender WIB dan transaksi `expense` yang sama. Rencana wish serta jadwal yang belum dicatat tidak masuk pengeluaran.
- Pembayaran cash, DP, cicilan, atau konfirmasi tagihan menghasilkan satu transaksi. Ringkasan menjumlahkan transaksi tersebut satu kali, tanpa menambahkan ulang nilai dari tabel pembayaran.
- Uang memakai DECIMAL dan perhitungan satuan sen. Nilai kiriman API berupa string desimal; input Indonesia seperti `15.000,50` menjadi `15000.50`.
- Jadwal berulang memakai tanggal kalender Asia/Jakarta. Transaksi otomatis mengikuti tanggal jadwal; `recorded_at` menyimpan waktu pemrosesan. Konfirmasi manual memakai tanggal pembayaran dicatat. Keduanya dibedakan pada riwayat dan rincian transaksi.
- Edit recurring berlaku pada jadwal mendatang. Transaksi aktual dan snapshot historis tidak ditulis ulang. Hari 29/30/31 menyesuaikan akhir bulan dan mempertahankan anchor.

## Dataset pembuktian Kenneth 29

Dataset terkontrol menggunakan waktu uji **14 Desember 2026**. Angka expected berada pada fixture yang ditetapkan sebelum API dipanggil.

| Kondisi | Pemasukan | Pengeluaran | Selisih | Transaksi |
| --- | ---: | ---: | ---: | ---: |
| Sebelum tagihan konfirmasi | Rp1.200.000,22 | Rp385.000,18 | Rp815.000,04 | 8 |
| Sesudah satu konfirmasi | Rp1.200.000,22 | Rp410.000,22 | Rp790.000,00 | 9 |
| Konfirmasi/pembayaran diulang | Tetap | Tetap | Tetap | Tetap 9 |

Komponen, expected/actual, formula, dan PDF hasil aktual ada di [panduan Kenneth 29](docs/SOA-20261214-29.md) serta [bukti pengujian](evidence/SOA-20261214-29/VERIFIKASI.md). Dataset pembuktian ini terpisah dari akun demo harian yang tanggal dan jumlahnya mengikuti waktu seed.

## Pengaturan akun

Klik nama/avatar di kanan atas atau **Pengaturan akun** pada menu. Nama tampilan dan pilihan mode disimpan per akun; mode dapat berupa terang, malam, atau mengikuti perangkat. Pilihan pada form memberi pratinjau; klik **Simpan perubahan** untuk menyimpan.

Ganti password memerlukan password saat ini, password baru minimal 8 karakter, dan konfirmasi. Setelah berhasil, seluruh sesi access/refresh diakhiri dan pengguna diminta masuk kembali. API lama tidak menerima penggantian password langsung melalui PUT/PATCH user. Percobaan perubahan password dibatasi 5 per 15 menit per akun; respons pembatasan menyertakan `Retry-After`.

## Pengujian

Dari folder `js` dengan MySQL pengujian aktif:

```bat
npm test
npm run test:mysql
npm run test:kenneth29
```

Suite database menggunakan database sementara berawalan `soa_test_`; user MySQL pengujian perlu hak membuat/menghapus database uji. Dari `laravel`, jalankan `php artisan test`. Jalankan suite Kenneth29 terlebih dahulu agar fixture aktual untuk tes tampilan diperbarui; paket ini juga menyertakan fixture hasil lulus.

Postman aktif: **postman/SOA-Final-Kenneth29.postman_collection.json**, memakai **SOA-Final-Local.postman_environment.json**. Isi `baseUrl`, lalu jalankan collection berurutan pada database pengembangan. Koleksi recurring ringkas ada pada **SOA-Recurring-Final.postman_collection.json**. Untuk Newman opsional: `npm install --no-save newman`, lalu `npm run qa:postman`.

Koleksi/tes lama yang memakai fitur terhapus dipindahkan ke arsip. Jangan memakai hasil atau petunjuk versi lama sebagai kontrak final. Referensi endpoint, peran dan model tersedia pada [RANCANGAN.md](RANCANGAN.md).
