const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const FIXTURE = require('./fixtures/kenneth21-expected.json');

test('Kenneth 21: expected constants, real InnoDB, cross-module totals, rollback and replay', {
  skip: process.env.RUN_MYSQL_TESTS !== '1', timeout: 120000,
}, async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 12, 5) });
  const mysql = require('mysql2/promise');
  const name = 'soa_test_k21_' + randomBytes(6).toString('hex');
  Object.assign(process.env, { DB_NAME: name, DB_HOST: process.env.TEST_DB_HOST || '127.0.0.1',
    DB_PORT: process.env.TEST_DB_PORT || '3306', JWT_ACCESS_SECRET: randomBytes(48).toString('hex'),
    SQL_LOG: 'false' });
  const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: +process.env.DB_PORT,
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '' });
  let db, server;
  const evidence = { milestone: FIXTURE.id, expected_sha256: createHash('sha256')
    .update(fs.readFileSync(path.join(__dirname, 'fixtures/kenneth21-expected.json'))).digest('hex'),
    mode: 'real MariaDB/InnoDB + Express HTTP; no real AI/payment provider', checks: [], comparisons: [] };
  let failed = false;
  const runCase = (name, fn) => t.test(name, async () => { try { await fn(); evidence.checks.push({name, status:'passed'}); } catch (error) { failed = true; evidence.checks.push({name, status:'failed', error:error.message}); throw error; } });
  const out = path.join(__dirname, '../../evidence/SOA-20261204-21');
  fs.mkdirSync(out, { recursive: true });
  const check = (label, actual, expected) => {
    evidence.comparisons.push({ label, expected, actual, pass: actual === expected });
    assert.equal(actual, expected, label);
  };
  try {
    await require('../scripts/migrate')();
    await require('../scripts/migrate')();
    db = require('../src/models');
    db.Transaction.addHook('beforeCreate', 'fixed-financial-date', row => { row.createdAt = new Date('2026-12-12T05:00:00Z'); });
    server = require('../index').listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
    let token;
    const call = async (method, url, body, expected = 200, headers = {}) => {
      const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const buffer = Buffer.from(await response.arrayBuffer());
      const data = response.headers.get('content-type')?.includes('application/pdf') ? buffer : buffer.length ? JSON.parse(buffer) : null;
      assert.equal(response.status, expected, method + ' ' + url + ': ' + (Buffer.isBuffer(data) ? '<PDF>' : JSON.stringify(data)));
      return data;
    };
    const password = randomUUID();
    const registered = await call('POST', '/auth/register', { name: 'Kenneth 21 controlled', email: 'k21@example.com', password, konfirmasi_password: password }, 201);
    const owner = registered.user.id;
    token = (await call('POST', '/auth/login', { email: 'k21@example.com', password })).accessToken;
    const category = (await call('POST', '/categories', { name: 'K21 controlled', scope: 'personal' }, 201)).data;
    const categoryId = category.id;
    const transaction = (type, nominal, catatan) => call('POST', '/transactions', { type, nominal, catatan, id_category: categoryId }, 201);
    await transaction('income', '1000000.10', 'K21 income');
    await transaction('expense', '100000.01', 'K21 manual expense');
    await transaction('expense', '0.02', 'K21 tiny expense');
    const recurring = async (amount, due) => (await call('POST', '/recurring-costs', {
      execution_mode: 'confirmation', name: 'K21 ' + amount, amount, category_id: categoryId, interval: 'monthly',
      start_date: '2026-12-01', next_due_date: due, end_date: due, status: 'active',
    }, 201)).data;
    const paid = await recurring('50000.03', '2026-12-05');
    const unpaid = await recurring('25000.04', '2026-12-06');
    const confirmPath = '/recurring-costs/' + paid.id_recurring_cost + '/occurrences/' + paid.occurrences[0].id_occurrence + '/confirm';
    let firstPayment;
    await runCase('two concurrent confirmations and retry create exactly one expense', async () => {
      const replies = await Promise.all([201, 200].map(() => fetch(base + confirmPath, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' })));
      assert.deepEqual(replies.map(r => r.status).sort(), [200, 201]);
      const results = await Promise.all(replies.map(r => r.json()));
      firstPayment = results[0].data.transaction_id;
      assert.equal(results[1].data.transaction_id, firstPayment);
      check('recurring retry transaction_id', (await call('POST', confirmPath, {})).data.transaction_id, firstPayment);
      const [[row]] = await connection.query('SELECT COUNT(*) n,SUM(nominal) amount FROM ' + mysql.escapeId(name) + '.transactions WHERE recurring_occurrence_id=?', [paid.occurrences[0].id_occurrence]);
      check('SQL recurring confirmation COUNT', row.n, 1);
      check('SQL recurring confirmation SUM', row.amount, '50000.03');
      evidence.checks.push({ name: 'concurrent recurring confirmation', statuses: [200, 201], transaction_id: firstPayment, count: row.n, amount: row.amount });
    });
    const cash = (await call('POST', '/wishes', { name: 'K21 cash', price: '75000.05', payment_method: 'cash' }, 201)).data;
    const cashKey = randomUUID();
    await call('POST','/wishes/'+cash.id_wish+'/savings',{amount:'75000.05'},201,{'Idempotency-Key':randomUUID()});
    const cashResult = await call('POST', '/wishes/' + cash.id_wish + '/pay', { actual_amount: '75000.05' }, 200, { 'Idempotency-Key': cashKey });
    const wish = (await call('POST', '/wishes', { name: 'K21 installment', price: '240000.08', down_payment: '120000.07', payment_method: 'installment', tenor_months: 3, interest_rate: 0 }, 201)).data;
    check('installment rounding last', wish.installment_schedules[2].amount_snapshot, '40000.01');
    await db.InstallmentSchedule.update({ due_date: '2026-12-10' }, { where: { id_installment: wish.installment_schedules[0].id_installment } });
    await db.InstallmentSchedule.update({ due_date: '2026-12-20' }, { where: { id_installment: wish.installment_schedules[1].id_installment } });
    await db.InstallmentSchedule.update({ due_date: '2027-01-20' }, { where: { id_installment: wish.installment_schedules[2].id_installment } });
    await call('POST', '/wishes/' + wish.id_wish + '/down-payment/pay', {}, 200, { 'Idempotency-Key': randomUUID() });
    const installmentKey = randomUUID();
    const installmentPath = '/wishes/' + wish.id_wish + '/installments/' + wish.installment_schedules[0].id_installment + '/pay';
    await call('POST', installmentPath, {}, 200, { 'Idempotency-Key': installmentKey });
    const categories = (await call('GET', '/categories')).data;
    const wishCategory = categories.find(c => c.name === 'Wishlist/Cicilan');
    const budget = (await call('POST', '/budgets', { month: 12, year: 2026,
      budget_categories: [{ category_id: categoryId, allocated_amount: '250000.00' }, { category_id: wishCategory.id, allocated_amount: '250000.00' }] }, 201)).data;
    await runCase('fixed expected totals agree across ORM, raw, Budget, dashboard, tips and PDF source', async () => {
      const x = FIXTURE.expected;
      const summary = (await call('GET', '/transactions/summary?period=2026-12')).data;
      for (const k of ['income', 'expense', 'difference']) check('cashflow ' + k, summary[k], x[k]);
      check('cashflow count', summary.total_transactions, x.transaction_count);
      const dash = (await call('GET', '/transactions/summary?view=dashboard&period=2026-12')).data;
      for (const k of ['income', 'expense', 'difference']) check('UI dashboard ' + k, dash[k], x[k]);
      const b = (await call('GET', '/budgets/' + budget.budget_id + '/summary')).data;
      check('Budget spent', b.total_spent, x.budget_spent); check('Budget remaining', b.total_remaining, x.budget_remaining);
      check('dashboard Budget spent', dash.budget.spent, x.budget_spent);
      const tips = (await call('GET', '/recommendations/free?period=2026-12&income_confirmed=true&commitments_confirmed=true')).data;
      for (const k of ['income', 'expense', 'unpaid_commitments', 'projected_surplus']) check('tips ' + k, tips[k], x[k]);
      const orm = await call('GET', '/transactions?period=2026-12&mode=orm&limit=100&sort_by=id_transaction&sort=asc');
      const raw = await call('GET', '/transactions?period=2026-12&mode=raw&limit=100&sort_by=id_transaction&sort=asc');
      assert.deepEqual(raw, orm); check('ORM/raw rows', orm.data.length, x.transaction_count);
      const report = (await call('GET', '/reports/expenses?startDate=2026-12-01&endDate=2026-12-31')).data;
      check('PDF source total', report.total, x.expense); check('PDF source count', report.count, x.expense_count);
      assert.equal(new Set(report.entries.map(r => r.id)).size, report.entries.length);
      const pdf = await call('GET', '/reports/expenses/pdf?startDate=2026-12-01&endDate=2026-12-31');
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); fs.writeFileSync(path.join(out, 'pengeluaran-kontrol.pdf'), pdf);
      await call('GET', '/reports/expenses/pdf', undefined, 400);
      await call('GET', '/reports/expenses/pdf?startDate=2026-12-31&endDate=2026-12-01', undefined, 400);
      evidence.snapshot = { summary, dashboard: dash, budget: b, tips, transactions: orm, report, cash:(await call('GET','/wishes/'+cash.id_wish)).data, wish:(await call('GET','/wishes/'+wish.id_wish)).data, recurring:(await call('GET','/recurring-costs')).data };
    });
    await runCase('Wish replay rejects changed target/amount and protects historical transactions', async () => {
      check('cash same-key replay', (await call('POST', '/wishes/' + cash.id_wish + '/pay', { actual_amount: '75000.05' }, 200, { 'Idempotency-Key': cashKey })).replayed, true);
      await call('POST', '/wishes/' + cash.id_wish + '/pay', { actual_amount: '1.00' }, 409, { 'Idempotency-Key': cashKey });
      await call('POST', '/wishes/' + wish.id_wish + '/installments/' + wish.installment_schedules[1].id_installment + '/pay', {}, 409, { 'Idempotency-Key': installmentKey });
      await call('POST', installmentPath, {}, 200, { 'Idempotency-Key': installmentKey });
      const id = cashResult.data.payment.transaction_id;
      await call('PATCH', '/transactions/' + id, { type: 'income', nominal: '1.00' }, 409);
      await call('PUT', '/transactions/' + id, { type: 'income', nominal: '1.00', id_category: categoryId, catatan: null }, 409);
      await call('DELETE', '/transactions/' + id, undefined, 409);
      check('protected detail flag', (await call('GET', '/transactions/' + id)).data.read_only, true);
      check('unchanged total after retries', (await call('GET', '/transactions/summary?period=2026-12')).data.expense, FIXTURE.expected.expense);
      evidence.checks.push({ name: 'Wish anti-duplication and immutable payment', status: 'passed' });
    });
    await runCase('rollback after expense insert restores both financial and payment state', async () => {
      const rollbackWish = (await call('POST', '/wishes', { name: 'K21 rollback', price: '1.23', payment_method: 'cash' }, 201)).data;
      const before = await db.Transaction.count({ where: { id_user: owner } });
      db.WishPayment.addHook('beforeCreate', 'k21-insert-failure', () => { throw Error('K21 simulated insert failure'); });
      await call('POST','/wishes/'+rollbackWish.id_wish+'/savings',{amount:'1.23'},201,{'Idempotency-Key':randomUUID()});
      try { await call('POST', '/wishes/' + rollbackWish.id_wish + '/pay', { actual_amount: '1.23' }, 500, { 'Idempotency-Key': randomUUID() }); }
      finally { db.WishPayment.removeHook('beforeCreate', 'k21-insert-failure'); }
      check('rollback actual transaction count', await db.Transaction.count({ where: { id_user: owner } }), before);
      check('rollback Wish payment count', await db.WishPayment.count({ where: { wish_id: rollbackWish.id_wish } }), 0);
      check('rollback Wish status', (await db.Wish.findByPk(rollbackWish.id_wish)).status, 'planned');
      await call('DELETE', '/wishes/' + rollbackWish.id_wish, undefined, 204);
      check('Wish archive retains source row', Boolean((await db.Wish.findByPk(rollbackWish.id_wish, { paranoid: false })).deletedAt), true);
      await call('GET', '/wishes/' + rollbackWish.id_wish, undefined, 404);
      const archivePlan=(await call('POST','/wishes',{name:'K21 archived installment',price:'3.03',payment_method:'installment',down_payment:'0.00',tenor_months:3},201)).data;
      await db.InstallmentSchedule.update({due_date:'2026-12-20'},{where:{id_installment:archivePlan.installment_schedules[0].id_installment}});
      check('unpaid with disposable Wish',(await call('GET','/recommendations/free?period=2026-12')).data.unpaid_commitments,'65001.05');
      await call('DELETE','/wishes/'+archivePlan.id_wish,undefined,204);
      check('archived unpaid Wish no longer projected',(await call('GET','/recommendations/free?period=2026-12')).data.unpaid_commitments,'65000.04');
      check('archive creates no expense',await db.Transaction.count({where:{id_user:owner}}),before);
      evidence.checks.push({ name: 'rollback after expense insert', transaction_count_before: before, transaction_count_after: before, wish_payments: 0 });
    });
    await runCase('run twice, historical recurring edit, pause/resume and used category conflict', async () => {
      await call('POST', '/recurring-costs/run', {}); await call('POST', '/recurring-costs/run', {});
      check('run twice does not post expense', (await call('GET', '/transactions/summary?period=2026-12')).data.expense, FIXTURE.expected.expense);
      const future = await recurring('11.11', '2027-01-01');
      await call('PATCH', '/recurring-costs/' + paid.id_recurring_cost, { amount: '999.99' });
      check('paid snapshot remains', (await db.RecurringOccurrence.findByPk(paid.occurrences[0].id_occurrence)).amount_snapshot, '50000.03');
      const u = '/recurring-costs/' + unpaid.id_recurring_cost;
      await call('PATCH', u + '/status', { status: 'paused' }); await call('POST', '/recurring-costs/run', {});
      await call('PATCH', u + '/status', { status: 'active' });
      await call('DELETE', '/categories/' + categoryId, undefined, 409);
      await call('DELETE', '/recurring-costs/' + future.id_recurring_cost, undefined, 204);
      await call('DELETE', '/wishes/' + cash.id_wish, undefined, 409);
      check('history still counted after template changes', (await call('GET', '/reports/expenses?startDate=2026-12-01&endDate=2026-12-31')).data.total, FIXTURE.expected.expense);
    });
    await runCase('UTC/WIB month and year boundaries are identical in ORM/raw, dashboard and reports', async () => {
      const password = randomUUID();
      const boundaryUser = (await call('POST','/auth/register',{name:'Boundary',email:'boundary@example.com',password,konfirmasi_password:password},201)).user;
      const boundaryToken = (await call('POST','/auth/login',{email:'boundary@example.com',password})).accessToken;
      const originalOwner = owner;
      const { plan } = require('../src/services/transactionQuery');
      const { QueryTypes } = require('sequelize');
      for (const b of FIXTURE.boundaries) {
        const row = await db.Transaction.create({ id_user: boundaryUser.id, id_category: categoryId, type: 'expense', nominal: '0.01' });
        await db.sequelize.query('UPDATE transactions SET createdAt=:at WHERE id_transaction=:id', { replacements: { at: b.utc.slice(0,19).replace('T',' '), id: row.id_transaction } });
        const p = plan({ user: { id: boundaryUser.id, role: 'user' }, query: { period: b.period } });
        const orm = await db.Transaction.findAll({ where: p.where });
        const raw = await db.sequelize.query('SELECT t.id_transaction FROM transactions t ' + p.sqlWhere, { replacements: p.replacements, type: QueryTypes.SELECT });
        assert(orm.some(r => r.id_transaction === row.id_transaction)); assert(raw.some(r => r.id_transaction === row.id_transaction));
        evidence.checks.push({ name: 'WIB boundary', utc: b.utc, business_date: b.date, period: b.period, passed: true });
      }
      for (const [period, expected, startDate, endDate] of [['2026-11','0.01','2026-11-01','2026-11-30'],['2026-12','0.02','2026-12-01','2026-12-31'],['2027-01','0.01','2027-01-01','2027-01-31']]) {
        const headers={Authorization:'Bearer '+boundaryToken};
        check('boundary summary '+period,(await call('GET','/transactions/summary?period='+period,undefined,200,headers)).data.expense,expected);
        check('boundary dashboard '+period,(await call('GET','/transactions/summary?view=dashboard&period='+period,undefined,200,headers)).data.expense,expected);
        const report=(await call('GET','/reports/expenses?startDate='+startDate+'&endDate='+endDate,undefined,200,headers)).data;
        check('boundary report '+period,report.total,expected);
        for(const entry of report.entries) assert(entry.date.startsWith(period));
      }
      assert.equal(originalOwner, owner);
    });
    await runCase('maximum DECIMAL stays exact through DB, ORM/raw and report', async () => {
      const large = await transaction('expense', '9999999999999.99', 'K21 max decimal');
      const id = large.data.id_transaction;
      check('max DECIMAL persisted', (await db.Transaction.findByPk(id)).nominal, '9999999999999.99');
      check('max DECIMAL API', (await call('GET', '/transactions/' + id)).data.nominal, '9999999999999.99');
      const expectedTotal='10000000385000.17';
      check('large aggregate summary',(await call('GET','/transactions/summary?period=2026-12')).data.expense,expectedTotal);
      check('large aggregate dashboard',(await call('GET','/transactions/summary?view=dashboard&period=2026-12')).data.expense,expectedTotal);
      check('large aggregate Budget',(await call('GET','/budgets/'+budget.budget_id+'/summary')).data.total_spent,expectedTotal);
      check('large aggregate report',(await call('GET','/reports/expenses?startDate=2026-12-01&endDate=2026-12-31')).data.total,expectedTotal);
      await call('DELETE', '/transactions/' + id, undefined, 204);
    });
    await runCase('operator reconciliation requires admin, evidence and preserves idempotency', async () => {
      const wallet = require('../src/services/tokenWallet');
      await db.TokenWallet.upsert({user_id:owner,balance:'1000',available_tokens:'1000',reserved_tokens:'0'});
      const prepare = async () => {
        const r=await wallet.reserve({userId:owner,idempotencyKey:randomUUID(),promptHash:'a'.repeat(64),reserveTokens:100,provider:'fixture',model:'fixture'});
        await wallet.markDispatched({usageId:r.usage.id,userId:owner});
        await wallet.markNeedsReconciliation({usageId:r.usage.id,userId:owner,reason:'TEST_UNCERTAIN'});
        return '/admin/ai/usages/'+r.usage.id+'/resolve';
      };
      const url=await prepare();
      const body={action:'debit',input_tokens:10,output_tokens:20,reason:'Provider usage verified in controlled fixture',evidence_reference:'K21-provider-ledger-001'};
      await call('POST',url,body,403);
      await db.User.update({role:'admin'},{where:{id:owner}});
      await call('POST',url,{action:'release'},400);
      check('operator debit initial replay flag',(await call('POST',url,body)).data.replayed,false);
      check('operator debit retry replay flag',(await call('POST',url,body)).data.replayed,true);
      await call('POST',url,{...body,output_tokens:21},409);
      check('operator debit exact balance',(await call('GET','/token-wallet')).data.available_tokens,'970');
      const release=await prepare();
      const releaseBody={action:'release',reason:'Provider confirmed request was not processed',evidence_reference:'K21-provider-confirmation-002'};
      await call('POST',release,releaseBody);await call('POST',release,releaseBody);
      check('operator release restores only its reservation',(await call('GET','/token-wallet')).data.available_tokens,'970');
      check('operator no held tokens',(await call('GET','/token-wallet')).data.reserved_tokens,'0');
      await db.User.update({role:'user'},{where:{id:owner}});
    });
    evidence.status = failed ? 'failed' : 'passed';
  } catch (error) {
    evidence.status = 'failed'; evidence.error = error.message; throw error;
  } finally {
    fs.writeFileSync(path.join(out, 'actual-mysql.json'), JSON.stringify(evidence, null, 2) + '\n');
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    if (db) await db.sequelize.close();
    await connection.query('DROP DATABASE IF EXISTS ' + mysql.escapeId(name)); await connection.end();
    t.mock.timers.reset();
  }
});
