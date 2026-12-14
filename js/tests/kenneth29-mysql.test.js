'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomBytes,randomUUID,createHash}=require('node:crypto');const fs=require('node:fs'),path=require('node:path');
const FIX=require('./fixtures/kenneth29-expected.json');
test('Kenneth 29: independent expected totals, HTTP+InnoDB, PDF, recurring and wish once',{
 skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000,
},async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,14,5)});
 const database='soa_test_k29_'+randomBytes(6).toString('hex');
 Object.assign(process.env,{DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex')});
 const mysql=require('mysql2/promise'),connection=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 const out=path.join(__dirname,'../../evidence/SOA-20261214-29');fs.mkdirSync(out,{recursive:true});
 const evidence={milestone:FIX.id,expected_sha256:createHash('sha256').update(fs.readFileSync(path.join(__dirname,'fixtures/kenneth29-expected.json'))).digest('hex'),mode:'Real MariaDB/InnoDB + Express HTTP, fixed financial clock; no real AI/payment provider',checks:[],comparisons:[]};
 let db,server,token;
 const compare=(name,actual,expected)=>{evidence.comparisons.push({name,expected,actual,pass:actual===expected});assert.equal(actual,expected,name);};
 const scenario=(name,fn)=>t.test(name,async()=>{try{await fn();evidence.checks.push({name,status:'passed'});}catch(e){evidence.checks.push({name,status:'failed',message:e.message});throw e;}});
 try{
  await require('../scripts/migrate')();await require('../scripts/migrate')();db=require('../src/models');
  server=require('../index').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
  const call=async(method,url,body,status=200,headers={},access=token)=>{
   const response=await fetch(origin+url,{method,headers:{'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
   const bytes=Buffer.from(await response.arrayBuffer());const value=response.headers.get('content-type')?.includes('pdf')?bytes:bytes.length?JSON.parse(bytes):null;
   assert.equal(response.status,status,method+' '+url+' '+(Buffer.isBuffer(value)?'<PDF>':JSON.stringify(value)));return value;
  };
  const password=randomUUID(),email='k29@example.com';
  const owner=(await call('POST','/auth/register',{name:'Kenneth 29 controlled',email,password,konfirmasi_password:password},201)).user;
  token=(await call('POST','/auth/login',{email,password})).accessToken;
  const category=(await call('POST','/categories',{name:'K29 controlled',scope:'personal'},201)).data;
  const expense=async(type,nominal)=>call('POST','/transactions',{type,nominal,id_category:category.id,catatan:'K29 controlled'},201);
  await expense('income','1000000.10');await expense('expense','100000.01');await expense('expense','0.02');
  const rule=async(name,type,amount,date,mode='automatic')=>(await call('POST','/recurring-costs',{name,type,amount,category_id:category.id,interval:'monthly',interval_every:1,execution_mode:mode,start_date:date,next_due_date:date,end_date:date},201)).data;
  const salary=await rule('Gaji otomatis','income','200000.12','2026-12-01');
  const automatic=await rule('Internet otomatis','expense','50000.03','2026-12-05');
  const legacy=await rule('Tagihan konfirmasi','expense','25000.04','2026-12-06','confirmation');
  const cash=(await call('POST','/wishes',{name:'K29 cash',price:'75000.05',payment_method:'cash'},201)).data;
  const wish=(await call('POST','/wishes',{name:'K29 cicilan',price:'240000.08',down_payment:'120000.07',payment_method:'installment',tenor_months:3,interest_rate:0},201)).data;
  await call('POST','/wishes/'+cash.id_wish+'/savings',{amount:'75000.05'},201,{'Idempotency-Key':randomUUID()});
  let cashTx;
  await scenario('Wish failure rolls back then concurrent identical cash payments create one expense',async()=>{
   const before=await db.Transaction.count({where:{id_user:owner.id}});
   db.WishPayment.addHook('beforeCreate','fail-wish',()=>{throw Error('Controlled failure after transaction insert');});
   try{await call('POST','/wishes/'+cash.id_wish+'/pay',{actual_amount:'75000.05'},500,{'Idempotency-Key':randomUUID()});}finally{db.WishPayment.removeHook('beforeCreate','fail-wish');}
   compare('Wish rollback transaction count',await db.Transaction.count({where:{id_user:owner.id}}),before);
   compare('Wish rollback state',(await db.Wish.findByPk(cash.id_wish)).status,'planned');
   const key=randomUUID(),url='/wishes/'+cash.id_wish+'/pay';
   const results=await Promise.all([call('POST',url,{actual_amount:'75000.05'},200,{'Idempotency-Key':key}),call('POST',url,{actual_amount:'75000.05'},200,{'Idempotency-Key':key})]);
   compare('Cash replay same transaction',results[0].data.payment.transaction_id,results[1].data.payment.transaction_id);cashTx=results[0].data.payment.transaction_id;assert(Number.isInteger(cashTx));
   compare('Cash payment rows',await db.WishPayment.count({where:{wish_id:cash.id_wish}}),1);
  });
  await scenario('Tenor 1 year equals 12 months; interest zero and final rounding remain exact',async()=>{
   const input={name:'K29 tenor',price:'120000.01',down_payment:'0',payment_method:'installment',interest_rate:0};
   const year=(await call('POST','/wishes/simulate',{...input,tenor_years:1})).data;
   const month=(await call('POST','/wishes/simulate',{...input,tenor_months:12})).data;assert.deepEqual(year,month);
   assert.deepEqual(wish.installment_schedules.map(s=>s.amount_snapshot),FIX.rounding.installments);
   await call('POST','/wishes/'+wish.id_wish+'/down-payment/pay',{},200,{'Idempotency-Key':randomUUID()});
   const key=randomUUID(),url='/wishes/'+wish.id_wish+'/installments/'+wish.installment_schedules[0].id_installment+'/pay';
   const first=await call('POST',url,{},200,{'Idempotency-Key':key}),retry=await call('POST',url,{},200,{'Idempotency-Key':key});
   compare('Installment replay same transaction',first.data.payment.transaction_id,retry.data.payment.transaction_id);
  });
  const verify=async(expected,label)=>{
   const summary=(await call('GET','/transactions/summary?period=2026-12')).data;
   const dash=(await call('GET','/transactions/summary?period=2026-12&view=dashboard')).data;
   for(const key of ['income','expense','difference']){compare(label+' summary '+key,summary[key],expected[key]);compare(label+' dashboard '+key,dash[key],expected[key]);}
   compare(label+' count',summary.total_transactions,expected.count);assert(!Object.hasOwn(dash,'budget'));
   const orm=await call('GET','/transactions?period=2026-12&limit=100&mode=orm'),raw=await call('GET','/transactions?period=2026-12&limit=100&mode=raw');assert.deepEqual(orm,raw);
   compare(label+' ORM/raw rows',orm.data.length,expected.count);
   const report=(await call('GET','/reports/expenses?startDate=2026-12-01&endDate=2026-12-31')).data;
   compare(label+' PDF dataset total',report.total,expected.expense);compare(label+' PDF dataset count',report.count,expected.expense_count);
   return {summary,dashboard:dash,transactions:orm,report};
  };
  await scenario('Fixed before-confirmation expected totals match summary, dashboard, ORM/raw and report',async()=>{evidence.before=await verify(FIX.before_confirmation,'Before');});
  await scenario('One legacy confirmation via supported endpoint and retries create one expense',async()=>{
   const entry=legacy.occurrences[0],url='/recurring-costs/'+legacy.id_recurring_cost+'/occurrences/'+entry.id_occurrence+'/confirm';
   const responses=await Promise.all([fetch(origin+url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'}),fetch(origin+url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'})]);
   assert.deepEqual(responses.map(x=>x.status).sort(),[200,201]);const values=await Promise.all(responses.map(r=>r.json()));
   compare('Confirmation replay same transaction',values[0].data.transaction_id,values[1].data.transaction_id);
   compare('Confirmation DB count',await db.Transaction.count({where:{recurring_occurrence_id:entry.id_occurrence}}),1);
   await call('POST',url,{});
   const recorded=(await call('GET','/recurring-costs/'+legacy.id_recurring_cost)).data.occurrences.find(o=>o.transaction_id);
   compare('Legacy due date',recorded.due_date,'2026-12-06');compare('Legacy financial history date',recorded.transaction_date,'2026-12-14');
   evidence.after=await verify(FIX.after_confirmation,'After');
   const pdf=await call('GET','/reports/expenses/pdf?startDate=2026-12-01&endDate=2026-12-31');assert.equal(pdf.subarray(0,5).toString(),'%PDF-');fs.writeFileSync(path.join(out,'Laporan_Kenneth29.pdf'),pdf);
  });
  await scenario('Edit recurring, paid wish delete rejection and unpaid archive preserve actual history',async()=>{
   const before=JSON.stringify((await call('GET','/transactions?period=2026-12&limit=100')).data);
   const edited=(await call('PATCH','/recurring-costs/'+salary.id_recurring_cost,{name:'Pendapatan bisnis',amount:'300000.99'})).data;
   const historical=edited.occurrences.find(o=>o.transaction_id);compare('Historical recurring name',historical.name_snapshot,'Gaji otomatis');compare('Historical recurring amount',historical.amount_snapshot,'200000.12');
   await call('POST','/recurring-costs/run',{});await call('POST','/recurring-costs/run',{});
   await call('DELETE','/wishes/'+cash.id_wish,undefined,409);
   const disposable=(await call('POST','/wishes',{name:'Disposable plan',price:'1.01',payment_method:'cash'},201)).data;
   await call('DELETE','/wishes/'+disposable.id_wish,undefined,204);
   compare('Archive paid wish preserves all actual rows',JSON.stringify((await call('GET','/transactions?period=2026-12&limit=100')).data),before);
   await call('PATCH','/transactions/'+cashTx,{nominal:'1.00'},409);await call('DELETE','/transactions/'+cashTx,undefined,409);
   await call('DELETE','/categories/'+category.id,undefined,409);
   evidence.after.cash=(await call('GET','/wishes/'+cash.id_wish)).data;
   evidence.after.wish=(await call('GET','/wishes/'+wish.id_wish)).data;
   evidence.after.recurring=(await call('GET','/recurring-costs')).data;
  });
  await scenario('Owner/date/type filters remain equal across ORM/raw, other owner hidden and month boundaries use Jakarta',async()=>{
   const otherEmail='other-k29@example.com';await call('POST','/auth/register',{name:'Other',email:otherEmail,password,konfirmasi_password:password},201);
   const other=await call('POST','/auth/login',{email:otherEmail,password});
   compare('Other owner actual rows',(await call('GET','/transactions?period=2026-12',undefined,200,{},other.accessToken)).data.length,0);
   await call('GET','/transactions?user_id='+owner.id,undefined,404,{},other.accessToken);
   for(const filters of ['type=income','type=expense&minNominal=0.01&maxNominal=100000.01','start_date=2026-12-01&end_date=2026-12-14','search=K29&sort=asc'])assert.deepEqual(await call('GET','/transactions?'+filters+'&mode=orm'),await call('GET','/transactions?'+filters+'&mode=raw'));
   const row=await db.Transaction.findByPk(salary.occurrences[0].transaction_id);compare('Dec 1 WIB UTC instant',row.createdAt.toISOString(),'2026-11-30T17:00:00.000Z');
   compare('Prior month excludes Dec 1 financial income',(await call('GET','/transactions/summary?period=2026-11')).data.income,'0.00');
   const walletBefore=await db.TokenLedger.count({where:{user_id:owner.id}});await call('GET','/recommendations/free',undefined,410);compare('Removed tips never debit token',await db.TokenLedger.count({where:{user_id:owner.id}}),walletBefore);
  });
  await scenario('Large aggregate remains exact beyond a single DECIMAL amount',async()=>{
   await expense('expense','9999999999999.99');compare('Large aggregate summary',(await call('GET','/transactions/summary?period=2026-12')).data.expense,FIX.large_aggregate_expense);
   compare('Large aggregate report',(await call('GET','/reports/expenses?startDate=2026-12-01&endDate=2026-12-31')).data.total,FIX.large_aggregate_expense);
  });
  evidence.status=evidence.checks.every(x=>x.status==='passed')?'passed':'failed';
 }finally{
  evidence.status=evidence.status||'failed';fs.writeFileSync(path.join(out,'actual-mysql.json'),JSON.stringify(evidence,null,2)+'\n');
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}if(db)await db.sequelize.close();await connection.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await connection.end();
 }
});
