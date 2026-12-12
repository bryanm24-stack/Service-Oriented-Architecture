'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {addPeriod,onOrAfter}=require('../src/services/recurringCalendar');

test('Automatic calendar: arbitrary cadence, leap anchor and pause alignment',()=>{
  assert.equal(addPeriod('2026-12-31','daily',2),'2027-01-02');
  assert.equal(addPeriod('2026-12-25','weekly',2),'2027-01-08');
  assert.equal(addPeriod('2024-01-31','monthly',2,31),'2024-03-31');
  assert.equal(addPeriod('2024-02-29','yearly',4,29),'2028-02-29');
  assert.equal(onOrAfter({next_due_date:'2026-01-31',due_day:31,interval:'monthly',interval_every:3},'2026-05-01'),'2026-07-31');
  assert.equal(onOrAfter({next_due_date:'2026-12-01',due_day:1,interval:'weekly',interval_every:2},'2026-12-12'),'2026-12-15');
});

test('Automatic recurring: real InnoDB, HTTP, worker, immutable history and demo idempotence',{
  skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000,
},async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,12,5)});
  const name='soa_test_auto_'+randomBytes(6).toString('hex');
  Object.assign(process.env,{DB_NAME:name,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex'),SQL_LOG:'false'});
  const mysql=require('mysql2/promise');
  const admin=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
  let db,server,token,owner,category;
  const evidence={date:'2026-12-12',mode:'Real MariaDB/InnoDB + HTTP; fake business clock only; no payment/AI provider',checks:[],comparisons:[]};
  const compare=(label,actual,expected)=>{evidence.comparisons.push({label,expected,actual,pass:actual===expected});assert.equal(actual,expected,label);};
  const scenario=(title,fn)=>t.test(title,async()=>{try{await fn();evidence.checks.push({name:title,status:'passed'});}catch(e){evidence.checks.push({name:title,status:'failed',message:e.message});throw e;}});
  let refreshSession;
  const now=async(y,m,d)=>{t.mock.timers.setTime(Date.UTC(y,m-1,d,5));if(refreshSession)await refreshSession();};
  try{
    await require('../scripts/migrate')();await require('../scripts/migrate')();
    db=require('../src/models');server=require('../index').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
    const origin='http://127.0.0.1:'+server.address().port;
    const call=async(method,url,body,status=200,access=token)=>{
      const res=await fetch(origin+'/api/v1'+url,{method,headers:{'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      const bytes=Buffer.from(await res.arrayBuffer());const value=res.headers.get('content-type')?.includes('pdf')?bytes:bytes.length?JSON.parse(bytes):null;
      assert.equal(res.status,status,method+' '+url+' '+(Buffer.isBuffer(value)?'<PDF>':JSON.stringify(value)));return value;
    };
    const account=async suffix=>{
      const email=suffix+'@auto.example.com',password=randomUUID();
      const u=(await call('POST','/auth/register',{name:'Controlled '+suffix,email,password,konfirmasi_password:password},201,null)).user;
      const a=await call('POST','/auth/login',{email,password},200,null);
      const c=(await call('POST','/categories',{name:'Automatic '+suffix,scope:'personal'},201,a.accessToken)).data;
      return {token:a.accessToken,user:u,category:c,email,password};
    };
    const main=await account('main');({token,user:owner,category}=main);
    refreshSession=async()=>{token=(await call('POST','/auth/login',{email:main.email,password:main.password},200,null)).accessToken;};
    const create=async data=>(await call('POST','/recurring-costs',{name:'Salary',type:'income',amount:'5000000.00',category_id:category.id,interval:'monthly',interval_every:1,start_date:'2026-12-01',next_due_date:'2026-12-01',...data},201)).data;
    let salary,electric;
    await scenario('Expected totals fixed before calls: salary, expense, tiny decimals and every 2 months',async()=>{
      salary=await create({});electric=await create({name:'Token listrik',type:'expense',amount:'500000.00',interval_every:2,start_date:'2026-12-10',next_due_date:'2026-12-10'});
      compare('Default mode',salary.execution_mode,'automatic');
      compare('Income due recorded',salary.occurrences.filter(o=>o.transaction_id).length,1);
      compare('Electric next canonical date',electric.next_due_date,'2027-02-10');
      for(const [type,nominal]of [['income','0.01'],['expense','100000.03'],['expense','0.02']])await call('POST','/transactions',{type,nominal,id_category:category.id,catatan:'Controlled decimal'},201);
      const dash=(await call('GET','/dashboard/summary?period=2026-12')).data;
      compare('Dashboard income',dash.income,'5000000.01');compare('Dashboard expense',dash.expense,'600000.05');compare('Dashboard surplus',dash.difference,'4399999.96');
      const budget=(await call('POST','/budgets',{year:2026,month:12,budget_categories:[{category_id:category.id,allocated_amount:'1000000.00'}]},201)).data;
      const budgetSummary=(await call('GET','/budgets/'+budget.budget_id+'/summary')).data;
      compare('Budget actual expense',budgetSummary.total_spent,'600000.05');compare('Budget remaining',budgetSummary.total_remaining,'399999.95');
      const tips=(await call('GET','/recommendations/free?period=2026-12&income_confirmed=true&commitments_confirmed=true')).data;
      compare('Tips expense',tips.expense,'600000.05');compare('Pending future income excluded from commitments',tips.unpaid_commitments,'0.00');
      const orm=await call('GET','/transactions?period=2026-12&limit=100');const raw=await call('GET','/transactions?mode=raw&period=2026-12&limit=100');
      assert.deepEqual(orm,raw);compare('ORM/raw identical entries',orm.data.length,5);
      const report=(await call('GET','/reports/expenses?startDate=2026-12-01&endDate=2026-12-31')).data;
      compare('PDF dataset expense total',report.total,'600000.05');compare('PDF dataset count',report.count,3);
      assert.equal((await call('GET','/reports/expenses/pdf?startDate=2026-12-01&endDate=2026-12-31')).subarray(0,5).toString(),'%PDF-');
      const row=await db.Transaction.findByPk(salary.occurrences[0].transaction_id);
      compare('WIB date stored in UTC instant',row.createdAt.toISOString(),'2026-11-30T17:00:00.000Z');assert(row.recorded_at);assert(row.is_automatic);
      evidence.financial_snapshot={dashboard:dash,budget:budgetSummary,tips,report};
    });
    await scenario('Run twice and concurrent workers do not duplicate income or expense',async()=>{
      const before=await db.Transaction.count({where:{id_user:owner.id}});
      const runs=await Promise.all([call('POST','/recurring-costs/run',{}),call('POST','/recurring-costs/run',{})]);
      compare('Parallel runs after create',runs.reduce((n,r)=>n+r.data.processed,0),0);
      compare('Transaction count unchanged',await db.Transaction.count({where:{id_user:owner.id}}),before);
      const other=await account('other');await call('GET','/recurring-costs/'+salary.id_recurring_cost,undefined,404,other.token);
    });
    await scenario('Edit salary to business and amount; original income snapshot remains intact',async()=>{
      const url='/recurring-costs/'+salary.id_recurring_cost;
      await call('PATCH',url,{name:'Pendapatan bisnis',amount:'6000000.01'});
      await now(2027,1,1);await call('POST','/recurring-costs/run',{});
      const rule=(await call('GET',url)).data;const history=rule.occurrences.filter(o=>o.transaction_id);
      compare('Original salary name',history[0].name_snapshot,'Salary');compare('Original salary amount',history[0].amount_snapshot,'5000000.00');
      compare('Next name',history[1].name_snapshot,'Pendapatan bisnis');compare('Next amount',history[1].amount_snapshot,'6000000.01');
      const jan=(await call('GET','/dashboard/summary?period=2027-01')).data;compare('January income',jan.income,'6000000.01');
      await call('PATCH','/transactions/'+history[0].transaction_id,{nominal:'1.00'},409);
      await call('DELETE','/transactions/'+history[0].transaction_id,undefined,409);
      await call('PATCH',url,{type:'expense',amount:'10.01'});
      const reloaded=(await call('GET',url)).data;compare('Historical type unchanged',reloaded.occurrences.find(o=>o.transaction_id).type_snapshot,'income');
      compare('Future type changed',reloaded.occurrences.find(o=>!o.transaction_id).type_snapshot,'expense');
    });
    await scenario('Pause skips missed months; resume and delete keep actual transactions',async()=>{
      const url='/recurring-costs/'+salary.id_recurring_cost;
      await now(2027,1,2);await call('PATCH',url+'/status',{status:'paused'});
      await now(2027,4,15);await call('POST','/recurring-costs/run',{});
      await call('PATCH',url+'/status',{status:'active'});
      compare('Resume keeps canonical month day', (await call('GET',url)).data.next_due_date,'2027-05-01');
      compare('No charges for paused months',(await call('GET',url)).data.occurrences.filter(o=>o.transaction_id).length,2);
      await now(2027,5,2);await call('DELETE',url,undefined,204);
      const archived=(await call('GET',url)).data;assert(archived.deletedAt);
      compare('Due settled once before deletion',archived.occurrences.filter(o=>o.transaction_id).length,3);
      await call('POST','/recurring-costs/run',{});
      compare('Archive still available with income history',(await call('GET',url)).data.occurrences[0].amount_snapshot,'5000000.00');
      await call('DELETE','/recurring-costs/'+electric.id_recurring_cost,undefined,204);
    });
    await scenario('Failed occurrence write rolls back inserted transaction and cursor; retry parallel inserts once',async()=>{
      await now(2026,12,12);
      const rollback=await db.RecurringCost.create({user_id:owner.id,category_id:category.id,name:'Rollback automatic',type:'income',execution_mode:'automatic',amount:'0.02',interval:'monthly',interval_every:1,start_date:'2026-12-12',next_due_date:'2026-12-12',end_date:'2026-12-12',due_day:12});
      const before=await db.Transaction.count({where:{id_user:owner.id}});
      db.RecurringOccurrence.addHook('beforeUpdate','fail-auto',o=>{if(o.status==='paid')throw Error('controlled failure after transaction insert');});
      try{await call('POST','/recurring-costs/run',{},500);}finally{db.RecurringOccurrence.removeHook('beforeUpdate','fail-auto');}
      compare('Rollback inserted transaction count',await db.Transaction.count({where:{id_user:owner.id}}),before);
      compare('Rollback cursor',(await rollback.reload()).next_due_date,'2026-12-12');
      compare('Rollback occurrence insert',await db.RecurringOccurrence.count({where:{recurring_cost_id:rollback.id_recurring_cost}}),0);
      const results=await Promise.all([call('POST','/recurring-costs/run',{}),call('POST','/recurring-costs/run',{})]);
      compare('Parallel retry processed exactly one',results.reduce((n,r)=>n+r.data.processed,0),1);
      const entries=await db.RecurringOccurrence.findAll({where:{recurring_cost_id:rollback.id_recurring_cost}});compare('Retry occurrence count',entries.length,1);
      compare('Retry transaction count',await db.Transaction.count({where:{recurring_occurrence_id:entries[0].id_occurrence}}),1);
      evidence.rollback={transaction_count_before:before,transaction_count_after_failed:before,retry_processed:1,transaction_id:entries[0].transaction_id};
    });
    await scenario('Compatibility migration requires review and never retroactively posts old unpaid history',async()=>{
      const legacy=await create({name:'Legacy unpaid',execution_mode:'confirmation',type:'expense',amount:'7.77',start_date:'2026-12-01',next_due_date:'2026-12-01'});
      const before=await db.Transaction.count({where:{id_user:owner.id}});
      const url='/recurring-costs/'+legacy.id_recurring_cost;
      await call('PATCH',url,{execution_mode:'automatic',name:'Reviewed business income',type:'income'});
      const rule=(await call('GET',url)).data;
      compare('No legacy unpaid converted to actual',await db.Transaction.count({where:{id_user:owner.id}}),before);
      compare('Past unrecorded confirmation discarded',rule.occurrences.filter(o=>o.due_date<='2026-12-12').length,0);
      compare('Reviewed future snapshot',rule.occurrences[0].type_snapshot,'income');
      await call('DELETE',url,undefined,204);
    });
    await scenario('Owned preview preserves day 31 when February cursor has clamped; cannot inspect another owner',async()=>{
      const rule=await create({name:'Month end',start_date:'2027-01-31',next_due_date:'2027-01-31'});
      // A stored rule's cursor reached a short month; the original anchor remains 31.
      await db.RecurringCost.update({next_due_date:'2027-02-28'},{where:{id_recurring_cost:rule.id_recurring_cost}});
      const input={rule_id:rule.id_recurring_cost,name:rule.name,type:'income',amount:rule.amount,category_id:category.id,interval:'monthly',interval_every:1,start_date:'2027-01-31',next_due_date:'2027-02-28'};
      const preview=await call('POST','/recurring-costs/preview',input);
      assert.deepEqual(preview.data.slice(0,3).map(x=>x.due_date),['2027-02-28','2027-03-31','2027-04-30']);
      const other=await account('preview-other');await call('POST','/recurring-costs/preview',input,404,other.token);
      await call('DELETE','/recurring-costs/'+rule.id_recurring_cost,undefined,204);
    });
    await scenario('Moved pending date is processed even before canonical cursor; large decimal remains exact',async()=>{
      const rule=await db.RecurringCost.create({user_id:owner.id,category_id:category.id,name:'Moved large income',type:'income',execution_mode:'automatic',amount:'9999999999999.99',interval:'monthly',interval_every:1,start_date:'2026-12-01',next_due_date:'2027-01-12',due_day:12});
      const occurrence=await db.RecurringOccurrence.create({recurring_cost_id:rule.id_recurring_cost,scheduled_for:'2027-01-12',due_date:'2026-12-12',type_snapshot:'income',name_snapshot:'Moved large income',category_id_snapshot:category.id,amount_snapshot:'9999999999999.99'});
      await call('POST','/recurring-costs/run',{});
      const entry=await occurrence.reload();assert(entry.transaction_id);
      compare('Large automatic amount',(await db.Transaction.findByPk(entry.transaction_id)).nominal,'9999999999999.99');
      await call('POST','/recurring-costs/run',{});
      compare('Moved occurrence posted only once',await db.Transaction.count({where:{recurring_occurrence_id:entry.id_occurrence}}),1);
      await call('DELETE','/recurring-costs/'+rule.id_recurring_cost,undefined,204);
    });
    await scenario('Actual background worker catches up 32 days across batches without manual endpoint',async()=>{
      const person=await account('worker');
      const rule=await db.RecurringCost.create({user_id:person.user.id,category_id:person.category.id,name:'Offline daily',type:'expense',execution_mode:'automatic',amount:'0.01',interval:'daily',interval_every:1,start_date:'2026-11-01',next_due_date:'2026-11-01',end_date:'2026-12-02',due_day:1});
      require('../src/services/recurringRunner').start(server);
      const deadline=performance.now()+7000;
      while(performance.now()<deadline && await db.Transaction.count({where:{id_user:person.user.id}})<32)await new Promise(r=>setTimeout(r,100));
      compare('Worker startup + bounded catchup',await db.Transaction.count({where:{id_user:person.user.id}}),32);
      const entries=await db.RecurringOccurrence.findAll({where:{recurring_cost_id:rule.id_recurring_cost}});compare('Unique worker occurrence count',entries.length,32);
      compare('Original earliest financial date',entries.map(o=>o.due_date).sort()[0],'2026-11-01');
    });
    await scenario('Demo accounts, private categories, wallets, wishes and seeding twice without duplication',async()=>{
      const {seedDemo,ACCOUNTS,PASSWORD}=require('../scripts/seed-demo');
      const first=await seedDemo({allowTest:true,asOf:'2026-12-12'});
      compare('Fresh demo accounts',first.counts.accounts,4);compare('Fresh demo rules',first.counts.rules,24);
      const snapshots=async()=>Object.fromEntries(await Promise.all(['User','Transaction','RecurringCost','RecurringOccurrence','Wish','WishPayment','TokenLedger','TokenPurchase','Budget','BudgetCategory'].map(async k=>[k,await db[k].count({paranoid:false})])));
      const before=await snapshots();const second=await seedDemo({allowTest:true,asOf:'2026-12-12'});assert.deepEqual(await snapshots(),before);
      compare('Second seed added accounts',second.counts.accounts,0);compare('Second seed added manual transactions',second.counts.manual_transactions,0);compare('Second seed added rules',second.counts.rules,0);
      for(const a of ACCOUNTS){
        const login=await call('POST','/auth/login',{email:a.email,password:PASSWORD},200,null);assert.equal(login.user.role,a.role);
        const me=await db.User.findOne({where:{email:a.email}});assert.equal(await db.Category.count({where:{user_id:me.id}}),10);
        const laptop=await db.Wish.findOne({where:{user_id:me.id,demo_key:'v2:laptop'}});
        const payments=await db.WishPayment.findAll({where:{wish_id:laptop.id_wish}});
        assert.deepEqual(payments.map(p=>p.payment_type).sort(),['down_payment','installment']);
        assert.equal(await db.InstallmentSchedule.count({where:{wish_id:laptop.id_wish,status:'paid'}}),1);
        const wallet=await db.TokenWallet.findByPk(me.id);assert.equal(String(wallet.available_tokens),'10000');
      }
      evidence.demo={first:first.counts,second:second.counts,counts:before};
    });
    evidence.status=evidence.checks.every(x=>x.status==='passed')?'passed':'failed';
  }finally{
    if(!evidence.status)evidence.status='failed';
    const out=path.join(__dirname,'../../evidence/automatic-recurring');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'actual-mysql.json'),JSON.stringify(evidence,null,2)+'\n');
    if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
    if(db)await db.sequelize.close();await admin.query('DROP DATABASE IF EXISTS '+mysql.escapeId(name));await admin.end();
  }
});
