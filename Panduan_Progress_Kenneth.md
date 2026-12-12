> Pembaruan 12 Desember 2026: alur transaksi berulang otomatis dan akun demo mengikuti [PANDUAN_DEMO.md](PANDUAN_DEMO.md). Keterangan konfirmasi recurring dalam dokumen ini menjelaskan kompatibilitas aturan lama.

# SOA-20261123-15 · Biaya rutin dan konfirmasi tagihan
**Kenneth · Bukti pengujian 1 Desember 2026**

Tagihan Internet Rp150.000 menghasilkan satu transaksi Rp150.000 meskipun dua permintaan konfirmasi datang bersamaan dan permintaan yang sama dikirim lagi. Konfirmasi pertama mendapat HTTP 201. Permintaan ulang mendapat HTTP 200 dengan ID transaksi pertama.

## Jalankan di Laragon

1. Hentikan terminal API dan Laravel versi lama, aktifkan MySQL di Laragon, lalu ekstrak ZIP ini ke **folder baru**. Buka PowerShell di folder yang berisi `RUN_SOA.bat`, `js`, dan `laravel`.
2. Untuk memakai database dan integrasi kelompok yang sudah berjalan, salin **`js/.env` dan `laravel/.env` milik proyek lama** ke lokasi yang sama pada folder baru. Pertahankan nilai DB, JWT, APP_KEY, dan Midtrans milik tim. Periksa tiga baris AI dalam panduan terpisah. Untuk instalasi pertama, file `.env` di ZIP sudah berisi konfigurasi dasar lokal. Sesuaikan `DB_NAME`, `DB_PORT`, `DB_USER`, dan `DB_PASSWORD` di `js/.env`.
3. Dengan Node 24 atau lebih baru dan PHP 8.3 atau lebih baru, jalankan perintah berikut. Migrasi menambah kolom dan indeks serta menghubungkan transaksi recurring lama. Buat cadangan database pengembangan sebelum menjalankan migrasi pada data kelompok.

```powershell
cd js
npm run auth:keys
npm run db:migrate
cd ..\laravel
php artisan optimize:clear
```

Jika memakai `laravel/.env` baru dan nilai `APP_KEY=` masih kosong, jalankan `php artisan key:generate` dari folder `laravel`. Untuk konfigurasi lama yang sudah memiliki APP_KEY, lanjutkan langsung.

```powershell
cd ..
.\RUN_SOA.bat
```

