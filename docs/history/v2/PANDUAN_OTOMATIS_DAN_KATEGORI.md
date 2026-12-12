> Pembaruan 12 Desember 2026: alur transaksi berulang otomatis dan akun demo mengikuti [PANDUAN_DEMO.md](PANDUAN_DEMO.md). Keterangan konfirmasi recurring dalam dokumen ini menjelaskan kompatibilitas aturan lama.

# Pembayaran otomatis dan kategori pribadi

Fitur ini sudah terintegrasi dalam ZIP lengkap. Panduan mulai ada di README.md. Tidak ada `.env`, Server Key, session, log pengguna, atau dependency vendor/node_modules yang dikirim dalam paket.

## Pembayaran: tidak perlu tombol cek manual

1. Pengguna memilih paket dan membayar melalui Midtrans/Sandbox.
2. Midtrans mengirim webhook ke backend jika URL HTTPS publik tersedia. Backend meminta status resmi Midtrans sebelum mengubah status dan saldo.
3. Backend juga menjalankan pemeriksa otomatis sebagai fallback, secara default setiap **15 detik**, untuk order pending ber-ID `SOA-...`, termasuk bila metadata checkout lokal belum tersimpan. Ini tetap berjalan saat halaman/browser ditutup, selama server Node masih hidup.
4. Halaman order/checkout memeriksa hasil backend setiap **5 detik** saat halaman aktif. Setelah status berubah, halaman memperbarui dirinya. Riwayat order mengikuti perubahan backend tanpa membuat order baru.
5. Status menjadi **Lunas** dan token diberikan satu kali setelah Midtrans mengonfirmasi `settlement` atau `capture` yang diterima. Pending, challenge, gagal, kedaluwarsa, atau timeout tidak dianggap lunas. Refund/chargeback tetap memerlukan pemeriksaan.

Jadi pembaruan tidak harus menunggu klik Cek ulang. Kecepatan tetap mengikuti proses Midtrans dan koneksi; fallback bukan jaminan waktu mutlak. Pengguna yang menutup halaman tidak kehilangan pembayaran karena verifikasi backend dan ledger tetap berjalan.

Finish callback untuk checkout baru diarahkan ke detail order yang sama, bukan ke daftar order umum. Sesi checkout lama tetap memakai callback yang sudah tersimpan di Midtrans; ordernya masih dapat diperiksa otomatis oleh backend.

### Konfigurasi lokal

Pertahankan key sandbox dan konfigurasi database yang sudah benar pada `js/.env`. Nilai di bawah opsional karena sudah menjadi default program:

```dotenv
MIDTRANS_ENVIRONMENT=sandbox
MIDTRANS_AUTO_SYNC=true
MIDTRANS_SYNC_INTERVAL_MS=15000
MIDTRANS_SYNC_BATCH_SIZE=10
MIDTRANS_FINISH_URL=http://127.0.0.1:8000/app/token-purchases
```

Jika memakai `localhost` untuk Laravel, sesuaikan hostname URL finish dengan alamat yang dipakai saat login. Jangan campur `localhost` dan `127.0.0.1` agar cookie sesi tetap sesuai.

Untuk konfirmasi webhook langsung, isi `MIDTRANS_NOTIFICATION_URL` dengan URL HTTPS publik yang sebenarnya, berakhiran `/api/v1/payments/midtrans/notifications`. Node berada di port 3001, bukan Laravel 8000. Jangan memasukkan URL contoh palsu. Boleh dibiarkan kosong saat lokal: pemeriksa backend tetap meminta status ke Midtrans melalui koneksi keluar dan tidak membutuhkan tunnel publik.

Tidak ada auto-approval buatan. Jika pembayaran masih pending menurut Midtrans, sistem menunggu. Pengaturan `MIDTRANS_WEBHOOK_AUTH_MODE` dan Signature Secret Key dari patch audit tetap didukung; autentikasi webhook tidak dihilangkan.

## Kategori: pengguna dapat menambah sendiri

