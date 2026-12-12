# ProjectSOA — transaksi berulang otomatis

Mulai dari [PANDUAN_DEMO.md](PANDUAN_DEMO.md) untuk setup Laragon, empat akun demo, dan alur fitur terbaru. Jalankan `RUN_SOA.bat --setup`, lalu `ISI_DATA_DEMO.bat` di terminal baru. Paket ini lengkap, dengan entry point backend `js/index.js` dan seluruh `js/src`; pertahankan struktur folder saat mengekstrak.

Transaksi berulang sekarang mencatat **income maupun expense secara otomatis**, setiap N hari/minggu/bulan/tahun. Edit berlaku untuk jadwal berikutnya; pause/resume melewati masa jeda; hapus aturan mempertahankan histori. Tanggal memakai Asia/Jakarta, penagihan akhir bulan menjaga anchor, dan worker mengejar backlog ketika backend hidup kembali. Aturan konfirmasi lama ditandai untuk ditinjau sebelum diaktifkan otomatis.

Tampilan fitur ini memakai daftar aturan, riwayat pencatatan, detail aturan dan form dengan preview jadwal. Data demo meliputi kategori pribadi, rekening, transaksi tiga bulan, anggaran, tabungan, wishlist cash, DP, cicilan dan token demo.

Pengujian versi ini ada di [evidence/automatic-recurring/VERIFIKASI.md](evidence/automatic-recurring/VERIFIKASI.md). Koleksi baru `postman/SOA-Automatic-Recurring-v2.postman_collection.json` menguji kontrak otomatis. Materi Kenneth 21 di bawah tetap menjadi referensi regresi keuangan dan kompatibilitas; alur recurring terbaru mengikuti panduan demo ini.

## Referensi Kenneth 21

Mulai dari [panduan Kenneth 21](docs/SOA-20261204-21.md) untuk pemasangan, angka expected/actual, perubahan dan bukti pengujian. Paket sumber tidak menyertakan .env, vendor Composer, node_modules atau riwayat Git. Salin konfigurasi js/.env dan laravel/.env milik Anda dari proyek lama, lalu jalankan RUN_SOA.bat --setup; dependency yang belum ada dipasang otomatis.

Koleksi aktif: postman/SOA-Final-SOA-20261209-24.postman_collection.json dan environment SOA-Final-Local. Kini 200 item, dengan laporan aktual 198 request dijalankan dan 249 assertion lulus pada DB uji. Dua request AI asli dilewati. Tes provider asli tetap terpisah. Folder postman/postman sudah disatukan; referensi lama berada di postman/legacy.


Kontrak final, ERD, matriks akses, peta halaman dan bukti SQL tersedia di [RANCANGAN.md](RANCANGAN.md).

Lihat [panduan Gemini](Panduan_Gemini.md) untuk konfigurasi AI dan [panduan transaksi berulang terbaru](PANDUAN_DEMO.md) untuk pencatatan otomatis dan ekspor PDF bulanan.

Laravel/Blade menyajikan web dan PWA di **http://127.0.0.1:8000**. Express di port **3001** menangani login, MySQL/MariaDB, transaksi, pembelian dan pembayaran. Ini proyek lengkap; tidak perlu memasang patch lain.

## SOA-20261206-22 · Regresi dan QA responsif

Buka [matriks pengujian, PDF dan temuan per PIC](evidence/SOA-20261206-22/QA.md) atau [checklist tampilan](evidence/SOA-20261206-22/checklist.csv). Setelah memperbarui dari versi Rafael 18 di Windows, aktifkan MySQL, hentikan server lama, lalu jalankan `.\RUN_SOA.bat --setup` dari root untuk migrasi tambahan dan seed katalog lokal.

Batas awal POST /api/v1/ai/analyze adalah 10 per menit dan 100 per hari untuk AI Basic, 100 per menit dan 10.000 per hari untuk AI Premium. GET riwayat tetap dapat dibuka. Pengaturan operator, status provider dan batas verifikasi tercantum di matriks.

## SOA-20261129-18 · Dashboard dan penggunaan AI

