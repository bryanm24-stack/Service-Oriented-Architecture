# Pembaruan fitur Wish Cash/Cicilan

ZIP ini berisi **file proyek di dalam root repository** (tanpa folder pembungkus), sehingga dapat diekstrak langsung ke folder repository `Service-Oriented-Architecture`.

## Cara menerapkan ke repository lokal
1. Buat backup folder proyek atau commit/stash perubahan pekerjaan yang belum disimpan.
2. Di GitHub Desktop pilih `Repository > Show in Explorer`.
3. Ekstrak ZIP ini langsung ke folder repository yang terbuka. Jika Windows meminta konfirmasi, pilih Replace/Overwrite.
4. Jangan menghapus folder `.git`, file `.env`, `node_modules`, atau `laravel/vendor` milik proyek lokal. ZIP ini sengaja tidak membawa file-file tersebut.
5. Kembali ke GitHub Desktop > Changes. File backend, migrasi, controller, route, dan Blade yang berubah seharusnya tampil sebagai local changes.

## Menjalankan pembaruan
Backend:
```bash
npm install
npm run db:migrate
npm run dev
```

Laravel di terminal lain:
```bash
cd laravel
composer install
php artisan route:list --name=wishes
php artisan serve
```

Buka aplikasi dan pilih menu **Wish / Cicilan**.

## Alur fitur
- Cash: buat Wish dengan harga rencana; masukkan harga aktual saat konfirmasi `Catat Pembelian Cash`. API membuat satu transaksi pengeluaran, menyimpan receipt idempotency, dan menandai Wish purchased. Ini bukan transfer bank.
- Cicilan: masukkan harga, DP, bunga nominal flat tahunan (0% bila tanpa bunga), lalu pilih tenor bulan atau tahun. Tenor tahun dikonversi ke bulan.
- Jadwal cicilan menyimpan snapshot nominal, periode, tanggal jatuh tempo, dan status.
- Tombol `Catat Pembayaran` pada jadwal akan membuat transaksi pengeluaran serta menyimpan `transaction_id`; DP juga dicatat sebagai pengeluaran setelah dikonfirmasi.
- Wish menjadi `Paid` setelah seluruh jadwal dibayar.

## Pemeriksaan
Periksa `docs/SOA-20261108-06.md` untuk aturan bisnis dan daftar endpoint. Skema berada di `sql/Gabungan.sql` dan bersifat additive; jangan menjalankan reset database.

Rincian implementasi dan batas audit akses terbaru: `docs/SOA-20261130-WISH-ACCESS-AUDIT.md`.
