const test=require('node:test'),assert=require('node:assert/strict'),express=require('express');
test('Retired feature routes consistently return 410 for every method',async()=>{
 const app=express();app.use(require('../src/routes/retired'));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{for(const path of ['/budgets','/budgets/1','/recommendations/free','/planning','/manual-account','/savings-goals/1']){
  for(const method of ['GET','POST','PATCH','DELETE']){
   const response=await fetch('http://127.0.0.1:'+server.address().port+path,{method});assert.equal(response.status,410,method+' '+path);
  }
 }}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
