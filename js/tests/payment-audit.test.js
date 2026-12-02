const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { safeCheckoutUrl, notificationUrl } = require('../src/services/paymentPolicy');
const { authenticateNotification, verifyNotificationSignature } = require('../src/services/midtrans');

test('Payment policy rejects manipulated redirects, mixed environments and malformed signatures', () => {
  assert.equal(safeCheckoutUrl('https://app.sandbox.midtrans.com/snap/v4/redirection/abc', 'sandbox'), true);
  for (const url of [' https://app.sandbox.midtrans.com/snap/a', 'https://app.sandbox.midtrans.com/snap/a\r\nInjected: x', 'http://app.sandbox.midtrans.com/snap/a','javascript:alert(1)','https://evil.example/snap/a','https://app.sandbox.midtrans.com.evil.example/snap/a','https://evil@app.sandbox.midtrans.com/snap/a','https://app.sandbox.midtrans.com:8443/snap/a','https://app.midtrans.com/snap/a','https://app.sandbox.midtrans.com/snap/a#evil']) assert.equal(safeCheckoutUrl(url,'sandbox'), false, url);
  assert.equal(verifyNotificationSignature({signature_key:'😀'.repeat(128)}, {MIDTRANS_SERVER_KEY:'SB-Mid-server-unit-test',MIDTRANS_ENVIRONMENT:'sandbox'}), false);
  assert.throws(()=>authenticateNotification({}, {MIDTRANS_WEBHOOK_AUTH_MODE:'invalid'}), error=>error.status===503);
  assert.throws(()=>authenticateNotification({}, {MIDTRANS_WEBHOOK_AUTH_MODE:'signature_and_status'}), error=>error.status===503);
  assert.throws(()=>notificationUrl({MIDTRANS_NOTIFICATION_URL:'http://localhost:3001/api/v1/payments/midtrans/notifications'}), error=>error.status===503);
});

