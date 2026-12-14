# Rancangan final ProjectSOA

Versi 13 Desember 2026 untuk SOA-20261214-29. Sumber awal revisi: Automatic v2. Dokumen ini menjadi kontrak aktif bersama README dan panduan demo; dokumentasi lama yang bertentangan telah dihapus.

## Arsitektur

Browser/PWA mengakses Laravel/Blade pada port 8000. Laravel menyimpan access/refresh token pada sesi server dan memanggil Express `/api/v1` pada port 3001. Express memvalidasi JWT, status sesi dan pemilik, kemudian memakai Sequelize/MySQL. Nominal finansial disimpan DECIMAL; tanggal bisnis menggunakan Asia/Jakarta dan timestamp disimpan UTC. Kunci AI/Midtrans disimpan di environment backend.

## Halaman dan sumber data

| Halaman | Sumber utama |
| --- | --- |
| Ringkasan | `/transactions/summary?view=dashboard&period=YYYY-MM`, daftar transaksi terbaru |
| Transaksi dan PDF | `/transactions`, `/transactions/summary`, `/reports/expenses`, `/reports/expenses/pdf` |
| Transaksi berulang | `/recurring-costs`, preview, status, occurrence dan confirm |
| Wish & cicilan | `/wishes`, simulate, cash pay, down-payment/pay, installments/pay |
| Pengaturan akun | `/auth/me`, PATCH `/auth/profile`, PATCH `/auth/password` |
| Analisis/kuota/pembelian | `/ai/*`, token-bundles, token-purchases, ai-subscription, token-wallet dan ledger |
| Administrator | Paket dan kategori bersama; guard role admin di backend |

Tips gratis, Budget/Anggaran, manual account serta savings goals tidak memiliki halaman/menu fungsional. URL lama merespons 410 setelah autentikasi. Dashboard tidak lagi membaca Budget. Seeder tidak lagi membuat anggaran, rekening atau target. Tidak ada pemindahan saldo dari fitur yang dihapus ke arus kas aktual.

## Aturan bisnis

- Owner berasal dari JWT; filter data akun lain ditolak. Admin hanya mendapat akses lintas akun pada endpoint yang memang mengizinkannya. Data dashboard tetap untuk akun yang masuk.
- ORM/raw memakai satu `transactionQuery` plan, termasuk owner, rentang WIB, kategori, jenis dan nominal. Summary/PDF menjumlahkan actual Transaction; relasi occurrence/WishPayment tidak ditambahkan lagi sebagai expense.
- Recurring baru otomatis secara default. Interval N hari/minggu/bulan/tahun, N 1–120. Worker memproses batch 24 saat startup dan setiap 60 detik, serta melanjutkan backlog. Jeda melewati interval jeda; arsip mempertahankan histori. Mode confirmation yang sudah didukung tetap dapat dicatat dari UI.
- Nama/jenis/nominal/kategori pada occurrence disnapshot. Perubahan aturan tidak mengubah actual Transaction. Konfirmasi manual bertanggal saat dicatat; otomatis bertanggal jadwal. API occurrence menyediakan `transaction_date` untuk riwayat finansial yang sesuai.
- Wish cash/DP/cicilan memakai transaksi database, row lock, relasi transaksi dan unique/idempotency. Plan tidak memengaruhi actual. Wish dengan pembayaran tidak dapat dihapus; rencana tanpa pembayaran dapat diarsipkan.
- Tenor 1 tahun setara 12 bulan. Bunga flat mengikuti formula `wishCalculator`; nilai sen dijaga dan selisih pembulatan ditaruh pada cicilan terakhir.
- Profil PATCH hanya menerima nama/theme. Email, role dan owner tidak dapat diubah melalui endpoint profil. Password menggunakan scrypt; perubahan perlu password lama dan mencabut seluruh AuthSession secara atomik. Login dan perubahan password memakai lock owner yang sama untuk mencegah sesi valid dari password lama setelah perubahan.
- Mode tampilan system/light/dark disimpan pada User. Preview tampilan tidak mengubah angka/tanggal/API payload. PDF tidak mengikuti warna tema.
- Input invalid → 400; tidak login/sesi dicabut → 401; hak admin → 403; data owner lain/tidak tersedia → 404; konflik/idempotency/histori terkunci → 409; fitur dihentikan → 410; pembatasan → 429 beserta Retry-After; upstream gagal/tidak tersedia → 502/503/504 sesuai kasus.

## Model aktif dan historis

Model dan koneksi bersama berada di `js/src/models/index.js`. Constraint fisik serta backfill additive ada di `sql/Gabungan.sql` dan `js/scripts/migrate.js`.

```mermaid
erDiagram
    User ||--o{ Transaction : memiliki
    Category ||--o{ Transaction : mengelompokkan
    User ||--o{ RecurringCost : menjadwalkan
    RecurringCost ||--o{ RecurringOccurrence : menghasilkan
    RecurringOccurrence o|--o| Transaction : mencatat
```