Buka **Ringkasan** untuk melihat arus kas, kategori pengeluaran, anggaran dan tiga tagihan terbuka pertama sesuai bulan WIB. Saldo token menunjukkan kondisi saat ini. Laravel meminta `GET /api/v1/transactions/summary?view=dashboard&period=YYYY-MM` untuk akun yang masuk. Grafik dan kartu menggunakan seluruh transaksi bulan itu. Daftar terbaru menampilkan lima baris.

Di **AI & Token**, beli paket dan tunggu status terverifikasi. Buka **Analisis AI**, pilih bulan transaksi, lalu lihat **Kuota & pemakaian** pada bulan permintaan. Aplikasi mengelola kunci sesi. Siapkan `GEMINI_API_KEY` dan `MIDTRANS_SERVER_KEY` sandbox di `js/.env` sebelum menjalankan server.

- `GET /api/v1/ai/usages` menerima `period` atau rentang `start_date` dan `end_date`, serta `status`, `sort_by`, `sort`, `limit` dan `offset`. Pilihan urutan mencakup `createdAt`, `input_tokens`, `output_tokens` dan `actual_tokens`.
- `GET /api/v1/ai/usage-summary?period=YYYY-MM` mencocokkan debit tiap permintaan selesai dengan ledger. Kuota tertahan untuk pemeriksaan tampil terpisah.
- Untuk menguji replay lewat Postman, gunakan koleksi dan environment `postman/ProjectSOA-AI-Wallet` di folder utama. Isi accessToken dari login dan jalankan Issue AI API Key. Ulangi Analyze dengan badan identik. Kosongkan variabel koleksi `aiRequestId` hanya saat memulai analisis baru. Penerbitan key baru menonaktifkan key sebelumnya.
- Jalankan `npm run test:mysql` dari `js` untuk tes dengan database lokal sementara dan respons provider simulasi. Hasil dan batas uji tersedia di [bukti 11 Desember 2026](evidence/SOA-20261129-18/hasil.json).

## Mulai di Windows / Laragon

1. Hentikan server lama dengan Ctrl+C, aktifkan MySQL di Laragon, lalu ekstrak ZIP ke **folder baru**. Untuk upgrade, cadangkan database dan gunakan nama database yang sama. Tidak perlu mengimpor ulang SQL.
2. Siapkan Node **24 atau lebih baru** (diuji dengan Node 24), PHP **8.3+**, Composer dan ekstensi PHP yang diminta Composer. Salin konfigurasi lokal proyek ke js/.env dan laravel/.env, atau gunakan .env.example di masing-masing folder jika belum punya. Default DB: asisten_keuangan, host 127.0.0.1, port 3306. Pastikan nama/user/password benar sebelum migrasi. Untuk pembayaran, isi MIDTRANS_SERVER_KEY dengan Server Key **sandbox baru**, hanya di js/.env. Jangan bagikan file .env.
3. Di terminal Laragon/CMD pada folder yang berisi RUN_SOA.bat, jalankan:

~~~bat
RUN_SOA.bat --setup
~~~

Mode setup lokal menyiapkan file contoh jika .env belum ada, memasang dependency yang belum ada, menyiapkan JWT dan APP_KEY, menjalankan migrasi tambahan, menambahkan paket DEMO yang belum ada, membersihkan cache Laravel, lalu membuka kedua server. Tidak membuat akun admin atau mengisi saldo token. Bisa diulang. Jika koneksi database gagal, perbaiki js/.env lalu ulangi.

Berikutnya cukup jalankan **RUN_SOA.bat**. Buka **http://127.0.0.1:8000**, lalu register/login. Setelah upgrade PWA, tekan Ctrl+Shift+R.

## Fitur

