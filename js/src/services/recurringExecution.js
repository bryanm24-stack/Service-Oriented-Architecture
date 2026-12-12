const { Op, col, where, literal } = require('sequelize');
const { User, RecurringCost, RecurringOccurrence, Transaction, sequelize } = require('../models');
const { addPeriod, dateParts, todayJakarta, onOrAfter } = require('./recurringCalendar');
const { toCents } = require('../utils/money');
const { assertForOwner } = require('./categoryAccess');
const httpError = require('../utils/httpError');

const BATCH_SIZE = 24;
const isEligibleDate = (cost, date) => !cost.end_date || date <= cost.end_date;

async function lockCost(userId, id, transaction, includeArchived = false) {
  if (!await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE })) throw httpError(404, 'Akun tidak ditemukan');
  const cost = await RecurringCost.findOne({
    where: { id_recurring_cost: id, user_id: userId }, paranoid: !includeArchived,
    transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!cost) throw httpError(404, 'Aturan transaksi berulang tidak ditemukan');
  return cost;
}

async function ensureOccurrence(cost, date, transaction) {
  const identity = { recurring_cost_id: cost.id_recurring_cost, scheduled_for: date };
  const existing = await RecurringOccurrence.findOne({ where: identity, transaction });
  if (existing) return;
  await RecurringOccurrence.create({
    ...identity, due_date: date, amount_snapshot: cost.amount, category_id_snapshot: cost.category_id,
    name_snapshot: cost.name, type_snapshot: cost.type || 'expense',
  }, { transaction });
}

// Caller holds the template lock. next_due_date is the next canonical period to process.
// Future previews already present in older databases keep their individual overrides.
async function prepare(cost, today, limit, transaction) {
  let date = cost.next_due_date;
  let processed = 0;
  while (date <= today && isEligibleDate(cost, date) && processed < limit) {
    await ensureOccurrence(cost, date, transaction);
    date = addPeriod(date, cost.interval, cost.interval_every || 1, cost.due_day);
    processed++;
  }
  if (date !== cost.next_due_date) await cost.update({ next_due_date: date }, { transaction });
  if (date > today && isEligibleDate(cost, date)) await ensureOccurrence(cost, date, transaction);
  return processed;
}

async function recordDue(cost, today, limit, transaction) {
  const entries = await RecurringOccurrence.findAll({
    where: { recurring_cost_id: cost.id_recurring_cost, transaction_id: null,
      status: { [Op.in]: ['planned', 'locked'] }, due_date: { [Op.lte]: today },
      ...(cost.end_date ? { due_date: { [Op.lte]: cost.end_date < today ? cost.end_date : today } } : {}),
    }, order: [['due_date', 'ASC'], ['id_occurrence', 'ASC']], limit,
    transaction, lock: transaction.LOCK.UPDATE,
  });
  for (const entry of entries) {
    const row = await Transaction.create({
      id_user: cost.user_id, id_category: entry.category_id_snapshot || cost.category_id,
      type: entry.type_snapshot || cost.type || 'expense', nominal: entry.amount_snapshot,
      recurring_occurrence_id: entry.id_occurrence, is_automatic: true, recorded_at: new Date(),
      createdAt: new Date(entry.due_date + 'T00:00:00+07:00'),
      catatan: (entry.name_snapshot || cost.name) + ' · Otomatis ' + entry.due_date,
    }, { transaction });
    await entry.update({ status: 'paid', transaction_id: row.id_transaction, locked_at: new Date(),
      recorded_automatically: true, name_snapshot: entry.name_snapshot || cost.name,
      category_id_snapshot: entry.category_id_snapshot || cost.category_id }, { transaction });
  }
  return entries.length;
}

async function advance(cost, today, limit, transaction) {
  const prepared = await prepare(cost, today, limit, transaction);
  return cost.execution_mode === 'automatic' ? recordDue(cost, today, limit, transaction) : prepared;
}

// The date is generated internally; bind no user-selected owner/date into SQL text.
function dueFilter(owner, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw Error('Invalid business date');
  return { ...owner, status: 'active', [Op.or]: [
    { next_due_date: { [Op.lte]: today }, [Op.or]: [{ end_date: null }, where(col('next_due_date'), Op.lte, col('end_date'))] },
    { execution_mode: 'automatic', [Op.and]: literal(`EXISTS (SELECT 1 FROM recurring_occurrences pending
      WHERE pending.recurring_cost_id = RecurringCost.id_recurring_cost AND pending.transaction_id IS NULL
        AND pending.status IN ('planned','locked') AND pending.due_date <= '${today}'
        AND (RecurringCost.end_date IS NULL OR pending.due_date <= RecurringCost.end_date))`) },
  ] };
}

