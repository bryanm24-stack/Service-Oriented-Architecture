'use strict';
const { Op } = require('sequelize');
const { TokenLedger, AIUsage } = require('../models');
const EMAIL = 'customer.demo@example.com';
const marker = userId => `customer-demo:v1:welcome:${userId}`;
// Only this fixture owner receives demo conversations; no provider is contacted.
async function conversationsFor(user) {
  if (user.email !== EMAIL || user.role !== 'user' || user.banned_at || user.deletedAt) return [];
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
module.exports={EMAIL,marker,conversationsFor};
