# ProjectSOA — Aplikasi Keuangan Pribadi

ProjectSOA adalah aplikasi web untuk mencatat pemasukan dan pengeluaran, merencanakan pembelian, mengelola tabungan Wish dan cicilan, serta melihat ringkasan keuangan. Aplikasi menyediakan transaksi berulang, laporan PDF, analisis keuangan berbasis AI, pembelian token melalui Midtrans, dan halaman administrator.

Program menggunakan dua layanan: backend REST API dengan Node.js/Express dan aplikasi web dengan PHP/Laravel. Data bisnis disimpan dalam MySQL melalui Sequelize.

## Bahasa dan teknologi

| Bagian | Bahasa/teknologi | Fungsi |
| --- | --- | --- |
| Backend API | JavaScript, Node.js 24+, Express 4 | Endpoint REST, aturan bisnis, autentikasi, dan integrasi layanan eksternal |
| Akses database | Sequelize 6, mysql2, SQL | Model, relasi, transaksi database, migrasi, dan query MySQL |
| Aplikasi web | PHP 8.3+, Laravel 13, Blade | Routing web, controller, sesi pengguna, dan halaman aplikasi |
| Antarmuka | HTML, CSS, JavaScript | Tata letak responsif, mode terang/gelap, formulir, dan interaksi browser |
| Validasi API | Joi | Pemeriksaan tipe, format, batas nilai, dan parameter permintaan |
| Autentikasi API | JSON Web Token (JWT), scrypt | Access token, autentikasi sesi, dan hashing password |
| Komunikasi HTTP | Axios dan Laravel HTTP Client | Permintaan antarlayanan serta akses provider eksternal |
| Laporan | pdf-lib | Pembuatan laporan pengeluaran dalam format PDF |
| AI | Gemini atau provider OpenAI-compatible | Analisis data keuangan melalui konfigurasi backend |
| Pembayaran | Midtrans | Checkout, notifikasi pembayaran, dan sinkronisasi status pesanan token |
| PWA | Web App Manifest dan Service Worker | Dukungan pemasangan aplikasi web dan halaman offline |
| Pengelolaan dependency | npm dan Composer | Instalasi dependency JavaScript dan PHP |
| Pengujian | Node.js Test Runner, PHPUnit, Postman | Pemeriksaan aturan bisnis, integrasi, halaman web, dan API |

Tampilan menggunakan stylesheet dan JavaScript di `laravel/public/assets`. Versi dependency yang dipasang mengikuti `js/package-lock.json` dan `laravel/composer.lock`.

## Arsitektur aplikasi

Browser mengakses Laravel pada port `8000`. Laravel merender halaman Blade, menyimpan access/refresh token pada sesi server, dan mengirim permintaan ke Express pada port `3001`. Express memvalidasi identitas serta hak akses, menjalankan aturan bisnis, lalu membaca atau menulis data melalui Sequelize/MySQL.

| Layanan | Alamat lokal | Tanggung jawab |
| --- | --- | --- |
| Web Laravel | `http://127.0.0.1:8000` | Halaman aplikasi dan sesi web |
| REST API Express | `http://127.0.0.1:3001/api/v1` | Data dan aturan bisnis |
| MySQL | `127.0.0.1:3306` secara default | Penyimpanan data aplikasi |
| Provider AI | Sesuai konfigurasi backend | Pemrosesan permintaan analisis AI |
| Midtrans | Sesuai environment sandbox/production | Pemrosesan dan pemeriksaan pembayaran |

Kunci provider AI dan Midtrans berada di environment backend. Data setiap customer dibatasi berdasarkan identitas JWT; administrator memiliki akses tambahan pada endpoint administrasi yang ditentukan.

## Fitur aplikasi

| Fitur | Kemampuan |
| --- | --- |
| Autentikasi dan profil | Registrasi, login, logout, perubahan nama/password, dan pilihan tema system/light/dark |
| Dashboard | Ringkasan pemasukan, pengeluaran, selisih tercatat, tren arus kas, kategori pengeluaran, dan transaksi terbaru berdasarkan periode |
| Transaksi | Pencatatan pemasukan/pengeluaran, pencarian, filter tanggal/jenis/kategori, pengurutan, perubahan data, dan bukti transaksi |
| Kategori | Kategori bersama dan kategori pribadi untuk pengelompokan transaksi |
| Transaksi berulang | Aturan jadwal, pencatatan otomatis atau konfirmasi, riwayat kejadian, jeda, dan arsip |
| Wish tunai | Target pembelian, setoran tabungan bertahap, penarikan alokasi, progres dana, dan konfirmasi pembelian |
| Cicilan | Uang muka, tenor, pratinjau jadwal, rincian pokok/bunga, dan pencatatan pembayaran angsuran |
| Laporan PDF | Rekap pengeluaran berdasarkan periode atau rentang tanggal |
| Analisis AI | Percakapan untuk membahas data keuangan akun, pilihan panjang jawaban, serta riwayat percakapan dalam sesi web |
| Kuota dan paket AI | Saldo token, riwayat pemakaian, pembelian paket, dan subscription sesuai dukungan provider pembayaran |
| Pembayaran | Pesanan token, checkout Midtrans, sinkronisasi status, dan riwayat pembelian |
| Administrator | Pengelolaan pengguna, pemblokiran akun, paket token, dan kategori bersama |

