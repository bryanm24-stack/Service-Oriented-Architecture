# Verifikasi — Final Kenneth 29

Disiapkan 13 Desember 2026 untuk SOA-20261214-29. Suite finansial memakai kalender uji tetap 14 Desember 2026; database yang digunakan adalah MariaDB/InnoDB nyata, Express melalui HTTP dan Laravel render/HTTP. Provider asli tidak dipanggil.

## Hasil eksekusi

| Pemeriksaan | Hasil |
| --- | --- |
| `npm test` | 53 lulus, 10 skenario database dilewati di perintah unit; 0 gagal |
| `npm run test:mysql` | 86 lulus, 0 gagal; mencakup finansial, profil, recurring, kategori, AI/wallet dan payment audit |
| `php artisan test` | 66 lulus, 520 assertion, 0 gagal |
| Newman final | 177 request, 229 assertion, 0 gagal; provider AI nyata dilewati |
| Newman recurring ringkas | 22 request, 36 assertion, 0 gagal |
| Matriks method/path | 79/79 memiliki request; kehadiran request bukan bukti provider nyata berhasil |
| HTTP web nyata | 9 pemeriksaan lulus: login, halaman aktif, simpan mode malam, reload, aset, dan halaman retired |
| Ekstraksi PDF aktual | Total Rp410.000,22, tujuh expense, satu halaman |

Jumlah baris suite adalah hasil per perintah, bukan jumlah tes unik yang boleh dijumlahkan; beberapa unit juga dijalankan pada suite database.

## Expected/actual finansial

| Keadaan | Expected income | Actual income | Expected expense | Actual expense | Expected selisih | Actual selisih |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sebelum konfirmasi | 1200000.22 | 1200000.22 | 385000.18 | 385000.18 | 815000.04 | 815000.04 |
| Sesudah konfirmasi | 1200000.22 | 1200000.22 | 410000.22 | 410000.22 | 790000.00 | 790000.00 |

Expected ditetapkan pada fixture sebelum membaca respons. Hash fixture direkam dalam `actual-mysql.json`. `expected-actual.csv` memuat perbandingan tambahan, termasuk angka besar, tanggal WIB, replay dan data demo.

## Rollback, race dan histori

- Kegagalan WishPayment sesudah INSERT transaksi mengembalikan jumlah transaksi dan status wish ke kondisi awal. Retry bersamaan memakai expense yang sama.
- Konfirmasi tagihan bersamaan menghasilkan status 201/200, satu occurrence dan satu transaction_id. Ulangi pembayaran/konfirmasi tidak menambah expense.
- Kegagalan update occurrence membatalkan transaksi dan cursor. Worker asli memproses backlog 32 hari dalam batch 24+8.
- Edit aturan gaji menjadi bisnis mempertahankan snapshot nama/nominal transaksi yang sudah tercatat; nominal/type mendatang dapat diubah. Pause/resume melewati periode jeda.
- Konfirmasi tagihan jatuh tempo 6 Desember yang dicatat 14 Desember mengembalikan `transaction_date=2026-12-14`; UI history mengikuti tanggal transaksi, detail aturan tetap menunjukkan jadwal.
- Perubahan password yang gagal mencabut sesi juga membatalkan hash password baru. Setelah berhasil, semua access/refresh sesi lama ditolak. Race login dengan password lama tidak meninggalkan sesi valid.
- Seeder dua kali mempertahankan jumlah data. Pengujian tambahan membuktikan akun demo yang mengganti nama dan mode malam tidak diatur ulang ketika di-seed kembali.

## UI dan batas verifikasi

Tes Laravel merender angka aktual DB pada dashboard, transaksi, recurring, wishlist dan tanda pembayaran; input kecil/besar Indonesia, histori, tanggal WIB, pengaturan, password, mode akun dan halaman yang dihapus juga diperiksa. HTTP nyata berhasil login, membuka halaman aktif, menyimpan tema gelap dan memuat ulang aset serta halaman. Tes perilaku JavaScript membuktikan pilihan manual menang atas preferensi OS, sedangkan pilihan sistem mengikuti perubahannya.

Browser jarak jauh mengembalikan 401 dari lingkungan akses localhost sebelum mencapai aplikasi. Oleh karena itu pemeriksaan screenshot desktop/ponsel dan kontras visual aktual belum dinyatakan lulus. Breakpoint 390×844 dan 1440×900 disediakan sebagai checklist manual di panduan demo. File .bat ditinjau tetapi tidak dieksekusi di Windows; runtime yang dipakai untuk pengujian adalah Linux. Provider AI/Midtrans nyata tidak diuji.

## Cakupan yang dihapus

Tips gratis, Budget/Anggaran dan Rekening & target tidak lagi menjadi kriteria demo. API dan halaman lama mengembalikan 410 setelah autentikasi. Tabel/relasi legacy dipertahankan demi migrasi aman; bukan sumber hitungan UI. Bukti dari milestone lama dan `docs/history/` adalah arsip, bukan hasil terkini.
