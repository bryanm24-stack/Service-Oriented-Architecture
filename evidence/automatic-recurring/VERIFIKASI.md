# Verifikasi transaksi berulang otomatis

Tanggal: 12 Desember 2026. Database nyata MariaDB/InnoDB, aplikasi Express melalui HTTP. Waktu bisnis dibekukan dalam tes agar expected result dapat diulang. Provider pembayaran/AI nyata tidak dipanggil.

## Dataset terkendali

Expected ditetapkan dalam kode tes sebelum respons API dibaca. Periode Desember 2026: pemasukan otomatis Rp5.000.000, pemasukan manual Rp0,01, listrik otomatis Rp500.000 setiap dua bulan, pengeluaran manual Rp100.000,03 dan Rp0,02. Tidak ada komitmen jatuh tempo yang belum tercatat dalam dataset ini.

| Pemeriksaan | Expected | Actual | Hasil |
| --- | ---: | ---: | --- |
| Default mode | automatic | automatic | Lulus |
| Income due recorded | 1 | 1 | Lulus |
| Electric next canonical date | 2027-02-10 | 2027-02-10 | Lulus |
| Dashboard income | 5000000.01 | 5000000.01 | Lulus |
| Dashboard expense | 600000.05 | 600000.05 | Lulus |
| Dashboard surplus | 4399999.96 | 4399999.96 | Lulus |
| Budget actual expense | 600000.05 | 600000.05 | Lulus |
| Budget remaining | 399999.95 | 399999.95 | Lulus |
| Tips expense | 600000.05 | 600000.05 | Lulus |
| Pending future income excluded from commitments | 0.00 | 0.00 | Lulus |
| ORM/raw identical entries | 5 | 5 | Lulus |
| PDF dataset expense total | 600000.05 | 600000.05 | Lulus |
| PDF dataset count | 3 | 3 | Lulus |
| WIB date stored in UTC instant | 2026-11-30T17:00:00.000Z | 2026-11-30T17:00:00.000Z | Lulus |
| Parallel runs after create | 0 | 0 | Lulus |
| Transaction count unchanged | 5 | 5 | Lulus |
| Original salary name | Salary | Salary | Lulus |
| Original salary amount | 5000000.00 | 5000000.00 | Lulus |
| Next name | Pendapatan bisnis | Pendapatan bisnis | Lulus |
| Next amount | 6000000.01 | 6000000.01 | Lulus |
| January income | 6000000.01 | 6000000.01 | Lulus |
| Historical type unchanged | income | income | Lulus |
| Future type changed | expense | expense | Lulus |
| Resume keeps canonical month day | 2027-05-01 | 2027-05-01 | Lulus |
| No charges for paused months | 2 | 2 | Lulus |
| Due settled once before deletion | 3 | 3 | Lulus |
| Archive still available with income history | 5000000.00 | 5000000.00 | Lulus |
| Rollback inserted transaction count | 9 | 9 | Lulus |
| Rollback cursor | 2026-12-12 | 2026-12-12 | Lulus |
| Rollback occurrence insert | 0 | 0 | Lulus |
| Parallel retry processed exactly one | 1 | 1 | Lulus |
| Retry occurrence count | 1 | 1 | Lulus |
| Retry transaction count | 1 | 1 | Lulus |
| No legacy unpaid converted to actual | 10 | 10 | Lulus |
| Past unrecorded confirmation discarded | 0 | 0 | Lulus |
| Reviewed future snapshot | income | income | Lulus |
| Large automatic amount | 9999999999999.99 | 9999999999999.99 | Lulus |
| Moved occurrence posted only once | 1 | 1 | Lulus |
| Worker startup + bounded catchup | 32 | 32 | Lulus |
| Unique worker occurrence count | 32 | 32 | Lulus |
| Original earliest financial date | 2026-11-01 | 2026-11-01 | Lulus |
| Fresh demo accounts | 4 | 4 | Lulus |
| Fresh demo rules | 24 | 24 | Lulus |
| Second seed added accounts | 0 | 0 | Lulus |
| Second seed added manual transactions | 0 | 0 | Lulus |
| Second seed added rules | 0 | 0 | Lulus |