### Wish tunai dan tabungan

Pengguna membuat Wish dengan harga target, lalu menambahkan tabungan sebanyak yang diperlukan. Setoran dan penarikan merupakan catatan alokasi dana; keduanya tidak langsung menjadi pengeluaran. Setelah dana mencukupi dan barang sudah dibeli, pengguna mengonfirmasi pembelian. Konfirmasi tersebut membuat satu transaksi pengeluaran yang terhubung dengan Wish.

Tabungan Wish adalah pencatatan dalam aplikasi dan tidak memindahkan uang ke rekening bank. Selisih pemasukan dan pengeluaran pada dashboard juga merupakan selisih transaksi tercatat, bukan saldo rekening bank.

### Metode cicilan

| Metode | Perhitungan |
| --- | --- |
| Tanpa bunga | Metode flat dengan bunga 0% |
| Flat | Bunga dihitung dari pokok pinjaman awal |
| Efektif/menurun | Bunga dihitung dari sisa pokok; total angsuran menurun |
| Anuitas | Total angsuran relatif tetap, dengan komposisi pokok dan bunga yang berubah |
| Sesuai tagihan | Nominal pokok dan bunga diisi berdasarkan tagihan; bunga angsuran yang belum dibayar dapat diperbarui |

Form cicilan menyediakan pratinjau jadwal sebelum rencana disimpan. Pembayaran uang muka dan angsuran menghasilkan transaksi pengeluaran terkait. Riwayat pembayaran yang sudah tercatat dilindungi agar hubungan pembayaran dan laporan tetap konsisten.

### Analisis AI dan pembayaran token

Analisis AI menggunakan data keuangan akun yang sedang login. Penggunaan token dicatat melalui wallet, ledger, dan riwayat AI. Permintaan baru membutuhkan provider yang terkonfigurasi dan kuota yang mencukupi.

Pembelian paket membuat pesanan dengan snapshot harga serta kuota. Status pembayaran diverifikasi melalui Midtrans; penyelesaian pembayaran yang diproses berulang tidak boleh menambah token lebih dari satu kali. Subscription otomatis memerlukan dukungan Recurring/One Click, token kartu, dan notifikasi HTTPS publik. Pemblokiran akun aplikasi tidak otomatis menghentikan tagihan pada provider.

## Struktur direktori

| Lokasi | Isi |
| --- | --- |
| `js/index.js` | Entry point server Express dan pemasangan middleware/routes |
| `js/src/routes` | Definisi endpoint API |
| `js/src/controllers` | Penanganan permintaan dan respons API |
| `js/src/services` | Logika bisnis, integrasi AI/pembayaran, dan proses terjadwal |
| `js/src/models` | Model Sequelize dan relasi database |
| `js/src/middlewares` | Autentikasi, otorisasi, logging, dan penanganan error |
| `js/scripts` | Migrasi, seeder, utilitas akun, dan pemeriksaan integrasi |
| `js/tests` | Pengujian backend |
| `laravel/routes/web.php` | Route halaman web |
| `laravel/app/Http/Controllers` | Controller aplikasi web |
| `laravel/app/Services` | Komunikasi Laravel dengan REST API |
| `laravel/resources/views` | Template Blade |
| `laravel/public/assets` | CSS dan JavaScript antarmuka |
| `laravel/tests` | Pengujian aplikasi web |
| `sql` | Definisi dan bahan pendukung database |
| `postman` | Koleksi API dan environment pengujian |
| `docs` | Panduan fitur dan contoh teknis |
| `evidence` | Arsip hasil verifikasi |
| `RUN_SOA.bat` | Launcher backend dan web untuk Windows |

## Persyaratan sistem

- Node.js 24 atau lebih baru beserta npm.
- PHP 8.3 atau lebih baru, Composer, dan ekstensi PHP yang diminta dependency proyek.
- MySQL yang aktif dan akun database dengan hak untuk menjalankan migrasi.
- Browser modern; Windows/Laragon untuk memakai launcher `.bat`.
- Internet untuk pemasangan dependency serta penggunaan provider AI dan Midtrans.

