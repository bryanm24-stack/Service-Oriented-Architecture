const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { quote, buildSchedules } = require('../src/services/wishCalculator');
const { addPeriod } = require('../src/services/recurringCalendar');
const { toCents, fromCents } = require('../src/utils/money');
const fixed = require('./fixtures/kenneth21-expected.json');

test('expected totals are independent constants and distinguish actual from commitments', () => {
  const sum = type => fixed.dataset.filter(x => x.type === type).reduce((n, x) => n + toCents(x.amount), 0n);
  assert.equal(fromCents(sum('income')), fixed.expected.income);
  assert.equal(fromCents(sum('expense')), fixed.expected.expense);
  assert.equal(fromCents(sum('commitment')), fixed.expected.unpaid_commitments);
  assert.equal(fromCents(sum('income') - sum('expense') - sum('commitment')), fixed.expected.projected_surplus);
});
test('one year equals 12 months, zero interest and fixed last installment rounding', () => {
  const input = { price:'100.00', down_payment:'0.00', interest_rate:0, payment_method:'installment' };
  assert.deepEqual(quote({...input,tenor_years:1}),quote({...input,tenor_months:12}));
  const q=quote({...input,price:fixed.rounding.price,down_payment:fixed.rounding.down_payment,tenor_months:3});
  assert.equal(q.interest_total,'0.00');
  assert.deepEqual(buildSchedules(1,3,Number(toCents(q.total_installment)),'2026-12-31').map(r=>r.amount_snapshot),fixed.rounding.installments);
  assert.equal(quote({...input,price:'9999999999999.99',tenor_months:12}).price,'9999999999999.99');
});
test('Jakarta business date, leap clamp and year rollover do not follow machine TZ', () => {
  assert.equal(addPeriod('2024-01-31','monthly',1,31),'2024-02-29');
  assert.equal(addPeriod('2024-02-29','monthly',1,31),'2024-03-31');
  assert.equal(addPeriod('2024-02-29','yearly',1,29),'2025-02-28');
  assert.deepEqual(buildSchedules(1,3,300,'2026-12-31').map(r=>r.due_date),['2027-01-31','2027-02-28','2027-03-31']);
  const source="Date=class extends Date{constructor(...a){super(...(a.length?a:['2026-12-31T17:30:00Z']))}};console.log(require('./src/services/wishCalculator').buildSchedules(1,1,100)[0].due_date)";
  for (const TZ of ['UTC','America/Los_Angeles','Asia/Jakarta']) assert.equal(execFileSync(process.execPath,['-e',source],{cwd:require('node:path').join(__dirname,'..'),env:{...process.env,TZ},encoding:'utf8'}).trim(),'2027-02-01');
});
