const test = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument } = require('../src/vendor/pdf-lib/pdf-lib.min');
const { renderExpenses } = require('../src/services/expensePdf');

test('PDF A4: zero rows, long Indonesian notes, a single long word and page continuation', async () => {
  const period = { startDate: '2026-09-01', endDate: '2026-09-30' };
  const empty = await renderExpenses({ ...period, count: 0, total: '0.00', entries: [] });
  assert.equal((await PDFDocument.load(empty)).getPageCount(), 1);

  const row = {
    id: 1, date: period.startDate, category: 'Kebutuhan harian', amount: '10000.25',
    note: 'Pembelian alat tulis di Surabaya — café & ongkos. '.repeat(120) + 'X'.repeat(293),
  };
  const report = await renderExpenses({ ...period, count: 1, total: row.amount, entries: [row] });
  const doc = await PDFDocument.load(report);
  assert.ok(doc.getPageCount() > 1);
  for (const page of doc.getPages()) {
    assert.deepEqual(page.getSize(), { width: 595, height: 842 });
  }
});