## Konfigurasi environment

Backend dan web memiliki konfigurasi terpisah. Salin `.env.example` menjadi `.env` pada masing-masing folder untuk instalasi pertama. Pertahankan `.env` yang sudah ada ketika mengganti source.

### Backend — `js/.env`

| Variabel | Keterangan |
| --- | --- |
| `NODE_ENV` | `development` untuk pengembangan lokal |
| `HOST`, `PORT` | Alamat bind API; default `127.0.0.1` dan `3001` |
| `DB_HOST`, `DB_PORT` | Alamat server MySQL |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Nama database dan kredensial MySQL |
| `WEB_ORIGIN` | Origin aplikasi web, misalnya `http://127.0.0.1:8000` |
| `JWT_ACCESS_SECRET` | Secret autentikasi, dibuat dengan `npm run auth:keys` |
| `AI_PROVIDER` | Provider AI, misalnya `gemini` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Key dan nama model Gemini yang tersedia pada akun provider |
| `MIDTRANS_ENVIRONMENT` | `sandbox` untuk pengujian pembayaran lokal |
| `MIDTRANS_SERVER_KEY` | Server key sesuai environment Midtrans |
| `MIDTRANS_NOTIFICATION_URL` | URL HTTPS publik endpoint notifikasi, jika digunakan |
| `MIDTRANS_AUTO_SYNC` | Mengaktifkan pemeriksaan status pembayaran berkala |

Gunakan `js/.env.example` sebagai daftar opsi konfigurasi. Fitur AI dan pembayaran memerlukan kredensial provider masing-masing; secret tidak diletakkan di template Blade atau JavaScript browser.

### Web — `laravel/.env`

| Variabel | Nilai/kegunaan |
| --- | --- |
| `APP_ENV` | `local` untuk pengembangan |
| `APP_KEY` | Key Laravel, dibuat melalui `php artisan key:generate` |
| `APP_DEBUG` | Default `false` |
| `APP_URL` | `http://127.0.0.1:8000` |
| `SOA_API_BASE_URL` | `http://127.0.0.1:3001/api/v1` |
| `SESSION_DRIVER` | `file` |
| `CACHE_STORE` | `file` |

Koneksi database bisnis dikelola backend melalui `js/.env`. Laravel memperoleh data bisnis dari API.

## Menjalankan aplikasi

### Windows/Laragon

1. Ekstrak proyek. Pastikan `js`, `laravel`, `sql`, `postman`, dan `RUN_SOA.bat` berada di folder utama yang sama.
2. Aktifkan MySQL, lalu siapkan kedua file `.env` dan isi koneksi database.
3. Dari folder utama, jalankan:

   ```bat
   RUN_SOA.bat --setup
   ```

4. Buka `http://127.0.0.1:8000`.

Launcher memasang dependency yang belum tersedia, membuat key yang diperlukan, menjalankan migrasi serta seed katalog token, lalu membuka terminal API dan Laravel. Mode `--setup` diperuntukkan bagi development lokal dengan pembayaran sandbox.

Untuk menjalankan aplikasi setelah setup:

```bat
RUN_SOA.bat
```

Hentikan masing-masing server dengan Ctrl+C. Tutup server lama sebelum menjalankan launcher lagi agar port tidak bentrok.

### Instalasi manual

Dari folder utama, siapkan backend:

```bat
cd js
copy .env.example .env
npm ci
```

Isi konfigurasi `js/.env`, lalu jalankan:

```bat
npm run auth:keys
npm run db:migrate
npm run db:seed:tokens
npm run dev
```

Pada terminal kedua, dari folder utama:

```bat
cd laravel
copy .env.example .env
composer install
php artisan key:generate
php artisan optimize:clear
php artisan serve --host=127.0.0.1 --port=8000
```

Perintah `copy` ditujukan untuk instalasi pertama; jangan menimpa konfigurasi yang sudah digunakan. Pada Linux/macOS gunakan `cp` untuk menyalin file dan jalankan kedua layanan secara manual.

### Menggunakan database yang sudah ada

Pertahankan `DB_NAME` dan kredensial database pada `js/.env`, kemudian jalankan `npm run db:migrate` dari folder `js`. Migrasi menambahkan struktur yang diperlukan tanpa reset database aplikasi. Jangan mengandalkan impor `CREATE TABLE IF NOT EXISTS` untuk menambahkan kolom pada tabel yang sudah ada.

