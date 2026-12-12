# Panduan demo — Final Kenneth 29

Versi 13 Desember 2026 untuk milestone SOA-20261214-29. Gunakan source **ProjectSOA_Final_Kenneth29.zip** secara utuh. Versi ini melanjutkan Automatic v2 dan menghapus tips gratis, anggaran, serta Rekening & target.

## Persiapan

1. Aktifkan MySQL di Laragon. Ekstrak paket ke folder baru; pertahankan struktur `js/src` dan `laravel`.
2. Salin `.env` lama ke folder yang bersesuaian jika mempertahankan database. Sesuaikan koneksi MySQL pada `js/.env`; setup memakai `.env.example` untuk konfigurasi yang belum ada.
3. Dari folder utama jalankan `RUN_SOA.bat --setup`. Tunggu migrasi selesai dan kedua server berjalan.
4. Di terminal baru jalankan `ISI_DATA_DEMO.bat`. Alternatif: dari `js` jalankan `npm run db:seed:demo`. `NODE_ENV` harus `development`.
5. Buka **http://127.0.0.1:8000**.

Migrasi mempertahankan data dan menambahkan `users.theme`. Tabel historis fitur yang dihentikan tetap disimpan, tetapi UI/API fungsionalnya tidak aktif. Seeder baru tidak membuat anggaran, rekening, atau target tabungan. Tidak perlu mengimpor SQL dummy terpisah.

## Login

Password awal: **DemoSOA2026!**

| Akun | Email | Peran |
| --- | --- | --- |
| Administrator Demo | admin.soa.demo@example.com | admin |
| Kenneth Demo | kenneth.soa.demo@example.com | user |
| Dana Demo | dana.soa.demo@example.com | user |
| Rafael Demo | rafael.soa.demo@example.com | user |

Seeder tidak mengatur ulang password, nama tampilan atau mode akun demo yang sudah dikenal. Jika Anda pernah mengganti password, gunakan password baru tersebut. Setiap akun memiliki data keuangan sendiri; Dana memakai contoh pemasukan bisnis lebih besar.

## Isi data demo

- Kategori pribadi, transaksi manual dan otomatis pada bulan berjalan serta dua bulan sebelumnya.
- Lima aturan otomatis: gaji/bisnis bulanan, sewa bulanan, token listrik setiap dua bulan, langganan bulanan, penjualan mingguan.
- Satu aturan biaya iklan yang dijeda, dan satu tagihan internet Rp150.000 yang memakai konfirmasi untuk demonstrasi pembayaran sekali.
- Laptop Rp12 juta dengan DP Rp2,4 juta, tenor 12 bulan tanpa bunga dan cicilan Rp800.000; DP serta cicilan pertama sudah tercatat sesuai tanggal contoh. Liburan masih rencana; kursi cash Rp1,8 juta sudah dibayar.
- Kuota awal 10.000 token per akun melalui ledger `demo_seed` satu kali. Order contoh berstatus failed/cancelled/expired; tidak ada settlement provider palsu.

Transaksi setelah tanggal seed tidak dibuat. Kursi tercatat setelah tanggal 2, cicilan pertama setelah tanggal 5. Menjalankan seed ulang tidak menggandakan transaksi yang sama atau menimpa aturan yang telah diubah/diarsipkan. Analisis AI dan pembayaran provider memerlukan konfigurasi provider sendiri.

## Urutan demonstrasi UI

| Tahap | Tindakan | Yang diperiksa |
| --- | --- | --- |
| 1 | Login Kenneth, buka Ringkasan dan pilih bulan | Periode WIB jelas; pemasukan − pengeluaran = selisih |
| 2 | Transaksi → Tambah; buat pemasukan dan pengeluaran | Jenis tidak tertukar; `15.000,50` disimpan sebagai `15000.50` |
| 3 | Filter periode, jenis dan kategori | Daftar, jumlah transaksi, ringkasan dan PDF memakai filter yang dimaksud |
| 4 | Transaksi berulang → gaji → Edit aturan | Ubah nama menjadi pendapatan bisnis dan nominal berikutnya; histori lama tetap |
| 5 | Jeda lalu lanjutkan aturan | Masa jeda tidak ditagih; tanggal berikutnya mengikuti kalender aturan |
| 6 | Buka “Tagihan internet · konfirmasi” | Klik **Catat tagihan dibayar** sekali; hasil muncul pada transaksi. Retry tidak menggandakan expense |
| 7 | Wish & cicilan → detail laptop | DP, tenor 12 bulan, cicilan yang tercatat dan sisa dibedakan dari rencana |
| 8 | Buat wish cash kecil, lalu catat dibayar | Satu pembayaran menghasilkan satu expense dan rencana berstatus lunas |
| 9 | Ekspor PDF pengeluaran periode yang sama | Total expense sama; income dan rencana yang belum dibayar tidak ikut dihitung |
| 10 | Klik nama/avatar → Pengaturan akun | Simpan nama, pilih mode malam, reload; pilihan tetap tersimpan |
| 11 | Ganti password dengan password lama yang benar | Semua sesi diakhiri; login kembali memakai password baru |