| Menu | Perilaku |
|---|---|
| Keuangan → Rekening & target | Satu rekening manual per pengguna. Saldo = saldo sebelum transaksi pertama + semua pemasukan − semua pengeluaran. Mengubah saldo awal tidak membuat transaksi. |
| Target tabungan | Isi nama tujuan, nominal target, total dana terkumpul dan bulan tujuan. Sisa dibagi jumlah bulan termasuk bulan ini (Asia/Jakarta), dibulatkan ke atas ke rupiah penuh. Rp12 juta − Rp3 juta dalam 6 bulan = Rp1,5 juta/bulan. Target tidak memindahkan uang. |
| Keuangan → Kategori | Pengguna dapat menambah, mengganti nama dan menghapus kategori pribadi yang belum dipakai. Kategori baru juga bisa ditambahkan langsung saat mengisi transaksi/biaya rutin. |
| Transaksi, Wish & cicilan | Pilih pemasukan/pengeluaran dan kategori (misalnya gaji atau langganan). Buka kartu wish untuk rincian. Pembayaran cicilan yang dicatat membuat pengeluaran. Tidak ada koneksi BCA atau impor mutasi aktif. |
| AI & Token → Paket token | Semua akun login melihat katalog aktif. Harga dan kuota order berasal dari paket di DB. Pembelian tidak mengubah tier atau membuat langganan bulanan. |
| AI & Token → Riwayat pembelian | Webhook atau pemeriksaan otomatis Node memverifikasi status Midtrans. Selama belum terkonfirmasi, saldo tidak bertambah. Satu pembelian sukses menghasilkan satu kredit. Refund masuk pemeriksaan. |

Beli paket baru dari katalog untuk menguji checkout. Baris berawalan DEMO-SOA- adalah contoh daftar lokal. Data demo keuangan bersifat opsional: dari root jalankan **node seed-dummy-soa.cjs** di database pengembangan.

## Bukti Midtrans Sandbox

Gunakan MIDTRANS_ENVIRONMENT=sandbox dan kunci dari environment yang sama. Di localhost, Node dapat memeriksa status lewat internet tanpa tunnel selama server hidup. Untuk bukti webhook, MIDTRANS_NOTIFICATION_URL perlu endpoint HTTPS publik backend Node yang berakhir /api/v1/payments/midtrans/notifications. Lihat [panduan pembayaran](PANDUAN_OTOMATIS_DAN_KATEGORI.md).

Setelah membayar satu order sandbox dari instalasi ini, dari folder js jalankan:

~~~bat
npm run evidence:sandbox -- SOA-ID-ORDER-ANDA
~~~

Ganti dengan order ID lengkap. Hasil tersensor: evidence/SOA-20261202-20/sandbox-results.json. Alat meminta status resmi dan mengukur jumlah kredit/saldo sebelum dan sesudah sepuluh pengiriman ulang. Replay yang memakai status asli bukan bukti bahwa notifikasi pertama dikirim otomatis oleh provider. **Settlement asli melalui endpoint HTTPS belum dibuktikan pada distribusi ini.** Hasil pengujian lokal ada di evidence/complete.json.

## Postman: fitur tambahan

Koleksi: postman/ProjectSOA-ArusKas.postman_collection.json. Jalankan login A/B lebih dulu pada akun uji. Base URL sudah mencakup /api/v1. Pemilik diambil dari JWT, nominal dikirim sebagai teks desimal.

| Method dan path | Fungsi |
|---|---|
| GET /planning | Saldo akun dan target berikut sisa, bulan tersedia, kebutuhan per bulan dan status. |
| PUT /manual-account | Buat/ubah rekening sendiri melalui name dan opening_balance. |
| POST /savings-goals | Buat target melalui name, amount_target, amount_saved, target_month (YYYY-MM). |
| GET / PUT / DELETE /savings-goals/:id | Baca, ganti lengkap, atau hapus target sendiri. |
| POST /categories; PATCH / DELETE /categories/:id | Tambah atau kelola kategori pribadi. Penghapusan kategori terpakai menghasilkan 409. |

## API dan Postman

Base URL: http://127.0.0.1:3001/api/v1. Endpoint bisnis lama tetap ada dengan proteksi akses baru. Baseline autentikasi/arus kas memiliki 39 pasangan method/path. Milestone token menambah 12 pasangan method/path pada prefix yang sama; GET / adalah metadata. Lihat tabel endpoint token pada dokumen milestone.

| Endpoint baru | Fungsi |
|---|---|
| POST /auth/register | Membuat user biasa, hash password |
| POST /auth/login | Access JWT dan cookie refresh |
| POST /auth/refresh | Rotasi refresh, access JWT baru |
| POST /auth/logout | Mencabut sesi, menghapus cookie |
| GET /auth/me | Profil user login |
| GET /transactions/summary | Agregasi income/expense/selisih |
| GET /dashboard/summary | Agregasi yang sama untuk dashboard |