Setelah mengganti source, jalankan `php artisan optimize:clear` dari folder `laravel` dan muat ulang browser dengan Ctrl+F5. Dependency dipasang sesuai lockfile; folder cache, sesi, dan dependency dari instalasi lain tidak perlu disalin.

## Akun dan data contoh

Pengguna biasa dapat membuat akun melalui halaman registrasi. Untuk menjadikan akun terdaftar sebagai administrator, jalankan dari folder `js`:

```bat
npm run user:admin -- email-akun
```

Data customer contoh tersedia untuk development dengan environment pembayaran sandbox. Dari folder utama jalankan **`BUAT_CUSTOMER_DUMMY.bat`**. Launcher menjalankan migrasi lalu membuat satu batch berisi sepuluh akun. Nama launcher `BUAT_CUSTOMER_DEMO.bat` juga mengarah ke batch yang sama.

Alternatif dari folder `js` adalah menjalankan `npm run db:migrate`, kemudian `npm run db:seed:customer:dummy`.

| Nama customer | Email | Password awal |
| --- | --- | --- |
| Ardi Pratama | `customer01@example.com` | `12345678` |
| Bella Putri | `customer02@example.com` | `12345678` |
| Citra Lestari | `customer03@example.com` | `12345678` |
| Dimas Saputra | `customer04@example.com` | `12345678` |
| Eva Maharani | `customer05@example.com` | `12345678` |
| Farhan Akbar | `customer06@example.com` | `12345678` |
| Gita Permata | `customer07@example.com` | `12345678` |
| Hadi Wijaya | `customer08@example.com` | `12345678` |
| Intan Sari | `customer09@example.com` | `12345678` |
| Joko Santoso | `customer10@example.com` | `12345678` |

Seluruh akun berperan customer/user dan memakai hash scrypt dengan salt masing-masing. Setiap akun memiliki pemasukan dengan nominal berbeda dan contoh fitur berikut.

- Transaksi pemasukan/pengeluaran selama tiga bulan, dengan sembilan kategori pribadi. Transaksi bertanggal sesudah hari seed tidak dimasukkan.
- Sembilan Wish mencakup tabungan berjalan, siap dibeli, pembelian tunai selesai, cicilan flat/efektif/anuitas/manual, cicilan tanpa bunga, dan cicilan lunas.
- Sembilan catatan alokasi tabungan, termasuk contoh penarikan dan setoran pengganti.
- Enam aturan recurring, termasuk aturan mendatang, riwayat otomatis yang terhubung dengan transaksi, aturan dijeda, serta arsip.
- Empat riwayat pesanan token dengan status simulasi lunas, batal, kedaluwarsa, dan gagal. Subscription contoh berstatus batal tanpa ID provider.
- Enam percakapan AI simulasi, satu pemakaian gagal, dan ledger reserve/debit/release yang cocok dengan saldo wallet.

Saldo token awal contoh berasal dari kredit demo 50.000 dan kredit paket simulasi 10.000. Pemakaian AI simulasi 3.390 menghasilkan **56.610 token tersedia** dan **0 token ditahan**. Paket simulasi bertanda DEMO dan tidak aktif dalam katalog. Status lunas tersebut merupakan fixture lokal dan tidak mewakili pembayaran Midtrans sungguhan. Tidak ada subscription aktif atau data kartu yang dibuat.

Seeder tidak memanggil provider AI atau pembayaran. Pertanyaan AI atau pembelian baru yang dilakukan pengguna setelah login tetap mengikuti konfigurasi provider normal. Percakapan contoh dimuat saat login dan penghapusannya berlaku pada salinan sesi.

Sepuluh akun diproses dalam satu transaksi database. Jika salah satu email dipakai akun lain, akun dibatasi, atau pembuatan data gagal, seluruh perubahan batch dibatalkan. Menjalankan ulang mempertahankan password dan perubahan data akun dummy yang sudah ada. Seeder tidak menambah ulang data pada akun tersebut. Password pada tabel berlaku untuk akun baru.

Seeder satu akun `npm run db:seed:customer` tersedia secara terpisah untuk fixture `customer.demo@example.com` dengan password awal `12345678`.

Untuk data contoh beberapa pengguna, jalankan `ISI_DATA_DEMO.bat` atau `npm run db:seed:demo` dari folder `js`. Akun contoh administrator adalah `admin.soa.demo@example.com` dengan password awal `DemoSOA2026!`. Seeder tidak mengatur ulang password yang sudah diganti.

## API dan aturan data

Prefix REST API adalah `/api/v1`. Endpoint data membutuhkan access token melalui header `Authorization: Bearer <access_token>`. Endpoint AI terkait juga memakai API key milik akun sesuai kontrak endpoint.

