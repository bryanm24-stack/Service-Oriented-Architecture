const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');

test('Admin access and AI subscription lifecycle (local SQL, simulated Midtrans)', {
  skip: process.env.RUN_MYSQL_TESTS !== '1', timeout: 90000,
}, async t => {
  const database = 'soa_test_' + randomBytes(6).toString('hex');
  Object.assign(process.env, {
    DB_NAME: database, DB_HOST: process.env.TEST_DB_HOST || '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT || '3306', DB_USER: process.env.TEST_DB_USER || 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD || '', JWT_ACCESS_SECRET: randomBytes(48).toString('hex'),
    MIDTRANS_ENVIRONMENT: 'sandbox', MIDTRANS_SERVER_KEY: 'SB-Mid-server-fixture-only',
    MIDTRANS_WEBHOOK_AUTH_MODE: 'status_api', MIDTRANS_NOTIFICATION_URL: '', MIDTRANS_FINISH_URL: '',
  });
  const connection = await require('mysql2/promise').createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  });
  const db = require('../src/models');
  const axios = require('axios');
  const adapter = axios.defaults.adapter;
  let server;
  t.after(async () => {
    axios.defaults.adapter = adapter;
    if (server) server.close();
    await db.sequelize.close();
    await connection.query('DROP DATABASE IF EXISTS ??', [database]);
    await connection.end();
  });
  const migrate = require('../scripts/migrate');
  await migrate();
  // Recreate the previous users schema on the disposable database only.
  await connection.query('ALTER TABLE ??.users DROP COLUMN banned_at, DROP COLUMN banned_by', [database]);
  await connection.query('INSERT INTO ??.users (name,email,password,createdAt,updatedAt) VALUES (?,?,?,NOW(),NOW())',
    [database, 'Existing', 'existing@example.com', randomUUID()]);
  await migrate();
  await migrate();
  const existing = await db.User.findOne({ where: { email: 'existing@example.com' } });
  assert.equal(existing.banned_at, null);
  assert.equal(existing.banned_by, null);
  server = require('../index').listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  async function request(session, path, body, method = body ? 'POST' : 'GET', key = randomUUID()) {
    const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': key };
    if (session) headers.Authorization = 'Bearer ' + session.accessToken;
    if (session?.cookie) headers.Cookie = session.cookie;
    const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
    return { ...await res.json(), status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  const login = credentials => request(null, '/auth/login', credentials);
  async function create(name, admin = false) {
    const credentials = { email: name + '@example.com', password: randomUUID() + 'Z1!' };
    const { user } = await request(null, '/auth/register', {
      ...credentials, name, konfirmasi_password: credentials.password,
    });
    if (admin) await db.User.update({ role: 'admin' }, { where: { id: user.id } });
    return { id: user.id, credentials, session: await login(credentials) };
  }
  const root = await create('Admin', true);
  const other = await create('Other', true);
  const member = await create('Member');
  const ban = (id, banned, actor = root.session) =>
    request(actor, '/admin/users/' + id + '/ban', { banned }, 'PATCH');
  const list = async filter => (await request(root.session, '/admin/users?' + filter)).data;
  await t.test('Only admins can block members, never other admins or themselves', async () => {
    assert.equal((await request(member.session, '/admin/users')).status, 403);
    assert.equal((await ban(member.id, true, member.session)).status, 403);
    assert.equal((await ban(root.id, true)).status, 409);
    assert.equal((await ban(other.id, true)).status, 403);
    assert.equal((await ban(member.id, 'false')).status, 400);
    assert.equal((await ban(999999, true)).status, 404);
  });
  await t.test('Ban invalidates every session, unban requires fresh credentials', async () => {
    const second = await login(member.credentials);
    const replies = await Promise.all([ban(member.id, true), ban(member.id, true)]);
    assert.deepEqual(replies.map(r => r.status), [200, 200]);
    assert.equal(replies[0].data.banned_at, replies[1].data.banned_at);
    assert.equal((await list('status=banned&search=Member'))[0].id, member.id);
    const denied = await login(member.credentials);
    assert.equal(denied.status, 403);
    assert.equal(denied.code, 'ACCOUNT_BANNED');
    assert.equal((await login({ ...member.credentials, password: 'invalid' })).status, 401);
    for (const session of [member.session, second]) {
      assert.equal((await request(session, '/token-wallet')).status, 401);
      assert.equal((await request(session, '/auth/refresh', {})).status, 401);
    }
    assert.equal((await ban(member.id, false)).status, 200);
    assert.equal((await request(second, '/auth/refresh', {})).status, 401);
    assert.equal((await request(member.session, '/token-wallet')).status, 401);
    member.session = await login(member.credentials);
    assert.equal(member.session.status, 200);
  });

  const bundle = await db.TokenBundle.create({
    name: 'Paket QA', price_idr: '15000.00', token_quota: 1000, is_active: true,
  });
  const subscribe = (session = member.session, key) =>
    request(session, '/ai-subscription', { token_bundle_id: bundle.id }, 'POST', key);
  const status = async () => (await request(member.session, '/ai-subscription')).data.subscription;
  const wallet = async () => (await request(member.session, '/token-wallet')).data.available_tokens;
  const future = days => new Date(Date.now() + days * 86400000).toISOString();
  await t.test('An unstarted subscription order may be discarded only by its owner', async () => {
    const draft = await subscribe();
    const body = { pending_order_id: draft.data.purchase.order_id };
    assert.equal((await status()).can_discard, true);
    assert.equal((await request(other.session, '/ai-subscription/cancel', body)).status, 404);
    assert.equal((await request(member.session, '/ai-subscription/cancel', body)).status, 200);
    assert.equal((await status()).can_subscribe, true);
    assert.equal((await request(member.session, '/token-purchases/' + body.pending_order_id)).data.status, 'cancelled');
  });
  const first = await subscribe(member.session, 'first-attempt-123');
  assert.equal(first.status, 201);
  const order = first.data.purchase.order_id;
  const path = '/token-purchases/' + order;
  const sync = () => request(member.session, path + '/sync', {});
  const payment = {
    status_code: '200', transaction_status: 'capture', currency: 'IDR', payment_type: 'credit_card',
    transaction_id: 'initial-charge', gross_amount: '15000.00', fraud_status: 'accept',
    transaction_time: future(0), order_id: order, saved_token_id: 'mock-card-reference',
  };
  let provider, verified = { status_code: '404' }, registrations = 0, cancellations = 0, snap;
  axios.defaults.adapter = async config => {
    const url = new URL(config.url);
    const respond = data => ({ status: 200, config, data });
    if (url.pathname.endsWith('/status')) return respond(verified);
    if (url.pathname.endsWith('/transactions')) {
      snap = JSON.parse(config.data);
      return respond({ token: 'mock-snap', redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/mock-snap' });
    }
    if (url.pathname === '/v1/subscriptions') {
      registrations++;
      const { name, amount, currency, metadata, schedule } = JSON.parse(config.data);
      provider = { name, amount, currency, metadata, id: 'mock-provider', status: 'active',
        schedule: { next_execution_at: schedule.start_time } };
      return respond(provider);
    }
    if (url.pathname === '/v1/subscriptions/mock-provider') return respond(provider);
    if (url.pathname.endsWith('/cancel')) {
      cancellations++;
      return respond({ status_message: 'Subscription is updated.' });
    }
    throw new Error('Unexpected provider request');
  };
  await t.test('Single pending checkout, private card data and rollback on credit failure', async () => {
    assert.equal((await subscribe(member.session, 'first-attempt-123')).data.purchase.order_id, order);
    assert.equal((await subscribe()).status, 409);
    assert.equal((await status()).first_order_id, order);
    assert.equal((await request(other.session, path + '/sync', {})).status, 404);
    assert.equal((await request(member.session, path + '/checkout', {})).status, 200);
    assert.deepEqual(snap.enabled_payments, ['credit_card']);
    assert.equal(snap.recurring.required, true);
    assert.equal((await status()).can_discard, false);
    assert.equal((await request(member.session, '/ai-subscription/cancel', { pending_order_id: order })).status, 409);
    assert.equal(await wallet(), '0');
    verified = { ...payment, gross_amount: '100.00' };
    assert.equal((await sync()).status, 400);
    verified = payment;
    db.TokenLedger.addHook('beforeCreate', 'qa-failure', () => { throw new Error('Simulated rollback'); });
    try { assert.equal((await sync()).status, 500); }
    finally { db.TokenLedger.removeHook('beforeCreate', 'qa-failure'); }
    assert.equal((await request(member.session, path)).data.status, 'pending');
    assert.equal((await status()).status, 'awaiting_payment');
    assert.equal(await wallet(), '0');
    assert.equal(registrations, 0);
  });
  await t.test('Concurrent sync gives one credit and one billing agreement', async () => {
    const results = await Promise.all([sync(), sync(), sync()]);
    assert.deepEqual(results.map(r => r.status), [200, 200, 200]);
    assert.equal(results.filter(r => r.data.granted).length, 1);
    assert.equal(registrations, 1);
    assert.equal(await wallet(), '1000');
    assert.equal((await status()).status, 'active');
    assert.equal((await list('search=Member'))[0].subscription.status, 'active');
    assert.equal(await db.TokenLedger.count({ where: { token_purchase_id: first.data.purchase.id } }), 1);
    assert.doesNotMatch(JSON.stringify(results), /mock-card-reference|mock-snap/);
    assert.equal((await subscribe()).status, 409);
  });
  const expire = async () => {
    const yesterday = new Date(future(-1));
    await db.AISubscription.update({ period_ends_at: yesterday }, { where: { user_id: member.id } });
    await db.AISubscriptionGrant.update({ expires_at: yesterday }, { where: { user_id: member.id } });
  };
  const notify = () => request(null, '/payments/midtrans/notifications', {
    event_name: 'subscription.charge', subscription: { id: provider.id },
    transaction: { status_code: '200', transaction_id: verified.transaction_id },
  });
  await t.test('Expiry, renewal and concurrent webhook replay', async () => {
    await expire();
    assert.equal((await status()).status, 'past_due');
    assert.equal((await list('search=Member'))[0].subscription.status, 'past_due');
    const dashboard = await request(member.session, '/transactions/summary?period=2026-12&view=dashboard');
    assert.equal(dashboard.data.wallet.available, '0');
    assert.equal(await wallet(), '0');
    assert.equal((await subscribe()).status, 409);
    provider.schedule.next_execution_at = future(30);
    verified = { ...payment, transaction_id: 'cycle-one', order_id: provider.name + '-' + '1'.repeat(32) };
    const rejected = await request(null, '/payments/midtrans/notifications', {
      event_name: 'subscription.charge', subscription: { id: provider.id },
      transaction: { status_code: '411' },
    });
    assert.equal(rejected.data.granted, false);
    verified.gross_amount = '50.00';
    assert.equal((await notify()).status, 400);
    verified.gross_amount = payment.gross_amount;
    provider.schedule.next_execution_at = future(-1);
    assert.equal((await notify()).status, 503);
    assert.equal(await wallet(), '0');
    provider.schedule.next_execution_at = future(30);
    const replies = await Promise.all([notify(), notify()]);
    assert.deepEqual(replies.map(r => r.status), [200, 200]);
    assert.equal(replies.filter(r => r.data.granted).length, 1);
    assert.equal(await wallet(), '1000');
    const end = (await status()).period_ends_at;
    provider.schedule.next_execution_at = future(60);
    assert.equal((await notify()).data.granted, false);
    verified.transaction_id = 'stale-payment';
    assert.equal((await notify()).data.granted, false);
    assert.equal((await status()).period_ends_at, end);
  });
  await t.test('Cancellation preserves paid quota and ignores late credits', async () => {
    await ban(member.id, true);
    assert.equal(cancellations, 0);
    await ban(member.id, false);
    member.session = await login(member.credentials);
    assert.equal((await request(member.session, '/ai-subscription/cancel', {})).data.subscription.status, 'cancelled');
    assert.equal(cancellations, 1);
    assert.equal(await wallet(), '1000');
    assert.equal((await subscribe()).status, 409);
    await expire();
    assert.equal((await notify()).data.granted, false);
    assert.equal(await wallet(), '0');
    assert.equal((await status()).can_subscribe, true);
    assert.equal(await db.AISubscriptionGrant.count(), 2);
  });
  await t.test('Without a saved card the first paid period is credited and renewal needs review', async () => {
    const pending = await subscribe();
    verified = { ...payment, transaction_id: 'second', order_id: pending.data.purchase.order_id, saved_token_id: null };
    const result = await request(member.session, '/token-purchases/' + verified.order_id + '/sync', {});
    assert.equal(result.data.subscription.status, 'needs_review');
    assert.equal(await wallet(), '1000');
    assert.equal(registrations, 1);
  });
});
