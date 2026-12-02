const { Op, col, where } = require('sequelize');
const { RecurringCost, RecurringOccurrence, Transaction, sequelize } = require('../models');
const { addPeriod, dateParts, todayJakarta, onOrAfter } = require('./recurringCalendar');
const { toCents } = require('../utils/money');
const { assertForOwner } = require('./categoryAccess');
const httpError = require('../utils/httpError');

const BATCH_SIZE = 24;
const isEligibleDate = (cost, date) => !cost.end_date || date <= cost.end_date;

async function lockCost(userId, id, transaction, includeArchived = false) {
  const cost = await RecurringCost.findOne({
    where: { id_recurring_cost: id, user_id: userId }, paranoid: !includeArchived,
    transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!cost) throw httpError(404, 'Tagihan tidak ditemukan');
  return cost;
}

async function ensureOccurrence(cost, date, transaction) {
  const identity = { recurring_cost_id: cost.id_recurring_cost, scheduled_for: date };
  const existing = await RecurringOccurrence.findOne({ where: identity, transaction });
  if (existing) return;
  await RecurringOccurrence.create({
    ...identity, due_date: date, amount_snapshot: cost.amount, category_id_snapshot: cost.category_id,
  }, { transaction });
}

// Caller holds the template lock. next_due_date is the next canonical period to process.
// Future previews already present in older databases keep their individual overrides.
async function advance(cost, today, limit, transaction) {
  let date = cost.next_due_date;
  let processed = 0;
  while (date <= today && isEligibleDate(cost, date) && processed < limit) {
    await ensureOccurrence(cost, date, transaction);
    date = addPeriod(date, cost.interval, 1, cost.due_day);
    processed++;
  }
  if (date !== cost.next_due_date) await cost.update({ next_due_date: date }, { transaction });
  if (date > today && isEligibleDate(cost, date)) await ensureOccurrence(cost, date, transaction);
  return processed;
}

async function processBatch(owner, today = todayJakarta(), limit = BATCH_SIZE) {
  const filter = { ...owner, status: 'active', next_due_date: { [Op.lte]: today },
    [Op.or]: [{ end_date: null }, where(col('next_due_date'), Op.lte, col('end_date'))] };
  const candidates = await RecurringCost.findAll({
    where: filter, attributes: ['id_recurring_cost'], order: [['next_due_date', 'ASC'], ['id_recurring_cost', 'ASC']], limit,
  });
  let processed = 0;
  for (const candidate of candidates) {
    if (processed >= limit) break;
    processed += await sequelize.transaction(async transaction => {
      const cost = await RecurringCost.findOne({ where: { ...filter, id_recurring_cost: candidate.id_recurring_cost },
        transaction, lock: transaction.LOCK.UPDATE });
      return cost ? advance(cost, today, limit - processed, transaction) : 0;
    });
  }
  return { processed, limit, more_due: Boolean(await RecurringCost.findOne({ where: filter, attributes: ['id_recurring_cost'] })) };
}

async function lockOccurrence(cost, occurrenceId, transaction) {
  const entry = await RecurringOccurrence.findOne({ where: {
    id_occurrence: occurrenceId, recurring_cost_id: cost.id_recurring_cost,
  }, transaction, lock: transaction.LOCK.UPDATE });
  if (!entry) throw httpError(404, 'Periode tagihan tidak ditemukan');
  return entry;
}

async function confirm(userId, costId, occurrenceId, expected = {}) {
  return sequelize.transaction(async transaction => {
    const cost = await lockCost(userId, costId, transaction, true);
    const entry = await lockOccurrence(cost, occurrenceId, transaction);
    if (entry.transaction_id) return { occurrence_id: entry.id_occurrence, transaction_id: entry.transaction_id, replayed: true };
    const today = todayJakarta();
    if (entry.status === 'paid' || entry.due_date > today || (cost.stopped_on && entry.due_date > cost.stopped_on))
      throw httpError(409, 'Periode sudah ditutup atau belum jatuh tempo');
    const categoryId = entry.category_id_snapshot || cost.category_id;
    if ((expected.amount !== undefined && toCents(expected.amount) !== toCents(entry.amount_snapshot)) ||
        (expected.category_id !== undefined && expected.category_id !== categoryId))
      throw httpError(409, 'Rincian tagihan berubah. Muat ulang sebelum konfirmasi.');
    const expense = await Transaction.create({
      id_user: userId, id_category: categoryId, type: 'expense', nominal: entry.amount_snapshot,
      recurring_occurrence_id: entry.id_occurrence, catatan: cost.name + ' · Tagihan ' + entry.due_date + ' (#' + entry.id_occurrence + ')',
    }, { transaction });
    await entry.update({ status: 'paid', transaction_id: expense.id_transaction, locked_at: new Date(),
      category_id_snapshot: categoryId }, { transaction });
    if (cost.status === 'active' && !cost.deletedAt) await advance(cost, today, BATCH_SIZE, transaction);
    return { occurrence_id: entry.id_occurrence, transaction_id: expense.id_transaction, replayed: false };
  });
}

async function editOccurrence(userId, costId, occurrenceId, input) {
  return sequelize.transaction(async transaction => {
    const cost = await lockCost(userId, costId, transaction);
    const entry = await lockOccurrence(cost, occurrenceId, transaction);
    const today = todayJakarta();
    if (cost.status !== 'active' || entry.status !== 'planned' || entry.locked_at || entry.transaction_id ||
        entry.due_date <= today || (input.due_date && input.due_date <= today))
      throw httpError(409, 'Hanya jadwal mendatang yang masih aktif dan belum dicatat yang dapat diubah');
    if (input.scheduled_for && input.scheduled_for !== entry.scheduled_for)
      throw httpError(409, 'Identitas periode tetap. Ubah tanggal jatuh tempo saja.');
    if (input.due_date && (input.due_date < cost.start_date || !isEligibleDate(cost, input.due_date)))
      throw httpError(409, 'Tanggal di luar rentang template');
    return entry.update(input, { transaction });
  });
}

async function changeTemplate(userId, id, input, archive = false) {
  return sequelize.transaction(async transaction => {
    const cost = await lockCost(userId, id, transaction);
    const today = todayJakarta();
    const values = { ...input };
    const wasActive = cost.status === 'active';
    // Forms post all fields. Compare against the locked template before advancing its cursor.
    for (const key of Object.keys(values)) {
      if (String(values[key]) === String(cost[key])) delete values[key];
    }
    if (wasActive && isEligibleDate(cost, cost.next_due_date) && cost.next_due_date <= today) {
      await advance(cost, today, BATCH_SIZE, transaction);
      if (cost.next_due_date <= today && isEligibleDate(cost, cost.next_due_date))
        throw httpError(409, 'Masih ada jadwal tertinggal. Jalankan Perbarui jadwal sebelum mengubah template.');
    }
    const nextStatus = values.status || cost.status;
    const resuming = !wasActive && nextStatus === 'active';
    const changingCalendar = ['next_due_date','interval','end_date','start_date'].some(key => key in values);
    if (values.next_due_date && values.next_due_date <= today)
      throw httpError(409, 'Jadwal pengganti harus dimulai setelah hari ini.');
    if (values.next_due_date) values.due_day = dateParts(values.next_due_date).day;
    if (resuming && cost.stopped_on) {
      // Legacy databases may retain previews for the paused interval.
      await RecurringOccurrence.destroy({ where: { recurring_cost_id: id, transaction_id: null,
        status: { [Op.ne]: 'paid' }, due_date: { [Op.gt]: cost.stopped_on } }, transaction });
    }
    if (archive || nextStatus === 'paused') values.stopped_on = cost.stopped_on || today;
    if (resuming) values.stopped_on = null;
    if (resuming && !values.next_due_date) values.next_due_date = onOrAfter(cost, today);
    const start = values.start_date || cost.start_date;
    const end = 'end_date' in values ? values.end_date : cost.end_date;
    if ((values.next_due_date || cost.next_due_date) < start || (end && end < start))
      throw httpError(400, 'Rentang tanggal template tidak valid');
    if (values.category_id) await assertForOwner(values.category_id, userId, { transaction });
    const future = { recurring_cost_id: id, status: 'planned', locked_at: null, transaction_id: null, due_date: { [Op.gt]: today } };
    if (archive || nextStatus === 'paused' || changingCalendar) {
      await RecurringOccurrence.destroy({ where: future, transaction });
    } else {
      const snapshot = {};
      if (values.amount) snapshot.amount_snapshot = values.amount;
      if (values.category_id) snapshot.category_id_snapshot = values.category_id;
      if (Object.keys(snapshot).length) await RecurringOccurrence.update(snapshot, { where: future, transaction });
    }
    await cost.update(values, { transaction });
    if (archive) return cost.destroy({ transaction });
    if (cost.status === 'active') await advance(cost, today, BATCH_SIZE, transaction);
    return cost;
  });
}

module.exports = {
  runForUser: userId => processBatch({ user_id: userId }),
  runScheduled: () => processBatch({}),
  advance, confirm, editOccurrence, changeTemplate, BATCH_SIZE,
};
