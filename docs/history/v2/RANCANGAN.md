> Pembaruan 12 Desember 2026: alur transaksi berulang otomatis dan akun demo mengikuti [PANDUAN_DEMO.md](PANDUAN_DEMO.md). Keterangan konfirmasi recurring dalam dokumen ini menjelaskan kompatibilitas aturan lama.

# Rancangan final ProjectSOA
**SOA-20261207-23 · Bryan · 7 Desember 2026**

ProjectSOA membantu pengguna mencatat pemasukan dan pengeluaran, membandingkan belanja dengan anggaran, serta membeli kuota analisis AI. Express menjadi pemilik aturan bisnis. Saldo rekening manual, sisa anggaran, dan saldo token adalah tiga nilai berbeda. Pada data demo Desember, arus kas bersih Rp875.000 berasal dari Rp1.000.000 pemasukan dikurangi Rp125.000 pengeluaran. Dari alokasi anggaran Rp750.000, tersisa Rp625.000.

**Hasil yang dapat diperiksa.** Daftar tiga Budget mengembalikan enam nilai alokasi dalam satu SELECT bisnis di MySQL 8.4.7. Dua SELECT lain memeriksa pengguna dan sesi. Kueri PDF dan ringkasan memiliki perhitungan sendiri. [SQL yang direkam](evidence/SOA-20261207-23/SQL-Budget.md) · [Angka, skema dan jejak HTTP](evidence/SOA-20261207-23/verifikasi.json) · [PDF pengeluaran hasil aplikasi](evidence/SOA-20261207-23/laporan-demo.pdf)

## 1. Arsitektur dan consumer

| Consumer atau integrasi | Jalur dan status |
|---|---|
| Web pribadi dan PWA seluler | Browser → Laravel Blade → layanan PHP → REST Express → Sequelize → MySQL. Satu implementasi melayani desktop dan ponsel. Laravel menyimpan sesi dan memanggil API dari server. [Route web](laravel/routes/web.php) · [Klien REST](laravel/app/Services/AuthApi.php) |
| Postman | Consumer REST kedua yang tersedia. Koleksi arus kas memakai kontrak Express secara langsung. Pemilik dan validasi tetap ditentukan API. Eksekusi bukti di bawah memakai klien HTTP Node dan browser. [Koleksi Postman](postman/ProjectSOA-ArusKas.postman_collection.json) |
| React dan klien mobile mandiri | Jalur rancangan untuk klien tambahan adalah **React → REST Express → Sequelize/MySQL atau adapter provider**. Klien memakai JWT dan kontrak yang sama. Folder frontend berisi HTML/CSS wireframe; APK dan aplikasi React aktif tidak terdapat pada arsip. [Isi frontend](frontend/README.md) |
| Provider dan worker | Express → adapter Midtrans, Gemini/provider kompatibel, atau kurs; Midtrans → webhook Express. Worker periodik menyiapkan jatuh tempo dan memeriksa pembayaran sesuai konfigurasi. [Entry Express](js/index.js) · [Adapter service](js/src/services) |

**Nilai service.** Provider pembayaran mengetahui status order, tetapi kepemilikan, harga dan kuota snapshot, serta kredit tepat satu kali ditentukan aplikasi. Provider AI mengembalikan penggunaan token; aplikasi mereservasi kuota, mencatat pemakaian aktual, dan menangani hasil ambigu. Consumer memperoleh perilaku yang sama sekalipun provider atau UI berbeda. Kurs hanya dipanggil sesudah API memastikan hak baca transaksi. [Checkout](js/src/services/tokenCheckout.js) · [Wallet](js/src/services/tokenWallet.js) · [Konversi](js/src/controllers/transactionConversion.js)

**Batas rilis.** Rekening dan mutasi diinput manual; prefiks bank lama mengembalikan 410 sesudah autentikasi. Tips gratis dihitung lokal. Analisis AI memerlukan konfigurasi provider, kuota dan kunci aplikasi milik pemanggil. Order token sekali beli tidak otomatis menaikkan tier API atau memulai langganan bulanan. Pengujian milestone ini tidak melakukan pembayaran eksternal, memanggil Gemini langsung, atau mengesahkan penyelesaian tiket dependensi SOA-20261206-22. [Rencana rekening](js/src/controllers/planning.js) · [Tips](js/src/controllers/recommendations.js) · [Provider AI](js/src/services/aiProvider.js) · [Pembelian](js/src/services/tokenPurchases.js)

## 2. Halaman, komponen, dan endpoint

Path API pada tabel relatif terhadap `/api/v1`. “Browser” berarti halaman benar-benar dibuka pada pengujian ini. “Terpasang” berarti route, controller dan tampilan dapat ditelusuri pada arsip. PIC adalah rujukan kerja tim: Dana untuk login/register mengikuti pembagian terbaru; integrasi recurring/PDF Kenneth mengikuti panduan implementasinya. PIC lain mengikuti kontrak awal atau usulan pemeliharaan bertanda *. Nama ini tidak membuktikan penulis setiap baris. [Kontrak tim](docs/legacy/M1-KONTRAK_UI.md) · [Implementasi Kenneth](Panduan_Progress_Kenneth.md) · [Route dan middleware web](laravel/routes/web.php)