test('SOA-20261202-20 database proof: authentication, replay, crash rollback and retry after commit', {
  skip: process.env.RUN_MYSQL_TESTS !== '1', timeout: 120000,
}, async t => {
  const database = `soa_payment_audit_${randomBytes(5).toString('hex')}`;
  Object.assign(process.env, {DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex'),MIDTRANS_ENVIRONMENT:'sandbox',MIDTRANS_SERVER_KEY:'SB-Mid-server-audit-test-only',MIDTRANS_SIGNATURE_SECRET_KEY:randomBytes(32).toString('hex'),MIDTRANS_WEBHOOK_AUTH_MODE:'signature_and_status'});
  const mysql = require('mysql2/promise'), axios = require('axios');
  const connection = await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
  const db = require('../src/models'), provider = new Map(), adapter = axios.defaults.adapter;
  const evidence = {milestone:'SOA-20261202-20',evidence_type:'MOCK_PROVIDER_REAL_DATABASE_AND_REAL_PROCESS_CRASH',real_midtrans:false,cases:[]};
  let server, user, other, bundle, timeout = false, inquiries = 0;
  axios.defaults.adapter = async config => {
    inquiries++;
    if (timeout) throw new axios.AxiosError('QA timeout','ECONNABORTED',config,{});
    const id = decodeURIComponent(new URL(config.url).pathname.split('/')[2]);
    const data = provider.get(id) || [...provider.values()].find(row=>row.transaction_id===id);
    return {status:200,config,data:data||{status_code:'404'}};
  };
  try {
    await require('../scripts/migrate')();
    server = require('../index').listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const call = async (method,route,body,expected,token=null,key=null) => {
      const response = await fetch(base+route,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(key?{'Idempotency-Key':key}:{})},body:body===undefined?undefined:JSON.stringify(body)});
      const text=await response.text(),result=text?JSON.parse(text):null;
      assert.equal(response.status,expected,`${method} ${route}: ${text}`);return result;
    };
    const login = async name => {
      const values={name,email:name+'@example.com',password:'Audit2026pass!',konfirmasi_password:'Audit2026pass!'};
      const registered=await call('POST','/auth/register',values,201);
      const logged=await call('POST','/auth/login',{email:values.email,password:values.password},200);
      return {id:registered.user.id,token:logged.accessToken};
    };
    user=await login('audit-owner');other=await login('audit-other');
    bundle=await db.TokenBundle.create({name:'Audit DEMO',token_quota:1000,price_idr:'15000.00',is_active:true});
    const newOrder=async (changes={})=>db.TokenPurchase.create({order_id:'SOA-'+randomUUID(),user_id:user.id,token_bundle_id:bundle.id,idempotency_key:randomUUID(),status:'pending',bundle_name_snapshot:bundle.name,price_idr_snapshot:'15000.00',token_quota_snapshot:1000,currency:'IDR',...changes});
    const official=(order,changes={})=>({order_id:order.order_id,transaction_id:randomUUID(),status_code:'200',transaction_status:'settlement',gross_amount:'15000.00',currency:'IDR',fraud_status:'accept',...changes});
    const sign=body=>({...body,signature_key:createHash('sha512').update(body.order_id+body.status_code+body.gross_amount+process.env.MIDTRANS_SIGNATURE_SECRET_KEY).digest('hex')});
    const webhook=(body,expected=200)=>call('POST','/payments/midtrans/notifications',body,expected);
    const snapshot=async()=>({available_tokens:String((await db.TokenWallet.findByPk(user.id))?.available_tokens||0),credit_rows:await db.TokenLedger.count({where:{user_id:user.id,entry_type:'credit'}}),paid_orders:await db.TokenPurchase.count({where:{user_id:user.id,status:'paid'}})});
    const check=async(name,fn)=>t.test(name,async()=>{
      const row={name,before:await snapshot()};
      try{const detail=await fn();row.after=await snapshot();row.result='passed';if(detail)row.details=detail;}catch(error){row.after=await snapshot();row.result='failed';throw error;}finally{evidence.cases.push(row);}
    });
    await check('wrong, missing and malformed signature are rejected before provider inquiry',async()=>{
      const order=await newOrder(),body=sign(official(order));provider.set(order.order_id,body);const before=inquiries;
      for(const signature_key of ['0'.repeat(128),'😀'.repeat(128),undefined]) await webhook({...body,signature_key},401);
      assert.equal(inquiries,before);assert.equal((await order.reload()).status,'pending');
    });
    await check('signed gross_amount mismatch and unknown order never credit',async()=>{
      const order=await newOrder();provider.set(order.order_id,official(order));
      await webhook(sign(official(order,{gross_amount:'1.00'})),400);
      await webhook(sign(official({order_id:'SOA-'+randomUUID()})),404);
      provider.set(order.order_id,official(order,{gross_amount:'1.00'}));await webhook(sign({...provider.get(order.order_id),gross_amount:'15000.00'}),400);
    });
    await check('pending, expire, deny and cancel do not credit',async()=>{
      for(const [transaction_status,status_code,local] of [['pending','201','pending'],['expire','407','expired'],['deny','202','failed'],['cancel','200','cancelled']]){
        const order=await newOrder(),body=official(order,{transaction_status,status_code});provider.set(order.order_id,body);await webhook(sign(body));assert.equal((await order.reload()).status,local);assert.equal(await db.TokenLedger.count({where:{token_purchase_id:order.id}}),0);
      }
    });
    await check('client cannot set price, paid, quota or access another user order',async()=>{
      for(const field of ['price_idr','status','token_quota','user_id']) await call('POST','/token-purchases',{token_bundle_id:bundle.id,[field]:'forged'},400,user.token,randomUUID());
      const order=await newOrder();await call('POST',`/token-purchases/${order.order_id}/sync`,{},404,other.token);await call('PATCH',`/token-purchases/${order.order_id}`,{status:'paid'},405,user.token);
    });
    let settled;
    await check('20 concurrent signed webhooks produce one purchase credit; forged body owner is ignored',async()=>{
      settled=await newOrder();const body=official(settled);provider.set(settled.order_id,body);
      const replies=await Promise.all(Array.from({length:20},()=>webhook(sign({...body,user_id:other.id}))));
      assert.equal(replies.filter(row=>row.data.granted).length,1);assert.equal(await db.TokenLedger.count({where:{token_purchase_id:settled.id}}),1);assert.equal((await settled.reload()).status,'paid');assert.equal(await db.TokenWallet.findByPk(other.id),null);
      return {requests:20,credits:1,quota_per_purchase:1000};
    });
    await check('old pending notification after settlement and authenticated stale status do not downgrade paid',async()=>{
      const body=official(settled,{transaction_id:provider.get(settled.order_id).transaction_id,transaction_status:'pending',status_code:'201'});
      await webhook(sign(body));provider.set(settled.order_id,body);await webhook(sign(body));assert.equal((await settled.reload()).status,'paid');
    });
    await check('ledger DB failure rolls status and balance back; retry credits once',async()=>{
      const order=await newOrder(),body=official(order);provider.set(order.order_id,body);const before=await snapshot();
      db.TokenLedger.addHook('afterCreate','audit-db-failure',()=>{throw Error('QA insert failure before commit');});
      try{await webhook(sign(body),500);}finally{db.TokenLedger.removeHook('afterCreate','audit-db-failure');}
      assert.deepEqual(await snapshot(),before);assert.equal((await order.reload()).status,'pending');
      await webhook(sign(body));await webhook(sign(body));assert.equal(await db.TokenLedger.count({where:{token_purchase_id:order.id}}),1);
      return {rollback_verified:true};
    });
    await check('provider timeout leaves local order and wallet untouched',async()=>{
      const order=await newOrder(),body=official(order);provider.set(order.order_id,body);const before=await snapshot();timeout=true;
      try{await webhook(sign(body),504);}finally{timeout=false;}
      assert.deepEqual(await snapshot(),before);assert.equal((await order.reload()).status,'pending');
    });
    const worker=async(order,transactionId,mode)=>{
      const child=fork(path.join(__dirname,'support/crash-payment-server.js'),[],{env:{...process.env,QA_ORDER_ID:order.order_id,QA_TRANSACTION_ID:transactionId,QA_CRASH_MODE:mode},stdio:['ignore','ignore','ignore','ipc']});
      const exit=new Promise(resolve=>child.once('exit',code=>resolve(code)));
      const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Worker startup timed out')),8000);child.once('message',value=>{clearTimeout(timer);resolve(value.port);});child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);reject(Error('Worker exited before startup: '+code));});});
      return {child,exit,port};
    };
    for(const mode of ['before_commit','after_commit']) await check('real process crash '+mode+' and replay after restart',async()=>{
      const order=await newOrder(),body=official(order),before=await snapshot();provider.set(order.order_id,body);
      const killed=await worker(order,body.transaction_id,mode);
      await assert.rejects(fetch(`http://127.0.0.1:${killed.port}/api/v1/payments/midtrans/notifications`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(sign(body))}));
      assert.equal(await killed.exit,mode==='before_commit'?92:93);
      const middle=await snapshot();
      if(mode==='before_commit'){assert.deepEqual(middle,before);assert.equal((await order.reload()).status,'pending');}
      else{assert.equal((await order.reload()).status,'paid');assert.equal(BigInt(middle.available_tokens)-BigInt(before.available_tokens),1000n);}
      const restarted=await worker(order,body.transaction_id,'normal');
      try{
        const response=await fetch(`http://127.0.0.1:${restarted.port}/api/v1/payments/midtrans/notifications`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(sign(body))});assert.equal(response.status,200);
        assert.equal((await response.json()).data.granted,mode==='before_commit');
      }finally{restarted.child.kill();await restarted.exit;}
      await webhook(sign(body));assert.equal(await db.TokenLedger.count({where:{token_purchase_id:order.id}}),1);
      return {crash_exit:mode==='before_commit'?92:93,after_crash:middle,restarted:true};
    });
    await check('refund and paid-without-ledger are needs_review with no automatic balance reversal',async()=>{
      const body=official(settled,{transaction_id:provider.get(settled.order_id).transaction_id,transaction_status:'refund'});provider.set(settled.order_id,body);const before=await snapshot();await webhook(sign(body));assert.equal((await settled.reload()).status,'needs_review');assert.equal((await snapshot()).available_tokens,before.available_tokens);
      const broken=await newOrder({status:'paid'}),payload=official(broken);provider.set(broken.order_id,payload);await webhook(sign(payload));assert.equal((await broken.reload()).status,'needs_review');assert.equal(await db.TokenLedger.count({where:{token_purchase_id:broken.id}}),0);
    });
    await check('official Status API verification remains available without signature mode',async()=>{
      const order=await newOrder(),body=official(order,{status_code:'201',transaction_status:'pending'});provider.set(order.order_id,body);process.env.MIDTRANS_WEBHOOK_AUTH_MODE='status_api';
      try{const reply=await webhook({...body,signature_key:'forged'});assert.equal(reply.data.verification,'status_api');assert.equal(reply.data.granted,false);}finally{process.env.MIDTRANS_WEBHOOK_AUTH_MODE='signature_and_status';}
    });
    evidence.result='passed';
  } finally {
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    axios.defaults.adapter=adapter;
    const output=process.env.PAYMENT_AUDIT_EVIDENCE||path.resolve(__dirname,'../../evidence/SOA-20261202-20/mock-results.json');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(evidence,null,2)+'\n');
    await db.sequelize.close();await connection.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await connection.end();
  }
});
