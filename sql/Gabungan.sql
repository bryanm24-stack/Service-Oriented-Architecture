-- DATABASE ASISTEN KEUANGAN
-- Versi final Kenneth29. Tabel anggaran/rekening/target/bank dipertahankan hanya untuk kompatibilitas historis.
-- Jalankan npm run db:migrate dari js untuk memperbarui struktur dan tier API.
-- Seluruh struktur aktif, termasuk token, wish, recurring, dan payment, berada di file ini.
-- Tidak menyertakan tabel dan seed template buku, karakter, atau penulis.
-- CREATE TABLE IF NOT EXISTS tidak mengubah struktur tabel yang sudah ada.
-- Impor manual memakai asisten_keuangan; npm run db:migrate mengikuti DB_NAME.
-- Data lama tidak dihapus atau ditimpa. Seed ditambah hanya jika belum tersedia.
-- Tabel template yang sudah ada di server tidak dihapus oleh skrip ini.

-- BEGIN DATABASE SELECTION
CREATE DATABASE IF NOT EXISTS `asisten_keuangan` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `asisten_keuangan`;
-- END DATABASE SELECTION

-- ============================================================
-- 1. STRUKTUR TABEL ASISTEN KEUANGAN
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'user',
  banned_at DATETIME NULL,
  banned_by INT NULL,
  theme ENUM('system','light','dark') NOT NULL DEFAULT 'system',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME NULL DEFAULT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT NULL DEFAULT NULL,
    UNIQUE KEY uq_category_owner_name (user_id, name),
    CONSTRAINT fk_category_owner FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,

    name VARCHAR(100) NOT NULL,

    icon VARCHAR(255) NULL,

    createdAt DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    updatedAt DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transactions (
  id_transaction INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_category INT UNSIGNED NOT NULL,
  id_user INT NOT NULL,
  type ENUM('income','expense') NOT NULL DEFAULT 'expense',
  recurring_occurrence_id INT UNSIGNED NULL,
  UNIQUE KEY uq_transaction_recurring (recurring_occurrence_id),
  nominal DECIMAL(15, 2) NOT NULL,
  catatan TEXT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_transactions_category FOREIGN KEY (id_category)
    REFERENCES categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_transactions_user FOREIGN KEY (id_user)
    REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_transactions_category (id_category),
  INDEX idx_transactions_user (id_user),
  INDEX idx_transactions_nominal (nominal)
) ENGINE=InnoDB;

-- ============================================================
-- TABEL BUDGET DAN PIVOT (modul Rafael aktif)
-- user_id memakai INT signed, sama dengan users.id.
-- Model Budget aktif sudah memakai tipe FK yang sama dengan tabel users.
-- ============================================================