async function processBatch(owner, today = todayJakarta(), limit = BATCH_SIZE) {
  const filter = dueFilter(owner, today);
  const candidates = await RecurringCost.findAll({
    where: filter, include: [{ model: User, as: 'user', required: true, attributes: [] }],
    attributes: ['id_recurring_cost','user_id'], order: [['next_due_date', 'ASC'], ['id_recurring_cost', 'ASC']], limit,
  });
  let processed = 0;
  for (const candidate of candidates) {
    if (processed >= limit) break;
    processed += await sequelize.transaction(async transaction => {
      if (!await User.findByPk(candidate.user_id, { transaction, lock: transaction.LOCK.UPDATE })) return 0;
      const cost = await RecurringCost.findOne({ where: { ...filter, id_recurring_cost: candidate.id_recurring_cost },
        transaction, lock: transaction.LOCK.UPDATE });
      return cost ? advance(cost, today, limit - processed, transaction) : 0;
    });
  }
  return { processed, limit, more_due: Boolean(await RecurringCost.findOne({ where: filter,
    include: [{ model: User, as: 'user', required: true, attributes: [] }], attributes: ['id_recurring_cost'] })) };
}

async function lockOccurrence(cost, occurrenceId, transaction) {
  const entry = await RecurringOccurrence.findOne({ where: {
    id_occurrence: occurrenceId, recurring_cost_id: cost.id_recurring_cost,
  }, transaction, lock: transaction.LOCK.UPDATE });
  if (!entry) throw httpError(404, 'Jadwal transaksi tidak ditemukan');
  return entry;
}

async function confirm(userId, costId, occurrenceId, expected = {}) {
  return sequelize.transaction(async transaction => {
    const cost = await lockCost(userId, costId, transaction, true);
    const entry = await lockOccurrence(cost, occurrenceId, transaction);
    if (entry.transaction_id) return { occurrence_id: entry.id_occurrence, transaction_id: entry.transaction_id, replayed: true };
    if (cost.execution_mode === 'automatic') throw httpError(409, 'Pencatatan jadwal ini dikelola otomatis. Muat ulang untuk melihat hasilnya.');
    const today = todayJakarta();
    if (entry.status === 'paid' || entry.due_date > today || (cost.stopped_on && entry.due_date > cost.stopped_on))
      throw httpError(409, 'Periode sudah ditutup atau belum jatuh tempo');
    const categoryId = entry.category_id_snapshot || cost.category_id;
    if ((expected.amount !== undefined && toCents(expected.amount) !== toCents(entry.amount_snapshot)) ||
        (expected.category_id !== undefined && expected.category_id !== categoryId))
      throw httpError(409, 'Rincian tagihan berubah. Muat ulang sebelum konfirmasi.');
    const expense = await Transaction.create({
      id_user: userId, id_category: categoryId, type: entry.type_snapshot || cost.type || 'expense', nominal: entry.amount_snapshot,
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
    if (wasActive && ((isEligibleDate(cost, cost.next_due_date) && cost.next_due_date <= today) || cost.execution_mode === 'automatic')) {
      await advance(cost, today, BATCH_SIZE, transaction);
      if (cost.next_due_date <= today && isEligibleDate(cost, cost.next_due_date))
        throw httpError(409, 'Masih ada jadwal tertinggal. Tunggu proses otomatis selesai, lalu coba lagi.');
      if (cost.execution_mode === 'automatic' && await RecurringOccurrence.count({where:{
        recurring_cost_id:id, transaction_id:null, status:{[Op.in]:['planned','locked']}, due_date:{[Op.lte]:today},
      }, transaction})) throw httpError(409, 'Jadwal tertinggal sedang diproses. Coba ubah aturan setelah pencatatan selesai.');
    }
    const nextStatus = values.status || cost.status;
    const resuming = !wasActive && nextStatus === 'active';
    const converting = values.execution_mode === 'automatic' && cost.execution_mode !== 'automatic';
    const changingCalendar = ['next_due_date','interval','interval_every','end_date','start_date'].some(key => key in values);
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
    if (converting) {
      await RecurringOccurrence.destroy({ where: { recurring_cost_id: id, transaction_id: null,
        status: { [Op.ne]: 'paid' } }, transaction });
    }
    if (archive || nextStatus === 'paused' || changingCalendar) {
      await RecurringOccurrence.destroy({ where: future, transaction });
    } else {
      const snapshot = {};
      if (values.amount) snapshot.amount_snapshot = values.amount;
      if (values.category_id) snapshot.category_id_snapshot = values.category_id;
      if (values.name) snapshot.name_snapshot = values.name;
      if (values.type) snapshot.type_snapshot = values.type;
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
