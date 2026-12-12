const fs=require('node:fs'), path=require('node:path');
const root=path.join(__dirname,'../..');
const mounts={auth:'/auth',ai:'/ai',transactionRoutes:'',userRoutes:'/users',category:'/categories',budget:'/budgets',tokens:'',planning:'',wish:'/wishes',reportRoutes:'/reports',recurringCost:'/recurring-costs'};
const routes=[];
for(const[file,prefix]of Object.entries(mounts))for(const l of require('../src/routes/'+file).stack){if(l.route)for(const m of Object.keys(l.route.methods))if(m!=='_all')routes.push({method:m.toUpperCase(),path:prefix+(l.route.path==='/'?'':l.route.path)});}
for(const[method,p]of [['POST','/ai/api-key'],['POST','/admin/ai/reconcile-expired'],['POST','/admin/ai/usages/:id/resolve'],['GET','/recommendations/free'],['POST','/payments/midtrans/notifications']])routes.push({method,path:p});
const normalize=p=>p.split('?')[0].replace(/^\{\{base_?url\}\}/i,'').replace(/^\/api\/v1/,'').replace(/\{\{[^}]+\}\}/g,':id').replace(/:[^/]+/g,':id').replace(/\/\d+(?=\/|$)/g,'/:id').replace(/\/$/,'');
const calls=[];const dir=path.join(root,'postman');
for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('postman_collection.json'))){
 const j=JSON.parse(fs.readFileSync(path.join(dir,file)));const walk=items=>{for(const i of items){if(i.item)walk(i.item);else if(i.request){const r=i.request,u=typeof r.url==='string'?r.url:r.url.raw;calls.push({method:r.method,path:normalize(u),collection:file});}}};walk(j.item);
}
const matrix=routes.map(r=>({...r,collections:[...new Set(calls.filter(c=>c.method===r.method&&c.path===normalize(r.path)).map(c=>c.collection))]}));
const missing=matrix.filter(r=>!r.collections.length);
const result={scope:'Business/auth method-path pairs including two compatibility aliases; excludes retired bank, internal worker, root metadata and implicit HEAD/OPTIONS',total:matrix.length,covered:matrix.length-missing.length,missing,matrix,note:'Request presence is not proof of success; provider success and UI checks have separate evidence.'};
fs.writeFileSync(path.join(root,'evidence/SOA-20261204-21/postman-coverage.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({total:result.total,covered:result.covered,missing},null,2));if(missing.length)process.exitCode=1;