CREATE TABLE IF NOT EXISTS budget (
    budget_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    month INT UNSIGNED NOT NULL,
    year INT UNSIGNED NOT NULL,

    createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_budget_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    UNIQUE KEY uq_budget_user_period (user_id, month, year)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS budget_categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    budget_id INT UNSIGNED NOT NULL,
    category_id INT UNSIGNED NOT NULL,
    allocated_amount DECIMAL(10, 2) NOT NULL,

    createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_budget_categories_budget
        FOREIGN KEY (budget_id) REFERENCES budget(budget_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_budget_categories_category
        FOREIGN KEY (category_id) REFERENCES categories(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    UNIQUE KEY uq_budget_category (budget_id, category_id),
    INDEX idx_budget_categories_category (category_id)
) ENGINE=InnoDB;

-- ============================================================
-- MODEL API KEY DARI OCTAVIUS (additive, tanpa reset tabel lama)
-- users.id bertipe signed; FK API client wajib mengikuti tipe tersebut.
-- Belum ada seed paket/harga atau endpoint penerbitan/rate limit API key.
-- ============================================================

CREATE TABLE IF NOT EXISTS api_tiers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  rate_limit INT UNSIGNED NOT NULL,
  daily_limit INT UNSIGNED NULL,
  window_seconds INT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_clients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  api_tier_id INT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  key_hash VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  revoked_at DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_api_clients_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_api_clients_tier FOREIGN KEY (api_tier_id)
    REFERENCES api_tiers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE KEY uq_user_api_tier_name (user_id, api_tier_id, name),
  UNIQUE KEY uq_api_client_key_hash (key_hash),
  INDEX idx_api_clients_tier (api_tier_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  api_client_id INT UNSIGNED NOT NULL,
  endpoint VARCHAR(255) NOT NULL,
  request_method VARCHAR(10) NOT NULL,
  status_code INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_api_log_client FOREIGN KEY (api_client_id)
    REFERENCES api_clients(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_api_log_client_created (api_client_id, created_at)
) ENGINE=InnoDB;

-- ============================================================
-- 2. DATA AWAL USER DAN KATEGORI
-- ============================================================

INSERT INTO users (name, email, password)
SELECT 'Kenneth', 'kenneth@istts.edu', 'scrypt$11223344556677889900aabbccddeeff$e6eecf435dcb2ba3b9c5938582bf995eed54ce59125f87fde483ccc69b8e6b02d2ad43084134e8011a25fc80ca29d1b6d41084e3491d6cafc666c023efd63a80'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'kenneth@istts.edu');

INSERT INTO categories (name, icon)
SELECT 'Makanan', 'food'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Makanan' AND user_id IS NULL);

INSERT INTO categories (name, icon)
SELECT 'Transportasi', 'transport'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Transportasi' AND user_id IS NULL);

INSERT INTO categories (name, icon)
SELECT 'Hiburan', 'entertainment'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Hiburan' AND user_id IS NULL);

-- Sesi W7: refresh token disimpan sebagai hash, bukan token mentah.
CREATE TABLE IF NOT EXISTS auth_sessions (
 id CHAR(36) PRIMARY KEY, user_id INT NOT NULL, token_hash VARCHAR(64) NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL, revoked_at DATETIME NULL,
 createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_auth_session_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 INDEX idx_auth_session_user(user_id)
) ENGINE=InnoDB;

-- ============================================================
-- 3. TOKEN, WISH, RECURRING, DAN PAYMENT
-- ============================================================

-- SOA-20261106-05: additive only; no reset or automatic demo seeding.

CREATE TABLE IF NOT EXISTS token_bundles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  token_quota INT UNSIGNED NOT NULL,
  price_idr DECIMAL(15,2) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME NULL DEFAULT NULL,
  CONSTRAINT chk_bundle_quota CHECK (token_quota BETWEEN 1 AND 2147483647),
  CONSTRAINT chk_bundle_price CHECK (price_idr > 0),
  CONSTRAINT chk_bundle_active CHECK (is_active IN (0,1)),
  INDEX idx_token_bundle_active (is_active, deletedAt)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS token_purchases (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id INT NOT NULL,
  token_bundle_id INT UNSIGNED NOT NULL,
  purchase_type ENUM('one_time','subscription') NOT NULL DEFAULT 'one_time',
  ai_subscription_id BIGINT UNSIGNED NULL,
  idempotency_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status ENUM('pending','paid','failed','cancelled','expired','needs_review') NOT NULL DEFAULT 'pending',
  bundle_name_snapshot VARCHAR(100) NOT NULL,
  price_idr_snapshot DECIMAL(15,2) NOT NULL,
  token_quota_snapshot INT UNSIGNED NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'IDR',
  payment_checked_at DATETIME NULL,
  provider_transaction_id VARCHAR(255) NULL,
  provider_transaction_status VARCHAR(32) NULL,
  provider_fraud_status VARCHAR(32) NULL,
  provider_response JSON NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_token_purchase_order (order_id),
  UNIQUE KEY uq_token_purchase_owner_key (user_id, idempotency_key),
  INDEX idx_token_purchase_owner_date (user_id, createdAt),
  INDEX idx_token_purchase_bundle (token_bundle_id),
  INDEX idx_token_purchase_provider_transaction (provider_transaction_id),
  INDEX idx_purchase_auto_check (status, payment_checked_at, id),
  CONSTRAINT fk_token_purchase_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_token_purchase_bundle FOREIGN KEY (token_bundle_id) REFERENCES token_bundles(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_purchase_quota CHECK (token_quota_snapshot BETWEEN 1 AND 2147483647),
  CONSTRAINT chk_purchase_price CHECK (price_idr_snapshot > 0),
  CONSTRAINT chk_purchase_currency CHECK (currency = 'IDR')
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_subscriptions (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 user_id INT NOT NULL,
 token_bundle_id INT UNSIGNED NOT NULL,
 idempotency_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 name VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 first_order_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status ENUM('awaiting_payment','provisioning','active','cancelled','past_due','needs_review') NOT NULL DEFAULT 'awaiting_payment',
 bundle_name_snapshot VARCHAR(100) NOT NULL,
 price_idr_snapshot DECIMAL(15,2) NOT NULL,
 token_quota_snapshot INT UNSIGNED NOT NULL,
 provider_subscription_id VARCHAR(80) NULL,
 period_ends_at DATETIME NULL,
 cancelled_at DATETIME NULL,
 createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_ai_subscription_name (name),
 UNIQUE KEY uq_ai_subscription_first_order (first_order_id),
 UNIQUE KEY uq_ai_subscription_provider_id (provider_subscription_id),
 UNIQUE KEY uq_ai_subscription_owner_key (user_id,idempotency_key),
 INDEX idx_ai_subscription_owner_status (user_id,status),
 CONSTRAINT fk_ai_subscription_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT fk_ai_subscription_bundle FOREIGN KEY (token_bundle_id) REFERENCES token_bundles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT chk_ai_subscription_price CHECK (price_idr_snapshot > 0),
 CONSTRAINT chk_ai_subscription_quota CHECK (token_quota_snapshot BETWEEN 1 AND 2147483647)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_subscription_grants (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 subscription_id BIGINT UNSIGNED NOT NULL,
 user_id INT NOT NULL,
 event_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 granted_tokens BIGINT UNSIGNED NOT NULL,
 remaining_tokens BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,
 expired_at DATETIME NULL,
 createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_ai_subscription_grant_event (event_key),
 INDEX idx_ai_subscription_grant_owner_expiry (user_id,expires_at,expired_at),
 INDEX idx_ai_subscription_grant_subscription (subscription_id,expires_at),
 CONSTRAINT fk_ai_subscription_grant_subscription FOREIGN KEY (subscription_id) REFERENCES ai_subscriptions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT fk_ai_subscription_grant_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT chk_ai_subscription_grant_tokens CHECK (granted_tokens > 0 AND remaining_tokens <= granted_tokens)
) ENGINE=InnoDB;

-- SOA-20261108-06: wish cash/cicilan dan jadwal pembayaran.
CREATE TABLE IF NOT EXISTS wishes (
  id_wish INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(180) NOT NULL,
  price DECIMAL(15,2) NOT NULL,
  payment_method ENUM('cash','installment') NOT NULL,
  down_payment DECIMAL(15,2) NOT NULL DEFAULT 0,
  tenor_months INT UNSIGNED NULL,
  installment_amount DECIMAL(15,2) NULL,
  interest_method ENUM('flat','effective','annuity','manual') NOT NULL DEFAULT 'flat',
  interest_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  interest_total DECIMAL(15,2) NOT NULL DEFAULT 0,
  status ENUM('planned','paid') NOT NULL DEFAULT 'planned',
  paid_transaction_id INT UNSIGNED NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME NULL,
  CONSTRAINT fk_wishes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_wishes_paid_transaction FOREIGN KEY (paid_transaction_id) REFERENCES transactions(id_transaction) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_wishes_price CHECK (price > 0),
  CONSTRAINT chk_wishes_down_payment CHECK (down_payment >= 0 AND down_payment <= price),
  CONSTRAINT chk_wishes_tenor CHECK ((payment_method='cash' AND tenor_months IS NULL AND down_payment=0) OR (payment_method='installment' AND tenor_months BETWEEN 1 AND 120)),
  INDEX idx_wishes_user_status (user_id, status, createdAt)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS installment_schedules (
  id_installment INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  wish_id INT UNSIGNED NOT NULL,
  period_number INT UNSIGNED NOT NULL,
  due_date DATE NOT NULL,
  amount_snapshot DECIMAL(15,2) NOT NULL,
  principal_snapshot DECIMAL(15,2) NULL,
  interest_snapshot DECIMAL(15,2) NULL,
  status ENUM('planned','paid') NOT NULL DEFAULT 'planned',
  transaction_id INT UNSIGNED NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_installment_wish FOREIGN KEY (wish_id) REFERENCES wishes(id_wish) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_installment_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(id_transaction) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_installment_amount CHECK (amount_snapshot > 0),
  UNIQUE KEY uq_installment_period (wish_id, period_number),
  INDEX idx_installment_due_status (wish_id, status, due_date)
) ENGINE=InnoDB;

-- SOA-20261111-08: recurring templates and immutable occurrence snapshots.
CREATE TABLE IF NOT EXISTS recurring_costs (
  id_recurring_cost INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(180) NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  type ENUM('income','expense') NOT NULL DEFAULT 'expense',
  execution_mode ENUM('automatic','confirmation') NOT NULL DEFAULT 'confirmation',
  interval_every INT UNSIGNED NOT NULL DEFAULT 1,
  `interval` ENUM('daily','weekly','monthly','yearly') NOT NULL,
  start_date DATE NOT NULL,
  next_due_date DATE NOT NULL,
  stopped_on DATE NULL,
  due_day TINYINT UNSIGNED NOT NULL,
  status ENUM('active','paused') NOT NULL DEFAULT 'active',
  end_date DATE NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME NULL,
  CONSTRAINT fk_recurring_cost_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_recurring_cost_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_recurring_cost_owner_status (user_id, status, next_due_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS recurring_occurrences (
  id_occurrence INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  recurring_cost_id INT UNSIGNED NOT NULL,
  scheduled_for DATE NOT NULL,
  due_date DATE NOT NULL,
  category_id_snapshot INT UNSIGNED NULL,
  CONSTRAINT fk_occurrence_category FOREIGN KEY (category_id_snapshot) REFERENCES categories(id),
  UNIQUE KEY uq_occurrence_transaction (transaction_id),
  amount_snapshot DECIMAL(15,2) NOT NULL,
  status ENUM('planned','paid','locked') NOT NULL DEFAULT 'planned',
  transaction_id INT UNSIGNED NULL,
  locked_at DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_recurring_occurrence_cost FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs(id_recurring_cost) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_recurring_occurrence_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(id_transaction) ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE KEY uq_recurring_occurrence_schedule (recurring_cost_id, scheduled_for),
  INDEX idx_recurring_occurrence_status_date (recurring_cost_id, status, due_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS token_wallets (
  user_id INT NOT NULL PRIMARY KEY,
  balance BIGINT UNSIGNED NOT NULL DEFAULT 0,
  available_tokens BIGINT UNSIGNED NOT NULL DEFAULT 0,
  reserved_tokens BIGINT UNSIGNED NOT NULL DEFAULT 0,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_token_wallet_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_token_wallet_balance CHECK (balance >= 0),
  CONSTRAINT chk_token_wallet_available CHECK (available_tokens >= 0),
  CONSTRAINT chk_token_wallet_reserved CHECK (reserved_tokens >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS token_ledgers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_purchase_id INT UNSIGNED NULL,
  event_key VARCHAR(120) NULL,
  entry_type ENUM('credit','debit','reserve','release','expire') NOT NULL DEFAULT 'credit',
  status ENUM('completed','reserved','failed','needs_reconciliation') NOT NULL DEFAULT 'completed',
  amount BIGINT UNSIGNED NOT NULL,
  available_after BIGINT UNSIGNED NOT NULL DEFAULT 0,
  reserved_after BIGINT UNSIGNED NOT NULL DEFAULT 0,
  balance_after BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(64) NOT NULL DEFAULT 'purchase',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_token_ledger_purchase (token_purchase_id),
  UNIQUE KEY uq_token_ledger_event (event_key),
  INDEX idx_token_ledger_user_date (user_id, createdAt),
  CONSTRAINT fk_token_ledger_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_token_ledger_purchase FOREIGN KEY (token_purchase_id) REFERENCES token_purchases(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_token_ledger_amount CHECK (amount > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ai_usages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  idempotency_key VARCHAR(80) NOT NULL,
  prompt_hash CHAR(64) NOT NULL,
  provider VARCHAR(40) NULL,
  model VARCHAR(120) NULL,
  status ENUM('reserved','completed','failed','needs_reconciliation') NOT NULL DEFAULT 'reserved',
  reserved_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  subscription_grant_id BIGINT UNSIGNED NULL,
  subscription_reserved_tokens BIGINT UNSIGNED NOT NULL DEFAULT 0,
  input_tokens INT UNSIGNED NULL,
  output_tokens INT UNSIGNED NULL,
  provider_total_tokens INT UNSIGNED NULL,
  thinking_tokens INT UNSIGNED NULL,
  cache_tokens INT UNSIGNED NULL,
  tool_tokens INT UNSIGNED NULL,
  actual_tokens INT UNSIGNED NULL,
  response_text LONGTEXT NULL,
  error_code VARCHAR(64) NULL,
  dispatch_started_at DATETIME NULL,
  reservation_expires_at DATETIME NOT NULL,
  completed_at DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ai_usage_owner_idempotency (user_id, idempotency_key),
  INDEX idx_ai_usage_owner_created (user_id, createdAt),
  INDEX idx_ai_usage_status_expiry (status, reservation_expires_at),
  CONSTRAINT fk_ai_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_ai_usage_tokens CHECK (reserved_tokens <= 2147483647)
) ENGINE=InnoDB;


-- Bank milestone 22 November 2026. Manual import only, no bank credentials stored.
CREATE TABLE IF NOT EXISTS bank_connections (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL,
 label VARCHAR(80) NOT NULL, account_last4 CHAR(4) NOT NULL,
 mode VARCHAR(24) NOT NULL DEFAULT 'manual_import', status VARCHAR(24) NOT NULL DEFAULT 'ready_import',
 createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_bank_connection_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS bank_import_batches (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id INT NOT NULL,connection_id INT UNSIGNED NOT NULL,category_id INT UNSIGNED NOT NULL,
 is_synthetic BOOLEAN NOT NULL DEFAULT 0,status VARCHAR(20) NOT NULL DEFAULT 'preview',preview JSON NOT NULL,
 createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_bank_batch_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 CONSTRAINT fk_bank_batch_connection FOREIGN KEY(connection_id) REFERENCES bank_connections(id) ON DELETE RESTRICT,
 CONSTRAINT fk_bank_batch_category FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS bank_import_items (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,batch_id INT UNSIGNED NOT NULL,connection_id INT UNSIGNED NOT NULL,
 external_ref VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,transaction_id INT UNSIGNED NOT NULL,
 createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_bank_external_ref(connection_id,external_ref),
 CONSTRAINT fk_bank_item_batch FOREIGN KEY(batch_id) REFERENCES bank_import_batches(id) ON DELETE RESTRICT,
 CONSTRAINT fk_bank_item_connection FOREIGN KEY(connection_id) REFERENCES bank_connections(id) ON DELETE RESTRICT,
 CONSTRAINT fk_bank_item_transaction FOREIGN KEY(transaction_id) REFERENCES transactions(id_transaction) ON DELETE RESTRICT
) ENGINE=InnoDB;


-- SOA-20261130: idempotency ledger untuk pembayaran Wish yang benar-benar dikonfirmasi.
CREATE TABLE IF NOT EXISTS wish_payments (
  id_wish_payment INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  wish_id INT UNSIGNED NOT NULL,
  user_id INT NOT NULL,
  payment_type ENUM('cash','down_payment','installment') NOT NULL,
  installment_id INT UNSIGNED NULL,
  transaction_id INT UNSIGNED NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  idempotency_key VARCHAR(100) NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wish_payment_idempotency (user_id, idempotency_key),
  UNIQUE KEY uq_wish_payment_installment (installment_id),
  KEY idx_wish_payment_wish_type (wish_id, payment_type),
  CONSTRAINT fk_wish_payment_wish FOREIGN KEY (wish_id) REFERENCES wishes(id_wish) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_wish_payment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_wish_payment_installment FOREIGN KEY (installment_id) REFERENCES installment_schedules(id_installment) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_wish_payment_transaction FOREIGN KEY (transaction_id) REFERENCES transactions(id_transaction) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_wish_payment_amount CHECK (amount > 0)
) ENGINE=InnoDB;


-- Backfill riwayat pembayaran lama tanpa menciptakan transaksi baru.
-- DP historis tidak di-backfill karena versi sebelumnya belum membuat expense DP.
INSERT IGNORE INTO wish_payments
  (wish_id, user_id, payment_type, installment_id, transaction_id, amount, idempotency_key, createdAt, updatedAt)
SELECT w.id_wish, w.user_id, 'cash', NULL, tr.id_transaction, tr.nominal,
       CONCAT('legacy:cash:', w.id_wish), COALESCE(tr.createdAt, w.updatedAt), NOW()
FROM wishes w
JOIN transactions tr ON tr.id_transaction = w.paid_transaction_id
WHERE w.payment_method = 'cash' AND w.status = 'paid' AND w.paid_transaction_id IS NOT NULL;

INSERT IGNORE INTO wish_payments
  (wish_id, user_id, payment_type, installment_id, transaction_id, amount, idempotency_key, createdAt, updatedAt)
SELECT w.id_wish, w.user_id, 'installment', s.id_installment, tr.id_transaction, tr.nominal,
       CONCAT('legacy:installment:', s.id_installment), COALESCE(tr.createdAt, s.updatedAt), NOW()
FROM wishes w
JOIN installment_schedules s ON s.wish_id = w.id_wish AND s.status = 'paid' AND s.transaction_id IS NOT NULL
JOIN transactions tr ON tr.id_transaction = s.transaction_id;

-- Katalog bersama: tambah kategori bawaan tanpa mengganti ID atau transaksi lama.
INSERT INTO categories (name, icon) SELECT 'Gaji', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Gaji' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Bonus', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Bonus' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Usaha', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Usaha' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Freelance', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Freelance' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Hadiah', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Hadiah' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Investasi', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Investasi' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Lain-lain pemasukan', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Lain-lain pemasukan' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Belanja', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Belanja' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Tagihan listrik', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Tagihan listrik' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Air', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Air' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Internet', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Internet' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Telepon', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Telepon' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Langganan', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Langganan' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Pendidikan', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Pendidikan' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Kesehatan', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Kesehatan' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Rumah', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Rumah' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Keluarga', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Keluarga' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Donasi', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Donasi' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Pajak', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Pajak' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Liburan', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Liburan' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Wishlist/Cicilan', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Wishlist/Cicilan' AND user_id IS NULL);
INSERT INTO categories (name, icon) SELECT 'Lain-lain pengeluaran', 'grid' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = 'Lain-lain pengeluaran' AND user_id IS NULL);

-- Input manual per pemilik, tanpa koneksi ke bank dan tanpa mutasi token.
CREATE TABLE IF NOT EXISTS manual_accounts (
  user_id INT NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  opening_balance DECIMAL(15,2) NOT NULL CHECK (opening_balance >= 0),
  CONSTRAINT fk_manual_account_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS savings_goals (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  amount_target DECIMAL(15,2) NOT NULL CHECK (amount_target > 0),
  amount_saved DECIMAL(15,2) NOT NULL CHECK (amount_saved >= 0),
  target_month CHAR(7) NOT NULL,
  INDEX idx_savings_owner (user_id, id),
  CONSTRAINT fk_savings_goal_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Wish savings are allocations only, never Transaction expenses.
CREATE TABLE IF NOT EXISTS wish_savings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  wish_id INT UNSIGNED NOT NULL,
  user_id INT NOT NULL,
  direction ENUM('deposit','withdrawal') NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  note VARCHAR(255) NULL,
  idempotency_key VARCHAR(100) NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wish_saving_owner_key (user_id,idempotency_key),
  KEY idx_wish_saving_history (wish_id,id),
  CONSTRAINT fk_wish_saving_wish FOREIGN KEY (wish_id) REFERENCES wishes(id_wish) ON DELETE RESTRICT,
  CONSTRAINT fk_wish_saving_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT chk_wish_saving_amount CHECK (amount > 0)
) ENGINE=InnoDB;
