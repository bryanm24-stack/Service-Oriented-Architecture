const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { finishUrl } = require('../src/services/paymentPolicy');

test('Finish callback returns to the same order and rejects unsafe production URL', () => {
  const id='SOA-'+randomUUID();
  assert.equal(finishUrl(id,{MIDTRANS_ENVIRONMENT:'sandbox',MIDTRANS_FINISH_URL:'http://127.0.0.1:8000/app/token-purchases?transaction_status=settlement'}),'http://127.0.0.1:8000/app/token-purchases/'+id);
  assert.throws(()=>finishUrl(id,{MIDTRANS_ENVIRONMENT:'production',MIDTRANS_FINISH_URL:'http://shop.example.com/app/token-purchases'}),error=>error.status===503);
});

test('Automatic payments and personal categories: real DB, owners, migrations and no manual sync click', {skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000},async t=>{
  const mysql=require('mysql2/promise'),axios=require('axios');
  const database='soa_auto_categories_'+randomBytes(6).toString('hex');
  Object.assign(process.env,{DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex'),MIDTRANS_ENVIRONMENT:'sandbox',MIDTRANS_SERVER_KEY:'SB-Mid-server-automatic-test-only',MIDTRANS_AUTO_SYNC:'true'});
  const connection=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
  const db=require('../src/models'),adapter=axios.defaults.adapter,statuses=new Map();let server,workers=[];
  axios.defaults.adapter=async config=>{
    const id=decodeURIComponent(new URL(config.url).pathname.split('/')[2]);
    return {status:200,config,data:statuses.get(id)||[...statuses.values()].find(row=>row.transaction_id===id)||{status_code:'404'}};
  };
  try{
    const migrate=require('../scripts/migrate');await migrate();
    await connection.query('USE '+mysql.escapeId(database));
    const category=await db.Category.findOne({where:{name:'Makanan',user_id:null}});
    await category.update({icon:'keep-legacy-icon'});
    await connection.query('ALTER TABLE categories DROP FOREIGN KEY fk_category_owner, DROP INDEX uq_category_owner_name, DROP COLUMN user_id');
    await connection.query('ALTER TABLE token_purchases DROP INDEX idx_purchase_auto_check, DROP COLUMN payment_checked_at');
    await migrate();await migrate();
    assert.equal((await db.Category.findByPk(category.id)).icon,'keep-legacy-icon');assert.equal(await db.Category.count(),25);
    server=require('../index').listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api/v1`,calls=[];
    const call=async(method,route,body,token,expected,key)=>{
      calls.push(method+' '+route);
      const response=await fetch(base+route,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(key?{'Idempotency-Key':key}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      const raw=await response.text(),result=raw?JSON.parse(raw):null;assert.equal(response.status,expected,`${method} ${route}: ${raw}`);return result;
    };
    const login=async name=>{
      const values={name,email:name+'@example.com',password:'AutomaticPass2026!',konfirmasi_password:'AutomaticPass2026!'};
      const registered=await call('POST','/auth/register',values,null,201);
      const logged=await call('POST','/auth/login',{email:values.email,password:values.password},null,200);return {id:registered.user.id,token:logged.accessToken};
    };
    const a=await login('owner-a'),b=await login('owner-b'),admin=await login('category-admin');await db.User.update({role:'admin'},{where:{id:admin.id}});
    let own;
    await t.test('ordinary user creates a normalized private category; duplicate and forged owner/scope are rejected',async()=>{
      own=(await call('POST','/categories',{name:"  O'Connor   ..PATCH.. ",icon:null},a.token,201)).data;
      assert.equal(own.user_id,a.id);assert.equal(own.name,"O'Connor ..PATCH..");
      await call('POST','/categories',{name:own.name.toLowerCase()},a.token,409);
      await call('POST','/categories',{name:'Forged',user_id:b.id},a.token,400);
      await call('POST','/categories',{name:'Public attack',scope:'shared'},a.token,403);
      await call('POST','/categories',{name:own.name},b.token,201);
      await call('POST','/categories',{name:'Admin personal',scope:'personal'},admin.token,201);
      const shared=(await call('POST','/categories',{name:'Shared admin'},admin.token,201)).data;assert.equal(shared.user_id,null);
    });
    await t.test('category lists and direct access isolate users while shared defaults remain available',async()=>{
      const list=(await call('GET','/categories',undefined,b.token,200)).data;
      assert(!list.some(row=>row.id===own.id));assert(list.some(row=>row.name==='Makanan'&&row.user_id===null));
      await call('GET','/categories/'+own.id,undefined,b.token,404);
      await call('PATCH','/categories/'+own.id,{name:'Stolen'},b.token,404);
      await call('DELETE','/categories/'+own.id,undefined,b.token,404);
      await call('PATCH','/categories/'+category.id,{name:'Alter shared'},a.token,403);
    });
    await t.test('transactions budgets and recurring accept own category and reject another owner category',async()=>{
      const tx={id_category:own.id,type:'expense',nominal:'10.00',catatan:'Private category'};
      await call('POST','/transactions',tx,b.token,404);await call('POST','/transactions',tx,a.token,201);
      await call('GET','/categories/'+own.id+'/transactions',undefined,b.token,404);
      const budget={month:12,year:2026,budget_categories:[{category_id:own.id,allocated_amount:'100.00'}]};
      await call('POST','/budgets',budget,b.token,404);await call('POST','/budgets',budget,a.token,201);
      const cost={name:'Private recurring',category_id:own.id,amount:'10.00',interval:'monthly',start_date:'2026-12-01',next_due_date:'2026-12-15'};
      await call('POST','/recurring-costs',cost,b.token,404);await call('POST','/recurring-costs',cost,a.token,201);
      const template = (await call('POST', '/recurring-costs', { ...cost, category_id: category.id }, b.token, 201)).data;
      const templatePath = '/recurring-costs/' + template.id_recurring_cost;
      await call('PATCH', templatePath, { category_id: own.id }, b.token, 404);
      const saved = (await call('GET', templatePath, undefined, b.token, 200)).data;
      assert.equal(saved.category_id, category.id);
      assert(saved.occurrences.every(row => row.category_id_snapshot === category.id));
      await call('DELETE','/categories/'+own.id,undefined,a.token,409);
    });
    await t.test('manual balance is upserted once, uses only owner income/expenses and never credits tokens', async () => {
      const plan = async token => (await call('GET','/planning',undefined,token,200)).data;
      assert.equal((await plan(a.token)).account, null);
      const input = { name: 'Kas', opening_balance: '1000.05' };
      await call('PUT','/manual-account',{ ...input, user_id:b.id },a.token,400);
      await call('PUT','/manual-account',input,a.token,204); await call('PUT','/manual-account',input,a.token,204);
      await call('POST','/transactions',{ id_category:category.id, type:'income', nominal:'200.50' },a.token,201);
      await call('POST','/transactions',{ id_category:category.id, type:'expense', nominal:'999.00' },b.token,201);
      // A already recorded a 10.00 expense; B's expense is excluded.
      assert.equal((await plan(a.token)).account.current_balance,'1190.55');
      assert.equal((await plan(b.token)).account,null);
      assert.equal(await db.ManualAccount.count({ where:{user_id:a.id} }),1);
      assert.equal(await db.TokenLedger.count({ where:{user_id:a.id} }),0);
    });
    await t.test('savings goal persists manual progress, rejects other accounts and never changes money', async () => {
      const values={name:'Uang muka rumah', amount_target:'100000.00', amount_saved:'15000.00', target_month:'2032-06'};
      const created=(await call('POST','/savings-goals',values,a.token,201)).data;
      const url='/savings-goals/'+created.id;
      assert.equal(created.remaining,'85000.00');
      await call('POST','/savings-goals',{...values,amount_target:'0.00'},a.token,400);
      await call('GET',url,undefined,b.token,404);
      await call('PUT',url,values,b.token,404);
      await call('DELETE',url,undefined,b.token,404);
      assert.deepEqual((await call('GET','/planning',undefined,b.token,200)).data.goals,[]);
      const completed=await call('PUT',url,{...values,amount_saved:values.amount_target},a.token,200);
      assert.equal(completed.data.status,'reached');assert.equal(completed.data.monthly_required,'0.00');
      await migrate();assert.equal((await call('GET',url,undefined,a.token,200)).data.status,'reached');
      await call('DELETE',url,undefined,a.token,204);
      assert.equal((await call('GET','/planning',undefined,a.token,200)).data.account.current_balance,'1190.55');
    });
    await t.test('migration preserves private ownership and used category IDs on retry',async()=>{
      await migrate();const saved=await db.Category.findByPk(own.id);assert.equal(saved.user_id,a.id);assert.equal(saved.name,own.name);
      assert.equal(await db.Transaction.count({where:{id_category:own.id}}),1);
    });
    const bundle=await db.TokenBundle.create({name:'Automatic DEMO',token_quota:1000,price_idr:'15000.00',is_active:true});
    const purchase=await db.TokenPurchase.create({order_id:'SOA-'+randomUUID(),user_id:a.id,token_bundle_id:bundle.id,idempotency_key:randomUUID(),status:'pending',price_idr_snapshot:'15000.00',token_quota_snapshot:1000,bundle_name_snapshot:bundle.name,currency:'IDR',provider_response:{checkout:{token:'test-session',redirect_url:'https://app.sandbox.midtrans.com/snap/v4/redirection/test'}}});
    const body={order_id:purchase.order_id,transaction_id:randomUUID(),transaction_status:'pending',status_code:'201',gross_amount:'15000.00',currency:'IDR'};statuses.set(purchase.order_id,body);
    await t.test('background inquiry credits settlement without any sync endpoint call and pending stays unpaid',async()=>{
      const {runPaymentSync,startPaymentSync}=require('../src/services/paymentSync');
      await runPaymentSync();assert.equal((await purchase.reload()).status,'pending');assert.equal(await db.TokenLedger.count({where:{token_purchase_id:purchase.id}}),0);
      statuses.set(purchase.order_id,{...body,transaction_status:'settlement',status_code:'200'});
      workers=[startPaymentSync({intervalMs:20,initialDelayMs:0}),startPaymentSync({intervalMs:20,initialDelayMs:0})];
      for(let i=0;i<100;i++){if((await purchase.reload()).status==='paid')break;await new Promise(resolve=>setTimeout(resolve,20));}
      workers.forEach(worker=>worker.stop());
      assert.equal(purchase.status,'paid');assert.equal(String((await db.TokenWallet.findByPk(a.id)).available_tokens),'1000');assert.equal(await db.TokenLedger.count({where:{token_purchase_id:purchase.id}}),1);
      assert(!calls.some(route=>route.includes('/sync')));await runPaymentSync();assert.equal(String((await db.TokenWallet.findByPk(a.id)).available_tokens),'1000');
    });
    await t.test('background timeout never approves or alters wallet credit',async()=>{
      const waiting=await db.TokenPurchase.create({order_id:'SOA-'+randomUUID(),user_id:a.id,token_bundle_id:bundle.id,idempotency_key:randomUUID(),status:'pending',price_idr_snapshot:'15000.00',token_quota_snapshot:1000,bundle_name_snapshot:bundle.name,currency:'IDR',provider_response:{checkout:{token:'pending'}}});
      const liveAdapter=axios.defaults.adapter;
      axios.defaults.adapter=async config=>{throw new axios.AxiosError('timeout','ECONNABORTED',config,{});};
      let result;
      try { result=await require('../src/services/paymentSync').runPaymentSync(); } finally { axios.defaults.adapter=liveAdapter; }
assert.equal(result.deferred,1);assert.equal((await waiting.reload()).status,'pending');assert.equal(String((await db.TokenWallet.findByPk(a.id)).available_tokens),'1000');assert(waiting.payment_checked_at);
    });
    await t.test('background recovery can verify an order even when local checkout metadata was lost',async()=>{
      const lost=await db.TokenPurchase.create({order_id:'SOA-'+randomUUID(),user_id:a.id,token_bundle_id:bundle.id,idempotency_key:randomUUID(),status:'pending',price_idr_snapshot:'15000.00',token_quota_snapshot:1000,bundle_name_snapshot:bundle.name,currency:'IDR'});
      statuses.set(lost.order_id,{order_id:lost.order_id,transaction_id:randomUUID(),transaction_status:'settlement',status_code:'200',gross_amount:'15000.00',currency:'IDR'});
      await require('../src/services/paymentSync').runPaymentSync();
      assert.equal((await lost.reload()).status,'paid');assert.equal(await db.TokenLedger.count({where:{token_purchase_id:lost.id}}),1);assert.equal(String((await db.TokenWallet.findByPk(a.id)).available_tokens),'2000');
    });
  }finally{
    workers.forEach(worker=>worker.stop());if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    axios.defaults.adapter=adapter;await db.sequelize.close();await connection.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await connection.end();
  }
});
