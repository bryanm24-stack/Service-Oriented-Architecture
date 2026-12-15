// Optional local QA tool: npm install --no-save newman, then npm run qa:postman.
// Uses a disposable database and disables all real upstream credentials.
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes, randomUUID } = require('node:crypto');
require('dotenv').config();
const database = 'soa_test_postman_' + randomBytes(6).toString('hex');
Object.assign(process.env, { DB_NAME: database, DB_HOST: process.env.TEST_DB_HOST || '127.0.0.1',
 DB_PORT: process.env.TEST_DB_PORT || process.env.DB_PORT || '3306', MIDTRANS_SERVER_KEY:'', GEMINI_API_KEY:'',
 AI_PROVIDER_API_KEY:'', EXCHANGE_RATE_API_KEY:'', JWT_ACCESS_SECRET:randomBytes(48).toString('hex'), NODE_ENV:'test' });
async function main() {
 const mysql=require('mysql2/promise');
 const connection=await mysql.createConnection({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 let db,server;
 try {
  await require('./migrate')(); await require('./seed-token-bundles').main();
  db=require('../src/models');
  const password=randomUUID();
  await db.User.create({name:'Postman local operator',email:'operator-postman@example.com',password:await require('../src/utils/password').hashPassword(password),role:'admin'});
  server=require('../index').listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve));
  const environment=JSON.parse(fs.readFileSync(path.join(__dirname,'../../postman/SOA-Final-Local.postman_environment.json')));
  const values={baseUrl:'http://127.0.0.1:'+server.address().port+'/api/v1',admin_email:'operator-postman@example.com',admin_password:password};
  for(const [key,value]of Object.entries(values)){const existing=environment.values.find(v=>v.key===key);if(existing)existing.value=value;else environment.values.push({key,value,enabled:true});}
  const newman=require(process.env.NEWMAN_MODULE || 'newman');
  const automatic=process.argv.includes('--automatic');
  const runAll=process.argv.includes('--run-all');
  const collection=runAll?require('../../postman/ProjectSOA-Run-All.postman_collection.json'):automatic?require('../../postman/SOA-Recurring-Final.postman_collection.json'):require('../../postman/SOA-Final-Kenneth29.postman_collection.json');
  if(runAll){collection.variable.find(v=>v.key==='runall_baseUrl').value=values.baseUrl;if(process.argv.includes('--with-admin')){collection.variable.find(v=>v.key==='runall_admin_email').value=values.admin_email;collection.variable.find(v=>v.key==='runall_admin_password').value=values.admin_password;}}
  const summary=await new Promise((resolve,reject)=>newman.run({collection,environment:runAll?undefined:environment,iterationCount:runAll?2:1,reporters:[],timeoutRequest:10000},(error,result)=>error?reject(error):resolve(result)));
  const result={tool:'Newman',mode:'local API + real MariaDB/InnoDB; real providers disabled',
   stats:summary.run.stats,timings:summary.run.timings,
   failures:summary.run.failures.map(f=>({name:f.error.name,message:f.error.message,item:f.source?.name})),
   executions:summary.run.executions.map(x=>({name:x.item.name,method:x.request.method,path:x.request.url.getPath(),status:x.response?.code,
    assertions:(x.assertions||[]).map(a=>({name:a.assertion,passed:!a.error,error:a.error?.message}))})),
   note:'AI analyze skipped by explicit environment flag; real provider settlement not executed. No JWTs/passwords/cookies in this report.'};
  const out=path.join(__dirname,runAll?'../../evidence/postman-run-all'+(process.argv.includes('--with-admin')?'/with-admin':'/local'):automatic?'../../evidence/SOA-20261214-29/recurring':'../../evidence/SOA-20261214-29');fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'postman-runner.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({requests:result.stats.requests,assertions:result.stats.assertions,failures:result.failures},null,2));
  if(result.failures.length)process.exitCode=1;
 } finally {
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  if(db)await db.sequelize.close();
  await connection.query('DROP DATABASE IF EXISTS '+mysql.escapeId(database));await connection.end();
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