Tanggal pada tabel **Jadwal & riwayat** adalah tanggal jatuh tempo jadwal. Riwayat pencatatan menampilkan tanggal finansial transaksi. Untuk aturan otomatis, tanggal finansial mengikuti jadwal; untuk tagihan konfirmasi, tanggal finansial adalah hari pembayaran dicatat. Perbedaan tersebut disengaja dan dapat diperiksa melalui referensi transaksi.

Backend perlu hidup agar jadwal diproses. Pemeriksaan berjalan saat startup dan setiap 60 detik. Browser boleh ditutup. Saat backend kembali hidup, jadwal tertinggal diproses dalam batch, menggunakan tanggal jadwal aslinya. Pencatatan ini tidak memindahkan uang atau memeriksa mutasi bank.

## Contoh akun demo yang diverifikasi

Pada seed baru bertanggal **13 Desember 2026**, akun Kenneth, periode **Desember 2026**:

| Komponen | Nilai |
| --- | ---: |
| Gaji otomatis | Rp5.000.000,00 |
| Penjualan mingguan yang sudah tiba | Rp350.000,00 |
| Pendapatan usaha manual | Rp750.000,00 |
| Total pemasukan | **Rp6.100.000,00** |
| Pengeluaran manual harian | Rp530.500,50 |
| Sewa, listrik dan langganan otomatis | Rp1.799.000,00 |
| Kursi cash dan cicilan laptop pertama | Rp2.600.000,00 |
| Total pengeluaran | **Rp4.929.500,50** |
| Selisih | **Rp1.170.499,50** |

Tagihan konfirmasi Rp150.000 masih belum menjadi expense pada keadaan awal. Sesudah dicatat, expense menjadi Rp5.079.500,50 dan selisih Rp1.020.499,50. DP laptop contoh berada pada bulan sebelumnya. Nilai di atas berubah secara wajar jika tanggal seed atau transaksi pengguna berbeda; jangan membandingkannya dengan periode lain tanpa menyesuaikan filter.

## Dataset pengujian Kenneth 29

Dataset pembuktian terpisah menggunakan waktu uji tetap 14 Desember 2026 dan akun QA yang dibuat runner. Ini bukan akun demo harian.

| Kondisi | Pemasukan | Pengeluaran | Selisih | Jumlah |
| --- | ---: | ---: | ---: | ---: |
| Sebelum konfirmasi | Rp1.200.000,22 | Rp385.000,18 | Rp815.000,04 | 8 |
| Sesudah konfirmasi | Rp1.200.000,22 | Rp410.000,22 | Rp790.000,00 | 9 |

Ulangi melalui `npm run test:kenneth29` dari `js`. Detail expected/actual dan PDF hasil nyata ada di `evidence/SOA-20261214-29/`. Koleksi Postman aktif adalah `SOA-Final-Kenneth29.postman_collection.json`; gunakan environment `SOA-Final-Local` dan jalankan berurutan.

## Pemeriksaan ponsel dan tampilan

Form pengaturan menggunakan satu kolom pada lebar kecil; navigasi dan tabel memakai komponen bersama. Periksa pada perangkat Anda dengan viewport 390×844 dan desktop 1440×900: form tidak keluar layar, tabel dapat digeser, badge terbaca, tombol simpan terlihat, dan pilihan terang/malam tetap kontras. Browser pengujian jarak jauh pada lingkungan pengerjaan menolak akses lokal dengan 401, sehingga screenshot/responsivitas visual belum dinyatakan lulus. Tes HTTP nyata, render Blade, perilaku mode perangkat, dan angka API/PDF sudah dijalankan; hasilnya dirinci pada `VERIFIKASI.md`.