| Kelompok | Prefix/path utama |
| --- | --- |
| Autentikasi dan profil | `/auth` |
| Transaksi | `/transactions` |
| Kategori | `/categories` |
| Wish, tabungan, dan angsuran | `/wishes` |
| Transaksi berulang | `/recurring-costs` |
| Laporan pengeluaran | `/reports/expenses`, `/reports/expenses/pdf` |
| Analisis AI | `/ai` |
| Saldo dan riwayat token | `/token-wallet` dan endpoint ledger terkait |
| Paket dan pembelian | `/token-bundles`, `/token-purchases` |
| Subscription AI | `/ai-subscription` |
| Administrasi pengguna | `/admin/users` |
| Notifikasi Midtrans | `/payments/midtrans/notifications` |

Pemilik data ditentukan dari JWT. Nominal uang disimpan menggunakan DECIMAL dan token sebagai bilangan bulat. Tanggal bisnis mengikuti Asia/Jakarta. Pembayaran dan pencatatan yang saling terkait menggunakan transaksi database, row lock, serta constraint/idempotency untuk mencegah duplikasi.

Penjelasan metode HTTP, payload, validasi, status respons, dan hak akses tersedia dalam [rancangan dan kontrak API](RANCANGAN.md).

### Menjalankan seluruh pengujian di Postman

1. Aktifkan MySQL dan backend Express. Jalankan migrasi serta seed katalog token melalui `npm run db:migrate` dan `npm run db:seed:tokens` dari folder `js` bila belum dilakukan.
2. Impor **`postman/ProjectSOA-Run-All.postman_collection.json`**. File ini memuat 196 request bernomor pada satu tingkat, termasuk alur tabungan Wish dan metode cicilan.
3. Pilih **No environment**. Variabel koneksi, akun, token, dan ID disimpan pada koleksi dengan awalan `runall_`.
4. Klik **Run collection**, centang semua request, gunakan urutan bawaan mulai `001`, lalu jalankan satu iteration. Tidak diperlukan login manual. Setiap iteration membuat akun uji baru dan membersihkan variabel hasil iteration sebelumnya.
5. Periksa hasil assertion. Respons 400/401/403/404/409/410 pada skenario negatif memang diharapkan dan dapat menghasilkan tes Passed.

Default `runall_baseUrl` adalah `http://127.0.0.1:3001/api/v1`. Ubah pada tab Variables koleksi jika alamat backend berbeda. Koleksi menambahkan data akun uji ke database lokal, termasuk transaksi dan Wish.

Sembilan request admin dilewati bila `runall_admin_email` dan `runall_admin_password` kosong. Isi dengan kredensial admin milik instalasi Anda untuk mengujinya. Dua request AI provider asli dilewati selama `runall_enableRealAI=false`. Aktifkan hanya jika provider dan kuota akun uji sudah tersedia. Pemeriksaan status lokal dan kontrak pembayaran tidak membuktikan settlement Midtrans asli.

Koleksi lain pada folder `postman` merupakan koleksi terpisah untuk cakupan atau versi tertentu. Untuk satu kali Run All gunakan koleksi berurutan di atas.

## Pengujian

Dari folder `js`:

```bat
npm test
npm run test:wish
npm run test:wish:mysql
npm run test:customer:mysql
npm run test:customer:dummy:mysql
npm run test:mysql
npm run qa:postman:run-all
```

Dari folder `laravel`:

```bat
php artisan test
```

Perintah `qa:postman:run-all` membutuhkan Newman (`npm install --no-save newman`) dan menjalankan dua iteration pada database pengujian sementara. Gunakan `npm run qa:postman:run-all -- --with-admin` untuk turut menjalankan skenario admin dengan akun admin sementara yang dibuat oleh alat uji.

Pengujian integrasi MySQL membutuhkan server aktif dan akun uji yang memiliki hak membuat/menghapus database sementara `soa_test_*`. Gunakan `TEST_DB_HOST` dan `TEST_DB_PORT` untuk mengarahkan koneksi ke server pengujian. Hasil verifikasi tersimpan dalam folder `evidence`; cakupan dan keterbatasan setiap pengujian dicantumkan pada berkas hasilnya.

## Dokumentasi lanjutan

- [Arsitektur, model, endpoint, dan hak akses](RANCANGAN.md)
- [Alur Wish, tabungan, dan perhitungan cicilan](docs/WISH_DAN_CICILAN.md)
- [Subscription AI dan integrasi pembayaran](docs/AI_SUBSCRIPTION.md)
