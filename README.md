# ProjectSOA — Wish, Tabungan & Cicilan

Revisi 15 Desember 2026, berbasis Final Kenneth 29. Backend Express/Sequelize/MySQL dan web Laravel/Blade. Fitur aktif: transaksi, dashboard, recurring, Wish/tabungan/cicilan, PDF, analisis AI, token/Midtrans, subscription AI, profil dan admin. Bank, Tips Gratis, Anggaran, serta Rekening & Target tetap dihentikan; URL lama mengembalikan 410.

## Perubahan utama

- Tunai: buat target → tambah tabungan berkali-kali → dana cukup → konfirmasi sudah dibeli. Setoran/penarikan adalah catatan alokasi; pembelian membuat satu pengeluaran. Klik berulang tidak menggandakan setoran/pembayaran.
- Cicilan: tanpa bunga (Flat 0%), flat, efektif/menurun, anuitas, atau nominal sesuai tagihan. Form menyediakan pratinjau pokok, bunga dan total angsuran. Bunga tagihan manual yang belum dibayar dapat diperbarui.
- Tampilan: palet netral, navigasi navy, tipografi konsisten, kartu ringkas, progres tabungan dan riwayat terpisah; mendukung ponsel dan mode gelap.
- Dokumentasi lama/duplikat dihapus. Daftar penghapusan tersedia di `docs/cleanup.json`. Lisensi dependency dipertahankan.
- Tes lama yang masih menuntut Anggaran/Tips aktif digantikan pemeriksaan 410; tes migrasi tidak bergantung pada tanggal komputer.

Baca [alur Wish dan contoh cicilan](docs/WISH_DAN_CICILAN.md), [rancangan dan endpoint](RANCANGAN.md), serta [subscription AI](docs/AI_SUBSCRIPTION.md).

## Memasang revisi di Windows/Laragon

1. Ekstrak ZIP ke folder baru. Struktur harus memuat `js`, `laravel`, `sql`, `postman`, dan `RUN_SOA.bat` sejajar.
2. Aktifkan MySQL. Gunakan Node.js 24+, PHP 8.3+ dan Composer sesuai dependency terkunci proyek.
3. Untuk database yang sudah digunakan, salin **`js/.env` dan `laravel/.env` lama** ke folder masing-masing. Pertahankan `DB_NAME` lama. Jangan menyalin folder cache/sesi atau dependency dari versi berbeda.
4. Jalankan dari folder utama:
   ```bat
   RUN_SOA.bat --setup
   ```
   Setup memasang dependency bila diperlukan, membuat key yang belum ada, menjalankan migrasi tambahan dan seed katalog token, lalu membuka API/web. Tidak ada DROP/TRUNCATE/reset pada database aplikasi.
5. Buka http://127.0.0.1:8000. Jalankan selanjutnya dengan `RUN_SOA.bat`. Hentikan server lama untuk menghindari bentrok port.

ZIP tidak menyertakan `.env`, `node_modules`, `laravel/vendor`, `.git`, sesi, atau log pribadi. Jika instalasi baru, setup menyalin `.env.example`; isi koneksi MySQL sebelum mengulangi setup bila koneksi belum sesuai.

Instalasi manual:

```bat
cd js
copy .env.example .env
npm ci
npm run auth:keys
npm run db:migrate
npm run db:seed:tokens
npm run dev
```

Di terminal kedua:

```bat
cd laravel
copy .env.example .env
composer install
php artisan key:generate
php artisan optimize:clear
php artisan serve --host=127.0.0.1 --port=8000
```

Jangan menjalankan perintah `copy` pada konfigurasi yang sudah ada. Laravel memakai `SOA_API_BASE_URL=http://127.0.0.1:3001/api/v1`; konfigurasi database aplikasi dibaca dari `js/.env`.

## Customer dummy baru

Jalankan `BUAT_CUSTOMER_DEMO.bat` setelah setup. File ini menjalankan migrasi lalu seeder customer terpisah. Alternatif dari folder `js`:

```bat
npm run db:migrate
npm run db:seed:customer
```

| Akun | Nilai |
| --- | --- |
| Email | `customer.demo@example.com` |
| Password awal | `12345678` |
| Peran | user/customer biasa |

Fixture mencakup transaksi tiga bulan (tanggal sesudah hari seed tidak dimasukkan), 9 kategori pribadi, 7 Wish (tabungan berjalan/siap dibeli/sudah dibeli serta flat/efektif/anuitas/manual), 7 setoran, 3 aturan recurring mendatang, 3 order berstatus gagal/batal/kedaluwarsa, serta riwayat AI simulasi.