```mermaid
erDiagram
    User ||--o{ Wish : merencanakan
    Wish ||--o{ WishSaving : menabung
    Wish ||--o{ InstallmentSchedule : menjadwalkan
    Wish ||--o{ WishPayment : membayar
    InstallmentSchedule o|--o| WishPayment : menautkan
    Transaction ||--o| WishPayment : bukti
```

```mermaid
erDiagram
    User ||--|| TokenWallet : memiliki
    User ||--o{ TokenPurchase : memesan
    TokenBundle ||--o{ TokenPurchase : disnapshot
    TokenPurchase ||--o{ TokenLedger : memberi
    TokenWallet ||--o{ TokenLedger : mengaudit
```

```mermaid
erDiagram
    User ||--o{ AuthSession : masuk
    User ||--o{ ApiClient : memiliki
    ApiTier ||--o{ ApiClient : membatasi
    ApiClient ||--o{ ApiLog : mencatat
    User ||--o{ AIUsage : meminta
```

Model/tabel Budget–Category N:M, ManualAccount, SavingsGoal dan impor bank disimpan untuk data historis dan kompatibilitas migrasi. Mereka tidak menjadi fitur aktif atau sumber hitungan UI final. Penghapusan fitur tidak menjalankan DROP/TRUNCATE; kategori yang masih dirujuk data historis tetap dilindungi foreign key.

## Wish tabungan dan cicilan — revisi 15 Desember 2026

Cash memakai WishSaving sebagai alokasi tabungan. Setoran dan penarikan tidak membentuk Transaction. Konfirmasi pembelian memerlukan tabungan cukup untuk harga aktual; satu WishPayment cash dan satu Transaction expense dibuat atomik. Klik ulang dengan key sama mengembalikan pembayaran yang sama. Setelah dibeli, tabungan ditutup; selisih alokasi dilepas. Pembelian historis yang sudah lunas tidak diubah.

Cicilan mendukung `flat`, `effective`, `annuity` dan `manual`. Nilai suku bunga otomatis adalah nominal per tahun, dibagi 12 untuk periode bulanan. Jadwal baru menyimpan pokok/bunga dan total per periode. Manual menerima tanggal, pokok, dan bunga; total pokok harus tepat harga dikurangi DP. Hanya bunga/tanggal jadwal manual yang belum dibayar dapat diubah. Histori paid tidak dihitung ulang. Lihat [alur dan contoh](docs/WISH_DAN_CICILAN.md).

## Endpoint aktif

Daftar berikut berasal dari router Express versi final. Autentikasi selalu diperlukan kecuali register/login/refresh dan notification provider. Notification memakai verifikasi provider, bukan JWT browser. Endpoint admin memakai guard admin. GET `/auth/profile` dan GET `/auth/refresh` adalah alias kompatibilitas.