Buka [aplikasi lokal](http://127.0.0.1:8000). ZIP menyertakan dependency dari proyek asal. Jika Laragon melaporkan dependency tidak lengkap, jalankan `npm ci` di `js` atau `composer install` di `laravel` sesuai pesan. Runner mulai bersama server API, segera memproses satu batch lalu memeriksa kembali setiap 60 detik. Saat laptop mati, proses berhenti. Saat dinyalakan kembali, runner melanjutkan dari tanggal yang tersimpan.

## Demo yang bisa ditunjukkan ke dosen

1. Di **Keuangan → Biaya rutin → Tambah tagihan**, isi nama **Internet rumah**, nominal **150000**, dan pilih kategori yang tersedia. Pilih **Bulanan**. Gunakan **hari ini** untuk tanggal mulai dan jatuh tempo pertama. Simpan.
2. Buka **Ringkasan** dan **Transaksi** pada dua tab lain. Kembali ke Biaya rutin. Klik **Perbarui jadwal** dua kali. Tagihan tetap menunggu konfirmasi. Di **Tips keuangan**, kewajiban yang belum dibayar masuk proyeksi.
3. Klik **Konfirmasi tagihan** pada baris yang jatuh tempo. Periksa nama, nominal, dan kategori, lalu klik **Ya, catat pengeluaran**. Status menjadi **Sudah dicatat** dan muncul tautan **Transaksi #…**. Reload halaman. Tautannya tetap mengarah ke transaksi yang sama.
4. Klik tautan transaksi, lalu buka **PDF pengeluaran**. Cocokkan ID transaksi, ID periode tagihan, dan nominal. Dashboard serta riwayat pada tab yang sudah terbuka ikut memuat ulang di browser yang mendukung BroadcastChannel. Pada bulan pencatatan, pengeluaran naik Rp150.000 dan komitmen untuk tagihan itu berkurang Rp150.000. Jika ada transaksi lain, periksa **selisih sebelum/sesudah**.
5. Buka periode yang masih mendatang. Tombolnya **Edit periode**. Perubahan nominal dan tanggal di baris tersebut berlaku untuk satu periode. **Edit template** memperbarui snapshot mendatang yang masih dapat diubah. Jika pola kalender diganti, jadwal mendatang dibentuk ulang mulai dari tanggal berikutnya.

## Bukti minimum yang bisa diulang

Aktifkan MySQL, buka PowerShell dari folder utama proyek, lalu jalankan:

```powershell
cd js
npm run test:recurring
```

Tes membuat database pengujian bernama acak `soa_test_recurring_...` pada server pengembangan, lalu membersihkannya setelah selesai. Akun MySQL pengujian memerlukan izin membuat dan menghapus database uji tersebut. Jalur normal aplikasi hanya memerlukan akses ke database proyek yang sudah disiapkan.

**Output aktual uji paralel dan retry**

```text
Occurrence #1 | transaksi 2, 2, 2 | COUNT=1 | SUM=150000.00
tests 7
pass 7
fail 0
skipped 0
```

Tes sengaja menggagalkan satu penyimpanan setelah INSERT untuk membuktikan rollback. Database lalu memberikan ID 2 pada transaksi yang berhasil. Nomor di laptopmu bisa berbeda. Tes browser memakai database terpisah, sehingga PDF contohnya menampilkan transaksi #1.

Untuk membuktikan hasil demo milikmu di SQLyog, pilih database proyek, lalu ganti angka 1 dengan **ID periode tagihan** dari halaman Biaya rutin:

```sql
SET @periode_tagihan = 1;

SELECT o.id_occurrence, o.status, o.amount_snapshot, o.transaction_id,
       COUNT(t.id_transaction) AS jumlah_expense,
       COALESCE(SUM(t.nominal), 0) AS total_expense
FROM recurring_occurrences AS o
LEFT JOIN transactions AS t
  ON t.recurring_occurrence_id = o.id_occurrence AND t.type = 'expense'
WHERE o.id_occurrence = @periode_tagihan
GROUP BY o.id_occurrence, o.status, o.amount_snapshot, o.transaction_id;
```

Ambil tiga screenshot untuk laporan tim: ringkasan sebelum konfirmasi, status **Sudah dicatat** beserta tautan transaksi, dan hasil SQL yang menunjukkan **jumlah_expense = 1**. PDF contoh pengujian ada di `docs/Bukti_PDF_Recurring.pdf`.

## Perilaku dan letak implementasi

| Bagian | Perilaku yang dapat diperiksa | File utama |
|---|---|---|
| Eksekusi dan retry | Satu transaksi DB mengunci template dan occurrence, membuat expense dari snapshot, lalu menyimpan ID transaksi. Request ulang membaca referensi yang tersimpan. | `js/src/services/recurringExecution.js` |
| Constraint database | Kombinasi template dan tanggal jadwal unik. Referensi occurrence pada transaksi dan referensi transaksi pada occurrence masing-masing unik. | `sql/Gabungan.sql`, `js/scripts/migrate.js` |
| Otorisasi | `POST /api/v1/recurring-costs/run` hanya memproses template milik pemegang JWT. `POST /api/v1/recurring-costs/:id/occurrences/:occurrenceId/confirm` memeriksa kedua ID dalam kepemilikan yang sama. Konfirmasi masa depan dan edit tagihan tercatat menghasilkan 409. | `js/src/routes/recurringCost.js`, `js/src/controllers/recurringCost.js` |
| Runner server | Identitas proses `recurring:prepare` memakai kredensial acak sementara yang berlaku hanya di `POST /internal/recurring/run`. Endpoint hanya menerima batch persiapan tetap. Identitas ini tidak dapat mengonfirmasi tagihan. | `js/src/services/recurringRunner.js`, `js/index.js` |
| Kalender | Maksimum 24 periode per eksekusi catch-up, dengan paling banyak satu pratinjau periode berikut per template yang diproses. Kalender memakai Asia/Jakarta dan hari acuan awal. Contoh: 31 Jan → 28/29 Feb → 31 Mar. | `js/src/services/recurringCalendar.js` |
| Jeda dan arsip | Jeda dan arsip menghentikan penjadwalan berikutnya. Kewajiban yang sudah jatuh tempo tetap dapat dikonfirmasi. Saat dilanjutkan, periode selama jeda dilewati. Setelah tanggal akhir terlampaui, UI menampilkan **Selesai**. | `recurringExecution.js`, `laravel/resources/views/recurring/index.blade.php` |
| Dashboard, tips, PDF | Ringkasan dan PDF memakai tanggal **pencatatan transaksi**. Tips mengambil pengeluaran dan komitmen dalam snapshot pembacaan DB yang sama sehingga satu kewajiban tidak terhitung dua kali ketika ada konfirmasi. | `js/src/controllers/recommendations.js`, `js/src/controllers/reportController.js` |
| Telusur di browser | Tagihan → konfirmasi nominal/kategori → status tercatat → rincian transaksi → dashboard, riwayat atau PDF bulan pencatatan. | `laravel/app/Http/Controllers/RecurringCostController.php`, `laravel/resources/views/expenses/receipt.blade.php` |

`next_due_date` menyimpan tanggal jadwal reguler berikut yang perlu diproses runner. `due_date` adalah tanggal jatuh tempo satu occurrence yang bisa disesuaikan. Setelah batch penuh, cursor tetap menunjuk periode tertinggal berikut supaya server dapat melanjutkan tanpa melompati tagihan.

## Cakupan verifikasi

- **7/7** tes milestone lulus di MariaDB 10.11/InnoDB, termasuk dua konfirmasi paralel, satu retry, rollback, catch-up 39 periode, kalender tahunan dan kabisat, jeda, lanjut, arsip, dan pembatasan pemilik.
- **38/38** tes backend terpilih lulus, termasuk tes milestone di atas, arus kas, tips/impor bank, wish, token, wallet, dan migrasi. **27/27** tes Laravel lulus.
- Uji Chromium memakai PHP 8.3, Express dan database nyata. Dua tab yang sebelumnya sudah terbuka memperbarui ringkasan dan daftar transaksi setelah konfirmasi. Isi PDF yang diunduh diperiksa dengan ekstraksi teks. Bukti waktunya memakai WIB. Berkas BAT tetap perlu dijalankan di Windows/Laragon pengguna.
- Analisis AI diuji melalui browser memakai provider lokal simulasi. Panduan untuk mengaktifkan provider milikmu ada dalam **Panduan_Gemini.md**.
