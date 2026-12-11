const crypto = require('node:crypto');
const { Op } = require('sequelize');
const { ApiClient, ApiTier, ApiLog, User, sequelize } = require('../models');
const httpError = require('../utils/httpError');

function findClient(req, keyHash, transaction) {
  return ApiClient.findOne({
    where: { key_hash: keyHash, user_id: req.user.id, is_active: true, revoked_at: null },
    include: [{ model: ApiTier, as: 'api_tier', where: { is_active: true } }],
    transaction,
  });
}

// Include previous keys of this owner so rotating a key cannot reset the window.
async function retryDelay(userId, tier, transaction) {
  const now = Date.now();
  const windowMs = tier.window_seconds * 1000;
  const dayMs = 86400000;
  const midnight = Math.floor((now + 7 * 3600000) / dayMs) * dayMs - 7 * 3600000;
  const cutoff = async (since, limit) => ApiLog.findOne({
    where: { endpoint: '/analyze', request_method: 'POST', created_at: { [Op.gte]: new Date(since) } },
    include: [{ model: ApiClient, as: 'api_client', attributes: [], where: { user_id: userId } }],
    attributes: ['created_at'], order: [['created_at', 'DESC']], offset: limit - 1,
    transaction,
  });
  if (!tier.rate_limit || !tier.window_seconds || tier.daily_limit === 0)
    throw httpError(503, 'Konfigurasi batas API tidak valid.');
  const last = await cutoff(now - windowMs + 1, tier.rate_limit);
  const daily = tier.daily_limit && await cutoff(midnight, tier.daily_limit);
  const nextWindow = last ? last.created_at.getTime() + windowMs : 0;
  const nextDay = daily ? midnight + dayMs : 0;
  return Math.max(0, Math.ceil((Math.max(nextWindow, nextDay) - now) / 1000));
}

async function admit(req, keyHash) {
  // Lock until the slot is recorded. Never hold this transaction during a provider call.
  return sequelize.transaction(async transaction => {
    const owner = await User.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!owner) return {};
    const client = await findClient(req, keyHash, transaction);
    if (!client) return {};
    const delay = await retryDelay(owner.id, client.api_tier, transaction);
    if (delay) return { client, delay };
    const log = await ApiLog.create({
      api_client_id: client.id, endpoint: '/analyze', request_method: 'POST', status_code: 0,
    }, { transaction });
    return { client, log };
  });
}

const verifyOwnedApiKey = async (req, res, next) => {
  try {
    const raw = req.get('X-API-Key');
    if (!raw || raw.length < 32 || raw.length > 160) throw httpError(403, 'API key AI tidak tersedia atau tidak valid');
    const keyHash = crypto.createHash('sha256').update(raw).digest('hex');
    const analyze = req.method === 'POST' && /^\/analyze\/?$/i.test(req.path);
    const { client, delay, log } = analyze
      ? await admit(req, keyHash)
      : { client: await findClient(req, keyHash) };
    if (!client) throw httpError(403, 'API key tidak dimiliki akun ini atau sudah dicabut');
    if (delay) {
      res.set('Retry-After', String(delay));
      throw httpError(429, 'Batas permintaan AI tercapai. Coba lagi dalam ' + delay + ' detik.');
    }
    req.aiClient = client;
    if (log) {
      res.once('finish', () => {
        ApiLog.update({ status_code: res.statusCode }, { where: { id: log.id } })
          .catch(() => console.error('[AI] Gagal mencatat status permintaan.'));
      });
    }
    next();
  } catch (error) { next(error); }
};
module.exports = { verifyOwnedApiKey };