| Method | Path di bawah `/api/v1` | Akses |
| --- | --- | --- |
| POST | `/auth/register` | Publik |
| POST | `/auth/login` | Publik |
| POST | `/auth/refresh` | Cookie refresh valid |
| GET | `/auth/refresh` | Cookie refresh valid |
| POST | `/auth/logout` | Owner JWT |
| GET | `/auth/me` | Owner JWT |
| GET | `/auth/profile` | Owner JWT |
| PATCH | `/auth/profile` | Owner JWT |
| PATCH | `/auth/password` | Owner JWT |
| POST | `/ai/analyze` | Owner JWT |
| GET | `/ai/usages` | Owner JWT |
| GET | `/ai/usage-summary` | Owner JWT |
| GET | `/ai/wallet` | Owner JWT |
| GET | `/ai/ledger` | Owner JWT |
| GET | `/transactions/summary` | Owner JWT |
| GET | `/dashboard/summary` | Owner JWT |
| GET | `/transactions` | Owner JWT |
| POST | `/transactions` | Owner JWT |
| GET | `/transactions/:id/conversion` | Owner JWT |
| GET | `/categories/:id/transactions` | Owner JWT |
| GET | `/transactions/:id` | Owner JWT |
| PUT | `/transactions/:id` | Owner JWT |
| PATCH | `/transactions/:id` | Owner JWT |
| DELETE | `/transactions/:id` | Owner JWT |
| GET | `/users` | Admin |
| POST | `/users` | Admin |
| GET | `/users/:id/transactions` | Owner JWT |
| GET | `/users/:id/subscription-status` | Owner JWT |
| GET | `/users/:id` | Owner JWT |
| PUT | `/users/:id` | Owner JWT |
| PATCH | `/users/:id` | Owner JWT |
| DELETE | `/users/:id` | Owner JWT |
| GET | `/categories` | Owner JWT |
| POST | `/categories` | Owner JWT |
| GET | `/categories/:id` | Owner JWT |
| PUT | `/categories/:id` | Owner JWT |
| PATCH | `/categories/:id` | Owner JWT |
| DELETE | `/categories/:id` | Owner JWT |
| GET | `/token-bundles` | Owner JWT |
| GET | `/admin/token-bundles` | Admin |
| POST | `/admin/token-bundles` | Admin |
| GET | `/admin/token-bundles/:id` | Admin |
| PUT | `/admin/token-bundles/:id` | Admin |
| PATCH | `/admin/token-bundles/:id` | Admin |
| DELETE | `/admin/token-bundles/:id` | Admin |
| GET | `/token-purchases` | Owner JWT |
| POST | `/token-purchases` | Owner JWT |
| GET | `/token-wallet` | Owner JWT |
| GET | `/token-ledger` | Owner JWT |
| GET | `/token-purchases/:orderId/checkout` | Owner JWT |
| POST | `/token-purchases/:orderId/checkout` | Owner JWT |
| POST | `/token-purchases/:orderId/sync` | Owner JWT |
| GET | `/token-purchases/:orderId` | Owner JWT |
| POST | `/ai-subscription` | Owner JWT |
| GET | `/ai-subscription` | Owner JWT |
| POST | `/ai-subscription/cancel` | Owner JWT |
| GET | `/admin/users` | Admin |
| PATCH | `/admin/users/:id/ban` | Admin |
| POST | `/wishes/:id/savings` | Owner JWT + Idempotency-Key |
| PATCH | `/wishes/:id/installments/:installmentId` | Owner JWT; manual, belum dibayar |
| POST | `/wishes/simulate` | Owner JWT |
| GET | `/wishes` | Owner JWT |
| POST | `/wishes` | Owner JWT |
| POST | `/wishes/:id/down-payment/pay` | Owner JWT |
| POST | `/wishes/:id/installments/:installmentId/pay` | Owner JWT |
| POST | `/wishes/:id/pay` | Owner JWT |
| GET | `/wishes/:id` | Owner JWT |
| PUT | `/wishes/:id` | Owner JWT |
| DELETE | `/wishes/:id` | Owner JWT |
| GET | `/reports/expenses` | Owner JWT |
| GET | `/reports/expenses/pdf` | Owner JWT |
| POST | `/recurring-costs/run` | Owner JWT |
| POST | `/recurring-costs/:id/occurrences/:occurrenceId/confirm` | Owner JWT |
| POST | `/recurring-costs/preview` | Owner JWT |
| GET | `/recurring-costs` | Owner JWT |
| POST | `/recurring-costs` | Owner JWT |
| GET | `/recurring-costs/:id/occurrences` | Owner JWT |
| PATCH | `/recurring-costs/:id/occurrences/:occurrenceId` | Owner JWT |
| PATCH | `/recurring-costs/:id/status` | Owner JWT |
| GET | `/recurring-costs/:id` | Owner JWT |
| PATCH | `/recurring-costs/:id` | Owner JWT |
| DELETE | `/recurring-costs/:id` | Owner JWT |
| POST | `/ai/api-key` | Owner JWT |
| POST | `/admin/ai/reconcile-expired` | Admin |
| POST | `/admin/ai/usages/:id/resolve` | Admin |
| POST | `/payments/midtrans/notifications` | Verifikasi provider |

Metadata root, implicit HEAD/OPTIONS dan worker internal tidak dicantumkan sebagai endpoint bisnis. Worker internal memakai kapabilitas proses acak, terpisah dari JWT pengguna. Endpoint retired mengembalikan 410, termasuk `/recommendations/free`, `/budgets`, `/users/:id/budgets`, `/planning`, `/manual-account` dan `/savings-goals` beserta detailnya.

## Customer demo lokal

`js/scripts/seed-customer-demo.js` membuat customer terpisah dengan email khusus dan penanda ledger `customer_demo_seed`. Seluruh fixture atomik, tidak menimpa akun existing, dan idempotent pada pengulangan. Kredensial awal ada di README. Peran tetap user; tidak membuat pembayaran sukses atau subscription provider. Riwayat order terminal tidak diambil worker sinkronisasi pending.

`js/src/services/demoCustomer.js` hanya memuat percakapan simulasi untuk pemilik email fixture yang juga memiliki penanda ledger miliknya. Login menyertakan `demo_chats` hanya untuk akun tersebut; respons tetap no-store. Laravel menginisialisasi chat pada sesi akun yang login. Refresh mempertahankan chat/key hanya bila ID pemilik sama. Respons penggunaan AI menyertakan flag `is_demo`; ledger dan penggunaan tetap mengikuti rumus token yang sama. Data chat dummy tidak diklaim sebagai respons provider asli.

## Pengujian

`npm test`, `npm run test:mysql`, `npm run test:wish:mysql`, dan `php artisan test`. Tes database menggunakan nama acak `soa_test_*` yang terpisah dari database pengguna. Hasil revisi terbaru ada di `evidence/wish-revision/verification.json`; hasil milestone sebelumnya tidak mewakili revisi ini. Tidak ada klaim provider Midtrans/Gemini nyata dari pengujian lokal.