| Halaman, peran | Endpoint atau aksi yang dipakai | Komponen pemilik dan PIC | Status |
|---|---|---|---|
| /login, /register, POST /logout · publik/sesi | POST /auth/login, /auth/register, /auth/logout. Middleware memeriksa /auth/me dan memperbarui sesi bila perlu | AuthController, layouts/auth · Dana | Login browser; register/logout terpasang |
| /app/dashboard · akun | GET /transactions/summary dan /transactions dengan periode dan user_id sesi, 5 transaksi terakhir | DashboardController, dashboard, partials/cash-flow · Rafael | Browser |
| /app/transactions, /create, /{id}/edit (dua terakhir di bawah /app/transactions) · akun | GET /transactions, /categories, /transactions/:id; POST, PATCH, DELETE /transactions sesuai resource | ExpenseController, expenses/form, partials/expenses · Dana | Terpasang |
| /app/transactions/{id}/receipt dan /app/reports/expenses.pdf · akun | GET /transactions/:id dan /reports/expenses/pdf; tautan PDF juga ada di dashboard | ExpenseController, expenses/receipt · Kenneth | PDF dibuka melalui sesi browser |
| /anggaran dan /anggaran/{id} · akun | GET /budgets?user_id=ID_SESI dan /budgets/:id/summary. Kartu menjumlahkan allocated_amount dari pivot; CRUD Budget tersedia melalui API | BudgetController, budgets/index dan budgets/show · Kenneth | Browser desktop dan mobile |
| /kategori dan /kategori/{id}/ubah · akun | GET/POST /categories; GET/PATCH/DELETE /categories/:id; dialog tambah dapat dipakai dari form transaksi atau recurring | CategoryController, categories, category-quick-add · Kenneth | Terpasang |
| /app/rencana, /app/rencana/target/baru, /app/rencana/target/{id}/edit · akun | GET /planning; PUT /manual-account; POST /savings-goals; GET/PUT/DELETE /savings-goals/:id | PlanningController, planning · Bryan* | Terpasang |
| /app/wishes, /create, /{id}, /{id}/edit di bawah /app/wishes · akun | /wishes, /wishes/simulate, /wishes/:id; POST pay, down-payment/pay atau installments/:installmentId/pay sesuai jenis pembelian | WishController, wishes · Rafael | Terpasang |
| /app/recurring-costs, /create, /{id}/edit di bawah /app/recurring-costs · akun | /recurring-costs, /preview, /run, /:id, /:id/status dan operasi occurrence dalam matriks API | RecurringCostController, recurring · Kenneth | Terpasang |
| /app/tips · akun | GET /recommendations/free dengan periode, preferensi dan konfirmasi data | RecommendationController, recommendations · Dana | Terpasang |
| /app/token-bundles, /app/token-purchases, /{orderId}, /{orderId}/checkout di bawah /app/token-purchases · akun | Katalog, POST/list/detail order, GET/POST checkout dan POST sync. Aksi web updates/status menyegarkan riwayat tanpa membuat order | TokenController, tokens, payment-watch · Bryan (katalog) / Dana (pembayaran) | Terpasang; verifikasi pembayaran bergantung provider |
| /app/token-wallet, /app/ai-analysis · akun | GET /token-wallet, /token-ledger; POST /ai/api-key, GET /ai/usages, /ai/usage-summary; POST /ai/analyze | AiController, tokens/wallet, ai/analysis · Dana | Terpasang; provider diperlukan untuk jawaban baru |
| /app/admin/token-bundles dan /app/admin/categories, termasuk create/edit · admin | /admin/token-bundles dan /admin/token-bundles/:id; kategori memakai /categories dan /categories/:id dengan kebijakan kategori bersama | AdminTokenBundleController dan AdminCategoryController, DataTable/FormField · Bryan / Kenneth | Terpasang; role diperiksa kembali di backend |
| /aplikasi, /app/bank/*, /pengeluaran dan /pengeluaran/tambah · akun | Halaman instalasi masih dapat dibuka lewat URL. Bank menampilkan 410. Dua alias pengeluaran mengarah ke transaksi | AppController, errors/bank-retired, routes/web · Kenneth* | Kompatibilitas; menu utama tidak menawarkan bank |

**Standar visual aktif.** Layout privat memakai sidebar berkelompok Ringkasan, Keuangan, AI & Token, dan menu Administrator sesuai role. Pada lebar maksimal 1023 px tersedia navigasi seluler. Warna primer #0f766e, teks #152923, latar #f5f8f6, radius dasar 16 px dan font system-ui. Form memakai label serta pesan kesalahan; status order ditulis sebagai teks. Format rupiah berasal dari helper Money. PWA menyediakan shell/offline untuk navigasi dan aset, sementara respons finansial privat mengikuti kebijakan cache aplikasi. [Layout](laravel/resources/views/layouts/app.blade.php) · [Sidebar](laravel/resources/views/components/sidebar-navigation.blade.php) · [Form dan tabel](laravel/resources/views/components) · [CSS](laravel/public/assets/app.v1.css) · [Service worker](laravel/public/sw.js)

### Jejak dari halaman ke data

| Halaman dan langkah | Kode yang mengeksekusi | Hasil akun demo A, Desember 2026 |
|---|---|---|
| Dashboard → agregat dan lima transaksi terbaru | [DashboardController](laravel/app/Http/Controllers/DashboardController.php) → [FinanceApi](laravel/app/Services/FinanceApi.php) → [transactionRoutes](js/src/routes/transactionRoutes.js) → getCashFlow/listTransactions → Transaction | Pemasukan Rp1.000.000, pengeluaran Rp125.000, selisih Rp875.000 |
| Anggaran → daftar | [BudgetController](laravel/app/Http/Controllers/BudgetController.php) → FinanceApi::budgets → [router Budget](js/src/routes/budget.js) → [getAllBudgets](js/src/controllers/budget.js) → Budget.findAll, include categories dan pivot | 3 periode, 6 alokasi; kartu Desember Rp750.000 |
| Pilih “Lihat rincian” | FinanceApi::budgetSummary → [getBudgetSummary](js/src/controllers/budgetSummary.js) → satu pengambilan Budget dengan include lalu satu agregasi expense per kategori | Rp125.000 terpakai, Rp625.000 tersisa. Budget milik B menghasilkan HTTP 404 untuk A |
| Dashboard → PDF pengeluaran | [ExpenseController::pdf](laravel/app/Http/Controllers/ExpenseController.php) → [reportRoutes](js/src/routes/reportRoutes.js) → [reportController](js/src/controllers/reportController.js) → Transaction.findAll dengan id_user, type expense, rentang WIB, dan include category | Satu baris “Belanja contoh A”. Pemasukan A dan pengeluaran B Rp777.777 tidak muncul |

![Daftar tiga anggaran akun demo dari aplikasi berjalan](evidence/SOA-20261207-23/anggaran.png)

[Bukti dashboard desktop](evidence/SOA-20261207-23/dashboard.png) · [Rincian anggaran pada ponsel](evidence/SOA-20261207-23/rincian-mobile.png) · [PDF dari route Laravel](evidence/SOA-20261207-23/laporan-demo.pdf)

## 3. Aturan bisnis, otorisasi, dan data audit

| Aturan | Respons atau efek yang dapat diamati | Implementasi |
|---|---|---|
| Satu Budget per pengguna, bulan dan tahun. Bulan 1–12; setiap kategori hanya sekali dalam permintaan dan alokasi harus positif | POST bulan 13 → 400. POST periode yang sama untuk pemilik yang sama → 409. Pemilik lain boleh memakai periode itu. PATCH tanpa daftar alokasi mempertahankan pivot | [Skema Joi](js/src/utils/validation/budgetSchemas.js) · [Controller](js/src/controllers/budget.js) |
| Kategori pribadi hanya untuk pemilik. Kategori bersama dibaca semua akun dan dikelola admin | Kategori privat akun lain → 404, permintaan user membuat kategori bersama → 403, nama ganda pada scope saat pembuatan → 409 | [Akses kategori](js/src/services/categoryAccess.js) · [Controller](js/src/controllers/category.js) |
| Riwayat order menyimpan snapshot nama, harga dan kuota dari katalog. Kredit memerlukan order cocok, nominal/IDR sesuai dan hasil inquiry provider | Selisih nominal → 400. Pending → saldo tetap. Settlement/capture dengan status_code 200 dan fraud diterima atau tidak diisi dapat dikreditkan. Ledger unik per purchase dan transaksi DB menjaga replay. Refund/chargeback → needs_review | [Pembelian](js/src/services/tokenPurchases.js) · [Rekonsiliasi](js/src/services/tokenCheckout.js) · [Wallet](js/src/services/tokenWallet.js) |
| Tagihan jatuh tempo disiapkan worker. Pemilik mengonfirmasi occurrence untuk membentuk expense | Konfirmasi ulang mengembalikan transaksi yang sama; jadwal yang terkunci menolak perubahan tertentu dengan 409. Kategori pribadi mengikuti owner | [Eksekusi recurring](js/src/services/recurringExecution.js) · [Tes paralel dan rollback](js/tests/recurring-execution.test.js) |
| Budget dan laporan menghitung pengeluaran yang sesuai rentang waktu serta owner. Dashboard menghitung kedua tipe transaksi | Fixture dengan satu income dan satu expense memberi total PDF Rp125.000. Saldo token terpisah dari nominal rupiah | [Ringkasan Budget](js/src/controllers/budgetSummary.js) · [Laporan](js/src/controllers/reportController.js) |

**Sesi dan akses.** JWT HS256 memuat sub dan sid. Middleware memeriksa signature, issuer, audience, pengguna aktif, dan sesi yang belum dicabut/kedaluwarsa. Role efektif berasal dari pengguna di DB. Kredensial sesi salah menghasilkan 401; ketiadaan izin pada operasi admin menghasilkan 403. Banyak akses ID milik akun lain menghasilkan 404. PUT/PATCH pada resource finansial tidak memindahkan pemilik. [Middleware auth](js/src/middlewares/auth.js) · [Helper scope](js/src/utils/access.js)

**Penyimpanan secret untuk cloud.** Ini kontrak deployment. Untuk Cloud Run, simpan versi secret di Secret Manager, beri identitas runtime akses hanya pada secret milik servicenya, lalu petakan ke variabel environment. Node membutuhkan DB_PASSWORD, JWT_ACCESS_SECRET serta kunci provider yang dipakai. MIDTRANS_SERVER_KEY dan MIDTRANS_SIGNATURE_SECRET_KEY harus sesuai mode dan environment; pisahkan nilai sandbox dari production. APP_KEY milik Laravel. SOA_API_BASE_URL adalah alamat service. Browser/React tidak menerima Server Key, password DB atau provider key. Contoh konfigurasi, screenshot dan bukti tidak memuat nilai rahasia. Deployment cloud tidak diverifikasi pada milestone ini. [Contoh Node](js/.env.example) · [Contoh Laravel](laravel/.env.example) · [Panduan Secret Manager untuk Cloud Run](https://docs.cloud.google.com/run/docs/configuring/services/secrets)

## 4. Transaksi ORM dan raw

Dua mode tersedia pada **route yang sama**. Untuk Desember, panggil `GET /api/v1/transactions?mode=orm&period=2026-12&type=expense` atau ubah menjadi `mode=raw`. Tanpa mode, Joi memilih ORM. Filter dibentuk satu kali dari JWT, scope role, kategori, tipe, periode, dan filter daftar. User biasa selalu dibatasi id_user miliknya. Batas awal bulan inklusif dan awal bulan berikutnya eksklusif dihitung dari Asia/Jakarta. Tanpa filter tipe, daftar dapat memuat income dan expense.

| Mode | Eksekusi | Alasan pemakaian |
|---|---|---|
| ORM | Transaction.findAndCountAll memakai where, include User/Category, urutan dan pagination | Default memanfaatkan asosiasi dan pemetaan model yang juga dipakai detail. Page data dan total memerlukan lebih dari satu SELECT |
| Raw | COUNT dan SELECT … LEFT JOIN memakai sequelize.query dan QueryTypes.SELECT. Predikat memakai replacements seperti :id_user, :type, :start dan :end; limit/offset juga terpisah. Kolom sort dan arah dipilih dari daftar tetap | Alternatif eksplisit untuk perbandingan. Serializer menyamakan bentuk row dan meta. Pada uji akun A seluruh respons kedua mode identik |
| Summary Budget | Agregat SUM(nominal) dikelompokkan menurut id_category dengan type='expense'. Query ini memakai bind $userId, $start, $end | Satu agregasi untuk semua kategori. Penghitungan total daftar transaksi atau summary bukan bagian dari klaim satu SELECT untuk daftar Budget |

[Sumber route](js/src/routes/transactionRoutes.js) · [Skema](js/src/utils/validation/transactionSchemas.js) · [Pembentuk filter bersama](js/src/services/transactionQuery.js) · [Controller dan serializer](js/src/controllers/transactionControllers.js)

## 5. ERD dan asosiasi yang terdaftar

MySQL mencatat **24 tabel dan 38 foreign key** setelah migrasi. Diagram memakai nama tabel fisik. Berkas PNG ERD di folder utama menggambarkan versi awal. Sisi kiri adalah parent; di sisi kanan, lingkaran berarti opsional, garis tunggal berarti satu, dan kaki gagak berarti banyak. Label pada garis adalah kolom di tabel anak. Setiap FK muncul sekali menurut modul tabel anak. Tabel yang muncul di dua diagram tetap tabel yang sama. [DDL](sql/Gabungan.sql) · [Migrasi tambahan](js/scripts/migrate.js) · [Registrasi model dan alias](js/src/models/index.js) · [Inventaris aktual information_schema](evidence/SOA-20261207-23/verifikasi.json)

### Keuangan dan identitas

```mermaid
erDiagram
    users ||--o{ auth_sessions : "user_id"
    users ||--o{ budget : "user_id"
    budget ||--o{ budget_categories : "budget_id"
    categories ||--o{ budget_categories : "category_id"
    users |o--o{ categories : "user_id"
    users ||--o| manual_accounts : "user_id"
    users ||--o{ savings_goals : "user_id"
    categories ||--o{ transactions : "id_category"
    users ||--o{ transactions : "id_user"
```

### API key, pembelian dan audit token

```mermaid
erDiagram
    users ||--o{ ai_usages : "user_id"
    api_tiers ||--o{ api_clients : "api_tier_id"
    users ||--o{ api_clients : "user_id"
    api_clients ||--o{ api_log : "api_client_id"
    token_purchases |o--o| token_ledgers : "token_purchase_id"
    users ||--o{ token_ledgers : "user_id"
    token_bundles ||--o{ token_purchases : "token_bundle_id"
    users ||--o{ token_purchases : "user_id"
    users ||--o| token_wallets : "user_id"
```

### Wish dan pembayaran cicilan

```mermaid
erDiagram
    transactions |o--o{ installment_schedules : "transaction_id"
    wishes ||--o{ installment_schedules : "wish_id"
    installment_schedules |o--o| wish_payments : "installment_id"
    transactions ||--o{ wish_payments : "transaction_id"
    users ||--o{ wish_payments : "user_id"
    wishes ||--o{ wish_payments : "wish_id"
    transactions |o--o{ wishes : "paid_transaction_id"
    users ||--o{ wishes : "user_id"
```

### Tagihan berulang

```mermaid
erDiagram
    categories ||--o{ recurring_costs : "category_id"
    users ||--o{ recurring_costs : "user_id"
    categories |o--o{ recurring_occurrences : "category_id_snapshot"
    recurring_costs ||--o{ recurring_occurrences : "recurring_cost_id"
    transactions |o--o| recurring_occurrences : "transaction_id"
```

### Impor bank historis

```mermaid
erDiagram
    users ||--o{ bank_connections : "user_id"
    categories ||--o{ bank_import_batches : "category_id"
    bank_connections ||--o{ bank_import_batches : "connection_id"
    users ||--o{ bank_import_batches : "user_id"
    bank_import_batches ||--o{ bank_import_items : "batch_id"
    bank_connections ||--o{ bank_import_items : "connection_id"
    transactions ||--o{ bank_import_items : "transaction_id"
```

### Relasi fisik dan relasi ORM

Budget dan Category memakai **belongsToMany** dua arah melalui BudgetCategory. Satu Budget mempunyai banyak baris pivot, dan satu kategori dapat digunakan di banyak Budget. Pasangan (budget_id, category_id) unik. allocated_amount adalah DECIMAL(10,2) pada pivot dengan PK id tersendiri. Model memvalidasi min 0, sedangkan Joi pada API mewajibkan alokasi positif. Respons include menyimpan angka ini di categories[].Budget_categories.allocated_amount. Contoh aktual untuk Budget #1 dan kategori #1 adalah 500000.00. [Model pivot](js/src/models/Budget_categories.js) · [Include](js/src/controllers/budget.js)

Di bawah ini adalah alias yang benar-benar terdaftar pada Sequelize. Tanda panah menunjukkan target dan tipe asosiasi. Nama kolom FK dan hubungan fisik dapat dicocokkan dengan diagram. TokenWallet.ledger memakai user_id dengan constraints:false. Fisiknya, token_ledgers.user_id merujuk users.id. transactions.recurring_occurrence_id dijaga indeks unik; bukti FK fisik yang tercatat menuju transaksi adalah recurring_occurrences.transaction_id. Keduanya diisi bersama saat konfirmasi. [Service recurring](js/src/services/recurringExecution.js)

| Tabel dan PK | File model | Alias keluar pada ORM |
|---|---|---|
| `users` · id | [User](js/src/models/User.js) | personal_categories → Category (HasMany), transactions → Transaction (HasMany), budgets → Budget (HasMany), api_clients → ApiClient (HasMany), wishes → Wish (HasMany), wish_payments → WishPayment (HasMany), recurring_costs → RecurringCost (HasMany), auth_sessions → AuthSession (HasMany), token_purchases → TokenPurchase (HasMany), token_wallet → TokenWallet (HasOne), token_ledgers → TokenLedger (HasMany), ai_usages → AIUsage (HasMany), bank_connections → BankConnection (HasMany), bank_import_batches → BankImportBatch (HasMany), manual_account → ManualAccount (HasOne), savings_goals → SavingsGoal (HasMany) |
| `categories` · id | [Category](js/src/models/Category.js) | owner → User (BelongsTo), transactions → Transaction (HasMany), budgets → Budget (BelongsToMany), recurring_costs → RecurringCost (HasMany) |
| `transactions` · id_transaction | [Transaction](js/src/models/Transaction.js) | category → Category (BelongsTo), user → User (BelongsTo), bank_import_item → BankImportItem (HasOne) |
| `budget` · budget_id | [Budget](js/src/models/Budget.js) | user → User (BelongsTo), categories → Category (BelongsToMany) |
| `budget_categories` · id | [Budget_categories](js/src/models/Budget_categories.js) | — |
| `api_clients` · id | [ApiClient](js/src/models/api/ApiClient.js) | user → User (BelongsTo), api_tier → ApiTier (BelongsTo), api_logs → ApiLog (HasMany) |
| `api_tiers` · id | [ApiTier](js/src/models/api/ApiTier.js) | api_clients → ApiClient (HasMany) |
| `api_log` · id | [ApiLog](js/src/models/api/ApiLog.js) | api_client → ApiClient (BelongsTo) |
| `auth_sessions` · id | [AuthSession](js/src/models/AuthSession.js) | user → User (BelongsTo) |
| `token_bundles` · id | [TokenBundle](js/src/models/TokenBundle.js) | purchases → TokenPurchase (HasMany) |
| `token_purchases` · id | [TokenPurchase](js/src/models/TokenPurchase.js) | user → User (BelongsTo), bundle → TokenBundle (BelongsTo), token_ledger → TokenLedger (HasOne) |
| `token_wallets` · user_id | [TokenWallet](js/src/models/TokenWallet.js) | user → User (BelongsTo), ledger → TokenLedger (HasMany) |
| `token_ledgers` · id | [TokenLedger](js/src/models/TokenLedger.js) | user → User (BelongsTo), purchase → TokenPurchase (BelongsTo) |
| `ai_usages` · id | [AIUsage](js/src/models/AIUsage.js) | user → User (BelongsTo) |
| `wishes` · id_wish | [Wish](js/src/models/Wish.js) | user → User (BelongsTo), installment_schedules → InstallmentSchedule (HasMany), paid_transaction → Transaction (BelongsTo), payments → WishPayment (HasMany) |
| `installment_schedules` · id_installment | [InstallmentSchedule](js/src/models/InstallmentSchedule.js) | wish → Wish (BelongsTo), transaction → Transaction (BelongsTo) |
| `wish_payments` · id_wish_payment | [WishPayment](js/src/models/WishPayment.js) | wish → Wish (BelongsTo), user → User (BelongsTo), transaction → Transaction (BelongsTo), installment → InstallmentSchedule (BelongsTo) |
| `recurring_costs` · id_recurring_cost | [RecurringCost](js/src/models/RecurringCost.js) | user → User (BelongsTo), category → Category (BelongsTo), occurrences → RecurringOccurrence (HasMany) |
| `recurring_occurrences` · id_occurrence | [RecurringOccurrence](js/src/models/RecurringOccurrence.js) | recurring_cost → RecurringCost (BelongsTo), snapshot_category → Category (BelongsTo), transaction → Transaction (BelongsTo) |
| `bank_connections` · id | [BankConnection](js/src/models/BankConnection.js) | user → User (BelongsTo), batches → BankImportBatch (HasMany), imported_items → BankImportItem (HasMany) |
| `bank_import_batches` · id | [BankImportBatch](js/src/models/BankImportBatch.js) | connection → BankConnection (BelongsTo), items → BankImportItem (HasMany) |
| `bank_import_items` · id | [BankImportItem](js/src/models/BankImportItem.js) | batch → BankImportBatch (BelongsTo), connection → BankConnection (BelongsTo), transaction → Transaction (BelongsTo) |
| `manual_accounts` · user_id | [ManualAccount](js/src/models/ManualAccount.js) | owner → User (BelongsTo) |
| `savings_goals` · id | [SavingsGoal](js/src/models/SavingsGoal.js) | owner → User (BelongsTo) |

**Perilaku model.** Category.name memakai setter trim dan normalisasi spasi. Getter formatted_name menghasilkan judul sebagai field VIRTUAL. Budget.keterangan dan User.profile_info juga virtual; ketiganya dihitung ketika dibaca dan tidak disimpan dalam skema SQL. Budget memvalidasi bulan 1–12 dan tahun 2000–2100. TokenBundle memvalidasi kuota integer positif dan menormalisasi nama. [Kategori](js/src/models/Category.js) · [Budget](js/src/models/Budget.js) · [User](js/src/models/User.js) · [Bundle](js/src/models/TokenBundle.js)

**Arsip dan audit.** User, TokenBundle, RecurringCost, serta Wish memakai paranoid:true. Wish yang sudah mempunyai pembayaran ditolak 409 saat diminta arsip; riwayatnya dipertahankan. Penghapusan biasa mengisi deletedAt; login mengecek user aktif dan histori pembelian dapat membaca bundle arsip. TokenPurchase menyimpan snapshot. TokenLedger menyimpan jejak credit, debit, reserve dan release beserta saldo sesudah kejadian. AIUsage mencatat status pemrosesan yang dapat berubah. API tidak menyediakan operasi CRUD publik untuk mengedit ledger atau mengisi saldo sendiri. Pembatasan API tidak berarti administrator DB tidak bisa mengubah tabel. [Order](js/src/models/TokenPurchase.js) · [Model ledger](js/src/models/TokenLedger.js) · [Service wallet](js/src/services/tokenWallet.js)

## 6. Seluruh endpoint aktif dan matriks peran

Inventaris diambil dari route yang terpasang pada Express: **93 pasangan metode–path eksplisit**, termasuk root layanan dan worker internal. Baris dengan beberapa metode menggabungkan operasi pada path yang sama. Middleware penghentian bank dicatat terpisah. HEAD implisit untuk GET, OPTIONS/CORS, serta handler fallback 404/405 tidak dihitung sebagai fitur tambahan. Untuk path pendek pada tabel, tambahkan **/api/v1**. Dua path absolut pertama berada di luar prefiks. [Pemasangan dan urutan middleware](js/index.js) · [Seluruh router](js/src/routes)

