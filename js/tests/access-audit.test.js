const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('semua route bisnis API dipasang setelah middleware JWT', () => {
  const source = read('index.js');
  const authAt = source.indexOf("app.use('/api/v1', require('./src/middlewares/auth').verifyJWT");
  assert.ok(authAt > source.indexOf("app.use('/api/v1/auth'"));
  for (const route of ["routes.transactionRouter", "routes.userRouter", "routes.budgetRouter", "src/routes/wish", "routes.recurringCostRouter"]) {
    assert.ok(source.indexOf(route, authAt) > authAt, `route ${route} harus berada sesudah JWT`);
  }
});

test('API key AI harus cocok dengan owner JWT dan status aktif', () => {
  const source = read('src/middlewares/aiApiKey.js');
  assert.match(source, /key_hash:\s*keyHash,\s*user_id:\s*req\.user\.id,\s*is_active:\s*true,\s*revoked_at:\s*null/);
});

test('refresh dan access menolak akun soft-deleted melalui scope paranoid', () => {
  const auth = read('src/middlewares/auth.js');
  const refresh = read('src/controllers/auth.js');
  assert.match(auth, /User\.findByPk\(Number\(decoded\.sub\)\)/);
  assert.match(refresh, /User\.findByPk\(session\.user_id, \{ transaction \}\)/);
  assert.doesNotMatch(auth, /paranoid:\s*false/);
  assert.doesNotMatch(refresh, /paranoid:\s*false/);
});

test('route nested user memakai assertUserPath untuk transaksi dan budget', () => {
  assert.match(read('src/controllers/transactionControllers.js'), /if \(parentType === 'user'\) assertUserPath\(req, id\)/);
  assert.match(read('src/controllers/budget.js'), /const getBudgetsByUser[\s\S]*?assertUserPath\(req, id\)/);
});

test('payment receipt memiliki unique idempotency dan schedule constraints', () => {
  const sql = read('../sql/Gabungan.sql');
  assert.match(sql, /UNIQUE KEY uq_wish_payment_idempotency \(user_id, idempotency_key\)/);
  assert.match(sql, /UNIQUE KEY uq_wish_payment_installment \(installment_id\)/);
  const controller = read('src/controllers/wish.js');
  assert.match(controller, /lock: transaction\.LOCK\.UPDATE/);
  assert.match(controller, /status === 'paid'/);
});

test('apiClient mengoordinasikan refresh dan tidak refresh pada 403', () => {
  const source = read('src/services/apiClient.js');
  assert.match(source, /let refreshPromise = null/);
  assert.match(source, /error\.response\?\.status !== 401/);
  assert.match(source, /originalRequest\._retry/);
  assert.match(source, /clearPrivateClientState/);
});

test('migration backfills legacy receipts without inserting new transactions', () => {
  const sql = read('../sql/Gabungan.sql');
  assert.match(sql, /legacy:cash:/);
  assert.match(sql, /legacy:installment:/);
  assert.match(sql, /INSERT IGNORE INTO wish_payments/);
  assert.doesNotMatch(sql, /INSERT INTO transactions[\s\S]*legacy:cash:/);
});
