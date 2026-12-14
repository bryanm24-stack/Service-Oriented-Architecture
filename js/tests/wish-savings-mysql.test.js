const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
test('Wish savings, funding, purchase replay, isolation, rollback, non-flat schedules and manual changes on real SQL',{
 skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000,
},async t=>{
 const database='soa_test_wish_'+randomBytes(6).toString('hex');
 Object.assign(process.env,{DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex')});
 const mysql=require('mysql2/promise');const admin=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 let db,server,owner,other;
 try{
  await require('../scripts/migrate')();await require('../scripts/migrate')();db=require('../src/models');
  server=require('../index').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const call=async(method,path,body,status=200,key=null,token=owner)=>{
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(key?{'Idempotency-Key':key}:{})},body:body===undefined?undefined:JSON.stringify(body)});
   const value=response.status===204?null:await response.json();assert.equal(response.status,status,method+' '+path+' '+JSON.stringify(value));return value;
  };
  const register=async email=>{const password='Secure-password-2026!';await call('POST','/auth/register',{name:'Wish tester',email,password,konfirmasi_password:password},201,null,null);return (await call('POST','/auth/login',{email,password},200,null,null)).accessToken;};
  owner=await register('wish-owner@example.com');other=await register('wish-other@example.com');
  const cash=(await call('POST','/wishes',{name:'Laptop target',price:'1000.00',payment_method:'cash'},201)).data;
  const url='/wishes/'+cash.id_wish;
  const save=(amount,key=randomUUID(),direction='deposit',token=owner)=>call('POST',url+'/savings',{amount,direction},201,key,token);
  await t.test('Repeated deposits are allocations and leave cash flow unchanged',async()=>{
   const key=randomUUID();await save('300.00',key);
   assert.equal((await call('POST',url+'/savings',{amount:'300.00',direction:'deposit'},200,key)).replayed,true);
   await call('POST',url+'/savings',{amount:'301',direction:'deposit'},409,key);
   assert.equal((await call('GET',url)).data.saved_amount,'300.00');
   assert.equal((await call('GET','/transactions/summary')).data.expense,'0.00');
   await call('POST',url+'/pay',{actual_amount:'1000'},409,randomUUID());
   await call('POST',url+'/savings',{amount:'1'},404,randomUUID(),other);
  });
  await t.test('Parallel same-key deposit is credited once; withdrawals cannot overdraw',async()=>{
   const key=randomUUID();const responses=await Promise.all([fetch('http://127.0.0.1:'+server.address().port+'/api/v1'+url+'/savings',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+owner,'Idempotency-Key':key},body:JSON.stringify({amount:'700'})}),fetch('http://127.0.0.1:'+server.address().port+'/api/v1'+url+'/savings',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+owner,'Idempotency-Key':key},body:JSON.stringify({amount:'700'})})]);
   assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);await Promise.all(responses.map(r=>r.arrayBuffer()));
   assert.equal((await call('GET',url)).data.saved_amount,'1000.00');
   await save('100');await save('50',randomUUID(),'withdrawal');
   await call('POST',url+'/savings',{amount:'2000',direction:'withdrawal'},409,randomUUID());
   assert.equal((await call('GET',url)).data.saved_amount,'1050.00');
   await call('DELETE',url,undefined,409);
  });
  await t.test('Expense insert failure rolls back; concurrent confirmation creates one expense',async()=>{
   db.WishPayment.addHook('beforeCreate','controlled-failure',()=>{throw Error('Controlled rollback');});
   try{await call('POST',url+'/pay',{actual_amount:'1000'},500,randomUUID());}finally{db.WishPayment.removeHook('beforeCreate','controlled-failure');}
   assert.equal(await db.Transaction.count(),0);assert.equal((await call('GET',url)).data.status,'planned');
   const key=randomUUID();const results=await Promise.all([call('POST',url+'/pay',{actual_amount:'1000'},200,key),call('POST',url+'/pay',{actual_amount:'1000'},200,key)]);
   assert.equal(results[0].data.payment.transaction_id,results[1].data.payment.transaction_id);
   assert.equal(await db.Transaction.count(),1);assert.equal((await call('GET','/transactions/summary')).data.expense,'1000.00');
   await call('POST',url+'/pay',{actual_amount:'999'},409,key);await call('POST',url+'/savings',{amount:'50'},409,randomUUID());
   assert.equal((await call('GET',url)).data.savings_closed,true);
  });
  await t.test('Saving failure leaves no partial deposit and migration preserves paid history',async()=>{
   const target=(await call('POST','/wishes',{name:'New target',price:'50',payment_method:'cash'},201)).data;
   db.WishSaving.addHook('beforeCreate','controlled-saving',()=>{throw Error('Controlled saving rollback');});
   try{await call('POST','/wishes/'+target.id_wish+'/savings',{amount:'25'},500,randomUUID());}finally{db.WishSaving.removeHook('beforeCreate','controlled-saving');}
   assert.equal((await call('GET','/wishes/'+target.id_wish)).data.saved_amount,'0.00');
   await require('../scripts/migrate')();assert.equal((await call('GET',url)).data.status,'paid');assert.equal(await db.Transaction.count(),1);
  });
  const base={name:'Non-flat test',price:'1200',payment_method:'installment',tenor_months:12,interest_rate:12};
  await t.test('API creates effective and annuity schedules with correct principal/interest snapshots',async()=>{
   for(const [method,interest,first,last] of [['effective','78.00','112.00','101.00'],['annuity','79.42','106.62','106.60']]){
    const row=(await call('POST','/wishes',{...base,interest_method:method},201)).data;
    assert.equal(row.interest_total,interest);assert.equal(row.installment_schedules[0].amount_snapshot,first);assert.equal(row.installment_schedules.at(-1).amount_snapshot,last);
   }
  });
  await t.test('Manual changing interest affects unpaid period only; payments and totals remain exact',async()=>{
   const row=(await call('POST','/wishes',{...base,price:'1000',tenor_months:2,interest_method:'manual',manual_schedule:[{due_date:'2027-01-31',principal:'500',interest:'50'},{due_date:'2027-02-28',principal:'500',interest:'40'}]},201)).data;
   const [first,second]=row.installment_schedules;const path='/wishes/'+row.id_wish;
   await call('POST',path+'/installments/'+first.id_installment+'/pay',{},200,randomUUID());
   await call('PATCH',path+'/installments/'+first.id_installment,{interest:'1'},409);
   await call('PATCH',path+'/installments/'+second.id_installment,{interest:'25',due_date:'2027-02-28'});
   const changed=(await call('GET',path)).data;assert.equal(changed.interest_total,'75.00');assert.equal(changed.installment_schedules[0].amount_snapshot,'550.00');assert.equal(changed.installment_schedules[1].amount_snapshot,'525.00');
   const key=randomUUID();await call('POST',path+'/installments/'+second.id_installment+'/pay',{},200,key);await call('POST',path+'/installments/'+second.id_installment+'/pay',{},200,key);
   assert.equal((await call('GET',path)).data.status,'paid');assert.equal((await call('GET','/transactions/summary')).data.expense,'2075.00');
  });
  await t.test('Invalid manual principal and rates reject before data is written',async()=>{
   const count=await db.Wish.count();await call('POST','/wishes',{...base,interest_method:'manual',manual_schedule:[{due_date:'2027-01-31',principal:'1',interest:'0'}]},400);
   assert.equal(await db.Wish.count(),count);await call('POST','/wishes',{...base,interest_rate:-1},400);
  });
 }finally{
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}if(db)await db.sequelize.close();
  await admin.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await admin.end();
 }
});