**Cara membaca.** “Sendiri” berarti JWT dengan sesi aktif dan scope akun saat ini. “Lintas” memberi admin akses beberapa owner pada modul yang memang mendukungnya. “AI sendiri” memerlukan JWT dan X-API-Key aktif yang hash-nya terikat pada user serta tier aktif. Operasi khusus provider/worker ditulis eksplisit. Tanda — berarti peran tersebut tidak diberi akses lewat mekanisme biasa. Cookie refresh berlaku untuk user/admin dengan sesi valid. [Akses owner](js/src/utils/access.js) · [Rate limit AI](js/src/middlewares/aiApiKey.js) · [Sesi](js/src/controllers/auth.js)

| Metode | Path | Kegunaan | Publik / khusus | User | Admin | Implementasi |
|---|---|---|---|---|---|---|
| GET | `/` | Identitas layanan | Ya | Ya | Ya | [index](js/index.js) |
| POST | `/internal/recurring/run` | Persiapkan occurrence jatuh tempo | Bearer internal worker | — | — | [recurringRunner](js/src/services/recurringRunner.js) |
| POST | `/auth/register` | Daftar akun ber-role user | Ya | Ya | Ya | [auth](js/src/routes/auth.js) |
| POST | `/auth/login` | Buat sesi | Ya | Ya | Ya | [auth](js/src/routes/auth.js) |
| POST, GET | `/auth/refresh` | Rotasi refresh dan access token | Cookie refresh valid | Cookie sesi | Cookie sesi | [auth](js/src/routes/auth.js) |
| POST | `/auth/logout` | Cabut sesi | — | Sendiri | Sendiri | [auth](js/src/routes/auth.js) |
| GET | `/auth/me` | Profil sesi | — | Sendiri | Sendiri | [auth](js/src/routes/auth.js) |
| GET | `/auth/profile` | Alias profil | — | Sendiri | Sendiri | [auth](js/src/routes/auth.js) |
| POST | `/payments/midtrans/notifications` | Pemberitahuan pembayaran dan inquiry server | Notifikasi server; verifikasi Midtrans | — | — | [index](js/index.js) |
| POST | `/ai/api-key` | Terbitkan key aplikasi | — | Sendiri | Sendiri | [index](js/index.js) |
| POST | `/admin/ai/usages/:id/resolve` | Penyelesaian rekonsiliasi dengan action, reason dan evidence_reference; idempotent dan diaudit | — | — | Ya | [AI controller](js/src/controllers/ai.js) |
| POST | `/admin/ai/reconcile-expired` | Periksa reservasi AI kedaluwarsa | — | — | Ya | [index](js/index.js) |
| POST | `/ai/analyze` | Analisis dan pembukuan penggunaan | — | AI sendiri | AI sendiri | [ai](js/src/routes/ai.js) |
| GET | `/ai/usages` | Riwayat pemakaian | — | AI sendiri | AI sendiri | [ai](js/src/routes/ai.js) |
| GET | `/ai/usage-summary` | Rekap pemakaian periode | — | AI sendiri | AI sendiri | [ai](js/src/routes/ai.js) |
| GET | `/ai/wallet` | Baca wallet dari jalur AI | — | AI sendiri | AI sendiri | [ai](js/src/routes/ai.js) |
| GET | `/ai/ledger` | Baca ledger dari jalur AI | — | AI sendiri | AI sendiri | [ai](js/src/routes/ai.js) |
| GET | `/transactions/summary` | Agregat arus kas dengan filter | — | Sendiri | Lintas | [transactionRoutes](js/src/routes/transactionRoutes.js) |
| GET | `/dashboard/summary` | Alias agregat arus kas | — | Sendiri | Lintas | [transactionRoutes](js/src/routes/transactionRoutes.js) |
| GET, POST | `/transactions` | Daftar ORM/raw atau tambah transaksi | — | Sendiri | Lintas | [transactionRoutes](js/src/routes/transactionRoutes.js) |
| GET | `/transactions/:id/conversion` | Konversi nominal transaksi | — | Sendiri | Lintas | [transactionRoutes](js/src/routes/transactionRoutes.js) |
| GET | `/categories/:id/transactions` | Daftar transaksi kategori terlihat | — | Sendiri, kategori terlihat | Lintas, kategori terlihat | [transactionRoutes](js/src/routes/transactionRoutes.js) |
| GET, PUT, PATCH, DELETE | `/transactions/:id` | Baca, ganti, ubah sebagian, hapus transaksi | — | Sendiri | Lintas | [transactionRoutes](js/src/routes/transactionRoutes.js) |
| GET, POST | `/users` | Daftar pengguna atau buat pengguna | — | — | Ya | [userRoutes](js/src/routes/userRoutes.js) |
| GET | `/users/:id/transactions` | Daftar transaksi per pengguna | — | Sendiri | Lintas | [userRoutes](js/src/routes/userRoutes.js) |
| GET | `/users/:id/budgets` | Daftar anggaran per pengguna | — | Sendiri | Lintas | [userRoutes](js/src/routes/userRoutes.js) |
| GET | `/users/:id/subscription-status` | Status pembayaran contoh yang dipetakan per pengguna | — | Sendiri | Lintas | [userRoutes](js/src/routes/userRoutes.js) |
| GET, PUT, PATCH, DELETE | `/users/:id` | Profil, pembaruan dan soft delete | — | Sendiri | Lintas | [userRoutes](js/src/routes/userRoutes.js) |
| GET, POST | `/categories` | Baca kategori atau buat sesuai scope | — | Baca bersama/pribadi; buat pribadi | Baca bersama/pribadi; buat bersama atau pribadi | [category](js/src/routes/category.js) |
| GET, PUT, PATCH, DELETE | `/categories/:id` | Detail dan mutasi kategori | — | Baca bersama/pribadi; mutasi pribadi sendiri | Mutasi bersama/pribadi sendiri | [category](js/src/routes/category.js) |
| GET, POST | `/budgets` | Daftar dengan include atau buat anggaran | — | Sendiri | Lintas | [budget](js/src/routes/budget.js) |
| GET | `/budgets/:id/summary` | Alokasi, pemakaian dan sisa | — | Sendiri | Lintas | [budget](js/src/routes/budget.js) |
| GET, PUT, PATCH, DELETE | `/budgets/:id` | Baca, ganti, ubah sebagian, hapus anggaran | — | Sendiri | Lintas | [budget](js/src/routes/budget.js) |
| GET | `/token-bundles` | Katalog aktif untuk semua akun | — | Baca | Baca | [tokens](js/src/routes/tokens.js) |
| GET, POST | `/admin/token-bundles` | Daftar admin dan tambah paket | — | — | Ya | [tokens](js/src/routes/tokens.js) |
| GET, PUT, PATCH, DELETE | `/admin/token-bundles/:id` | Baca, ganti, ubah sebagian atau arsip | — | — | Ya | [tokens](js/src/routes/tokens.js) |
| GET, POST | `/token-purchases` | Riwayat atau buat order idempoten | — | Sendiri | Sendiri | [tokens](js/src/routes/tokens.js) |
| GET | `/token-wallet` | Saldo wallet | — | Sendiri | Sendiri | [tokens](js/src/routes/tokens.js) |
| GET | `/token-ledger` | Daftar entri ledger | — | Sendiri | Sendiri | [tokens](js/src/routes/tokens.js) |
| GET, POST | `/token-purchases/:orderId/checkout` | Periksa atau buka checkout | — | Sendiri | Sendiri | [tokens](js/src/routes/tokens.js) |
| POST | `/token-purchases/:orderId/sync` | Sinkronisasi satu order dengan provider | — | Sendiri | Sendiri | [tokens](js/src/routes/tokens.js) |
| GET | `/token-purchases/:orderId` | Detail snapshot dan status | — | Sendiri | Sendiri | [tokens](js/src/routes/tokens.js) |
| GET | `/recommendations/free` | Tips berbasis data dan aturan | — | Sendiri | Sendiri | [index](js/index.js) |
| GET | `/planning` | Rekening manual dan daftar target | — | Sendiri | Sendiri | [planning](js/src/routes/planning.js) |
| PUT | `/manual-account` | Simpan atau perbarui saldo awal | — | Sendiri | Sendiri | [planning](js/src/routes/planning.js) |
| POST | `/savings-goals` | Buat target | — | Sendiri | Sendiri | [planning](js/src/routes/planning.js) |
| GET, PUT, DELETE | `/savings-goals/:id` | Baca, ubah atau hapus target | — | Sendiri | Sendiri | [planning](js/src/routes/planning.js) |
| POST | `/wishes/simulate` | Hitung simulasi cash/cicilan | — | Ya | Ya | [wish](js/src/routes/wish.js) |
| GET, POST | `/wishes` | Daftar dan buat wish | — | Sendiri | Sendiri | [wish](js/src/routes/wish.js) |
| POST | `/wishes/:id/down-payment/pay` | Catat pembayaran uang muka | — | Sendiri | Sendiri | [wish](js/src/routes/wish.js) |
| POST | `/wishes/:id/installments/:installmentId/pay` | Catat pembayaran cicilan | — | Sendiri | Sendiri | [wish](js/src/routes/wish.js) |
| POST | `/wishes/:id/pay` | Catat pembelian cash | — | Sendiri | Sendiri | [wish](js/src/routes/wish.js) |
| GET, PUT, DELETE | `/wishes/:id` | Detail, ubah atau arsip wish tanpa pembayaran | — | Sendiri | Sendiri | [wish](js/src/routes/wish.js) |
| GET | `/reports/expenses` | Laporan pengeluaran JSON | — | Sendiri | Sendiri | [reportRoutes](js/src/routes/reportRoutes.js) |
| GET | `/reports/expenses/pdf` | Laporan pengeluaran PDF | — | Sendiri | Sendiri | [reportRoutes](js/src/routes/reportRoutes.js) |
| POST | `/recurring-costs/run` | Persiapkan jadwal akun | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |
| POST | `/recurring-costs/:id/occurrences/:occurrenceId/confirm` | Konfirmasi periode menjadi expense | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |
| POST | `/recurring-costs/preview` | Simulasi kalender tagihan | — | Ya | Ya | [recurringCost](js/src/routes/recurringCost.js) |
| GET, POST | `/recurring-costs` | Daftar dan buat template | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |
| GET | `/recurring-costs/:id/occurrences` | Daftar periode | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |
| PATCH | `/recurring-costs/:id/occurrences/:occurrenceId` | Edit periode mendatang | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |
| PATCH | `/recurring-costs/:id/status` | Jeda atau lanjut template | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |
| GET, PATCH, DELETE | `/recurring-costs/:id` | Baca, ubah sebagian atau arsip template | — | Sendiri | Sendiri | [recurringCost](js/src/routes/recurringCost.js) |

