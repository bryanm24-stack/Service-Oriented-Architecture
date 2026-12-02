> **Pembaruan 2 Desember 2026:** pemeriksaan pembayaran sekarang otomatis dan pengguna dapat membuat kategori pribadi. Bagian kategori pada panduan lama di bawah telah diperbarui oleh PANDUAN_OTOMATIS_DAN_KATEGORI.md.

# Perbaikan SOA — 1 Desember 2026

Paket ini berisi file perubahan untuk proyek ZIP (7), juga dapat dipasang pada ZIP (8). Ekstrak di folder utama proyek, sejajar dengan `js/` dan `laravel/`, lalu izinkan penimpaan file yang disertakan. `BudgetController.php` yang benar ikut disertakan untuk memperbaiki backtick ekstra pada ZIP (8).

## Perubahan

1. **Paket token untuk semua pengguna.** Katalog bersifat bersama, bukan milik akun Bryan. Halaman katalog tidak lagi bergantung pada keberhasilan pembacaan wallet atau API key AI. Wallet dibuat dengan saldo nol bila belum ada. Penguncian sinkronisasi pembayaran diperbaiki untuk permintaan serentak; kredit tetap satu kali dan hanya ke pemilik order.
2. **Tips keuangan.** Checkbox diterjemahkan menjadi `true/false` pada query HTTP. API juga menerima `1/0` untuk pemanggilan langsung. Nilai tidak valid tetap ditolak. Tips tidak bergantung pada layanan bank maupun kuota AI.
3. **Pencatatan manual.** Menu Bank & mutasi dihapus. URL bank lama mengembalikan status 410 dan arahan pencatatan manual; endpoint impor tidak lagi aktif. Tabel dan transaksi historis dipertahankan. Catat pemasukan/pengeluaran melalui menu Transaksi. Menu Aplikasi juga dihapus dari sidebar sesuai permintaan sebelumnya; PWA tetap tersedia melalui browser.
4. **25 kategori bawaan.** Dipilih opsi memperbanyak katalog bersama. Migrasi menambahkan kategori seperti Gaji, Bonus, Usaha, Freelance, Langganan, Internet, Rumah, Pendidikan, Kesehatan, dan Wishlist/Cicilan. Administrator tetap dapat mengelola katalog; pengguna biasa memilih kategori, belum membuat kategori pribadi. ID kategori, nama hasil edit, dan transaksi lama tidak diganti.
5. **Kartu Wish & cicilan.** Daftar berisi nama barang, harga, metode, tenor, nominal bulanan, progres dan sisa pembayaran. Klik kartu untuk membuka detail. Jadwal cicilan 1 sampai terakhir ada di detail. Tombol Catat sudah dibayar membuat pengeluaran dan memperbarui status. Status keseluruhan menjadi Lunas setelah seluruh cicilan dan DP tercatat. Pembayaran ini pencatatan manual, bukan transfer otomatis atau pembayaran cicilan melalui Midtrans. Midtrans tetap untuk pembelian token.

## Pemasangan dan menjalankan

Aktifkan MySQL di Laragon. Hentikan server JS/Laravel lama dengan Ctrl+C sebelum menjalankan ulang. Pertahankan `.env` milik Anda. Tidak perlu mengganti API key atau menjalankan `migrate:fresh`.

Jalankan urutan berikut di CMD dari folder utama proyek:

```bat
cd js
npm install
npm run db:migrate
npm run db:seed:tokens
cd ..\laravel
composer install
php artisan optimize:clear
cd ..
RUN_SOA.bat
```

`db:seed:tokens` menambahkan tiga paket harga DEMO bila belum tersedia. Ini diperlukan jika anggota lain memakai database lokal sendiri yang masih kosong. Seed tidak menimpa paket yang sudah diedit, mengaktifkan paket yang telah diarsipkan, mengubah status pembayaran, atau memberikan kuota gratis. Database tiap komputer tetap terpisah; katalog yang sama antar akun berlaku pada database yang sama.

Jika tidak memakai BAT, buka dua terminal: jalankan `npm run dev` dari `js/` dan `php artisan serve --host=127.0.0.1 --port=8000` dari `laravel/`. Port 3001 dan 8000 harus tersedia. Setelah server aktif, buka `http://127.0.0.1:8000` dan lakukan Ctrl+Shift+R agar CSS/PWA terbaru termuat.

## Pemeriksaan singkat

- Masuk sebagai pengguna biasa kedua: buka AI & Token → Paket token, buat order, buka checkout sandbox.
- Centang/lepas kedua checkbox Tips keuangan: halaman tetap tampil tanpa pesan boolean.
- Buka Transaksi: pemasukan/pengeluaran dicatat manual. Bank tidak tampil di sidebar.
- Buka Kategori atau form transaksi: kategori bawaan bertambah setelah migrasi.
- Tambah rencana cicilan: daftar hanya kartu; klik untuk melihat jadwal. Catat satu cicilan, lalu pastikan status dan pengeluaran berubah. Pengulangan pembayaran tidak membuat pengeluaran ganda. DP yang belum dicatat mencegah status Lunas.

Migrasi tidak mereset data lama. Pengujian memakai database terpisah dan respons Midtrans tiruan, tanpa memakai kredensial atau membuat transaksi pada akun Midtrans Anda.

## Hasil pengujian

- 101 tes Node dengan database MariaDB: lulus seluruhnya, tanpa tes dilewati.
- 35 tes Laravel / 241 assertion: lulus.
- 14 pemeriksaan browser: kartu, detail, tunai, empty-state, keyboard, serta lebar 320/375/820/1440 piksel; tidak ada overflow horizontal atau error JavaScript.
- Respons Midtrans pada pengujian ditirukan (mock), bukan transaksi sandbox langsung. BAT Windows tidak diubah dan tidak dijalankan di lingkungan pengujian Linux.
