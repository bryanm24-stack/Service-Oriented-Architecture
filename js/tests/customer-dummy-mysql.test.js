const test=require('node:test'),assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
test('Ten customer fixtures are atomic, isolated, usable and repeatable',{skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000},async t=>{
 const database='soa_test_customer_dummy_'+randomBytes(6).toString('hex');
 Object.assign(process.env,{DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',NODE_ENV:'development',MIDTRANS_ENVIRONMENT:'sandbox',MIDTRANS_SERVER_KEY:'',GEMINI_API_KEY:'',JWT_ACCESS_SECRET:randomBytes(48).toString('hex')});
 const mysql=require('mysql2/promise');const admin=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 let db,server;const report={checks:[],provider_calls:0};
 const scenario=(name,fn)=>t.test(name,async()=>{try{await fn();report.checks.push({name,status:'passed'});}catch(e){report.checks.push({name,status:'failed',message:e.message});throw e;}});
 try{
  await require('../scripts/migrate')();db=require('../src/models');
  const {seedCustomerDummy}=require('../scripts/seed-customer-dummy');const {CUSTOMER_PROFILES,conversationsFor}=require('../src/services/demoCustomer');const {hashPassword,verifyPassword}=require('../src/utils/password');
  t.mock.method(require('axios'),'request',()=>{report.provider_calls++;throw Error('No external calls from fixtures');});
  const counts=()=>Promise.all([db.User,db.Category,db.Transaction,db.Wish,db.WishSaving,db.WishPayment,db.InstallmentSchedule,db.RecurringCost,db.RecurringOccurrence,db.TokenPurchase,db.TokenLedger,db.TokenWallet,db.AIUsage,db.TokenBundle,db.AISubscription].map(m=>m.count({paranoid:false})));
  await scenario('Production environment is rejected without any fixture writes',async()=>{
   const before=await counts();process.env.NODE_ENV='production';try{await assert.rejects(()=>seedCustomerDummy(),/development/);}finally{process.env.NODE_ENV='development';}assert.deepEqual(await counts(),before);
  });
  await scenario('Collision with an ordinary account halfway through the batch preserves it and rolls back earlier owners',async()=>{
   const user=await db.User.create({name:'Existing person',email:CUSTOMER_PROFILES[4].email,password:await hashPassword('KeepMyPassword!'),role:'user'});const before=await counts();
   await assert.rejects(()=>seedCustomerDummy({asOf:'2026-12-15'}),/sudah digunakan/);assert.deepEqual(await counts(),before);assert(await verifyPassword('KeepMyPassword!',(await db.User.scope('withPassword').findByPk(user.id)).password));await user.destroy({force:true});
  });
  await scenario('Failure after several completed fixtures rolls back the entire batch',async()=>{
   const before=await counts();let n=0;db.TokenWallet.addHook('beforeCreate','batch-failure',()=>{if(++n===7)throw Error('Controlled batch failure');});
   try{await assert.rejects(()=>seedCustomerDummy({asOf:'2026-12-15'}),/Controlled batch failure/);}finally{db.TokenWallet.removeHook('beforeCreate','batch-failure');}assert.deepEqual(await counts(),before);
  });
  let result;
  await scenario('Ten hashed-password customer accounts contain all local feature examples with balanced tokens',async()=>{
   result=await seedCustomerDummy({asOf:'2026-12-15'});assert.equal(result.created,10);assert.equal(result.preserved,0);
   for(const account of result.accounts){
    const user=await db.User.scope('withPassword').findByPk(account.user_id);assert.equal(user.role,'user');assert(await verifyPassword('12345678',user.password));assert.notEqual(user.password,'12345678');
    assert.equal(await db.Wish.count({where:{user_id:user.id}}),9);assert.equal(await db.WishSaving.count({where:{user_id:user.id}}),9);assert.equal(await db.WishSaving.count({where:{user_id:user.id,direction:'withdrawal'}}),1);
    const wishes=await db.Wish.findAll({where:{user_id:user.id}});assert.equal(wishes.filter(w=>w.status==='paid').length,2);assert(wishes.some(w=>w.payment_method==='installment'&&Number(w.interest_rate)===0));
    const rule=await db.RecurringCost.findOne({where:{user_id:user.id,demo_key:'customer-v1:past-internet'}});const occurrence=await db.RecurringOccurrence.findOne({where:{recurring_cost_id:rule.id_recurring_cost}});const tx=await db.Transaction.findByPk(occurrence.transaction_id);assert.equal(tx.recurring_occurrence_id,occurrence.id_occurrence);assert.equal(tx.id_user,user.id);
    const rows=await db.TokenLedger.findAll({where:{user_id:user.id}});const balance=rows.reduce((sum,r)=>sum+(r.entry_type==='credit'?BigInt(r.amount):r.entry_type==='debit'?-BigInt(r.amount):0n),0n);const wallet=await db.TokenWallet.findByPk(user.id);assert.equal(String(wallet.available_tokens),String(balance));assert.equal(String(balance),'56610');assert.equal(String(wallet.reserved_tokens),'0');
    const paid=await db.TokenPurchase.findOne({where:{user_id:user.id,status:'paid'}});assert.equal(paid.provider_transaction_id,null);assert(paid.provider_response.is_demo);assert(await db.TokenLedger.findOne({where:{token_purchase_id:paid.id,user_id:user.id}}));const sub=await db.AISubscription.findOne({where:{user_id:user.id}});assert.equal(sub.status,'cancelled');assert.equal(sub.provider_subscription_id,null);assert(await db.TokenPurchase.findOne({where:{ai_subscription_id:sub.id,purchase_type:'subscription',status:'cancelled'}}));
    const chats=await conversationsFor(user);assert.equal(chats.length,6);const usageIds=new Set((await db.AIUsage.findAll({where:{user_id:user.id}})).map(x=>String(x.id)));assert(chats.every(c=>usageIds.has(c.messages[0].usage.id)));
   }
   assert.equal(new Set((await db.User.scope('withPassword').findAll({where:{email:CUSTOMER_PROFILES.map(p=>p.email)}})).map(u=>u.password)).size,10);assert.equal(report.provider_calls,0);
  });
  server=require('../index').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/api/v1';const tokens=[];
  await scenario('All ten accounts can log in, see owner-only AI history, and retrieve their dashboard/PDF',async()=>{
   for(const profile of CUSTOMER_PROFILES){const r=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:profile.email,password:'12345678'})});assert.equal(r.status,200);const body=await r.json();assert.equal(body.user.password,undefined);assert.equal(body.demo_chats.length,6);tokens.push(body.accessToken);
    const headers={Authorization:'Bearer '+body.accessToken};const summary=await fetch(base+'/transactions/summary?period=2026-12',{headers});assert.equal(summary.status,200);const pdf=await fetch(base+'/reports/expenses/pdf?startDate=2026-12-01&endDate=2026-12-31',{headers});assert.equal(pdf.status,200);assert((await pdf.text()).startsWith('%PDF-'));
   }
   const otherWish=await db.Wish.findOne({where:{user_id:result.accounts[1].user_id}});const denied=await fetch(base+'/wishes/'+otherWish.id_wish,{headers:{Authorization:'Bearer '+tokens[0]}});assert.equal(denied.status,404);
  });
  await scenario('Repeated and concurrent batches preserve password edits and do not duplicate any financial rows',async()=>{
   const user=await db.User.findByPk(result.accounts[0].user_id);await user.update({name:'User edited name',password:await hashPassword('ChangedPassword!')});const before=await counts();
   const repeat=await Promise.all([seedCustomerDummy({asOf:'2027-01-01'}),seedCustomerDummy({asOf:'2026-12-15'})]);assert(repeat.every(r=>r.created===0&&r.preserved===10));assert.deepEqual(await counts(),before);const saved=await db.User.scope('withPassword').findByPk(user.id);assert.equal(saved.name,'User edited name');assert(await verifyPassword('ChangedPassword!',saved.password));assert.equal(report.provider_calls,0);
  });
  report.status=report.checks.every(c=>c.status==='passed')?'passed':'failed';report.accounts=result;
 }finally{
  const fs=require('node:fs'),path=require('node:path');const out=path.join(__dirname,'../../evidence/customer-dummy');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify(report,null,2)+'\n');
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}if(db)await db.sequelize.close();await admin.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await admin.end();
 }
});
