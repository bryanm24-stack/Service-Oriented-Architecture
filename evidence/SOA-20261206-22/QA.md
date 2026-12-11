# SOA-20261206-22 · Regresi integrasi dan tampilan

**11 Desember 2026 WIB · Rafael · Basis ProjectSOA Rafael 18**

Seluruh 148 tes Node.js dan 52 tes Laravel (403 assertion) lulus. Node.js 24, PHP 8.4, MariaDB 11.8.9 dengan dialek MySQL dan Chromium 137 berjalan secara lokal pada Linux. Akun dan data transaksi pengujian dibuat khusus untuk QA.

- [Checklist per halaman dan PIC](checklist.csv) · [Pengukuran browser dan alur pembelian](browser.json) · [Hasil tes dan sidik berkas PDF](hasil.json) · [Jumlah SELECT per request](select.json)
- [Desktop](ui/home1440.png) · [Tablet](ui/home768.png) · [Ponsel](ui/home360.png) · [Grafik dan tooltip](ui/chart360.png) · [Menu ponsel](ui/mobile-menu.png)
- [PDF panjang](pengeluaran-panjang.pdf) · [PDF kosong](pengeluaran-kosong.pdf) · [Pratinjau 360](ui/pdf360.png) · [Pratinjau 768](ui/pdf768.png) · [Pratinjau 1440](ui/pdf1440.png)

## Matriks integrasi

| Area | Kondisi | Hasil teramati |
|---|---|---|
| Gemini · mock | Kuota provider habis dan kredensial ditolak | 429 dengan Retry-After cadangan 60 detik dan 502. Kedua penolakan pasti melepas reservasi. |
| Gemini · mock | Koneksi terputus, timeout, metadata penggunaan kosong atau parsial | 502, 504, 502 dan 502. Empat penggunaan menjadi needs_reconciliation. Pengulangan kunci yang sama mendapat 409. Token tetap ditahan sampai pemeriksaan. |
| Wallet · DB lokal | Saldo rendah, prompt berlebih dan key palsu | 409, 400 dan 403 sebelum panggilan provider. |
| Idempotensi · DB lokal | Dua permintaan serentak dengan kunci sama, lalu replay | Satu panggilan untuk pertanyaan pertama. Dua analisis berbeda memakai 1.600 + 12 dan 210 + 380 token. Dua debit berjumlah 2.202, saldo total dari 12.000 menjadi 9.798. |
| Transaksi · DB lokal | Sisipan debit gagal | 503, rollback, pemeriksaan manual dan replay 409. Total tetap 9.798. |
| Reservasi · DB lokal | Dua reservasi kedaluwarsa, satu sebelum kirim dan satu sesudah kirim | Dari 800 tersedia dan 100 tertahan, dua reservasi masing-masing 30 menyisakan 740 tersedia. Pemulihan mengembalikan 30 dan menandai satu untuk rekonsiliasi. Hasil akhir 770 tersedia dan 130 tertahan. Pemulihan kedua memeriksa 0 baris. |
| W8 Basic · DB lokal | 14 POST serentak dari satu akun | 10 melewati limiter dan 4 mendapat 429 dengan Retry-After. Body kosong sengaja berhenti di validasi 400 agar tes limiter bebas biaya AI. |
| W8 Premium · DB lokal | Promosi via CLI, rotasi key, 99 slot terpakai (10 aktual dan 89 fixture), 5 POST serentak | Satu lolos limiter dan empat mendapat 429. Tier bertahan sesudah rotasi. Uji ambang harian memakai batas sementara 100 per hari dan 200 per menit pada DB uji. |
| Otorisasi W8 | Key lama, key akun lain dan key acak | Masing-masing 403. Key baru tetap mendapat 429 saat batas tercapai. GET usages, usage-summary, wallet dan ledger berhasil 200 tanpa menambah api_log. |
| Privasi | Penanda unik dalam pertanyaan, query URL dan nilai SQL. JWT dan API key pada header | Penanda dan kredensial tidak muncul di log aplikasi yang ditangkap. SQL_LOG=true menulis durasi. Uji tidak mencakup log proxy atau server database eksternal. |
| Midtrans dan Gemini · mock browser | Tautan kembali dipalsukan, status kemudian diverifikasi oleh API, analisis, histori, tips gratis dan PDF | Redirect tetap pending. Setelah verifikasi simulasi, saldo 5.000 menjadi 4.520 setelah debit 480. Riwayat cocok dengan ledger. Tips dan PDF mempertahankan 4.520. |
| Bank dan rekening | Input manual aktif, koneksi bank dan impor dinonaktifkan | Tanpa JWT 401, endpoint lama dengan JWT 410. Rekening pengguna kedua tidak terlihat, targetnya mengembalikan 404 pada akun pertama. Parser arsip diuji terisolasi untuk debit → expense, kredit → income, duplikat, baris rusak, tanggal invalid dan file kosong. |
| Provider nyata | Midtrans, Gemini, BCA | Pengujian 22 memakai mock upstream. Bukti historis disimpan pada [milestone 18](../SOA-20261129-18/hasil.json). BCA dan unggah mutasi berada di luar alur aktif. |

