# ProjectSOA — transaksi berulang otomatis dan data demo

Versi 12 Desember 2026. Paket lengkap ini melanjutkan perbaikan Kenneth 21 dan memperbarui alur transaksi berulang.

## Menjalankan di Laragon

1. Ekstrak ZIP ke folder baru, misalnya `C:\laragon\www\Semester5\SOA\ProjectSOA-Automatic`. Di dalamnya harus ada `js`, `laravel`, `sql`, `postman`, dan `RUN_SOA.bat`. Pertahankan seluruh struktur `js/src`; jangan menyalin `index.js` sendirian atau meratakan folder. Ini juga menghindari error `Cannot find module './resourceSchemas'` dari salinan entry point yang keliru.
2. Aktifkan MySQL di Laragon. Gunakan Node.js 24 (versi yang diuji) dan PHP 8.3 atau lebih baru. Composer dan npm diperlukan untuk pemasangan dependency pertama.
3. Untuk mempertahankan database lama, salin `js/.env` dan `laravel/.env` dari proyek lama ke folder yang bersesuaian. Untuk pemasangan baru, perintah setup membuat keduanya dari `.env.example`. Sesuaikan `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, dan `DB_PASSWORD` di `js/.env`; untuk demo gunakan database pengembangan terpisah.
4. Jalankan dari folder utama proyek:
   ```bat
   RUN_SOA.bat --setup
   ```
   Perintah ini memasang dependency yang belum ada, membuat konfigurasi lokal yang belum ada, menjalankan migrasi dan membuka server API serta Laravel. Migrasi mempertahankan data lama. Paket sumber tidak membawa `.env`, `node_modules`, atau `vendor`; dependency dipasang saat setup.
5. Setelah setup berhasil, buka terminal baru di folder utama dan jalankan:
   ```bat
   ISI_DATA_DEMO.bat
   ```
   Alternatif dari folder `js`: `npm run db:seed:demo`. Seeder memerlukan `NODE_ENV=development` dan migrasi yang sudah selesai. Tidak perlu mengimpor SQL dummy secara manual.
6. Buka **http://127.0.0.1:8000**. Untuk menjalankan proyek berikutnya cukup `RUN_SOA.bat`. Jika server lama masih berjalan, hentikan dahulu agar port 3001 dan 8000 tersedia.

Jika hanya menjalankan backend: masuk folder `js`, kemudian `npm start` atau `npm run dev`. Entry point yang benar ada di `js/index.js`, yang memuat modul dari `js/src`.

## Akun demo

Password awal semua akun: **DemoSOA2026!**

| Akun | Email | Peran |
| --- | --- | --- |
| Administrator Demo | admin.soa.demo@example.com | admin |
| Kenneth Demo | kenneth.soa.demo@example.com | user |
| Dana Demo | dana.soa.demo@example.com | user |
| Rafael Demo | rafael.soa.demo@example.com | user |

Keempatnya memiliki data keuangan sendiri. Akun Dana memakai pemasukan bisnis lebih besar untuk membandingkan keadaan antarakun. Admin dapat membuka pengelolaan paket dan kategori. Password akun yang sudah ada tidak ditimpa ketika seeder dijalankan kembali. Akun demo yang nama/perannya sudah berubah ditolak agar tidak menimpa akun lain.

## Isi data

Tanggal mengikuti Asia/Jakarta saat seeder dijalankan. Data manual tersebar pada bulan berjalan dan dua bulan sebelumnya; tanggal transaksi setelah hari ini dilewati.

| Area | Data per akun |
| --- | --- |
| Kategori | 10 kategori pribadi, termasuk Gaji, Pendapatan bisnis, Hunian, Konsumsi, dan Wishlist/Cicilan |
| Rekening | Rekening utama dengan saldo awal demo |
| Transaksi | Pemasukan usaha, belanja, konsumsi, transportasi, kesehatan; termasuk nominal dengan sen |
| Aturan otomatis | Gaji/pemasukan bisnis bulanan; sewa bulanan; listrik setiap 2 bulan; langganan bulanan; penjualan mingguan |
| Aturan dijeda | Biaya iklan setiap 3 bulan |
| Wishlist | Laptop Rp12 juta, DP Rp2,4 juta, 12 cicilan tanpa bunga; liburan cash masih rencana; kursi kerja cash sudah dibayar |
| Pembayaran wishlist | DP laptop bulan lalu dan cicilan pertama bulan ini; pembelian kursi. Pembayaran tertaut ke transaksi aktual sehingga tidak dihitung dua kali |
| Anggaran | 3 anggaran bulanan, masing-masing 7 alokasi kategori |
| Tabungan | Target dana darurat dan modal usaha |
| Token | Kuota demo awal 10.000 per akun, melalui ledger `demo_seed` yang tercatat sekali |
| Pesanan token | Contoh failed, cancelled, expired; tidak menyimulasikan pembayaran provider sebagai paid |

Pembayaran kursi tersedia setelah tanggal 2; cicilan laptop pertama setelah tanggal 5. Jadwal yang belum tiba tetap belum dicatat. Data AI/provider asli tidak dipalsukan: analisis AI memerlukan konfigurasi provider sendiri, pembayaran asli memakai konfigurasi sandbox yang sesuai.

Seeder dapat dijalankan ulang tanpa menambahkan ulang data yang sama, mengatur ulang password, atau mengubah aturan yang sudah diedit/dihapus. Ia tidak mengisi data ke akun pribadi Anda. Akun demo memakai penanda data tersendiri; transaksi manual bulanan yang belum tersedia dapat ditambahkan ketika periode berganti.

## Alur transaksi berulang

1. Buka **Keuangan → Transaksi berulang → Buat aturan**.
2. Pilih **Pemasukan** atau **Pengeluaran**. Isi nama, nominal, dan kategori; kategori pribadi bisa ditambahkan dari form yang sama.
3. Pilih berulang setiap **N hari, minggu, bulan, atau tahun**; N 1–120. Contoh gaji: setiap 1 bulan mulai tanggal 1. Listrik: setiap 2 bulan mulai tanggal 10. Tanggal akhir opsional dan inklusif.
4. Klik **Lihat jadwal** untuk memeriksa tanggal dari API. Simpan aturan. Jadwal yang sudah jatuh tempo langsung mulai diproses; tanggal mendatang menunggu jadwalnya.
5. Backend memeriksa jadwal saat startup dan setiap 60 detik. Browser boleh ditutup. Jika komputer/server mati, proses mengejar jadwal tertinggal ketika backend kembali hidup. Batch dibatasi 24 pencatatan, lalu dilanjutkan otomatis selama backlog masih ada.
6. Catatan otomatis muncul di **Transaksi**, **Riwayat pencatatan**, dashboard, anggaran, dan data laporan sesuai periode. Pembukuan otomatis ini tidak mentransfer uang atau memeriksa rekening bank.
7. **Edit aturan** dapat mengubah nama gaji menjadi pendapatan bisnis, jenis, nominal, kategori, serta frekuensi/jadwal mendatang. Nama, jenis, nominal, kategori dan tanggal transaksi yang sudah tercatat tetap tersimpan. Penggantian tanggal melalui edit harus setelah hari ini. Preview mempertahankan anchor akhir bulan dari aturan yang sedang diedit.
8. **Jeda** menghentikan pencatatan selama jeda. **Lanjutkan** mengambil jadwal kanonis berikutnya pada/setelah tanggal dilanjutkan; periode selama jeda dilewati. Tanggal yang sama dengan hari dilanjutkan dapat langsung dicatat.
9. **Hapus aturan** menghentikan jadwal berikutnya dan mengarsipkan aturan. Jadwal yang sudah jatuh tempo diselesaikan dengan rincian lama sebelum perubahan/penghapusan. Transaksi aktual dan detail arsip tetap bisa dibaca. Setelah itu Anda dapat membuat aturan baru.

Aturan lama yang memakai konfirmasi tidak langsung diubah menjadi otomatis oleh migrasi. UI memberi badge **Perlu ditinjau** dan tindakan **Atur otomatis**. Periksa jenis serta tanggal berikutnya, lalu simpan. Histori yang sudah tercatat dipertahankan; proyeksi lama yang belum dicatat tidak dijadikan transaksi historis secara diam-diam. Endpoint konfirmasi lama tetap tersedia untuk kompatibilitas API.

## Kebijakan tanggal dan angka

- Tanggal jadwal adalah `YYYY-MM-DD` sebagai kalender bisnis Asia/Jakarta. Tanggal 31 menyesuaikan akhir Februari dan kembali ke 31 pada bulan yang sesuai; anchor 29 Februari tahunan mengikuti tahun kabisat.
- Tanggal finansial transaksi otomatis mengikuti tanggal jadwal, pukul 00.00 WIB, disimpan sebagai instant UTC. `recorded_at` menyimpan waktu proses sesungguhnya. Mengejar transaksi 1 November pada 12 Desember tetap masuk laporan November.
- Nominal dipertahankan sebagai string DECIMAL dengan paling banyak dua desimal. Input `15.000,50`, `15000.50`, dan `0,02` diteruskan sebagai nilai tepat tanpa perhitungan uang memakai float.
- Dashboard dan daftar transaksi menampilkan arus kas aktual. Anggaran menghitung expense pada kategori yang dialokasikan. PDF pengeluaran menghitung expense aktual saja. Tips memisahkan transaksi aktual dan komitmen pengeluaran yang belum tercatat sampai akhir periode; pemasukan terjadwal belum menjadi pemasukan aktual.
- Badge **Otomatis** menunjukkan asal pencatatan. Transaksi yang terikat pada recurring atau pembayaran wishlist tidak dapat diedit/dihapus terpisah sehingga histori dan angka antarmodul tetap konsisten.

## Menguji

Dari folder `js` dengan MySQL lokal aktif dan kredensial database pengembangan yang benar:

```bat
npm test
npm run test:mysql
npm run test:recurring:auto
```

Pengujian database membuat database sementara `soa_test_*` dan membersihkannya setelah selesai; user MySQL pengujian memerlukan hak membuat/menghapus database uji.

Postman: impor `postman/SOA-Automatic-Recurring-v2.postman_collection.json`, isi `baseUrl=http://127.0.0.1:3001/api/v1`, lalu **Run collection berurutan**. Koleksi membuat akun pengujian baru. Ada 23 request dan 38 assertion untuk alur otomatis. Koleksi final lama tetap menguji kompatibilitas konfirmasi dengan `execution_mode=confirmation` eksplisit.

Untuk runner Newman opsional, pasang Newman di lingkungan pengujian (`npm install --no-save newman`), kemudian `npm run qa:postman:auto`. Runner ini memakai database sementara; tidak memanggil AI atau payment provider nyata.

Dari folder `laravel`: `php artisan test`. Bukti aktual, tabel expected/actual, rollback, dan anti-duplikasi ada di `evidence/automatic-recurring/VERIFIKASI.md` dan JSON pendampingnya.
