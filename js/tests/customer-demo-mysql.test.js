const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
test('Customer demo: hashed password, existing-account protection, rollback, AI ledger consistency and isolated chat hydration',{
 skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000,
},async t=>{
 const database='soa_test_customer_'+randomBytes(6).toString('hex');
 Object.assign(process.env,{DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex'),MIDTRANS_ENVIRONMENT:'sandbox',NODE_ENV:'development'});
 const mysql=require('mysql2/promise');const admin=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 let db,server;const report={date:'2026-12-15',checks:[],provider_calls:0};
 const scenario=(name,fn)=>t.test(name,async()=>{try{await fn();report.checks.push({name,status:'passed'});}catch(error){report.checks.push({name,status:'failed',message:error.message});throw error;}});
 try{
  await require('../scripts/migrate')();db=require('../src/models');
  const {seedCustomerDemo,EMAIL,PASSWORD}=require('../scripts/seed-customer-demo');
  const {verifyPassword,hashPassword}=require('../src/utils/password');
  const axios=require('axios');t.mock.method(axios,'request',()=>{report.provider_calls++;throw Error('Seeder may not contact external providers');});
  await scenario('Production refuses execution, including a misleading test flag',async()=>{
   process.env.NODE_ENV='production';await assert.rejects(()=>seedCustomerDemo({allowTest:true}),/development/);process.env.NODE_ENV='development';
   process.env.MIDTRANS_ENVIRONMENT='production';await assert.rejects(()=>seedCustomerDemo(),/sandbox/);process.env.MIDTRANS_ENVIRONMENT='sandbox';
  });
  await scenario('An existing real account with the same email is never overwritten',async()=>{
   const existing=await db.User.create({name:'Real customer',email:EMAIL,role:'user',password:await hashPassword('ExistingPassword2026!')});
   const before=(await db.User.scope('withPassword').findByPk(existing.id)).password;
   await assert.rejects(()=>seedCustomerDemo(),/sudah digunakan/);assert.equal((await db.User.scope('withPassword').findByPk(existing.id)).password,before);
   assert.equal(await db.Transaction.count(),0);assert.equal(await db.TokenLedger.count(),0);await existing.destroy({force:true});
  });
  await scenario('Failure at the final wallet write rolls the entire fixture back',async()=>{
   const models=[db.User,db.Wish,db.TokenLedger,db.TokenBundle,db.AIUsage];
   const before=await Promise.all(models.map(m=>m.count({paranoid:false})));
   db.TokenWallet.addHook('beforeCreate','fail-customer-wallet',()=>{throw Error('Controlled fixture rollback');});
   try{await assert.rejects(()=>seedCustomerDemo({asOf:'2026-12-15'}),/Controlled fixture rollback/);}finally{db.TokenWallet.removeHook('beforeCreate','fail-customer-wallet');}
   assert.deepEqual(await Promise.all(models.map(m=>m.count({paranoid:false}))),before);
   assert.equal(await db.User.findOne({where:{email:EMAIL},paranoid:false}),null);
  });
  const other=await db.User.create({name:'Existing untouched owner',email:'real-owner@example.com',password:await hashPassword('ExistingPassword2026!'),role:'user'});
  const ownCategory=await db.Category.create({user_id:other.id,name:'Private unchanged category'});
  await db.Transaction.create({id_user:other.id,id_category:ownCategory.id,nominal:'123.45',type:'expense',catatan:'Existing data'});
  const snapshot=JSON.stringify((await db.User.scope('withPassword').findByPk(other.id)).toJSON());
  let seeded,customer;
  await scenario('Create a new ordinary customer with the requested scrypt password and rich data',async()=>{
   seeded=await seedCustomerDemo({asOf:'2026-12-15'});assert.equal(seeded.created,true);assert.equal(seeded.simulated_ai_completed,6);assert.equal(seeded.simulated_ai_failed,1);
   customer=await db.User.scope('withPassword').findByPk(seeded.user_id);assert.equal(customer.role,'user');assert.notEqual(customer.password,PASSWORD);assert(await verifyPassword('12345678',customer.password));
   assert.equal(await db.Wish.count({where:{user_id:customer.id}}),7);assert.equal(await db.WishSaving.count({where:{user_id:customer.id}}),7);
   assert.equal(await db.RecurringCost.count({where:{user_id:customer.id}}),3);assert.equal(report.provider_calls,0);
   assert.equal(JSON.stringify((await db.User.scope('withPassword').findByPk(other.id)).toJSON()),snapshot);assert.equal(await db.Transaction.count({where:{id_user:other.id}}),1);
  });
  await scenario('AI credit minus usage matches the wallet and every completed usage debit',async()=>{
   const wallet=await db.TokenWallet.findByPk(customer.id);assert.equal(String(wallet.available_tokens),String(50000-seeded.token_used));assert.equal(String(wallet.reserved_tokens),'0');
   const usages=await db.AIUsage.findAll({where:{user_id:customer.id,status:'completed'}});
   for(const usage of usages){assert.equal(Number(usage.input_tokens)+Number(usage.output_tokens),Number(usage.actual_tokens));
    const debit=await db.TokenLedger.findOne({where:{user_id:customer.id,event_key:'ai:'+usage.id+':debit'}});assert.equal(String(debit.amount),String(usage.actual_tokens));}
   const orders=await db.TokenPurchase.findAll({where:{user_id:customer.id}});assert.equal(orders.length,3);assert(orders.every(x=>['cancelled','expired','failed'].includes(x.status)&&!x.provider_transaction_id));
   assert.equal(await db.AISubscription.count({where:{user_id:customer.id}}),0);
  });
  server=require('../index').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const call=async(method,path,body,access)=>{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1'+path,{method,headers:{'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:body===undefined?undefined:JSON.stringify(body)});const value=response.status===204?null:await response.json();return {status:response.status,body:value};};
  let access;
  await scenario('Login loads only this owner simulated chats, with no password in its response',async()=>{
   const result=await call('POST','/auth/login',{email:EMAIL,password:PASSWORD});assert.equal(result.status,200);access=result.body.accessToken;
   assert.equal(result.body.user.password,undefined);assert.equal(result.body.demo_chats.length,6);assert(result.body.demo_chats.every(chat=>chat.is_demo&&chat.messages[0].answer.includes('simulasi')));
   const another=await call('POST','/auth/login',{email:other.email,password:'ExistingPassword2026!'});assert.equal(another.status,200);assert.equal(another.body.demo_chats,undefined);
   const key=await call('POST','/ai/api-key',{name:'Demo fixture test'},access);assert.equal(key.status,201);
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/ai/usage-summary?period=2026-12',{headers:{Authorization:'Bearer '+access,'X-API-Key':key.body.data.api_key}});const data=await response.json();assert.equal(response.status,200);assert.equal(data.data.ledger_matches,true);assert.equal(data.data.total_tokens,seeded.token_used);
  });
  await scenario('Repeated and concurrent seed requests preserve changed password and modified data',async()=>{
   await customer.update({name:'Renamed customer',password:await hashPassword('ChangedPassword2026!')});
   const before={users:await db.User.count(),transactions:await db.Transaction.count(),wishes:await db.Wish.count(),usage:await db.AIUsage.count(),ledger:await db.TokenLedger.count(),wallet:(await db.TokenWallet.findByPk(customer.id)).available_tokens};
   const results=await Promise.all([seedCustomerDemo({asOf:'2026-12-15'}),seedCustomerDemo({asOf:'2027-01-15'})]);assert(results.every(r=>!r.created));
   assert.deepEqual({users:await db.User.count(),transactions:await db.Transaction.count(),wishes:await db.Wish.count(),usage:await db.AIUsage.count(),ledger:await db.TokenLedger.count(),wallet:(await db.TokenWallet.findByPk(customer.id)).available_tokens},before);
   const saved=await db.User.scope('withPassword').findByPk(customer.id);assert.equal(saved.name,'Renamed customer');assert(await verifyPassword('ChangedPassword2026!',saved.password));assert.equal(report.provider_calls,0);
  });
  report.status=report.checks.every(c=>c.status==='passed')?'passed':'failed';report.fixture=seeded;
 }finally{
  const fs=require('node:fs'),path=require('node:path');const out=path.join(__dirname,'../../evidence/customer-demo');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify(report,null,2)+'\n');
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}if(db)await db.sequelize.close();await admin.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await admin.end();
 }
});