### Batas W8 dan saldo

Migrasi menambahkan daily_limit dan menyiapkan AI Basic 10 per 60 detik serta 100 per hari, AI Premium 100 per 60 detik serta 10.000 per hari. Baris lama mempertahankan pengaturan menit dan status aktifnya. Hari berganti pukul 00.00 WIB. Periksa konfigurasi lama bila hasil berbeda. Dari folder js, operator dapat menjalankan `npm run user:tier -- akun@example.com premium` atau mengganti argumen terakhir menjadi `basic` sesudah akun membuka Kuota & pemakaian.

[Middleware W8](../../js/src/middlewares/aiApiKey.js) mengunci baris pemilik selama pemeriksaan slot dan pencatatan POST /ai/analyze. Perhitungan mencakup key lama. Permintaan yang lolos limiter memakai slot meski validasi berikutnya gagal atau hasilnya replay. Penolakan oleh limiter tidak memperpanjang jendela. Kode 0 pada log berarti respons akhir belum tercatat. Kunci dilepas sebelum memanggil provider. Antrean per pemilik dan pemindaian log harian dapat memperlambat trafik tinggi. Pengujian ini mencakup burst lokal.

[Ledger](../../js/src/services/tokenWallet.js) menggunakan transaksi dan idempotensi tersendiri. Pembelian paket menambah token sesudah verifikasi. Operator menentukan tier API secara terpisah. Admin dapat memproses reservasi kedaluwarsa melalui POST /api/v1/admin/ai/reconcile-expired. Pemakaian ambigu masih memerlukan pemeriksaan hasil provider.

## Checklist browser dan hasil visual

Playwright mengunjungi 37 halaman atau kondisi tamu, pengguna dan admin pada 360 × 800, 768 × 1024 dan 1440 × 1024. Seluruh 111 kunjungan mencapai tujuan dan status yang diharapkan, termasuk 410 untuk bank. Pemeriksaan tambahan mencakup halaman offline, gangguan dashboard dan pratinjau PDF di setiap ukuran. Redirect alias, endpoint JSON dan proses unduh tidak dihitung sebagai halaman terpisah.

- [x] Lebar dokumen sama dengan viewport. Tabel lebar bergulir di dalam panel dan kartu transaksi menggantikan tabel di ponsel. Kolom nominal diperiksa pada data yang tampil.
- [x] Fokus Tab awal terlihat. Enter membuka menu dan dialog kategori, Escape menutup dan mengembalikan fokus. Sidebar desktop dapat dibuka dengan keyboard. Tombol simpan transaksi terkunci dan menampilkan Memproses saat submit yang dicegat untuk uji.
- [x] Pemeriksaan axe terpilih mencakup kontras teks, nama kontrol, label, urutan heading, judul, bahasa, ARIA dan area gulir. Hasil akhir 0 pelanggaran terdeteksi pada 111 kunjungan. Cakupan terbatas pada elemen dan keadaan yang dirender.
- [x] Grafik Desember merekap Rp5.300.000 pemasukan dan Rp2.148.000 pengeluaran, sama dengan ringkasan API. Distribusi kategori juga Rp2.148.000. November hanya memuat Rp1 pada batas periode. Oktober kosong menampilkan penjelasan tanpa grafik.
- [x] [Simulasi kegagalan API](ui/state502-360.png) menampilkan HTTP 502 pada UI dan bulan yang dipilih. [Periode kosong](ui/empty360.png) dibedakan dari gangguan layanan. Halaman offline dibuka langsung. Pengujian dilakukan dengan service worker dinonaktifkan dalam sesi browser.

### Temuan per penanggung jawab menjelang 13 Desember