- Menu **Keuangan → Kategori** sekarang menyediakan form **Tambah kategori sendiri**.
- Form transaksi dan biaya rutin menyediakan **+ Tambah kategori sendiri**. Dialog menyimpan kategori, langsung memilihnya pada dropdown, dan mempertahankan nominal/catatan yang sedang diketik.
- Kategori baru dari UI pengguna bersifat **pribadi**, termasuk jika yang memakai form pribadi adalah admin. Pemilik diambil dari JWT backend, bukan `user_id` dari browser.
- Kategori pribadi hanya dapat dipilih/dibaca pemiliknya. ID kategori pengguna lain ditolak pada transaksi, anggaran dan biaya rutin.
- Kategori bawaan tetap tersedia bersama. Admin membuat/mengelola kategori bersama melalui menu Administrator.
- Nama dinormalisasi; duplikat dalam akun yang sama ditolak. Dua akun boleh memiliki kategori pribadi dengan nama sama. Dropdown menambahkan label “Pribadi” agar mudah dibedakan dari kategori bersama.
- Buka **Kelola kategori** untuk mengganti nama atau menghapus kategori pribadi. API juga melindungi perubahan/penghapusan kategori. Kategori yang sudah dipakai tidak dapat dihapus sehingga histori tetap terbaca.

Kontrak API kategori: `GET/POST /api/v1/categories`, `GET/PUT/PATCH/DELETE /api/v1/categories/:id`. Pengguna biasa membuat kategori pribadi secara default. Admin dapat memakai `scope: personal`; kategori bersama hanya dapat dibuat admin. `user_id` dari client ditolak. UI pribadi selalu mengirim scope personal dari service Laravel.

## Cara memasang — satu urutan

Ekstrak ZIP ke folder baru. Siapkan konfigurasi lokal dan MySQL seperti di README, lalu dari CMD di root:

~~~bat
RUN_SOA.bat --setup
~~~

Setelah berjalan, tekan **Ctrl+Shift+R** pada browser untuk memuat JavaScript/PWA terbaru. Migrasi wajib dijalankan sebelum server versi baru digunakan.

Migrasi menambah `categories.user_id` nullable, unique kategori per pemilik, relasi pemilik, `token_purchases.payment_checked_at` dan indeks pemeriksaan. Kategori lama tetap bersama (`user_id = NULL`). ID, transaksi dan pembayaran lama tidak direset. Tidak memakai `migrate:fresh` atau `sync({force:true})`.

## Pengujian patch sebelum digabung (hasil build lengkap: evidence/complete.json)

- **124 tes Node/database lulus**, tanpa skip, termasuk dua pemeriksa otomatis berjalan bersamaan, pending/timeout tanpa kredit, isolasi kategori pada transaksi/anggaran/recurring, serta migrasi skema lama berulang.
- **48 tes Laravel / 376 assertion lulus**, termasuk endpoint status JSON yang mengikuti backend dan kategori pribadi dari form/dialog.
- **18 pemeriksaan browser lulus** pada lebar 320, 375 dan 1440 piksel: dialog kategori, pemilihan otomatis, draft tetap ada, pesan duplikat, pending → paid tanpa klik, error provider tanpa false-success, dan pembaruan riwayat.
- Tes otomatis memakai respons Midtrans tiruan dengan database nyata. Tidak mengklaim transaksi sandbox asli berhasil. Kendala bukti sandbox HTTPS dari audit sebelumnya dicatat terpisah pada `evidence/SOA-20261202-20/`.

Untuk menjalankan tes backend fitur ini dengan database uji yang dapat dibuat/dihapus, dari folder `js/`:

```bat
set RUN_MYSQL_TESTS=1
npm run test:automatic
set RUN_MYSQL_TESTS=
```

Untuk pemeriksaan manual: bayar satu order sandbox, kembali ke detailnya dan tunggu konfirmasi otomatis; jangan klik cek. Pastikan status Lunas dan saldo naik sesuai kuota satu kali. Kemudian masuk dengan dua akun berbeda, tambahkan kategori dari akun pertama dan pastikan akun kedua tidak melihat atau dapat memakainya.

Rujukan mekanisme webhook/status: https://docs.midtrans.com/docs/https-notification-webhooks
