const test = require('node:test');
const assert = require('node:assert/strict');
const { schema } = require('../src/controllers/recommendations');

test('Tips query accepts HTML checkbox 1/0, true/false strings and omitted values', () => {
  for (const [value, expected] of [['1', true], ['0', false], ['true', true], ['false', false], [true, true], [false, false], [undefined, false]]) {
    const { value: result, error } = schema.validate({ period: '2026-12', income_confirmed: value, commitments_confirmed: value });
    assert.ifError(error);
    assert.equal(result.income_confirmed, expected);
    assert.equal(result.commitments_confirmed, expected);
  }
  assert.ok(schema.validate({ income_confirmed: 'maybe' }).error);
  assert.ok(schema.validate({ income_confirmed: '1', user_id: 99 }).error);
});