**Bank.** Semua metode pada /api/v1/bank beserta turunannya ditangani middleware setelah verifikasi JWT: tanpa sesi valid → 401; user/admin valid → 410. File router bank lama dan tabel impor masih ada, tanpa jalur publik aktif. Form admin kategori memanggil API kategori yang sama dengan UI pribadi. Tidak tersedia jalur REST yang mengubah status order menjadi paid dari input client.

**Webhook.** Status API Midtrans adalah sumber konfirmasi. Dalam mode status_api, pemanggil dapat mengirim sinyal tanpa JWT tetapi sinyal itu tidak menjadi bukti pembayaran. Dalam mode signature_and_status, signature harus lolos juga. Redirect browser atau pengulangan webhook tidak memberi kredit baru. Mekanisme ini berbeda dari pemeriksaan role pelanggan. [Handler notifikasi](js/src/controllers/tokenPurchases.js) · [Verifikasi provider](js/src/services/midtrans.js) · [Uji replay](js/tests/payment-audit.test.js)

## 7. Hasil eksekusi dan pengulangan

Basis uji memakai akun dan angka sintetis di database MySQL terisolasi. Sebelum dan sesudah menambah periode, perekam menjalankan GET yang sama dengan filter akun sesi. Pengambilan versi DB berlangsung sesudah perekaman permintaan dan tidak masuk hitungan.

