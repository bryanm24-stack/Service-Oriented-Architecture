const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');

test('Repairs: three ordinary users, shared catalog, preserved data, tips and installment completion', {
  skip: process.env.RUN_MYSQL_TESTS !== '1', timeout: 120000,
}, async t => {
  const mysql = require('mysql2/promise');
  const axios = require('axios');
  const adapter = axios.defaults.adapter;
  const database = `soa_repairs_${randomBytes(5).toString('hex')}`;
  Object.assign(process.env, {
    DB_NAME: database, DB_HOST: process.env.TEST_DB_HOST || '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT || '3306',
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), MIDTRANS_ENVIRONMENT: 'sandbox', MIDTRANS_SERVER_KEY: 'SB-Mid-server-regression-only',
  });
  const admin = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: 'root', password: '' });
  const db = require('../src/models');
  const migrate = require('../scripts/migrate');
  let server;
  const provider = new Map();
  axios.defaults.adapter = async config => {
    if (config.method === 'get') {
      const orderId = decodeURIComponent(new URL(config.url).pathname.split('/')[2]);
      return { status: 200, config, data: provider.get(orderId) || { status_code: '404' } };
    }
    const body = JSON.parse(config.data);
    const orderId = body.transaction_details.order_id;
    return { status: 201, config, data: { token: `snap-${orderId}`, redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${orderId}` } };
  };
  try {
    await migrate();
    server = require('../index').listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const call = async (method, path, body, token, expected, key) => {
      const response = await fetch(base + path, {
        method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(key ? { 'Idempotency-Key': key } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      const result = text ? JSON.parse(text) : null;
      assert.equal(response.status, expected, `${method} ${path}: ${text}`);
      return result;
    };
    const users = [];
    for (const name of ['catalog-owner', 'second-buyer', 'third-buyer']) {
      const body = { name, email: `${name}@example.com`, password: 'Regression123!', konfirmasi_password: 'Regression123!' };
      const created = await call('POST', '/auth/register', body, null, 201);
      const logged = await call('POST', '/auth/login', { email: body.email, password: body.password }, null, 200);
      users.push({ id: created.user.id, token: logged.accessToken });
    }
    const seed = require('../scripts/seed-token-bundles');
    await seed.main();
    await seed.main();
    let bundle;
    await t.test('all three users see the same active database catalog without an existing wallet or AI key', async () => {
      const catalogs = [];
      for (const user of users) {
        assert.equal(await db.TokenWallet.findByPk(user.id), null);
        catalogs.push((await call('GET', '/token-bundles', undefined, user.token, 200)).data);
      }
      assert.equal(catalogs[0].length, 3);
      assert.deepEqual(catalogs[0], catalogs[1]);
      assert.deepEqual(catalogs[1], catalogs[2]);
      bundle = catalogs[0][0];
      await call('POST', '/admin/token-bundles', {}, users[1].token, 403);
      assert.equal(await db.TokenWallet.count({ where: { user_id: users.map(user => user.id) } }), 0);
    });
    await t.test('25 shared categories are seeded idempotently; old IDs, names and wallet balance survive migration', async () => {
      const rows = await db.Category.findAll();
      assert.equal(rows.length, 25);
      const old = rows.find(row => row.name === 'Makanan');
      await old.update({ icon: 'preserve-me' });
      await call('GET', '/token-wallet', undefined, users[0].token, 200);
      await db.TokenWallet.update({ balance: 17, available_tokens: 17 }, { where: { user_id: users[0].id } });
      await migrate();
      assert.equal(await db.Category.count(), 25);
      assert.equal((await db.Category.findByPk(old.id)).icon, 'preserve-me');
      assert.equal(String((await db.TokenWallet.findByPk(users[0].id)).available_tokens), '17');
      assert.equal(String((await db.TokenWallet.findByPk(users[1].id)).available_tokens), '0');
      for (const user of users) assert.equal((await call('GET', '/categories', undefined, user.token, 200)).data.length, 25);
    });
    await t.test('second and third users can create their own orders and open Snap; settlement credits only its owner once', async () => {
      const orders = [];
      for (const user of users.slice(1)) {
        const order = (await call('POST', '/token-purchases', { token_bundle_id: bundle.id }, user.token, 201, randomUUID())).data;
        assert.equal(order.user_id, user.id);
        const checkout = await call('POST', `/token-purchases/${order.order_id}/checkout`, {}, user.token, 200);
        assert.ok(checkout.data.checkout.redirect_url.startsWith('https://app.sandbox.midtrans.com/'));
        orders.push(order);
      }
      await call('GET', `/token-purchases/${orders[0].order_id}`, undefined, users[2].token, 404);
      const order = orders[0];
      provider.set(order.order_id, { order_id: order.order_id, transaction_id: randomUUID(), status_code: '200', transaction_status: 'settlement', gross_amount: order.price_idr_snapshot, currency: 'IDR', fraud_status: 'accept' });
      for (let i = 0; i < 2; i += 1) await call('POST', `/token-purchases/${order.order_id}/sync`, {}, users[1].token, 200);
      assert.equal(String((await db.TokenWallet.findByPk(users[1].id)).available_tokens), String(bundle.token_quota));
      assert.equal(String((await db.TokenWallet.findByPk(users[2].id)).available_tokens), '0');
      assert.equal(await db.TokenLedger.count({ where: { token_purchase_id: order.id } }), 1);
    });
    await t.test('tips accept both checkbox states and reject invalid boolean text', async () => {
      for (const flags of ['income_confirmed=1&commitments_confirmed=0', 'income_confirmed=0&commitments_confirmed=1', 'income_confirmed=true&commitments_confirmed=false', '']) {
        const tips = await call('GET', `/recommendations/free?period=2026-12&${flags}`, undefined, users[2].token, 200);
        assert.equal(tips.data.uses_ai_tokens, false);
      }
      await call('GET', '/recommendations/free?income_confirmed=maybe', undefined, users[2].token, 400);
    });
    await t.test('bank endpoints are retired while manual expense/income remain available', async () => {
      for (const user of users) await call('GET', '/bank/status', undefined, user.token, 410);
      const category = await db.Category.findOne({ where: { name: 'Gaji' } });
      await call('POST', '/transactions', { id_category: category.id, type: 'income', nominal: '5000.00', catatan: 'Gaji manual' }, users[2].token, 201);
      assert.equal(await db.BankConnection.count(), 0);
    });
    await t.test('installments record expenses once, reject another owner and require DP before full settlement', async () => {
      const user = users[1];
      let wish = (await call('POST', '/wishes', { name: 'Laptop cicilan', price: 1000, payment_method: 'installment', down_payment: 200, tenor_months: 2 }, user.token, 201)).data;
      const before = await db.Transaction.count({ where: { id_user: user.id } });
      const first = wish.installment_schedules[0];
      const path = `/wishes/${wish.id_wish}/installments/${first.id_installment}/pay`;
      await call('POST', path, {}, users[2].token, 404, randomUUID());
      const key = randomUUID();
      await call('POST', path, {}, user.token, 200, key);
      await call('POST', path, {}, user.token, 200, key);
      await call('POST', path, {}, user.token, 409, randomUUID());
      wish = (await call('GET', `/wishes/${wish.id_wish}`, undefined, user.token, 200)).data;
      assert.equal(wish.installment_schedules[0].status, 'paid');
      assert.equal(wish.status, 'planned');
      const last = wish.installment_schedules[1];
      await call('POST', `/wishes/${wish.id_wish}/installments/${last.id_installment}/pay`, {}, user.token, 200, randomUUID());
      assert.equal((await db.Wish.findByPk(wish.id_wish)).status, 'planned');
      const dpKey = randomUUID();
      await call('POST', `/wishes/${wish.id_wish}/down-payment/pay`, {}, user.token, 200, dpKey);
      await call('POST', `/wishes/${wish.id_wish}/down-payment/pay`, {}, user.token, 200, dpKey);
      wish = (await call('GET', `/wishes/${wish.id_wish}`, undefined, user.token, 200)).data;
      assert.equal(wish.status, 'paid');
      assert.equal(wish.payments.length, 3);
      assert.equal(wish.payments.reduce((sum, row) => sum + Number(row.amount), 0), 1000);
      assert.equal(await db.Transaction.count({ where: { id_user: user.id, type: 'expense' } }), before + 3);
    });
  } finally {
    axios.defaults.adapter = adapter;
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await db.sequelize.close();
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.end();
  }
});