GET /auth/refresh dan GET /auth/profile adalah alias kompatibilitas. Matriks operasi aktif ada di [RANCANGAN.md](RANCANGAN.md).

Impor postman/ProjectSOA-ArusKas.postman_collection.json dan postman/ProjectSOA-Local.postman_environment.json. Pilih environment, pastikan baseUrl benar, lalu jalankan SEMUA request berurutan dengan Collection Runner. Koleksi membuat akun A/B unik, menyimpan ID/JWT otomatis, menguji positif/negatif, CRUD, agregasi, Budget, ownership ORM/raw, refresh dan logout. Jangan mulai dari request tengah sebelum variabel fixture tersedia. Koleksi meninggalkan akun uji berlabel Postman agar penyimpanan SQL dapat diperiksa; transaksi/Budget fixture dibersihkan.

401 tanpa login, 403 akses admin, 404 resource milik user lain, 400 input tidak valid dan 409 konflik adalah hasil yang BENAR pada skenario negatif. Integrasi provider tanpa key/order menghasilkan 503 yang terkontrol. Lolosnya status ini tidak berarti provider asli berhasil dipanggil.

Postman lama disimpan di postman/legacy sebagai referensi sebelum ownership; jangan menjalankannya sebagai koleksi aktif.

Contoh body create:

```json
{"id_category":1,"type":"income","nominal":"1500000.00","catatan":"Gaji"}
```

Owner biasa selalu dari req.user.id. id_user legacy yang sama masih diterima pada create/PUT; ID user berbeda ditolak, dan PUT/PATCH tidak bisa memindahkan pemilik. user_id pada query admin boleh memilih akun; user biasa hanya boleh ID sendiri.

Filter GET transaksi: search, type, category_id, start_date, end_date, period (YYYY-MM), sort_by=createdAt/nominal/id_transaction, sort=asc/desc, limit 1..100, offset>=0, mode=orm/raw, minNominal, maxNominal, user_id. Gunakan period ATAU rentang tanggal. Nested /users/:id/transactions dan /categories/:id/transactions memakai filter/ownership yang sama.

## Admin dan pemeriksaan

Daftarkan akun operator terlebih dahulu, lalu hanya dari terminal tepercaya:

```powershell
npm run user:admin -- email-operator-anda
```

Tidak ada password/admin default. User biasa tidak dapat menaikkan role lewat API. Operator dapat login lagi untuk memakai Postman dengan bearer JWT miliknya.

```powershell
cd js
npm test
npm run test:mysql
cd ..\laravel
php artisan test
```

npm test menjalankan unit/model/evidence; suite DB nyata dilewati tanpa RUN_MYSQL_TESTS. npm run test:mysql menjalankan suite nyata menggunakan DB_HOST/DB_PORT/DB_USER/DB_PASSWORD dari .env. Buat izin CREATE/DROP hanya pada database uji soa_test_*; runner membuat nama unik dan menghapus HANYA database uji itu setelah selesai. TEST_DB_PORT/TEST_DB_HOST/TEST_DB_NAME dapat digunakan untuk server uji terpisah; TEST_DB_NAME wajib berawalan soa_test_. Jangan menunjuk database produksi.

Lihat docs/VERIFIKASI_ARUS_KAS.md untuk hasil aktual dan batas pengujian. Rancangan/matriks akses: RANCANGAN.md. Dokumen M1/wireframe lama di docs/legacy dan frontend adalah referensi historis, bukan status runtime terbaru.


## Wish payment confirmation dan audit akses (30 November 2026)

Jalankan migrasi additive terbaru dengan `cd js && npm run db:migrate`. Pembayaran cash kini meminta `actual_amount`; DP dan setiap periode cicilan baru menjadi pengeluaran setelah konfirmasi. Endpoint pembayaran memerlukan header `Idempotency-Key`; Laravel membuat kunci per submit dan menampilkan hasil dari API. Bunga cicilan memakai `interest_rate` nominal flat tahunan (0–100%, default 0), dan pembulatan sisa masuk ke periode terakhir.

Audit Wish sebelumnya ada di [dokumen 30 November](docs/SOA-20261130-WISH-ACCESS-AUDIT.md). Laporan PDF aktif dan uji pemilik dirujuk di [rancangan final](RANCANGAN.md).