| Kondisi akun A | Budget | Alokasi | SELECT untuk Budget | SELECT untuk user/sesi | Total SELECT per GET |
|---|---:|---:|---:|---:|---:|
| Satu periode | 1 | 2 | 1 | 2 | 3 |
| Tiga periode | 3 | 6 | 1 | 2 | 3 |

Akun B memiliki anggaran tersendiri pada bulan yang sama. ID Budget B tidak muncul di daftar A. Permintaan A untuk ringkasan B dan filter user_id B sama-sama menghasilkan 404. Perbandingan ini menguji jumlah query saat ukuran daftar bertambah, termasuk data yang harus disembunyikan. Seluruh 136 tes Node dijalankan dengan suite MySQL aktif dan 51 tes Laravel lulus. Uji browser terpisah memakai halaman yang benar-benar dirender Laravel. Screenshot dan PDF berasal dari data demo yang sama.

Untuk mengulang di database uji berisi Budget, masuk dengan akun uji melalui REST, sediakan access token sementara sebagai BUDGET_EVIDENCE_TOKEN pada proses lokal, dan isi BUDGET_EVIDENCE_USER_ID dengan ID akun itu agar URL identik dengan halaman. Dari folder js jalankan `npm run evidence:budget`. Skrip menyisipkan blok terbaru pada dokumen utama dan menyimpan cadangan lokal. Nilai token tidak ditulis dalam laporan. [Perekam](js/scripts/bukti-budget-join.js) · [Kriteria JOIN](js/scripts/lib/budget-evidence.js) · [Nilai pivot, transaksi kontrol, jejak UI](evidence/SOA-20261207-23/verifikasi.json)

