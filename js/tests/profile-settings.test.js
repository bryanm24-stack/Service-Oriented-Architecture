'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
test('Profile and password: real InnoDB, owner isolation, rollback, revocation and concurrent login',{
 skip:process.env.RUN_MYSQL_TESTS!=='1',timeout:120000,
},async t=>{
 const database='soa_test_profile_'+randomBytes(6).toString('hex');
 Object.assign(process.env,{DB_NAME:database,DB_HOST:process.env.TEST_DB_HOST||'127.0.0.1',DB_PORT:process.env.TEST_DB_PORT||'3306',JWT_ACCESS_SECRET:randomBytes(48).toString('hex')});
 const mysql=require('mysql2/promise');const admin=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 let db,server;const evidence={checks:[],status:'running'};
 const scenario=(name,fn)=>t.test(name,async()=>{try{await fn();evidence.checks.push({name,status:'passed'});}catch(e){evidence.checks.push({name,status:'failed',message:e.message});throw e;}});
 try{
  await require('../scripts/migrate')();await require('../scripts/migrate')();db=require('../src/models');
  server=require('../index').listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
  const req=async(method,url,body,token,cookie)=>{
   const response=await fetch(origin+url,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
   const text=await response.text();return {status:response.status,body:text?JSON.parse(text):null,cookie:response.headers.get('set-cookie'),retryAfter:response.headers.get('retry-after')};
  };
  const register=async email=>{
   const password='Original-'+randomUUID();const r=await req('POST','/auth/register',{name:'Private account',email,password,konfirmasi_password:password});assert.equal(r.status,201);
   const login=await req('POST','/auth/login',{email,password});assert.equal(login.status,200);
   return {email,password,id:r.body.user.id,token:login.body.accessToken,cookie:login.cookie.split(';')[0]};
  };
  const a=await register('a@example.com'),b=await register('b@example.com');
  const second=await req('POST','/auth/login',{email:a.email,password:a.password});const secondToken=second.body.accessToken;
  const next='New-password-2026!';
  await scenario('Profile theme persists per owner, editable name, no password response and role escalation rejected',async()=>{
   const initial=await req('GET','/auth/me',undefined,a.token);assert.equal(initial.body.user.theme,'system');assert.equal(initial.body.user.password,undefined);
   const saved=await req('PATCH','/auth/profile',{name:'Kenneth Account',theme:'dark'},a.token);assert.equal(saved.status,200);assert.equal(saved.body.user.theme,'dark');
   assert.equal((await db.User.findByPk(a.id)).theme,'dark');assert.equal((await req('GET','/auth/me',undefined,b.token)).body.user.theme,'system');
   for(const body of [{theme:'unknown'},{role:'admin'},{user_id:b.id,name:'stolen'},{email:'other@example.com'},{password:'unsafe'}])assert.equal((await req('PATCH','/auth/profile',body,a.token)).status,400);
  });
  await scenario('Profile update failure rolls back name and preference together',async()=>{
   db.User.addHook('beforeUpdate','profile-failure',()=>{throw Error('Controlled profile write failure');});
   try{assert.equal((await req('PATCH','/auth/profile',{name:'Must rollback',theme:'light'},a.token)).status,500);}finally{db.User.removeHook('beforeUpdate','profile-failure');}
   const row=await db.User.findByPk(a.id);assert.equal(row.name,'Kenneth Account');assert.equal(row.theme,'dark');
  });
  await scenario('Removed API endpoints are unavailable, no replacement calculation or token debit',async()=>{
   const before=await db.TokenLedger.count();
   for(const url of ['/recommendations/free','/budgets','/budgets/1/summary','/planning','/manual-account','/savings-goals','/savings-goals/1','/users/'+a.id+'/budgets']){
    assert.equal((await req('GET',url,undefined,a.token)).status,410,url);
   }
   assert.equal(await db.TokenLedger.count(),before);
   assert.equal((await req('GET','/budgets')).status,401);
  });
  await scenario('Password change needs current password and matching confirmation; legacy bypass blocked',async()=>{
   assert.equal((await req('PATCH','/auth/password',{current_password:'wrong',new_password:next,new_password_confirmation:next},a.token)).status,400);
   assert.equal((await req('PATCH','/auth/password',{current_password:a.password,new_password:next,new_password_confirmation:'different'},a.token)).status,400);
   for(const method of ['PATCH','PUT'])assert.equal((await req(method,'/users/'+a.id,{name:'Account',email:a.email,password:next},a.token)).status,409);
   assert.equal((await req('GET','/auth/me',undefined,a.token)).status,200);
  });
  await scenario('Failed session revocation rolls password back atomically',async()=>{
   const old=(await db.User.scope('withPassword').findByPk(a.id)).password;
   db.AuthSession.addHook('beforeBulkUpdate','fail-revoke',()=>{throw Error('Controlled revoke failure');});
   try{assert.equal((await req('PATCH','/auth/password',{current_password:a.password,new_password:next,new_password_confirmation:next},a.token)).status,500);}finally{db.AuthSession.removeHook('beforeBulkUpdate','fail-revoke');}
   assert.equal((await db.User.scope('withPassword').findByPk(a.id)).password,old);
   assert.equal((await req('GET','/auth/me',undefined,a.token)).status,200);
  });
  await scenario('Successful password change revokes all access/refresh sessions and preserves profile',async()=>{
   const saved=await req('PATCH','/auth/password',{current_password:a.password,new_password:next,new_password_confirmation:next},a.token);assert.equal(saved.status,204);assert.match(saved.cookie,/refreshToken=;/);
   for(const token of [a.token,secondToken])assert.equal((await req('GET','/auth/me',undefined,token)).status,401);
   assert.equal((await req('POST','/auth/refresh',{},null,a.cookie)).status,401);
   assert.equal((await req('POST','/auth/login',{email:a.email,password:a.password})).status,401);
   const login=await req('POST','/auth/login',{email:a.email,password:next});assert.equal(login.status,200);a.token=login.body.accessToken;
   assert.equal(login.body.user.theme,'dark');assert.equal(login.body.user.name,'Kenneth Account');
   assert.equal(await db.AuthSession.count({where:{user_id:a.id,revoked_at:null}}),1);
  });
  await scenario('Concurrent old-password login cannot leave a usable session after change',async()=>{
   const newest='Newest-password-2026!';
   const [login,change]=await Promise.all([req('POST','/auth/login',{email:a.email,password:next}),req('PATCH','/auth/password',{current_password:next,new_password:newest,new_password_confirmation:newest},a.token)]);
   assert.equal(change.status,204);assert([200,401].includes(login.status));
   if(login.status===200)assert.equal((await req('GET','/auth/me',undefined,login.body.accessToken)).status,401);
   assert.equal((await req('POST','/auth/login',{email:a.email,password:next})).status,401);
   assert.equal((await req('POST','/auth/login',{email:a.email,password:newest})).status,200);
  });
  await scenario('Repeated wrong password attempts receive 429 and Retry-After',async()=>{
   for(let i=0;i<5;i++)assert.equal((await req('PATCH','/auth/password',{current_password:'wrong',new_password:next,new_password_confirmation:next},b.token)).status,400);
   const blocked=await req('PATCH','/auth/password',{current_password:'wrong',new_password:next,new_password_confirmation:next},b.token);assert.equal(blocked.status,429);assert(Number(blocked.retryAfter)>0);
   assert.equal((await req('GET','/auth/me',undefined,b.token)).status,200);
  });
  evidence.status=evidence.checks.every(c=>c.status==='passed')?'passed':'failed';
 }finally{
  const out=path.join(__dirname,'../../evidence/SOA-20261214-29');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'profile-actual.json'),JSON.stringify(evidence,null,2)+'\n');
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}if(db)await db.sequelize.close();await admin.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await admin.end();
 }
});
