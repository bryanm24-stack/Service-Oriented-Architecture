const Joi = require('joi');
const { QueryTypes } = require('sequelize');
const { sequelize, ManualAccount, SavingsGoal } = require('../models');
const { parse, idSchema } = require('../utils/validation/resourceSchemas');
const { project } = require('../services/savingsPlan');
const httpError = require('../utils/httpError');
const money = Joi.string().pattern(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/).required();
const label = max => Joi.string().trim().min(1).max(max).required();
const accountSchema = Joi.object({ name: label(80), opening_balance: money });
const goalSchema = Joi.object({ name: label(100), amount_target: money.invalid('0','0.0','0.00'),
  amount_saved: money, target_month: Joi.string().pattern(/^(?:19|[2-9]\d)\d{2}-(?:0[1-9]|1[0-2])$/).required() });
const goalOf = async req => {
  const goal = await SavingsGoal.findOne({ where: { id: parse(idSchema, req.params.id), user_id: req.user.id } });
  if (!goal) throw httpError(404, 'Target tidak ditemukan');
  return goal;
};
const index = async (req, res) => {
  const [account] = await sequelize.query(
    'SELECT a.name, a.opening_balance, CAST(a.opening_balance + COALESCE(SUM(CASE WHEN t.type = \'income\' THEN t.nominal ELSE -t.nominal END),0) AS CHAR) AS current_balance ' +
    'FROM manual_accounts a LEFT JOIN transactions t ON t.id_user = a.user_id WHERE a.user_id = $owner GROUP BY a.user_id, a.name, a.opening_balance',
    { bind: { owner: req.user.id }, type: QueryTypes.SELECT });
  const goals = await SavingsGoal.findAll({ where: { user_id: req.user.id }, order: [['target_month','ASC'],['id','ASC']], raw:true });
  res.json({ data: { account: account ?? null, goals: goals.map(g => project(g)) } });
};
const saveAccount = async (req, res) => {
  await ManualAccount.upsert({ ...parse(accountSchema, req.body), user_id: req.user.id });
  res.status(204).end();
};
const createGoal = async (req, res) => {
  const goal = await SavingsGoal.create({ ...parse(goalSchema, req.body), user_id: req.user.id });
  res.status(201).location('/api/v1/savings-goals/'+goal.id).json({ data: project(goal.toJSON()) });
};
const showGoal = async (req, res) => res.json({ data: project((await goalOf(req)).toJSON()) });
const updateGoal = async (req, res) => {
  const value = parse(goalSchema, req.body), goal = await goalOf(req);
  await goal.update(value); res.json({ data: project(goal.toJSON()) });
};
const deleteGoal = async (req, res) => { await (await goalOf(req)).destroy(); res.status(204).end(); };
module.exports = { index, saveAccount, createGoal, showGoal, updateGoal, deleteGoal };
