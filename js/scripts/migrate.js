require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const main = async () => {
  const database = process.env.DB_NAME || 'asisten_keuangan';
  // Pemilihan DB dilakukan dari .env; blok untuk impor manual dilewati.
  const sql = fs
    .readFileSync(path.join(__dirname, '..', '..', 'sql', 'Gabungan.sql'), 'utf8')
    .replace(/-- BEGIN DATABASE SELECTION[\s\S]*?-- END DATABASE SELECTION/, '');
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });

  try {
    const quoted = mysql.escapeId(database);

    await connection.query(
      `CREATE DATABASE IF NOT EXISTS ${quoted} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );

    await connection.query(`USE ${quoted}`);

    // Upgrade old category tables before the shared-category seed uses user_id.
    const [oldCategoryTables] = await connection.query("SHOW TABLES LIKE 'categories'");
    if (oldCategoryTables.length) {
      const [ownerColumn] = await connection.query("SHOW COLUMNS FROM categories LIKE 'user_id'");
      if (!ownerColumn.length) await connection.query('ALTER TABLE categories ADD COLUMN user_id INT NULL DEFAULT NULL');
    }
    await connection.query(sql);
    const [categoryIndex] = await connection.query("SHOW INDEX FROM categories WHERE Key_name = 'uq_category_owner_name'");
    if (!categoryIndex.length) await connection.query('ALTER TABLE categories ADD UNIQUE KEY uq_category_owner_name (user_id, name)');
    const [categoryForeignKey] = await connection.query("SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'categories' AND CONSTRAINT_NAME = 'fk_category_owner'");
    if (!categoryForeignKey.length) await connection.query('ALTER TABLE categories ADD CONSTRAINT fk_category_owner FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE');


    // CREATE TABLE IF NOT EXISTS tidak menambah kolom pada DB lama.
    // Role sudah ada di model User branch-baru; tambahkan hanya jika belum ada.
    const [columns] = await connection.query("SHOW COLUMNS FROM users LIKE 'role'");
    if (columns.length === 0) {
      await connection.query(
        "ALTER TABLE users ADD COLUMN role VARCHAR(50) NOT NULL DEFAULT 'user'",
      );
    }

    const [typeColumns] = await connection.query("SHOW COLUMNS FROM transactions LIKE 'type'");
    if (typeColumns.length === 0) {
      await connection.query(
        "ALTER TABLE transactions ADD COLUMN type ENUM('income','expense') NOT NULL DEFAULT 'expense' AFTER id_user",
      );
    } else if (
      !String(typeColumns[0].Type).toLowerCase().includes("'income'") ||
      !String(typeColumns[0].Type).toLowerCase().includes("'expense'")
    ) {
      throw new Error(
        'Kolom transactions.type sudah ada dengan definisi berbeda; audit sebelum upgrade.',
      );
    }
    const [indexes] = await connection.query(
      "SHOW INDEX FROM transactions WHERE Key_name = 'idx_transactions_owner_type_date'",
    );
    if (indexes.length === 0)
      await connection.query(
        'ALTER TABLE transactions ADD INDEX idx_transactions_owner_type_date (id_user,type,createdAt)',
      );

    const [purchaseStatus] = await connection.query("SHOW COLUMNS FROM token_purchases LIKE 'status'");
    if (purchaseStatus.length > 0 && !String(purchaseStatus[0].Type).toLowerCase().includes("'needs_review'")) {
      await connection.query(
        "ALTER TABLE token_purchases MODIFY status ENUM('pending','paid','failed','cancelled','expired','needs_review') NOT NULL DEFAULT 'pending'",
      );
    }

    const paymentColumns = [
      ['provider_transaction_id', 'VARCHAR(255) NULL'],
      ['provider_transaction_status', 'VARCHAR(32) NULL'],
      ['provider_fraud_status', 'VARCHAR(32) NULL'],
      ['provider_response', 'JSON NULL'],
    ];
    for (const [name, definition] of paymentColumns) {
      const [columns] = await connection.query(`SHOW COLUMNS FROM token_purchases LIKE '${name}'`);
      if (columns.length === 0) {
        await connection.query(`ALTER TABLE token_purchases ADD COLUMN ${name} ${definition}`);
      }
    }
    const [paymentIndexes] = await connection.query(
      "SHOW INDEX FROM token_purchases WHERE Key_name = 'idx_token_purchase_provider_transaction'",
    );
    if (paymentIndexes.length === 0) {
      await connection.query(
        'ALTER TABLE token_purchases ADD INDEX idx_token_purchase_provider_transaction (provider_transaction_id)',
      );
    }


    // SOA wallet + AI metering: additive migration, preserves existing purchased balances.
    const addColumn = async (table, name, definition) => {
      const [found] = await connection.query(`SHOW COLUMNS FROM ${mysql.escapeId(table)} LIKE ?`, [name]);
      if (!found.length) await connection.query(`ALTER TABLE ${mysql.escapeId(table)} ADD COLUMN ${mysql.escapeId(name)} ${definition}`);
    };
    await addColumn('token_purchases', 'purchase_type', "ENUM('one_time','subscription') NOT NULL DEFAULT 'one_time'");
    await addColumn('token_purchases', 'ai_subscription_id', 'BIGINT UNSIGNED NULL');
    const [ledgerType] = await connection.query("SHOW COLUMNS FROM token_ledgers LIKE 'entry_type'");
    if (ledgerType.length && !String(ledgerType[0].Type).includes("'expire'")) {
      await connection.query("ALTER TABLE token_ledgers MODIFY entry_type ENUM('credit','debit','reserve','release','expire') NOT NULL DEFAULT 'credit'");
    }
    await addColumn('wishes', 'interest_method', "ENUM('flat','effective','annuity','manual') NOT NULL DEFAULT 'flat'");
    await addColumn('installment_schedules', 'principal_snapshot', 'DECIMAL(15,2) NULL');
    await addColumn('installment_schedules', 'interest_snapshot', 'DECIMAL(15,2) NULL');
    await addColumn('wishes', 'deletedAt', 'DATETIME NULL');
    await addColumn('users', 'banned_at', 'DATETIME NULL');
    await addColumn('users', 'banned_by', 'INT NULL');
    await addColumn('users', 'theme', "ENUM('system','light','dark') NOT NULL DEFAULT 'system'");
    await addColumn('recurring_costs', 'stopped_on', 'DATE NULL');
    // Existing schedules keep their old confirmation policy until explicitly edited.
    await addColumn('recurring_costs', 'type', "ENUM('income','expense') NOT NULL DEFAULT 'expense'");
    await addColumn('recurring_costs', 'execution_mode', "ENUM('automatic','confirmation') NOT NULL DEFAULT 'confirmation'");
    await addColumn('recurring_costs', 'interval_every', 'INT UNSIGNED NOT NULL DEFAULT 1');
    const [recurringInterval] = await connection.query("SHOW COLUMNS FROM recurring_costs LIKE 'interval'");
    if (!String(recurringInterval[0].Type).includes("'daily'"))
      await connection.query("ALTER TABLE recurring_costs MODIFY `interval` ENUM('daily','weekly','monthly','yearly') NOT NULL");
    await addColumn('recurring_occurrences', 'name_snapshot', 'VARCHAR(180) NULL');
    await addColumn('recurring_occurrences', 'type_snapshot', "ENUM('income','expense') NOT NULL DEFAULT 'expense'");
    await addColumn('recurring_occurrences', 'recorded_automatically', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumn('transactions', 'is_automatic', 'TINYINT(1) NOT NULL DEFAULT 0');
    await addColumn('transactions', 'recorded_at', 'DATETIME NULL');
    for (const [table, owner] of [['recurring_costs','user_id'],['transactions','id_user'],['wishes','user_id']]) {
      await addColumn(table, 'demo_key', 'VARCHAR(90) NULL');
      const index = 'uq_' + table + '_demo_key';
      const [found] = await connection.query('SHOW INDEX FROM ' + mysql.escapeId(table) + ' WHERE Key_name = ?', [index]);
      if (!found.length) await connection.query('ALTER TABLE ' + mysql.escapeId(table) + ' ADD UNIQUE KEY ' + mysql.escapeId(index) + ' (' + owner + ',demo_key)');
    }
    await connection.query(`UPDATE recurring_occurrences o JOIN recurring_costs c ON c.id_recurring_cost=o.recurring_cost_id
      SET o.name_snapshot=c.name WHERE o.name_snapshot IS NULL`);

    await connection.query(`UPDATE recurring_costs SET stopped_on=DATE(DATE_ADD(COALESCE(deletedAt,updatedAt), INTERVAL 7 HOUR))
      WHERE stopped_on IS NULL AND (status='paused' OR deletedAt IS NOT NULL)`);
    await addColumn('transactions', 'recurring_occurrence_id', 'INT UNSIGNED NULL');
    await addColumn('recurring_occurrences', 'category_id_snapshot', 'INT UNSIGNED NULL');
    const [categoryFK] = await connection.query("SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='recurring_occurrences' AND COLUMN_NAME='category_id_snapshot' AND REFERENCED_TABLE_NAME='categories'");
    if (!categoryFK.length) await connection.query('ALTER TABLE recurring_occurrences ADD CONSTRAINT fk_occurrence_category FOREIGN KEY (category_id_snapshot) REFERENCES categories(id)');
    for (const [table, index, columns] of [
      ['recurring_occurrences', 'uq_recurring_occurrence_schedule', 'recurring_cost_id, scheduled_for'],
      ['recurring_occurrences', 'uq_occurrence_transaction', 'transaction_id'],
      ['transactions', 'uq_transaction_recurring', 'recurring_occurrence_id'],
    ]) {
      const [existing] = await connection.query('SHOW INDEX FROM ' + mysql.escapeId(table) + ' WHERE Key_name = ?', [index]);
      if (!existing.length) await connection.query('ALTER TABLE ' + mysql.escapeId(table) + ' ADD UNIQUE KEY ' + mysql.escapeId(index) + ' (' + columns + ')');
    }
    await connection.query(`UPDATE recurring_occurrences o JOIN recurring_costs c ON c.id_recurring_cost=o.recurring_cost_id
      LEFT JOIN transactions t ON t.id_transaction=o.transaction_id
      SET o.category_id_snapshot=COALESCE(t.id_category,c.category_id) WHERE o.category_id_snapshot IS NULL`);
    await connection.query(`UPDATE transactions t JOIN recurring_occurrences o ON o.transaction_id=t.id_transaction
      SET t.recurring_occurrence_id=o.id_occurrence WHERE t.recurring_occurrence_id IS NULL`);
    await addColumn('token_wallets', 'available_tokens', 'BIGINT UNSIGNED NOT NULL DEFAULT 0');
    await addColumn('token_wallets', 'reserved_tokens', 'BIGINT UNSIGNED NOT NULL DEFAULT 0');
    await connection.query('UPDATE token_wallets SET available_tokens = balance WHERE available_tokens = 0 AND balance > 0');
    await addColumn('token_ledgers', 'event_key', 'VARCHAR(120) NULL');
    await addColumn('token_ledgers', 'entry_type', "ENUM('credit','debit','reserve','release') NOT NULL DEFAULT 'credit'");
    const [updatedLedgerType] = await connection.query("SHOW COLUMNS FROM token_ledgers LIKE 'entry_type'");
    if (updatedLedgerType.length && !String(updatedLedgerType[0].Type).includes("'expire'")) {
      await connection.query("ALTER TABLE token_ledgers MODIFY entry_type ENUM('credit','debit','reserve','release','expire') NOT NULL DEFAULT 'credit'");
    }
    await addColumn('token_ledgers', 'status', "ENUM('completed','reserved','failed','needs_reconciliation') NOT NULL DEFAULT 'completed'");
    await addColumn('token_ledgers', 'available_after', 'BIGINT UNSIGNED NOT NULL DEFAULT 0');
    await addColumn('token_ledgers', 'reserved_after', 'BIGINT UNSIGNED NOT NULL DEFAULT 0');
    await addColumn('token_ledgers', 'updatedAt', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP');
    const [purchaseColumn] = await connection.query("SHOW COLUMNS FROM token_ledgers LIKE 'token_purchase_id'");
    if (purchaseColumn.length && String(purchaseColumn[0].Null).toUpperCase() === 'NO') {
      await connection.query('ALTER TABLE token_ledgers MODIFY token_purchase_id INT UNSIGNED NULL');
    }
    await connection.query("UPDATE token_ledgers SET available_after = balance_after WHERE available_after = 0 AND reserved_after = 0 AND entry_type = 'credit'");
    const [eventIndex] = await connection.query("SHOW INDEX FROM token_ledgers WHERE Key_name = 'uq_token_ledger_event'");
    if (!eventIndex.length) await connection.query('ALTER TABLE token_ledgers ADD UNIQUE KEY uq_token_ledger_event (event_key)');
    await connection.query(`CREATE TABLE IF NOT EXISTS ai_usages (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL, idempotency_key VARCHAR(80) NOT NULL, prompt_hash CHAR(64) NOT NULL,
      provider VARCHAR(40) NULL, model VARCHAR(120) NULL,
      status ENUM('reserved','completed','failed','needs_reconciliation') NOT NULL DEFAULT 'reserved',
      reserved_tokens INT UNSIGNED NOT NULL DEFAULT 0, input_tokens INT UNSIGNED NULL, output_tokens INT UNSIGNED NULL,
      provider_total_tokens INT UNSIGNED NULL, thinking_tokens INT UNSIGNED NULL,
      cache_tokens INT UNSIGNED NULL, tool_tokens INT UNSIGNED NULL,
      actual_tokens INT UNSIGNED NULL, response_text LONGTEXT NULL, error_code VARCHAR(64) NULL,
      dispatch_started_at DATETIME NULL, reservation_expires_at DATETIME NOT NULL, completed_at DATETIME NULL,
      createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_ai_usage_owner_idempotency (user_id, idempotency_key),
      INDEX idx_ai_usage_owner_created (user_id, createdAt),
      INDEX idx_ai_usage_status_expiry (status, reservation_expires_at),
      CONSTRAINT fk_ai_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB`);
    for (const field of ['provider_total_tokens', 'thinking_tokens', 'cache_tokens', 'tool_tokens']) {
      await addColumn('ai_usages', field, 'INT UNSIGNED NULL');
    }
    await addColumn('ai_usages', 'dispatch_started_at', 'DATETIME NULL');
    await addColumn('ai_usages', 'subscription_grant_id', 'BIGINT UNSIGNED NULL');
    await addColumn('ai_usages', 'subscription_reserved_tokens', 'BIGINT UNSIGNED NOT NULL DEFAULT 0');
    for (const [field, definition] of [
      ['resolved_by', 'INT NULL'], ['resolution_action', 'VARCHAR(16) NULL'],
      ['resolution_reason', 'VARCHAR(255) NULL'], ['resolution_reference', 'VARCHAR(160) NULL'],
      ['resolved_at', 'DATETIME NULL'],
    ]) await addColumn('ai_usages', field, definition);
    const [apiKeyIndex] = await connection.query("SHOW INDEX FROM api_clients WHERE Key_name = 'uq_api_client_key_hash'");
    if (!apiKeyIndex.length) await connection.query('ALTER TABLE api_clients ADD UNIQUE KEY uq_api_client_key_hash (key_hash)');
    await addColumn('api_tiers', 'daily_limit', 'INT UNSIGNED NULL');
    for (const [name, minute, daily] of [['AI Basic', 10, 100], ['AI Premium', 100, 10000]]) {
      await connection.query(
        'INSERT INTO api_tiers (name, rate_limit, daily_limit, window_seconds, is_active) VALUES (?, ?, ?, 60, 1) ' +
        'ON DUPLICATE KEY UPDATE daily_limit = COALESCE(daily_limit, ?)',
        [name, minute, daily, daily],
      );
    }

    // Wish installment interest is nominal flat annual interest; additive for existing DBs.
    for (const [name, definition] of [
      ['interest_rate', 'DECIMAL(5,2) NOT NULL DEFAULT 0'],
      ['interest_total', 'DECIMAL(15,2) NOT NULL DEFAULT 0'],
    ]) {
      const [found] = await connection.query("SHOW COLUMNS FROM wishes LIKE ?", [name]);
      if (!found.length) await connection.query(`ALTER TABLE wishes ADD COLUMN ${mysql.escapeId(name)} ${definition}`);
    }

    // Existing users receive an empty wallet; purchased balances are never reset.
    await connection.query(`INSERT IGNORE INTO token_wallets (user_id, balance, available_tokens, reserved_tokens)
      SELECT id, 0, 0, 0 FROM users WHERE deletedAt IS NULL`);

    await addColumn('token_purchases', 'payment_checked_at', 'DATETIME NULL');
    const [syncIndex] = await connection.query("SHOW INDEX FROM token_purchases WHERE Key_name = 'idx_purchase_auto_check'");
    if (!syncIndex.length) await connection.query('ALTER TABLE token_purchases ADD INDEX idx_purchase_auto_check (status, payment_checked_at, id)');

    console.log('[migrate] Gabungan.sql selesai. Data lama tidak dikosongkan.');
  } finally {
    await connection.end();
  }
};

if (require.main === module) {
  main().catch((error) => {
    console.error('[migrate] Gagal:', error.message);

    process.exitCode = 1;
  });
}

module.exports = main;