Enam percakapan simulasi muncul di **Analisis AI** setelah login. Satu contoh AI gagal dan seluruh pemakaian token muncul di **Kuota AI**. Saldo contoh: kredit demo 50.000 − debit AI 3.390 = **46.610 token tersedia**, 0 ditahan. Credit/reserve/debit/release tercatat pada ledger dan setiap jawaban simulasi diberi label Demo. Membuka riwayat tidak menghubungi provider. Mengirim pertanyaan baru tetap mengikuti konfigurasi provider dan pemakaian kuota normal.

Password disimpan dengan scrypt. Seeder hanya berjalan pada development dengan environment pembayaran sandbox. Fixture dibuat dalam satu transaksi database; kegagalan membatalkan seluruh pembuatan akun dan datanya. Jika email sudah dipakai akun yang tidak memiliki penanda fixture, seeder menolak. Menjalankan ulang pada akun dummy yang sudah dibuat tidak menambah data atau mengatur ulang password/nama/transaksi yang sudah diubah. Tidak ada subscription/tagihan otomatis provider yang dibuat. Paket katalog contoh bersifat tidak aktif.

Kredensial ini khusus dummy lokal. Tidak ada data pelanggan nyata atau API key yang dimasukkan. Data chat contoh dapat muncul lagi ketika login ulang; menghapusnya di halaman chat hanya menghapus salinan sesi demo.

## Data lama dan migrasi

Migrasi menambah tabel `wish_savings`, `wishes.interest_method`, serta kolom rincian pokok/bunga pada `installment_schedules`. Wish cash lama yang sudah dibayar tetap lunas dan tidak memerlukan setoran ulang. Wish belum dibeli mulai memiliki progres tabungan setelah setoran pertama. Rencana cicilan lama tetap dianggap flat; rincian pokok/bunga historis yang belum tersedia tidak direkayasa ulang.

Sesudah mengganti source selalu jalankan `npm run db:migrate` dari `js` atau gunakan `RUN_SOA.bat --setup`. Jangan hanya mengimpor `CREATE TABLE IF NOT EXISTS` untuk memperbarui database lama.

## Konfigurasi dan akun

- `js/.env`: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `PORT=3001`, `JWT_ACCESS_SECRET`.
- `laravel/.env`: `APP_KEY`, `APP_ENV=local`, `SESSION_DRIVER=file`, `CACHE_STORE=file`, `SOA_API_BASE_URL`.
- AI opsional: `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL`, atau konfigurasi OpenAI-compatible. Key provider hanya di backend.
- Midtrans opsional: environment sandbox dan server key yang sesuai. Subscription otomatis memerlukan dukungan Recurring/One Click, kartu, serta notifikasi HTTPS publik. Pemblokiran akun tidak otomatis menghentikan tagihan provider.

Data demo opsional: jalankan `ISI_DATA_DEMO.bat`, atau `npm run db:seed:demo` dari `js` pada development. Email demo: `admin.soa.demo@example.com`, `kenneth.soa.demo@example.com`, `dana.soa.demo@example.com`, `rafael.soa.demo@example.com`; password awal `DemoSOA2026!`. Seeder tidak mengatur ulang password yang sudah diganti.

Untuk menjadikan akun sendiri admin, daftarkan dahulu lalu jalankan `npm run user:admin -- email-akun` dari `js`.

## Pembaruan tampilan 15 Desember 2026

Riwayat AI memakai tombol hapus berikon di sebelah judul, dengan pemotongan teks panjang dan scroll vertikal. Panel AI mengikuti tema akun. Rekap PDF pada Transaksi membuka laporan pengeluaran sesuai periode/rentang tanggal, dan kontrol periode dashboard memiliki tinggi serta posisi yang sejajar.

Sesudah menimpa file source, pertahankan `.env` milik instalasi Anda, jalankan `php artisan optimize:clear` dari folder `laravel`, lalu muat ulang browser dengan Ctrl+F5. Aset CSS dan cache PWA sudah diberi versi baru.

## Pengujian

```bat
cd js
npm test
npm run test:wish
npm run test:wish:mysql
npm run test:customer:mysql
npm run test:mysql
```

```bat
cd laravel
php artisan test
```

MySQL testing harus aktif dan user uji memiliki hak membuat/menghapus database sementara `soa_test_*`. Variabel `TEST_DB_HOST` dan `TEST_DB_PORT` dapat diarahkan ke MySQL pengujian. Tes tidak memakai database aplikasi sebagai database sementara.

Koleksi API revisi: `postman/SOA-Wish-Savings.postman_collection.json`. Koleksi lengkap Kenneth29 masih tersedia; alur cash di koleksi tersebut sudah ditambah setoran. Bukti pengujian revisi ada di `evidence/wish-revision/verification.json`. Bukti versi terdahulu di direktori evidence lain adalah histori, bukan hasil pengujian source terbaru.
