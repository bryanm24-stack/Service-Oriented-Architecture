const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');

test('SOA-18: dashboard, payment and AI metering with simulated upstreams', {
  skip: process.env.RUN_MYSQL_TESTS !== '1', timeout: 90000,
}, async t => {
  const mysql = require('mysql2/promise');
  const axios = require('axios');
  const original = axios.defaults.adapter;
  const database = 'soa_ai_' + randomBytes(5).toString('hex');
  Object.assign(process.env, {
    DB_NAME: database, DB_HOST: process.env.TEST_DB_HOST || '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT || '3306', DB_USER: process.env.TEST_DB_USER || 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD || '', JWT_ACCESS_SECRET: randomBytes(48).toString('hex'),
    MIDTRANS_ENVIRONMENT: 'sandbox', MIDTRANS_SERVER_KEY: 'SB-Mid-server-fixture-only',
    SQL_LOG: 'true', AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'fixture', GEMINI_BASE_URL: 'http://127.0.0.1:1',
  });
  const admin = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  });
  const db = require('../src/models');
  let server, order, token, key, owner, mode;
  let dispatched = 0;
  const period = require('../src/services/recurringCalendar').todayJakarta().slice(0, 7);
  axios.defaults.adapter = async config => {
    if (config.method === 'get') {
      return { status: 200, config, data: {
        order_id: order.order_id, transaction_id: 'fixture-id', currency: 'IDR',
        status_code: '200', transaction_status: 'settlement', gross_amount: order.price_idr_snapshot,
      } };
    }
    dispatched++;
    if (mode === 'timeout' || mode === 'network') {
      throw Object.assign(new Error('fixture'), { code: mode === 'timeout' ? 'ETIMEDOUT' : 'ECONNRESET' });
    }
    if (mode === 'quota' || mode === 'bad-key') {
      throw Object.assign(new Error('fixture'), { response: { status: mode === 'quota' ? 429 : 401 } });
    }
    const prompt = JSON.parse(config.data).contents[0].parts[0].text;
    const long = prompt.length > 3000;
    const usageMetadata = { promptTokenCount: long ? 1600 : 210 };
    if (mode !== 'missing') usageMetadata.candidatesTokenCount = long ? 12 : 380;
    return { status: 200, config, data: {
      candidates: [{ content: { parts: [{ text: 'Hasil pengujian' }] } }], usageMetadata: mode === 'none' ? undefined : usageMetadata,
    } };
  };
  try {
    await require('../scripts/migrate')();
    await require('../scripts/seed-token-bundles').main();
    server = require('../index').listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
    async function call(path, body, id = randomUUID()) {
      const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': id };
      if (token) headers.Authorization = 'Bearer ' + token;
      if (key) headers['X-API-Key'] = key;
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body),
      });
      const result = await response.json();
      return { ...result, status: response.status, retryAfter: Number(response.headers.get('retry-after')) };
    }
    const request = (question = 'Analisis bulanan saya', id) =>
      call('/ai/analyze', { question, answer_length: 'short', period }, id);
    const wallet = async () => (await call('/token-wallet')).data;
    const rotate = async () => { key = (await call('/ai/api-key', {})).data.api_key; };
    const password = randomUUID() + 'Aa9!';
    const account = { email: 'test@example.com', password };
    owner = (await call('/auth/register', { ...account, name: 'Uji AI', konfirmasi_password: password })).user.id;
    token = (await call('/auth/login', account)).accessToken;
    await rotate();
    // Give this fault suite enough slots to check provider errors independently of W8.
    const basic = await db.ApiTier.findOne({ where: { name: 'AI Basic' } });
    const premium = await db.ApiTier.findOne({ where: { name: 'AI Premium' } });
    assert.deepEqual([basic.rate_limit, basic.daily_limit, premium.rate_limit, premium.daily_limit],
      [10, 100, 100, 10000]);
    await db.ApiTier.update({ rate_limit: 100 }, { where: { name: 'AI Basic' } });

    await t.test('logs omit key, JWT, private question, query parameters and SQL values', async () => {
      const marker = 'sensitive-' + randomUUID();
      const records = [];
      const capture = (...args) => records.push(args.join(' '));
      const originalLog = console.log;
      const originalError = console.error;
      try {
        console.log = console.error = capture;
        assert.equal((await call('/ai/analyze?debug=' + marker, { question: marker, period })).status, 409);
        await db.sequelize.query('SELECT :secret AS flag', { replacements: { secret: marker } });
      } finally {
        console.log = originalLog;
        console.error = originalError;
      }
      assert.ok(records.some(line => line.includes('/analyze')));
      assert.ok(records.some(line => line.includes('[DB]')));
      assert.ok(records.every(line => ![marker, key, token].some(secret => line.includes(secret))));
    });

    await t.test('no credit for invalid key, oversized prompt, insufficient funds or duplicate settlement', async () => {
      const valid = key;
      key = 'x'.repeat(60);
      assert.equal((await request()).status, 403);
      key = valid;
      assert.equal((await request('x'.repeat(6001))).status, 400);
      assert.equal((await request()).status, 409);
      assert.equal(dispatched, 0);
      const bundle = (await call('/token-bundles')).data.find(b => Number(b.token_quota) === 12000);
      order = (await call('/token-purchases', { token_bundle_id: bundle.id })).data;
      assert.equal((await wallet()).available_tokens, '0');
      for (let n = 0; n < 2; n++) {
        assert.equal((await call('/token-purchases/' + order.order_id + '/sync', {})).status, 200);
        assert.equal((await wallet()).available_tokens, '12000');
      }
    });

    await t.test('long/short, short/long, simultaneous replay, changed context and changed body', async () => {
      const question = 'Periksa pengeluaran. '.repeat(200);
      const id = randomUUID();
      const pair = await Promise.all([request(question, id), request(question, id)]);
      assert.ok(pair.every(item => [200, 409].includes(item.status)));
      const first = pair.find(item => item.status === 200).data;
      assert.deepEqual([first.usage.input_tokens, first.usage.output_tokens], [1600, 12]);
      const category = await db.Category.findOne();
      await db.Transaction.create({ id_user: owner, id_category: category.id, type: 'expense', nominal: '52.75' });
      assert.equal((await request(question, id)).data.replayed, true);
      assert.equal((await request('Pertanyaan berbeda', id)).status, 409);
      const second = (await request()).data;
      assert.deepEqual([second.usage.input_tokens, second.usage.output_tokens], [210, 380]);
      assert.equal(dispatched, 2);
      assert.equal((await wallet()).available_tokens, '9798');
      assert.equal((await wallet()).reserved_tokens, '0');
    });

    await t.test('failed requests release funds, ambiguous requests remain held without debit', async () => {
      await rotate();
      for (const [scenario, http, status] of [
        ['quota', 429, 'failed'], ['bad-key', 502, 'failed'], ['timeout', 504, 'needs_reconciliation'],
        ['network', 502, 'needs_reconciliation'], ['missing', 502, 'needs_reconciliation'],
        ['none', 502, 'needs_reconciliation'],
      ]) {
        mode = scenario;
        const id = randomUUID();
        const before = await wallet();
        const result = await request(undefined, id);
        assert.equal(result.status, http, scenario);
        if (scenario === 'quota') assert.equal(result.retryAfter, 60);
        const row = await db.AIUsage.findOne({ where: { user_id: owner, idempotency_key: id } });
        assert.equal(row.status, status);
        const after = await wallet();
        assert.equal(after.total_tokens, '9798');
        assert.ok(Number(after.available_tokens) >= 0);
        if (status === 'failed') assert.deepEqual(after, before);
        else {
          assert.equal(Number(after.reserved_tokens) - Number(before.reserved_tokens), Number(row.reserved_tokens));
          assert.equal((await request(undefined, id)).status, 409);
        }
      }
      assert.equal(dispatched, 8);
      assert.equal(await db.TokenLedger.count({ where: { entry_type: 'debit' } }), 2);
    });

    await t.test('WIB usage, stable pagination, ledger verification and API rate limit', async () => {
      await rotate();
      const path = '/ai/usages?period=' + period + '&sort=asc&sort_by=actual_tokens&status=completed&limit=1';
      for (const [offset, amount] of [590, 1612].entries()) {
        const page = await call(path + '&offset=' + offset);
        assert.equal(page.meta.total, 2);
        assert.equal(page.data[0].user_id, owner);
        assert.equal(Number(page.data[0].actual_tokens), amount);
        assert.ok(!('response_text' in page.data[0] || 'prompt_hash' in page.data[0]));
      }
      assert.equal((await call('/ai/usages?period=2000-01')).meta.total, 0);
      assert.equal((await call('/ai/usages?status=needs_reconciliation')).meta.total, 4);
      assert.equal((await call('/ai/usages?sort_by=prompt_hash')).status, 400);
      assert.equal((await call('/ai/usages?start_date=2026-02-30')).status, 400);
      assert.equal((await call('/ai/usages?period=2026-12&end_date=2026-12-01')).status, 400);
      const summary = '/ai/usage-summary?period=' + period;
      assert.deepEqual((await call(summary)).data, {
        period, requests: 2, input_tokens: 1810, output_tokens: 392, total_tokens: 2202,
        ledger_debit: 2202, ledger_matches: true,
      });
      await db.TokenLedger.update({ amount: 589 }, { where: { entry_type: 'debit', amount: 590 } });
      assert.equal((await call(summary)).data.ledger_matches, false);
      await db.TokenLedger.update({ amount: 590 }, { where: { entry_type: 'debit', amount: 589 } });
      // History reads are exempt. W8 burst and retry checks run in the limiter test.
      assert.equal((await call('/ai/usages')).status, 200);
      assert.equal(dispatched, 8);
    });
    await t.test('a failed ledger insert rolls back the debit and isolates the ambiguous request', async () => {
      await rotate();
      mode = 'ok';
      const id = randomUUID();
      db.TokenLedger.addHook('beforeCreate', 'testRollback', row => {
        if (row.entry_type === 'debit') throw new Error('Simulated database failure');
      });
      try {
        assert.equal((await request(undefined, id)).status, 503);
      } finally {
        db.TokenLedger.removeHook('beforeCreate', 'testRollback');
      }
      const usage = await db.AIUsage.findOne({ where: { idempotency_key: id } });
      assert.equal(usage.status, 'needs_reconciliation');
      assert.equal(usage.error_code, 'DEBIT_COMMIT_UNCERTAIN');
      assert.equal((await request(undefined, id)).status, 409);
      assert.equal((await wallet()).total_tokens, '9798');
      assert.equal(await db.TokenLedger.count({ where: { entry_type: 'debit' } }), 2);
      assert.equal(dispatched, 9);
    });
    await t.test('list queries stay bounded as the number of rows increases', async () => {
      const category = await db.Category.findOne();
      const measured = async path => {
        const selects = [];
        db.sequelize.addHook('beforeQuery', 'qaSelects', options => {
          if (options.type === 'SELECT') selects.push(options);
        });
        try {
          const result = await call(path);
          assert.equal(result.status, 200);
          return { rows: result.data, count: selects.length };
        } finally {
          db.sequelize.removeHook('beforeQuery', 'qaSelects');
        }
      };
      for (const month of [1, 2, 3]) {
        const budget = await db.Budget.create({ user_id: owner, year: 2024, month });
        await db.BudgetCategory.create({
          budget_id: budget.budget_id, category_id: category.id, allocated_amount: '1000.00',
        });
        await db.Transaction.create({ id_user: owner, id_category: category.id, nominal: '9.25',
          type: 'expense', createdAt: new Date(Date.UTC(2024, 0, month)) });
        const list = await measured('/budgets');
        assert.equal(list.rows.length, month);
        assert.equal(list.count, 3); // user, session and a single Budget JOIN
        for (const row of list.rows) {
          assert.equal(Number(row.categories[0].Budget_categories.allocated_amount), 1000);
        }
      }
      const first = await measured('/transactions?period=2024-01&limit=1');
      const all = await measured('/transactions?period=2024-01&limit=50');
      assert.deepEqual([first.rows.length, all.rows.length], [1, 3]);
      assert.equal(first.count, all.count);
    });

    let other;
    await t.test('owner and period isolation, WIB midnight, dashboard totals match list', async () => {
      other = (await call('/auth/register', {
        name: 'Other', email: 'other@example.com', password, konfirmasi_password: password,
      })).user.id;
      const category = await db.Category.findOne();
      for (const [userId, date, type, nominal] of [
        [owner, '01-31T16:59:59', 'expense', '19.00'], [owner, '01-31T17:00:00', 'income', '999.99'],
        [owner, '02-01T16:00:00', 'expense', '54.12'], [other, '02-02T00:00:00', 'expense', '10.00'],
      ]) {
        await db.Transaction.create({ id_user: userId, id_category: category.id, type, nominal,
          createdAt: new Date('2020-' + date + 'Z') });
      }
      const path = '/transactions/summary?period=2020-02&view=dashboard';
      const dash = (await call(path)).data;
      assert.deepEqual([dash.income, dash.expense, dash.difference], ['999.99', '54.12', '945.87']);
      assert.equal(dash.trend.length, 1);
      assert.equal(dash.categories[0].amount, '54.12');
      assert.equal(dash.total_transactions, (await call('/transactions?period=2020-02')).data.length);
      assert.equal((await call(path + '&user_id=' + other)).status, 404);
      assert.equal((await call(path + '&type=income')).status, 400);
    });
    await t.test('W8: atomic Basic and Premium limits, revocation, exempt reads, retry and rotation', async () => {
      await db.ApiTier.update({ rate_limit: 10 }, { where: { id: basic.id } });
      const foreignKey = key;
      token = (await call('/auth/login', { email: 'other@example.com', password })).accessToken;
      assert.equal((await call('/ai/usages')).status, 403);
      await rotate();
      const previousKey = key;
      // Empty body stops at validation (400) after admission, without contacting Gemini.
      const burst = async (size, accepted) => {
        const responses = await Promise.all(Array.from({ length: size }, () => call('/ai/analyze', {})));
        assert.equal(responses.filter(r => r.status === 400).length, accepted);
        const blocked = responses.filter(r => r.status === 429);
        assert.equal(blocked.length, size - accepted);
        assert.ok(blocked.every(r => r.retryAfter > 0 && r.retryAfter <= 60));
      };
      const before = await db.ApiLog.count();
      await burst(14, 10);
      await rotate();
      const current = key;
      for (const invalid of [previousKey, foreignKey, 'x'.repeat(64)]) {
        key = invalid;
        assert.equal((await call('/ai/analyze', {})).status, 403);
      }
      key = current;
      assert.equal((await call('/ai/analyze', {})).status, 429);
      for (const path of ['/ai/usages', '/ai/usage-summary?period=' + period, '/ai/wallet', '/ai/ledger']) {
        assert.equal((await call(path)).status, 200);
      }
      assert.equal(await db.ApiLog.count(), before + 10);
      const { execFileSync } = require('node:child_process');
      execFileSync(process.execPath, [require.resolve('../scripts/set-api-tier'), 'other@example.com', 'premium']);
      await rotate();
      const active = await db.ApiClient.findOne({ where: { user_id: other, is_active: true } });
      assert.equal(active.api_tier_id, premium.id);
      await db.ApiLog.bulkCreate(Array.from({ length: 89 }, () => ({
        api_client_id: active.id, endpoint: '/analyze', request_method: 'POST', status_code: 200,
      })));
      await burst(5, 1);
      assert.equal(await db.ApiLog.count(), before + 100);
      // Isolate the daily window while keeping the original 100 admitted requests.
      await premium.update({ rate_limit: 200, daily_limit: 100 });
      const daily = await call('/ai/analyze', {});
      assert.equal(daily.status, 429);
      assert.ok(daily.retryAfter > 0 && daily.retryAfter <= 86400);
      assert.equal(dispatched, 9);
    });
  } finally {
    axios.defaults.adapter = original;
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    await db.sequelize.close();
    await admin.query('DROP DATABASE IF EXISTS ' + mysql.escapeId(database));
    await admin.end();
  }
});
