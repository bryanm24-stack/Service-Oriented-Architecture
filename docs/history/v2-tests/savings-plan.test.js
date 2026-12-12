const test = require('node:test');
const assert = require('node:assert/strict');
const { project } = require('../src/services/savingsPlan');
const now = new Date('2026-12-01T00:00:00Z');
const goal = { amount_target: '12000000.00', amount_saved: '3000000.00', target_month: '2027-05' };
test('monthly plan uses Jakarta calendar months and rounds up without floating point', () => {
  const result = project(goal, now);
  assert.equal(result.months_remaining, 6);
  assert.equal(result.monthly_required, '1500000.00');
  assert.equal(project({...goal,amount_target:'100.01',amount_saved:'0'}, now).monthly_required, '17.00');
  assert.equal(project({...goal,target_month:'2026-12'},new Date('2026-12-31T17:00:00Z')).status,'overdue');
  assert.equal(project({...goal,amount_target:'1',target_month:'2026-10'}, now).monthly_required,'0.00');
  assert.equal(project({...goal,target_month:'2026-11'},now).monthly_required,null);
});