<!-- MULAI BUKTI SQL BUDGET OTOMATIS -->
## Bukti aktual SQL Budget: pemeriksaan N+1

Waktu eksekusi (UTC): 2026-12-07T10:55:10.164Z

| Pemeriksaan | Hasil |
|---|---|
| Endpoint | GET /api/v1/budgets?user_id=2 |
| HTTP | 200 |
| Database | MySQL Community Server - GPL 8.4.7 |
| Budget dalam respons | 3 |
| Alokasi kategori dalam respons | 6 |
| SELECT bisnis Budget | 1 |
| SELECT autentikasi tetap (User/session) | 2 |
| Total SELECT selama GET | 3 |
| Pivot pada respons | categories[].Budget_categories.allocated_amount |

SQL berikut direkam oleh logger Sequelize saat endpoint dijalankan; bukan SQL contoh atau hasil query generator.

```sql
SELECT `Budget`.`budget_id`, `Budget`.`user_id`, `Budget`.`month`, `Budget`.`year`, `Budget`.`createdAt`, `Budget`.`updatedAt`, `categories`.`id` AS `categories.id`, `categories`.`name` AS `categories.name`, `categories`.`icon` AS `categories.icon`, `categories->Budget_categories`.`id` AS `categories.Budget_categories.id`, `categories->Budget_categories`.`allocated_amount` AS `categories.Budget_categories.allocated_amount` FROM `budget` AS `Budget` LEFT OUTER JOIN ( `budget_categories` AS `categories->Budget_categories` INNER JOIN `categories` AS `categories` ON `categories`.`id` = `categories->Budget_categories`.`category_id`) ON `Budget`.`budget_id` = `categories->Budget_categories`.`budget_id` WHERE `Budget`.`user_id` = 2 ORDER BY `Budget`.`budget_id` ASC;
```

