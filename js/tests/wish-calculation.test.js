const test = require('node:test');
const assert = require('node:assert/strict');
const { quote, buildSchedules } = require('../src/services/wishCalculator');

test('tenor tahun dikonversi menjadi 12 periode per tahun', () => {
  const result = quote({ name: 'Laptop', price: 1200000, payment_method: 'installment', down_payment: 0, tenor_years: 1, interest_rate: 0 });
  assert.equal(result.tenor_months, 12);
  assert.equal(result.total_installment, '1200000.00');
});

test('tenor bulan dan bunga nominal nol tidak menambah biaya', () => {
  const result = quote({ name: 'Kamera', price: 1000000, payment_method: 'installment', down_payment: 100000, tenor_months: 6, interest_rate: 0 });
  assert.equal(result.interest_total, '0.00');
  assert.equal(result.total_installment, '900000.00');
  assert.equal(result.installment_amount, '150000.00');
});

test('bunga nominal flat tahunan dihitung proporsional terhadap tenor', () => {
  const result = quote({ name: 'Tablet', price: 1000000, payment_method: 'installment', down_payment: 100000, tenor_months: 12, interest_rate: 12 });
  assert.equal(result.interest_total, '108000.00');
  assert.equal(result.total_installment, '1008000.00');
  assert.equal(result.total_payment, '1108000.00');
});

test('pembulatan ditempatkan pada periode terakhir', () => {
  const result = quote({ name: 'Barang', price: 100, payment_method: 'installment', down_payment: 0, tenor_months: 3, interest_rate: 0 });
  const rows = buildSchedules(1, 3, Math.round(Number(result.total_installment) * 100));
  assert.deepEqual(rows.map((row) => row.amount_snapshot), ['33.33', '33.33', '33.34']);
  assert.equal(rows.reduce((sum, row) => sum + Math.round(Number(row.amount_snapshot) * 100), 0), 10000);
});