## Rollback dan anti-duplikasi

Hook InnoDB sengaja menggagalkan update occurrence sesudah INSERT transaksi. Seluruh transaksi database dibatalkan: jumlah transaksi kembali ke nilai awal, occurrence belum ada, dan cursor masih 2026-12-12. Setelah hook dilepas, dua pemrosesan bersamaan menghasilkan satu occurrence dan satu transaksi; total processed keduanya tepat 1. Lihat `actual-mysql.json` dan tes `js/tests/recurring-automatic.test.js`.

Worker background yang benar-benar dipasang pada server HTTP memproses 32 periode harian tanpa memanggil endpoint run milik pengguna. Proses terbagi 24 + 8 dan mempertahankan tanggal asli 1 November–2 Desember. Skenario lain menguji edit gaji menjadi bisnis, perubahan jenis pada jadwal mendatang, pause/resume melintasi bulan, arsip, aturan lama confirmation, preview anchor tanggal 31, nominal besar dan occurrence dengan due date yang dipindahkan.

## Hasil perintah

| Pemeriksaan | Hasil |
| --- | --- |
| `npm start`, lalu GET `/` | HTTP 200; entry point dan modul dapat dimuat |
| `npm test` | 70 lulus, 12 dilewati karena membutuhkan database; 0 gagal |
| `npm run test:mysql` | 52 lulus, 0 gagal |
| Pengujian pembayaran/kategori nyata | 25 lulus, 0 gagal |
| `npm run test:recurring:auto` | 12 lulus, 0 gagal |
| Laravel | 62 lulus, 503 assertion, 0 gagal |
| Newman koleksi final | 198 request, 249 assertion, 0 gagal; 2 request AI sengaja dilewati |
| Newman koleksi otomatis v2 | 23 request, 38 assertion, 0 gagal |

Angka pada tabel menghitung hasil setiap perintah; beberapa unit test dieksekusi ulang dalam suite database, sehingga baris-baris ini bukan jumlah tes unik yang boleh dijumlahkan.

## Data demo

Pada tanggal tetap 12 Desember 2026, seeder baru menambah 4 akun, 104 transaksi manual/tertaut wishlist, 24 aturan, 12 wishlist dan 12 order contoh nonaktif. Transaksi otomatis ditambahkan oleh engine yang sama dengan worker. Seeder dijalankan dua kali; jumlah User, Transaction, RecurringCost, RecurringOccurrence, Wish, WishPayment, TokenLedger, TokenPurchase, Budget dan BudgetCategory tidak berubah pada eksekusi kedua. Login keempat akun, kategori per pemilik, wallet, DP dan cicilan pertama diverifikasi. Kuota demo berasal dari ledger `demo_seed`, bukan settlement palsu.

## UI dan batas verifikasi

62 tes Laravel memeriksa halaman keuangan dan form, termasuk angka Indonesia besar/kecil yang diteruskan sebagai string tepat, income/expense, interval kustom, detail arsip, snapshot histori dan preview dengan anchor. Tiga halaman recurring juga berhasil dirender dengan Blade serta dataset demo. CSS mengatur tampilan desktop dan breakpoint 1100/760 piksel; hasil visual browser desktop/mobile belum dapat dikonfirmasi karena lingkungan browser menolak pembukaan preview lokal. Tidak ada klaim bahwa screenshot atau uji browser interaktif telah lulus.

Backend/migrasi dijalankan di Linux dengan Node/PHP/MariaDB. Launcher `.bat` untuk Laragon ditinjau, namun tidak dijalankan di Windows pada lingkungan ini. Provider AI/Midtrans nyata tidak diuji. Bukti historis pada folder milestone lain bukan bukti pemeriksaan visual terbaru.
