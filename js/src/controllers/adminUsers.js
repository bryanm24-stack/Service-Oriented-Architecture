const Joi = require('joi');
const { Op } = require('sequelize');
const { User, AuthSession, AISubscription, sequelize } = require('../models');
const { present } = require('../services/aiSubscriptions');
const { parse, idSchema } = require('../utils/validation/resourceSchemas');
const httpError = require('../utils/httpError');

const filters = Joi.object({
  search: Joi.string().trim().max(255).allow(''),
  status: Joi.string().valid('all', 'active', 'banned').default('all'),
  limit: Joi.number().integer().min(1).max(50).default(15),
  offset: Joi.number().integer().min(0).max(1500000).default(0),
});
const banBody = Joi.object({ banned: Joi.boolean().strict().required() }).unknown(false);

async function list(req, res) {
  const { search, status, limit, offset } = parse(filters, req.query);
  const where = {};
  if (search) {
    const pattern = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
    where[Op.or] = [{ name: { [Op.like]: pattern } }, { email: { [Op.like]: pattern } }];
  }
  if (status !== 'all') where.banned_at = status === 'banned' ? { [Op.ne]: null } : null;
  const { rows, count } = await User.findAndCountAll({
    where, limit, offset, order: [['id', 'DESC']],
    attributes: ['id', 'name', 'email', 'role', 'banned_at'], raw: true,
  });
  const latest = await AISubscription.findAll({
    where: { user_id: rows.map(row => row.id) }, group: ['user_id'],
    attributes: [[sequelize.fn('MAX', sequelize.col('id')), 'id']], raw: true,
  });
  const subscriptions = await AISubscription.findAll({ where: { id: latest.map(row => row.id) } });
  const byOwner = new Map(subscriptions.map(row => [row.user_id, present(row)]));
  res.json({
    data: rows.map(row => ({ ...row, subscription: byOwner.get(row.id) || null })),
    meta: { total: count, limit, offset },
  });
}

async function ban(req, res) {
  const id = parse(idSchema, req.params.id);
  const { banned } = parse(banBody, req.body);
  if (id === req.user.id) throw httpError(409, 'Anda tidak dapat memblokir akun sendiri.');
  const result = await sequelize.transaction(async transaction => {
    // Login and password changes lock the same owner before issuing or revoking sessions.
    const target = await User.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!target) throw httpError(404, 'Pengguna tidak ditemukan.');
    if (target.role !== 'user') throw httpError(403, 'Akun administrator dilindungi.');
    if (Boolean(target.banned_at) !== banned) {
      await target.update({
        banned_at: banned ? new Date(Math.floor(Date.now() / 1000) * 1000) : null,
        banned_by: banned ? req.user.id : null,
      }, { transaction });
    }
    if (banned) {
      await AuthSession.update({ revoked_at: target.banned_at }, {
        where: { user_id: target.id, revoked_at: null }, transaction,
      });
    }
    return { id, banned, banned_at: target.banned_at };
  });
  res.json({ data: result });
}

module.exports = { list, ban };