| PIC modul | Masalah atau risiko demo | Perbaikan dan verifikasi |
|---|---|---|
| Rafael | Catatan panjang terpotong saat ekspor, risiko grafik mencampur bulan, 503 dashboard kembali ke halaman kuota | PDF mengalir ke halaman berikutnya, grafik cocok dengan API, halaman gangguan mempertahankan bulan. Lulus uji ulang. |
| Kenneth | Detail transaksi selebar 385 px di layar 360 px, tabel biaya rutin tersembunyi | Aksi detail membungkus, tabel tagihan bisa digeser lokal. [Bukti tagihan](ui/recurring360.png). |
| Dana | Urutan heading kartu melompat, tabel tips hilang, area gulir wallet tidak dapat difokuskan | Struktur judul diperbaiki, aturan sembunyi dibatasi pada tabel transaksi, wilayah tabel berlabel dan fokus. [Wallet](ui/wallet360.png) · [Transaksi](ui/transactions360.png). |
| Bryan dan Dana | Kuota dan harga pada daftar paket admin dan riwayat order belum rata kanan | Header dan sel angka memakai gaya tabular bersama. [Katalog admin](ui/adminBundles1440.png). |
| Rafael dan Dana | Batas pemakaian berisiko dilampaui saat permintaan bersamaan | Pemeriksaan dan pencatatan slot memakai transaksi per pemilik. Tes Basic dan Premium lulus. |

**Status lokal** · Seluruh blocker yang ditemukan pada skenario di atas sudah diperbaiki. Sebelum gladi, Rafael perlu memeriksa pratinjau cetak A4 pada komputer presentasi. Jika demo memakai layanan langsung, Dana dan Bryan memeriksa kredensial sandbox, konektivitas dan kuota provider di mesin demo. Uji lokal tidak menjamin ketersediaan layanan eksternal pada 13 Desember.

## Laporan dan SQL

PDF September 2026 memuat 70 pengeluaran × Rp10.000,25 = **Rp700.017,50** di 9 halaman A4. Catatan panjang 108 pengulangan beserta penanda akhir, teks 293 karakter tanpa spasi, aksen café, tanda baca, nomor halaman, tiga penanda lanjutan dan 70 nominal berhasil dibaca kembali. Batas awal 1 September 00.00.00 dan batas akhir 30 September 23.59.59 WIB masuk. Baris tetangga di luar bulan, pemasukan dan transaksi akun lain tersaring. Juni kosong menghasilkan satu halaman Rp0,00. Semua halaman diperiksa melalui Poppler dan ekstraksi teks, laporan panjang juga dirender dengan PDF.js pada tiga lebar. Font Helvetica standar mengganti karakter di luar WinAnsi dengan tanda tanya. Cetak fisik belum diuji.

Pengukuran [14 GET](select.json) mencatat SELECT dari Sequelize, dua SELECT awal untuk users dan auth_sessions. Setelah autentikasi, daftar tiga Budget dengan lima alokasi memakai satu JOIN termasuk allocated_amount. Daftar transaksi memakai dua SELECT untuk limit 1 maupun 50, laporan 70 baris memakai satu, lima wish memakai tiga untuk daftar, jadwal dan pembayaran secara berkelompok. Dashboard memakai empat untuk agregat, anggaran, wallet dan tagihan. Halaman dashboard meminta daftar transaksi terbaru secara terpisah. Nilai rows null berarti respons berbentuk objek. Hasil ini mengukur skenario yang diuji.

## Menjalankan ulang tes

Sesudah setup lokal, gunakan Node 24 dan database uji yang mengizinkan pembuatan serta penghapusan skema sementara. Dari root di PowerShell dengan konfigurasi lokal Laragon, jalankan

```powershell
cd js
npm run audit:env
$env:RUN_MYSQL_TESTS = "1"
npm test
Remove-Item Env:RUN_MYSQL_TESTS
cd ../laravel
php vendor/bin/phpunit
cd ..
```

Tes ini mencakup [alur AI dan W8](../../js/tests/ai-flow-mysql.test.js), [reservasi](../../js/tests/ai-wallet.test.js), [rekening manual](../../js/tests/bank-free-mysql.test.js), [PDF](../../js/tests/expense-pdf.test.js) dan [gangguan dashboard](../../laravel/tests/Feature/MobileFinanceTest.php). Untuk mengulang pemeriksaan tampilan, ikuti checklist.csv pada akun uji biasa dan admin di tiga lebar. Hasil browser yang disertakan berasal dari sesi Chromium terpisah.
