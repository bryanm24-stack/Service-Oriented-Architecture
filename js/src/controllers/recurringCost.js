const { Op } = require('sequelize');
const { User, RecurringCost, RecurringOccurrence, Category, Transaction, sequelize } = require('../models');
const { parse, idSchema } = require('../utils/validation/resourceSchemas');
const schemas = require('../utils/validation/recurringCostSchemas');
const httpError = require('../utils/httpError');
const Joi = require('joi');
const { assertForOwner: categoryForOwner } = require('../services/categoryAccess');

const { fromCents, toCents } = require('../utils/money');
const money = (value) => fromCents(toCents(value));
const owner = (req) => ({ user_id: req.user.id });
const { dateParts, addPeriod, todayJakarta } = require('../services/recurringCalendar');
const recurring = require('../services/recurringExecution');
const serializeOccurrence = (row) => {
  const value = row.toJSON ? row.toJSON() : row;
  const actualDate=value.transaction?.createdAt ? new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value.transaction.createdAt)) : null;
  return { ...value, amount_snapshot: money(value.amount_snapshot), transaction_date: actualDate }; 
};
const serialize = (row, includeOccurrences = true) => {
  const value = row.toJSON ? row.toJSON() : row;
  return {
    ...value,
    amount: money(value.amount),
    occurrences: includeOccurrences ? (value.occurrences || []).filter(entry =>
      entry.transaction_id || entry.status === 'paid' || !value.stopped_on || entry.due_date <= value.stopped_on).map(serializeOccurrence) : undefined,
    schedule_label: `Setiap ${value.interval_every || 1} ${{daily:'hari',weekly:'minggu',monthly:'bulan',yearly:'tahun'}[value.interval]}`,
    automatic: value.execution_mode === 'automatic',
    completed: Boolean(value.end_date && value.next_due_date > value.end_date && !(value.occurrences || []).some(o=>!o.transaction_id && o.status!=='paid' && o.due_date<=value.end_date)),
  };
};
const owned = (req, options = {}) => RecurringCost.findOne({
  where: { id_recurring_cost: parse(idSchema, req.params.id), ...owner(req) }, ...options,
});
const include = [
  { model: Category, as: 'category', attributes: ['id', 'name', 'icon'] },
  { model: RecurringOccurrence, as: 'occurrences', separate: true, include: [{ model: Category, as: 'snapshot_category', attributes: ['name'] }, {model:Transaction,as:'transaction',attributes:['id_transaction','createdAt']}], order: [['due_date', 'ASC']] },
];
const previewRows = (input, count = 12, anchor = null) => {
  let date = input.next_due_date;
  const anchorDay = anchor || dateParts(input.next_due_date).day;
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    if (input.end_date && date > input.end_date) break;
    rows.push({ occurrence_number: index + 1, scheduled_for: date, due_date: date, amount_snapshot: money(input.amount), type_snapshot: input.type || 'expense' });
    date = addPeriod(date, input.interval, input.interval_every || 1, anchorDay);
  }
  return rows;
};
const list = async (req, res) => {
  const query = parse(schemas.query, req.query);
  const where = { ...owner(req) };
  if (query.status) where.status = query.status;
  if (query.category_id) where.category_id = query.category_id;
  if (query.type) where.type = query.type;
  if (query.search) where.name = { [Op.like]: `%${query.search}%` };
  const options = { where, include };
  options.paranoid = !query.include_archived;
  const rows = await RecurringCost.findAll({ ...options, order: [['createdAt', 'DESC']] });
  res.json({ success: true, data: rows.map((row) => serialize(row)) });
};
const getOne = async (req, res) => {
  const row = await owned(req, { include, paranoid: false });
  if (!row) throw httpError(404, 'Aturan transaksi berulang tidak ditemukan');
  res.json({ success: true, data: serialize(row) });
};
const preview = async (req, res) => {
  const { rule_id, ...body } = req.body;
  const input = parse(schemas.create, body);
  let anchor = null;
  if (rule_id !== undefined) {
    const rule = await RecurringCost.findOne({where:{id_recurring_cost:parse(idSchema, rule_id),...owner(req)}});
    if (!rule) throw httpError(404, 'Aturan tidak ditemukan');
    if (rule.next_due_date===input.next_due_date) anchor=rule.due_day;
  }
  res.json({ success: true, data: previewRows(input, 12, anchor), policy: 'Tanggal 29/30/31 diklem ke hari terakhir bulan target; Februari mengikuti tahun kabisat.' });
};
const create = async (req, res) => {
  const input = parse(schemas.create, req.body);
  const result = await sequelize.transaction(async (transaction) => {
    if (!await User.findByPk(req.user.id, {transaction,lock:transaction.LOCK.UPDATE})) throw httpError(404,'Akun tidak ditemukan');
    await categoryForOwner(input.category_id, req.user.id, { transaction });
    const row = await RecurringCost.create({ ...input, stopped_on: input.status === 'paused' ? todayJakarta() : null, user_id: req.user.id, due_day: dateParts(input.next_due_date).day }, { transaction });
    if (row.status === 'active') await RecurringOccurrence.bulkCreate(previewRows(input).map((occurrence) => ({
      recurring_cost_id: row.id_recurring_cost,
      scheduled_for: occurrence.scheduled_for,
      due_date: occurrence.due_date,
      amount_snapshot: occurrence.amount_snapshot,
      category_id_snapshot: row.category_id,
      name_snapshot: row.name, type_snapshot: row.type,
    })), { transaction });
    if (row.status === 'active') await recurring.advance(row, todayJakarta(), recurring.BATCH_SIZE, transaction);
    return RecurringCost.findByPk(row.id_recurring_cost, { include, transaction });
  });
  res.location(`/api/v1/recurring-costs/${result.id_recurring_cost}`).status(201).json({ success: true, data: serialize(result) });
};
const id = req => parse(idSchema, req.params.id);
const update = async (req, res) => {
  await recurring.changeTemplate(req.user.id, id(req), parse(schemas.patch, req.body));
  return getOne(req, res);
};
const setStatus = async (req, res) => {
  const input = parse(JoiStatus, req.body);
  const row = await recurring.changeTemplate(req.user.id, id(req), input);
  res.json({ success: true, data: serialize(row, false) });
};
const archive = async (req, res) => {
  await recurring.changeTemplate(req.user.id, id(req), {}, true);
  res.status(204).send();
};
const empty = Joi.object({}).unknown(false);
const run = async (req, res) => {
  parse(empty, req.body || {});
  parse(empty, req.query);
  res.json({data: await recurring.runForUser(req.user.id)});
};
const confirm = async (req, res) => {
  parse(empty, req.query);
  const expected = parse(Joi.object({amount: Joi.string().pattern(/^\d{1,13}(\.\d{1,2})?$/),
    category_id: Joi.number().integer().positive()}).unknown(false), req.body || {});
  const result = await recurring.confirm(req.user.id, id(req), parse(idSchema, req.params.occurrenceId), expected);
  res.status(result.replayed ? 200 : 201).json({data: result});
};
const listOccurrences = async (req, res) => {
  const row = await owned(req, { attributes: ['id_recurring_cost', 'stopped_on'] });
  if (!row) throw httpError(404, 'Aturan transaksi berulang tidak ditemukan');
  const where = { recurring_cost_id: row.id_recurring_cost };
  if (req.query.status === 'upcoming') where.status = { [Op.in]: ['planned', 'locked'] };
  if (req.query.status === 'paid') where.status = 'paid';
  if (row.stopped_on) where[Op.or] = [{ transaction_id: { [Op.ne]: null } }, {status:'paid'}, {due_date:{[Op.lte]:row.stopped_on}}];
  const occurrences = await RecurringOccurrence.findAll({ where, include:[{model:Transaction,as:'transaction',attributes:['id_transaction','createdAt']}], order: [['scheduled_for', 'ASC']] });
  res.json({ success: true, data: occurrences.map(serializeOccurrence) });
};
const updateOccurrence = async (req, res) => {
  const input = parse(schemas.occurrencePatch, req.body);
  const entry = await recurring.editOccurrence(req.user.id, id(req), parse(idSchema, req.params.occurrenceId), input);
  res.json({ success: true, data: serializeOccurrence(entry) });
};
const JoiStatus = Joi.object({ status: Joi.string().valid('active', 'paused').required() });
module.exports = { run, confirm, list, getOne, preview, create, update, setStatus, archive, listOccurrences, updateOccurrence, addPeriod, previewRows };
