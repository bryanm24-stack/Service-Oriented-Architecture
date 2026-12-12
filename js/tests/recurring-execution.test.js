const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { addPeriod, onOrAfter, todayJakarta } = require('../src/services/recurringCalendar');

test('Tanggal 31 dan 29 Februari kembali ke anchor bulanan/tahunan', () => {
  assert.equal(addPeriod('2024-01-31','monthly',1,31),'2024-02-29');
  assert.equal(addPeriod('2024-02-29','monthly',1,31),'2024-03-31');
  assert.equal(addPeriod('2025-01-31','monthly',1,31),'2025-02-28');
  assert.equal(addPeriod('2024-02-29','yearly',1,29),'2025-02-28');
  assert.equal(onOrAfter({next_due_date:'2025-02-28',interval:'yearly',due_day:29},'2028-01-01'),'2028-02-29');
});

test('InnoDB + HTTP: run, konfirmasi paralel, retry, histori, tips dan laporan', {
  skip: process.env.RUN_MYSQL_TESTS !== '1', timeout: 120000,
}, async t => {
  require('dotenv').config();
  const mysql = require('mysql2/promise');
  const name = 'soa_test_recurring_' + crypto.randomBytes(6).toString('hex');
  Object.assign(process.env, {DB_NAME:name, DB_HOST:process.env.TEST_DB_HOST || process.env.DB_HOST || '127.0.0.1',
    DB_PORT:process.env.TEST_DB_PORT || process.env.DB_PORT || '3306', JWT_ACCESS_SECRET:crypto.randomBytes(48).toString('hex')});
  const admin = await mysql.createConnection({host:process.env.DB_HOST, port:Number(process.env.DB_PORT),
    user:process.env.DB_USER || 'root', password:process.env.DB_PASSWORD || ''});
  let db, server;
  try {
    const migrate = require('../scripts/migrate');
    await migrate(); await migrate();
    db = require('../src/models');
    server = require('../index').listen(0,'127.0.0.1');
    await new Promise(resolve => server.once('listening',resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const api = async (method, path, body, token) => {
      const response = await fetch(origin + '/api/v1' + path, {method, headers: {
        'Content-Type':'application/json', ...(token ? {Authorization:'Bearer ' + token} : {}),
      }, body: body === undefined ? undefined : JSON.stringify(body)});
      const value = response.status === 204 ? null : response.headers.get('content-type')?.includes('pdf') ?
        Buffer.from(await response.arrayBuffer()) : await response.json();
      return {code:response.status, value};
    };
    async function account(email) {
      const password = crypto.randomUUID();
      assert.equal((await api('POST','/auth/register',{name:'Uji recurring',email,password,konfirmasi_password:password})).code,201);
      const {value} = await api('POST','/auth/login',{email,password});
      return value;
    }
    const a = await account('recurring-a@example.com'), b = await account('recurring-b@example.com');
    const call = (method,path,body) => api(method,path,body,a.accessToken);
    const category = await db.Category.findOne();
    const today = todayJakarta(), period = today.slice(0,7);
    const payload = {execution_mode:'confirmation',name:'Internet',amount:'150000.00',interval:'monthly',category_id:category.id,start_date:today,next_due_date:today};
    const c = (await call('POST','/recurring-costs',payload)).value.data;
    const current = c.occurrences.find(x => x.due_date === today);
    const future = c.occurrences.find(x => x.due_date > today);
    const base = '/recurring-costs/' + c.id_recurring_cost;
    const path = base + '/occurrences/' + current.id_occurrence;
    const confirm = path + '/confirm';
    const tipsPath = '/recommendations/free?period=' + period + '&income_confirmed=true&commitments_confirmed=true';
    const reportPath = '/reports/expenses';
    const range = '?startDate=' + today + '&endDate=' + today;

    await t.test('Due tetap proyeksi; pemilik dan tanggal dijaga di endpoint', async () => {
      assert.equal((await api('POST','/recurring-costs/run',{})).code,401);
      assert.equal((await api('POST',confirm,{},b.accessToken)).code,404);
      assert.equal((await call('POST','/recurring-costs/run',{user_id:b.user.id})).code,400);
      assert.equal((await fetch(origin+'/internal/recurring/run',{method:'POST',headers:{Authorization:'Bearer '+a.accessToken}})).status,401);
      assert.equal((await call('POST',base+'/occurrences/'+future.id_occurrence+'/confirm',{})).code,409);
      assert.equal((await call('PATCH',path,{amount_snapshot:'1'})).code,409);
      assert.equal((await call('POST',confirm,{amount:'9.00',category_id:category.id})).code,409);
      assert.equal((await call('GET',tipsPath)).value.data.unpaid_commitments,'150000.00');
      assert.equal((await call('GET',reportPath+range)).value.data.count,0);
      assert.equal((await call('GET',base)).value.data.next_due_date, addPeriod(today,'monthly',1,Number(today.slice(-2))));
    });
    await t.test('Rollback kegagalan setelah insert, lalu dua worker dan satu retry', async () => {
      db.RecurringOccurrence.addHook('beforeUpdate','simulate-connection-failure', entry => {
        if (entry.status === 'paid') throw Error('uji rollback sebelum commit');
      });
      try { assert.equal((await call('POST',confirm,{})).code,500); }
      finally { db.RecurringOccurrence.removeHook('beforeUpdate','simulate-connection-failure'); }
      assert.equal(await db.Transaction.count({where:{id_user:a.user.id}}),0);
      const results = await Promise.all([call('POST',confirm,{}),call('POST',confirm,{})]);
      assert.deepEqual(results.map(x=>x.code).sort(),[200,201]);
      const retry = await call('POST',confirm,{});
      assert.equal(retry.code,200);
      const ids = [results[0],results[1],retry].map(x=>x.value.data.transaction_id);
      assert.equal(new Set(ids).size,1);
      const [counts] = await admin.query('SELECT COUNT(*) AS jumlah, SUM(nominal) AS total FROM '+mysql.escapeId(name)+'.transactions WHERE recurring_occurrence_id=?',[current.id_occurrence]);
      assert.equal(Number(counts[0].jumlah),1);
      assert.equal(counts[0].total,'150000.00');
      t.diagnostic('Occurrence #'+current.id_occurrence+' | transaksi '+ids.join(', ')+' | COUNT='+counts[0].jumlah+' | SUM='+counts[0].total);
      assert.equal((await call('PATCH','/transactions/'+ids[0],{nominal:'1.00'})).code,409);
      assert.equal((await call('DELETE','/transactions/'+ids[0])).code,409);
      assert.equal((await call('PATCH',path,{amount_snapshot:'1.00'})).code,409);
      const tips = (await call('GET',tipsPath)).value.data;
      assert.equal(tips.expense,'150000.00'); assert.equal(tips.unpaid_commitments,'0.00');
      assert.equal(tips.projected_surplus,'-150000.00');
      assert.equal((await call('GET','/dashboard/summary?period='+period)).value.data.expense,'150000.00');
      const report = (await call('GET',reportPath+range)).value.data;
      assert.equal(report.count,1); assert.equal(report.entries[0].id,ids[0]); assert.equal(report.total,'150000.00');
      assert.equal((await call('GET',reportPath+'/pdf'+range)).value.subarray(0,5).toString(),'%PDF-');
      assert.equal((await api('GET',reportPath+range,undefined,b.accessToken)).value.data.count,0);
    });
    await t.test('Edit, jeda, lanjut tanpa menagih periode jeda, arsip', async () => {
      const fpath = base+'/occurrences/'+future.id_occurrence;
      assert.equal((await call('PATCH',fpath,{amount_snapshot:'170000.00'})).code,200);
      await call('PATCH',base,{amount:'180000.00'});
      await call('PATCH',base+'/status',{status:'paused'});
      const cost = await db.RecurringCost.findByPk(c.id_recurring_cost);
      await cost.update({next_due_date:'2020-03-31',due_day:31,stopped_on:'2020-02-29'});
      await call('POST','/recurring-costs/run',{});
      assert.equal((await cost.reload()).next_due_date,'2020-03-31');
      assert.equal((await call('PATCH',base+'/status',{status:'active'})).code,200);
      assert((await cost.reload()).next_due_date>=today);
      assert.equal(await db.RecurringOccurrence.count({where:{recurring_cost_id:c.id_recurring_cost,scheduled_for:'2020-03-31'}}),0);
      assert.equal((await call('DELETE',base)).code,204);
      await call('POST','/recurring-costs/run',{});
      assert.equal((await call('GET',reportPath+range)).value.data.total,'150000.00');
      assert.equal((await call('GET','/recurring-costs?include_archived=true')).value.data[0].occurrences.filter(x=>x.transaction_id).length,1);
    });
    await t.test('Catch-up terbatas, dua worker dan akhir jadwal', async () => {
      const old = await db.RecurringCost.create({...payload,user_id:a.user.id,start_date:'2017-01-31',
        next_due_date:'2017-01-31',end_date:'2020-03-31',due_day:31});
      const [one,two] = await Promise.all([call('POST','/recurring-costs/run',{}),call('POST','/recurring-costs/run',{})]);
      for (const result of [one,two]) { assert.equal(result.code,200); assert(result.value.data.processed<=24); }
      assert.equal(one.value.data.processed+two.value.data.processed,39);
      assert.equal((await old.reload()).next_due_date,'2020-04-30');
      assert.equal((await call('POST','/recurring-costs/run',{})).value.data.processed,0);
      const rows = await db.RecurringOccurrence.findAll({where:{recurring_cost_id:old.id_recurring_cost}});
      assert.equal(rows.length,39); assert(rows.some(x=>x.due_date==='2020-02-29'));
      assert(rows.every(x=>x.status==='planned' && !x.transaction_id));
    });
    await t.test('Jadwal tahunan 29 Februari dan komitmen saat arsip', async () => {
      const annually = await db.RecurringCost.create({...payload,user_id:a.user.id,interval:'yearly',
        start_date:'2016-02-29',next_due_date:'2016-02-29',end_date:'2020-02-29',due_day:29});
      assert.equal((await call('POST','/recurring-costs/run',{})).value.data.processed,5);
      assert.equal((await annually.reload()).next_due_date,'2021-02-28');
      const list = await db.RecurringOccurrence.findAll({where:{recurring_cost_id:annually.id_recurring_cost},order:[['due_date','ASC']]});
      assert.deepEqual(list.map(row=>row.due_date),['2016-02-29','2017-02-28','2018-02-28','2019-02-28','2020-02-29']);
      const costPath = '/recurring-costs/'+annually.id_recurring_cost;
      const before = (await call('GET',tipsPath)).value.data;
      await call('DELETE',costPath);
      assert.equal((await call('GET',tipsPath)).value.data.unpaid_commitments,before.unpaid_commitments);
      const action = costPath+'/occurrences/'+list[0].id_occurrence+'/confirm';
      assert.equal((await call('POST',action,{})).code,201);
      assert.equal((await call('POST',action,{})).code,200);
      const after = (await call('GET',tipsPath)).value.data;
      assert.equal(after.projected_surplus,before.projected_surplus);
      assert.equal(after.expense,'300000.00');
    });
  } finally {
    if(server) {server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));}
    if(db) await db.sequelize.close();
    await admin.query('DROP DATABASE IF EXISTS '+mysql.escapeId(name)); await admin.end();
  }
});
