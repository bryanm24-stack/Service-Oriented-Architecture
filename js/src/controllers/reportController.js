const { Op } = require('sequelize');
const { renderExpenses } = require('../services/expensePdf');
const { Transaction, Category } = require('../models');
const { getExpenseReportSchema } = require('../utils/validation/reportSchemas');
const { parse } = require('../utils/validation/resourceSchemas');
const { toCents, fromCents } = require('../utils/money');

async function report(req) {
  const { startDate, endDate, sort } = parse(getExpenseReportSchema, req.query);
  const start = new Date(startDate + 'T00:00:00+07:00');
  const end = new Date(new Date(endDate + 'T00:00:00+07:00').getTime() + 86400000);
  const entries = await Transaction.findAll({
    where: { id_user: req.user.id, type: 'expense', createdAt: { [Op.gte]: start, [Op.lt]: end } },
    include: [{ model: Category, as: 'category', attributes: ['name'] }],
    order: [['createdAt', sort.toUpperCase()], ['id_transaction', sort.toUpperCase()]],
  });
  return {
    startDate, endDate, count: entries.length,
    total: fromCents(entries.reduce((sum, row) => sum + toCents(row.nominal), 0n)),
    entries: entries.map(row => ({
      id: row.id_transaction, occurrence: row.recurring_occurrence_id, amount: String(row.nominal),
      date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(row.createdAt),
      category: row.category?.name || '-', note: row.catatan || '',
    })),
  };
}

async function getExpensePdf(req, res) {
  const data = await report(req);
  const pdf = await renderExpenses(data);
  res.set('Content-Type','application/pdf').set('Content-Disposition',
    'inline; filename="pengeluaran-' + data.startDate + '-' + data.endDate + '.pdf"').send(pdf);
}
module.exports = { getExpensePdf, getExpenseJson: async (req,res) => res.json({ success: true, data: await report(req) }) };
