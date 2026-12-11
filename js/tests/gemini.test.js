const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { settings, generate, providerError, normalizeGemini } = require('../src/services/aiProvider');

test('Gemini configuration, native HTTP request, usage conversion and provider failures', async () => {
  const names = ['AI_PROVIDER','GEMINI_API_KEY','GEMINI_MODEL','GEMINI_BASE_URL','AI_PROVIDER_API_KEY','AI_PROVIDER_BASE_URL','AI_MODEL'];
  const before = names.map(key=>process.env[key]);
  let received = 0;
  let mode = 'ok';
  const server = http.createServer((req,res) => {
    if (req.url !== '/v1beta/models/gemini-3.5-flash-lite:generateContent')
      return res.writeHead(404).end();
    assert.equal(req.headers['x-goog-api-key'],'local-gemini-fixture');
    assert.equal(req.headers.authorization,undefined);
    let body = '';
    req.on('data',chunk=>body+=chunk);
    req.on('end',()=>{
      received++;
      const data = JSON.parse(body);
      assert.deepEqual(data.systemInstruction, {parts:[{text:'System uji'}]});
      assert.equal(data.contents[0].parts[0].text,'Konteks akun A');
      assert.equal(data.generationConfig.maxOutputTokens,512);
      res.setHeader('Content-Type','application/json');
      if (mode === 'quota') {
        res.writeHead(429); return res.end(JSON.stringify({error:{status:'RESOURCE_EXHAUSTED',message:'raw private detail local-gemini-fixture'}}));
      }
      res.end(JSON.stringify({
        candidates:[{content:{parts:[{text:'internal',thought:true},{text:'Jawaban '},{text:'Gemini'}]}}],
        usageMetadata:{promptTokenCount:100,candidatesTokenCount:25,thoughtsTokenCount:10,totalTokenCount:135,cachedContentTokenCount:40},
      }));
    });
  });
  try {
    for(const key of names) delete process.env[key];
    process.env.AI_PROVIDER = 'gemini';
    assert.throws(()=>settings(),/GEMINI_API_KEY/);
    process.env.GEMINI_API_KEY = 'local-gemini-fixture';
    // Ignore legacy OpenAI settings when Gemini has been explicitly selected.
    process.env.AI_PROVIDER_BASE_URL = 'https://api.openai.com/v1';
    process.env.AI_PROVIDER_API_KEY = 'sk-obsolete-do-not-use';
    assert.equal(settings().baseURL,'https://generativelanguage.googleapis.com/v1beta');
    assert.equal(settings().provider,'gemini');
    server.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve));
    process.env.GEMINI_BASE_URL='http://127.0.0.1:'+server.address().port+'/v1beta/';
    const input={system:'System uji',prompt:'Konteks akun A',maxOutput:512};
    const { data } = await generate(settings(),input);
    assert.equal(data.choices[0].message.content,'Jawaban Gemini');
    assert.equal(data.usage.prompt_tokens,100);
    assert.equal(data.usage.completion_tokens,35);
    assert.equal(data.usage.completion_tokens_details.reasoning_tokens,10);
    assert.equal(data.usage.total_tokens,135);
    mode='quota';
    await assert.rejects(generate(settings(),input),error=>{
      assert.equal(error.status,429);assert.equal(error.definitive,true);
      assert.match(error.message,/Kuota/);assert.doesNotMatch(error.message,/local-gemini-fixture|raw private/);
      return true;
    });
    assert.equal(received,2,'one request per invocation, including a quota rejection');
    for(const status of [400,401,403,404,429]) {
      const error=providerError({response:{status,data:{error:{message:'secret',details:[{reason:'API_KEY_INVALID'}]}}}},'gemini');
      assert.equal(error.definitive,true);
      assert.doesNotMatch(error.message,/secret/);
    }
    for(const error of [{code:'ETIMEDOUT'},{code:'ECONNRESET'},{response:{status:500}},{response:{status:408}}]) {
      assert.equal(providerError(error,'gemini').definitive,false);
    }
    // A missing usage field remains unknown for reconciliation, never silently zero.
    assert.equal(normalizeGemini({candidates:[{content:{parts:[{text:'Hello'}]}}]}).usage,undefined);
    const invalid=normalizeGemini({candidates:[],usageMetadata:{promptTokenCount:10,candidatesTokenCount:-2}});
    assert(Number.isNaN(invalid.usage.completion_tokens));
    process.env.GEMINI_MODEL='../bad';
    assert.throws(()=>settings(),/Nama model/);
    delete process.env.GEMINI_MODEL;
    process.env.GEMINI_BASE_URL='https://example.com/?key=private';
    assert.throws(()=>settings(),/Alamat/);
    delete process.env.GEMINI_BASE_URL;
    delete process.env.AI_PROVIDER;
    assert.equal(settings().provider,'openai-compatible','legacy provider remains selectable');
  } finally {
    for(const [i,key] of names.entries()) before[i]===undefined ? delete process.env[key] : process.env[key]=before[i];
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('Analisis HTTP: Gemini usage, replay, owner guard, rejection refund and uncertain result', async () => {
  const db = require('../src/models');
  const wallet = require('../src/services/tokenWallet');
  const jwt = require('jsonwebtoken');
  const { createHash } = require('node:crypto');
  const original = [];
  const replace = (object,key,value) => { original.push([object,key,object[key]]); object[key]=value; };
  const envKeys = ['AI_PROVIDER','GEMINI_API_KEY','GEMINI_MODEL','GEMINI_BASE_URL','JWT_ACCESS_SECRET'];
  const envBefore = envKeys.map(key=>process.env[key]);
  const balance = {available_tokens:10000,reserved_tokens:0};
  const usages = new Map();
  const serviceKey = 'soa_' + 'a'.repeat(64);
  let mode = 'ok';
  let requests = 0;
  let api;
  const remote = http.createServer((req,res) => {
    let body='';
    req.on('data',chunk=>body+=chunk);
    req.on('end',()=>{
      requests++;
      assert.equal(req.url,'/v1beta/models/gemini-3.5-flash-lite:generateContent');
      assert.equal(req.headers['x-goog-api-key'],'fixture-key');
      assert.match(JSON.parse(body).contents[0].parts[0].text,/"amount_idr":"150000.00"/);
      res.setHeader('Content-Type','application/json');
      if(mode==='quota') {res.writeHead(429);return res.end('{"error":{"status":"RESOURCE_EXHAUSTED"}}');}
      if(mode==='invalid') {res.writeHead(400);return res.end('{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}');}
      if(mode==='uncertain') {res.writeHead(500);return res.end('{"error":{"message":"raw secret fixture-key"}}');}
      res.end(JSON.stringify({candidates:[{content:{parts:[{text:'Gemini mengonfirmasi pengeluaran Internet Rp150.000.'}]},finishReason:'STOP'}],
        usageMetadata:{promptTokenCount:100,candidatesTokenCount:25,thoughtsTokenCount:10,totalTokenCount:135}}));
    });
  });
  try {
    Object.assign(process.env,{AI_PROVIDER:'gemini',GEMINI_API_KEY:'fixture-key',GEMINI_MODEL:'gemini-3.5-flash-lite',
      JWT_ACCESS_SECRET:'fixture-jwt-'.repeat(5)});
    remote.listen(0,'127.0.0.1');await new Promise(resolve=>remote.once('listening',resolve));
    process.env.GEMINI_BASE_URL='http://127.0.0.1:'+remote.address().port+'/v1beta';
    replace(db.User,'findByPk',async id=>({id,role:'user'}));
    replace(db.AuthSession,'findByPk',async id=>({id,user_id:1,expires_at:new Date(Date.now()+60000)}));
    replace(db.ApiClient,'findOne',async options => {
      assert.equal(options.where.user_id,1);
      return options.where.key_hash===createHash('sha256').update(serviceKey).digest('hex') ?
        {id:1,api_tier:{rate_limit:100,window_seconds:60}} : null;
    });
    replace(db.sequelize,'transaction',async work=>work({LOCK:{UPDATE:'UPDATE'}}));
    replace(db.ApiLog,'findOne',async()=>null);
    replace(db.ApiLog,'create',async()=>({id:1}));
    replace(db.ApiLog,'update',async()=>[1]);
    replace(db.Transaction,'findAll',async options=>{
      assert.equal(options.where.id_user,1);
      return [{type:'expense',nominal:'150000.00',createdAt:new Date(),category:{name:'Tagihan'},catatan:'Internet'}];
    });
    replace(wallet,'reserve',async values=>{
      const existing=usages.get(values.idempotencyKey);
      if(existing) {
        assert.equal(existing.prompt_hash,values.promptHash);
        return {usage:existing,replay:true};
      }
      const usage={id:usages.size+1,status:'reserved',reserved_tokens:values.reserveTokens,prompt_hash:values.promptHash};
      usages.set(values.idempotencyKey,usage);
      balance.available_tokens-=values.reserveTokens;balance.reserved_tokens+=values.reserveTokens;
      return {usage,replay:false};
    });
    const find = id=>[...usages.values()].find(row=>row.id===id);
    replace(wallet,'markDispatched',async()=>{});
    replace(wallet,'commitUsage',async values=>{
      const usage=find(values.usageId);
      assert.equal(values.thinkingTokens,10);
      const total=values.inputTokens+values.outputTokens;
      balance.available_tokens+=usage.reserved_tokens-total;
      balance.reserved_tokens-=usage.reserved_tokens;
      Object.assign(usage,{status:'completed',response_text:values.responseText,input_tokens:values.inputTokens,
        output_tokens:values.outputTokens,actual_tokens:total});
      return {usage};
    });
    replace(wallet,'release',async values=>{
      assert.equal(values.allowAfterDispatch,true);
      const usage=find(values.usageId);
      balance.available_tokens+=usage.reserved_tokens;balance.reserved_tokens-=usage.reserved_tokens;
      usage.status='failed';
    });
    replace(wallet,'markNeedsReconciliation',async values=>{find(values.usageId).status='needs_reconciliation';});
    replace(wallet,'walletSummary',async()=>structuredClone(balance));
    api=require('../index').listen(0,'127.0.0.1');await new Promise(resolve=>api.once('listening',resolve));
    const token=jwt.sign({sid:'fixture-session'},process.env.JWT_ACCESS_SECRET,{subject:'1',
      issuer:process.env.JWT_ISSUER || 'projectsoa',audience:process.env.JWT_AUDIENCE || 'projectsoa-clients',expiresIn:60});
    const call=async(key,ownedKey=serviceKey,authenticated=true)=>{
      const response=await fetch('http://127.0.0.1:'+api.address().port+'/api/v1/ai/analyze',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key,'X-API-Key':ownedKey,
          ...(authenticated?{Authorization:'Bearer '+token}:{})},
        body:JSON.stringify({period:'2026-12',question:'Berapa pengeluaran Internet saya?',answer_length:'short'}),
      });
      return {status:response.status,data:await response.json()};
    };
    assert.equal((await call('test-auth',serviceKey,false)).status,401);
    assert.equal((await call('test-owner','soa_'+'b'.repeat(64))).status,403);
    assert.equal(requests,0);
    const completed=await call('gemini-completed-001');
    assert.equal(completed.status,200);
    assert.match(completed.data.data.answer,/Gemini/);
    assert.equal(balance.available_tokens,9865);
    assert.equal(balance.reserved_tokens,0);
    assert.equal((await call('gemini-completed-001')).data.data.replayed,true);
    assert.equal(requests,1);
    assert.equal(balance.available_tokens,9865);
    mode='quota';
    const quota=await call('gemini-quota-001');
    assert.equal(quota.status,429);assert.match(quota.data.msg,/Kuota/);
    assert.equal(balance.available_tokens,9865);assert.equal(balance.reserved_tokens,0);
    mode='invalid';
    const invalid=await call('gemini-invalid-001');
    assert.equal(invalid.status,502);assert.match(invalid.data.msg,/API key Gemini tidak valid/);
    assert.equal(balance.available_tokens,9865);assert.equal(balance.reserved_tokens,0);
    mode='uncertain';
    const uncertain=await call('gemini-uncertain-001');
    assert.equal(uncertain.status,502);
    assert.doesNotMatch(uncertain.data.msg,/fixture-key|raw secret/);
    assert(balance.reserved_tokens>0);
    assert.equal(usages.get('gemini-uncertain-001').status,'needs_reconciliation');
    const held=balance.reserved_tokens, beforeReplay=requests;
    assert.equal((await call('gemini-uncertain-001')).status,409);
    assert.equal(requests,beforeReplay);assert.equal(balance.reserved_tokens,held);
  } finally {
    for(const [object,key,value] of original.reverse()) object[key]=value;
    for(const [i,key] of envKeys.entries()) envBefore[i]===undefined ? delete process.env[key] : process.env[key]=envBefore[i];
    if(api) {api.closeAllConnections();await new Promise(resolve=>api.close(resolve));}
    remote.closeAllConnections();await new Promise(resolve=>remote.close(resolve));
    await db.sequelize.close();
  }
});
