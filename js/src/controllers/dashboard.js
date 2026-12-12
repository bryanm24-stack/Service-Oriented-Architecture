const { Op, QueryTypes } = require('sequelize');
const { Budget, Category, TokenWallet, RecurringOccurrence, RecurringCost, sequelize } = require('../models');
const { plan } = require('../services/transactionQuery');
const { toCents, fromCents } = require('../utils/money');
const httpError = require('../utils/httpError');

function summarize(rows, period, budget) {
  const days = new Map();
  const categories = new Map();
  const totals = { income: 0n, expense: 0n };
  let count = 0;

  for (const row of rows) {
    const value = toCents(row.amount);
    count += Number(row.quantity);
    totals[row.type] += value;
    if (!days.has(row.day_key)) days.set(row.day_key, { income: 0n, expense: 0n });
    days.get(row.day_key)[row.type] += value;
    if (row.type === 'expense') {
      const id = row.id_category;
      if (!categories.has(id)) categories.set(id, { name: row.category_name || 'Tanpa kategori', amount: 0n });
      categories.get(id).amount += value;
    }
  }

  let allocation = null;
  if (budget) {
    let allocated = 0n, spent = 0n;
    for (const category of budget.categories) {
      allocated += toCents(category.Budget_categories.allocated_amount);
      spent += categories.get(category.id)?.amount ?? 0n;
    }
    allocation = {
      id: budget.budget_id, allocated: fromCents(allocated),
      spent: fromCents(spent), remaining: fromCents(allocated - spent),
    };
  }

  return {
    label: 'Arus kas tercatat', timezone: 'Asia/Jakarta', filters: { period },
    total_transactions: count, income: fromCents(totals.income), expense: fromCents(totals.expense),
    difference: fromCents(totals.income - totals.expense), budget: allocation,
    trend: Array.from(days, ([date, values]) => ({
      date, income: fromCents(values.income), expense: fromCents(values.expense),
    })),
    categories: [...categories.values()]
      .filter(item => item.amount > 0n)
      .sort((a, b) => a.amount === b.amount ? a.name.localeCompare(b.name) : a.amount > b.amount ? -1 : 1)
      .map(item => ({ name: item.name, amount: fromCents(item.amount) })),
  };
}

async function dashboard(req, res) {
  const { view, ...filters } = req.query;
  if (!filters.period || Object.keys(filters).some(key => !['user_id', 'period'].includes(key))) {
    throw httpError(400, 'Dashboard memerlukan satu periode bulanan.');
  }
  const userId = req.user.id;
  const { sqlWhere, replacements, q } = plan({ user: req.user, query: filters }, { id_user: userId });
  const [year, month] = q.period.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  // Same WIB range and source rows for totals, category shares and budget spending.
  const [rows, budget, wallet, bills] = await Promise.all([
    sequelize.query(
      `SELECT DATE_FORMAT(DATE_ADD(t.createdAt, INTERVAL 7 HOUR), '%Y-%m-%d') AS day_key,
              t.type, t.id_category, c.name AS category_name, SUM(t.nominal) AS amount, COUNT(*) AS quantity
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.id_category AND (c.user_id IS NULL OR c.user_id = t.id_user)
         ${sqlWhere}
         GROUP BY day_key, t.type, t.id_category, c.name ORDER BY day_key`,
      { replacements, type: QueryTypes.SELECT },
    ),
    Budget.findOne({
      where: { user_id: userId, year, month },
      include: [{ model: Category, as: 'categories', through: { attributes: ['allocated_amount'] } }],
    }),
    TokenWallet.findByPk(userId, { attributes: ['available_tokens', 'reserved_tokens'] }),
    RecurringOccurrence.findAll({
      where: {
        transaction_id: null, status: { [Op.in]: ['planned', 'locked'] },
        type_snapshot: 'expense',
        due_date: { [Op.between]: [q.period + '-01', lastDay] },
      },
      include: [{ model: RecurringCost, as: 'recurring_cost', attributes: ['name'],
        where: { user_id: userId, status: 'active' } }],
      order: [['due_date', 'ASC'], ['id_occurrence', 'ASC']], limit: 3,
    }),
  ]);
  res.json({ success: true, data: {
    ...summarize(rows, q.period, budget),
    wallet: { available: String(wallet?.available_tokens ?? 0), reserved: String(wallet?.reserved_tokens ?? 0) },
    bills: bills.map(row => ({
      name: row.recurring_cost.name, due_date: row.due_date, amount: row.amount_snapshot,
    })),
  } });
}

module.exports = { dashboard };
