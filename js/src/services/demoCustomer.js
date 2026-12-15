'use strict';
const { Op } = require('sequelize');
const { TokenLedger, AIUsage } = require('../models');
const EMAIL = 'customer.demo@example.com';
const CUSTOMER_PROFILES = ['Ardi Pratama','Bella Putri','Citra Lestari','Dimas Saputra','Eva Maharani','Farhan Akbar','Gita Permata','Hadi Wijaya','Intan Sari','Joko Santoso'].map((name,index)=>({email:`customer${String(index+1).padStart(2,'0')}@example.com`,name:`[DUMMY] ${name}`,salary:String(6500000+index*500000),sideIncome:String(750000+index*100000),theme:['system','light','dark'][index%3]}));
const demoEmails = new Set([EMAIL,...CUSTOMER_PROFILES.map(p=>p.email)]);
const marker = userId => `customer-demo:v1:welcome:${userId}`;
// Demo conversations require both an allowed fixture email and an owner-specific ledger marker.
async function conversationsFor(user) {
  if (!demoEmails.has(user.email) || user.role !== 'user' || user.banned_at || user.deletedAt) return [];
  const proof = await TokenLedger.findOne({where:{user_id:user.id,event_key:marker(user.id),reason:'customer_demo_seed'}});
  if (!proof) return [];
  const rows = await AIUsage.findAll({where:{user_id:user.id,provider:'demo',model:'customer-fixture-v1',status:'completed',idempotency_key:{[Op.like]:'customer-demo:v1:%'}},order:[['createdAt','DESC'],['id','DESC']],limit:12});
  const result=[];
  for(const row of rows){
    let data;try{data=JSON.parse(row.response_text);}catch{continue;}
    if(!data || typeof data !== 'object' || Array.isArray(data) || data.fixture_version!==1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.test(data.chat_id) || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(data.period) || typeof data.question!=='string' || typeof data.answer!=='string')continue;
    result.push({id:data.chat_id,title:data.question.slice(0,48),period:data.period,is_demo:true,updated_at:row.completed_at || row.createdAt,
      messages:[{question:data.question.slice(0,6000),answer:data.answer.slice(0,12000),status:'completed',is_demo:true,created_at:row.createdAt,
        usage:{id:String(row.id),status:'completed',input_tokens:row.input_tokens,output_tokens:row.output_tokens,actual_tokens:row.actual_tokens}}]});
  }
  return result;
}
module.exports={EMAIL,CUSTOMER_PROFILES,marker,conversationsFor};