Pada request ini, Budget, Category, dan pivot diambil dalam satu SELECT JOIN. Tidak tercatat SELECT tambahan per Budget atau per kategori; query autentikasi tetap dihitung terpisah.
Pemeriksaan ini berlaku untuk endpoint dan data pada eksekusi di atas, bukan jaminan untuk seluruh endpoint.

Isi baris respons dan kredensial tidak dimasukkan ke laporan.
<!-- SELESAI BUKTI SQL BUDGET OTOMATIS -->


## Kenneth 21 — kontrak regresi angka (12 Desember 2026)

Bukti expected/actual, rollback dan anti-duplikasi: [SOA-20261204-21](docs/SOA-20261204-21.md). Timestamps transaksi disimpan dalam UTC dan difilter dengan batas Asia/Jakarta. due_date/start_date/end_date adalah tanggal kalender (DATEONLY); jangan mengonversinya melalui instant UTC. Jadwal Wish memakai todayJakarta dan anchor tanggal asal, termasuk 29/30/31.

Transaksi konfirmasi recurring maupun pembayaran Wish tidak dapat diubah/dihapus lewat CRUD transaksi (409). Respons ORM/raw memiliki read_only dan source (manual/recurring/wish_payment) yang sama. Replay cicilan harus cocok wish_id, installment_id dan jenis pembayaran; replay cash harus cocok nominal aktual.

Input UI 15.000,50 dinormalisasi menjadi string 15000.50 tanpa float. Total agregasi dapat lebih besar dari batas satu transaksi DECIMAL(15,2); UI menampilkan total langsung dari string desimal.

Wish memakai deletedAt untuk arsip tanpa pembayaran; riwayat berbayar dilindungi 409. AIUsage menambah resolved_by, resolution_action, resolution_reason, resolution_reference dan resolved_at. Endpoint resolve hanya admin, hanya usage needs_reconciliation, wajib bukti operator, dan tidak memanggil provider. Keputusan release berarti provider dipastikan tidak memproses; debit memerlukan input_tokens dan output_tokens terverifikasi.
