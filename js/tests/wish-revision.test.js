const test=require('node:test'), assert=require('node:assert/strict');
const {quote,buildSchedules}=require('../src/services/wishCalculator');
const {toCents}=require('../src/utils/money');
const input={price:'1200.00',down_payment:'0.00',payment_method:'installment',tenor_months:12,interest_rate:12};
test('Independent examples: flat 144, effective 78, annuity 79.42 interest on 1200/12 months/12%',()=>{
 const flat=quote({...input,interest_method:'flat'}), effective=quote({...input,interest_method:'effective'}), annuity=quote({...input,interest_method:'annuity'});
 assert.equal(flat.interest_total,'144.00');assert.equal(flat.installment_amount,'112.00');
 assert.equal(effective.interest_total,'78.00');assert.equal(effective.schedule[0].amount_snapshot,'112.00');assert.equal(effective.schedule.at(-1).amount_snapshot,'101.00');
 assert.equal(annuity.interest_total,'79.42');assert.equal(annuity.schedule[0].amount_snapshot,'106.62');assert.equal(annuity.schedule.at(-1).amount_snapshot,'106.60');
 for(const q of [flat,effective,annuity]){
  assert.equal(q.schedule.reduce((n,r)=>n+toCents(r.principal_snapshot),0n),120000n);
  assert.equal(q.schedule.reduce((n,r)=>n+toCents(r.interest_snapshot),0n),toCents(q.interest_total));
  for(const r of q.schedule)assert.equal(toCents(r.amount_snapshot),toCents(r.principal_snapshot)+toCents(r.interest_snapshot));
 }
});
test('Manual schedules preserve dates/amounts, validate total principal and reject invalid ordering',()=>{
 const manual={...input,tenor_months:2,interest_method:'manual',manual_schedule:[{due_date:'2027-01-31',principal:'600',interest:'12'},{due_date:'2027-02-28',principal:'600',interest:'7.50'}]};
 const q=quote(manual);assert.equal(q.interest_total,'19.50');assert.equal(q.total_payment,'1219.50');
 assert.equal(buildSchedules(1,2,q)[0].due_date,'2027-01-31');
 assert.throws(()=>quote({...manual,manual_schedule:[manual.manual_schedule[0],{...manual.manual_schedule[1],principal:'599.99'}]}),/Total pokok/);
 assert.throws(()=>quote({...manual,manual_schedule:[manual.manual_schedule[1],manual.manual_schedule[0]]}),/berurutan/);
});
test('Zero interest, large values, one-cent rounding and bounds stay exact',()=>{
 for(const interest_method of ['flat','effective','annuity']){
  const q=quote({...input,price:'100.01',interest_rate:0,interest_method});
  assert.equal(q.total_payment,'100.01');assert.equal(q.schedule.reduce((n,r)=>n+toCents(r.principal_snapshot),0n),10001n);
 }
 assert.throws(()=>quote({...input,price:'9999999999999.99',interest_rate:100}),/batas/);
});
