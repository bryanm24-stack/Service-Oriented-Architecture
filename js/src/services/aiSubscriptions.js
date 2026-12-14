const crypto = require('node:crypto');
const { Op } = require('sequelize');
const {
  User, TokenBundle, TokenPurchase, AISubscription, AISubscriptionGrant, sequelize,
} = require('../models');
const httpError = require('../utils/httpError');
const tokenWallet = require('./tokenWallet');
const { toCents } = require('../utils/money');
const {
  createRecurringSubscription, getRecurringSubscription, cancelRecurringSubscription,
  getTransactionStatus,
} = require('./midtrans');

const currentStatuses = ['awaiting_payment', 'provisioning', 'active', 'past_due', 'needs_review'];
const present = (row) => {
  if (!row) return null;
  const periodOpen = row.period_ends_at && new Date(row.period_ends_at) > new Date();
  let status = row.status;
  if (status === 'active' && !periodOpen) status = 'past_due';
  // Never automatically create a second billing agreement after a process crash.
  if (status === 'provisioning' && Date.now() - new Date(row.updatedAt).getTime() > 300000) {
    status = 'needs_review';
  }
  return {
    id: String(row.id), status, name: row.bundle_name_snapshot,
    first_order_id: row.first_order_id, can_subscribe: status === 'cancelled' && !periodOpen,
    price_idr: String(row.price_idr_snapshot), monthly_tokens: Number(row.token_quota_snapshot),
    provider_subscription_id: row.provider_subscription_id ? 'configured' : null,
    period_ends_at: row.period_ends_at, cancelled_at: row.cancelled_at,
  };
};
const addMonth = (date) => {
  const result = new Date(date.getTime() + 7 * 3600000);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return new Date(result.getTime() - 7 * 3600000);
};
const midtransDate = (date) => {
  const local = new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
  return `${local} +0700`;
};
const parseProviderDate = (value) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw httpError(502, 'Tanggal siklus subscription Midtrans tidak valid');
  }
  const iso = value.trim().replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T')
    .replace(/\s+([+-]\d{2}):?(\d{2})$/, '$1:$2');
  const timestamp = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}+07:00`);
  if (!Number.isFinite(timestamp.getTime())) throw httpError(502, 'Tanggal siklus subscription Midtrans tidak valid');
  return timestamp;
};
const moneyMatches = (snapshot, amount) => {
  try { return toCents(snapshot) === toCents(amount); } catch { return false; }
};

const createSubscriptionOrder = async ({ userId, bundleId, idempotencyKey }) => sequelize.transaction(async (transaction) => {
  const user = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!user) throw httpError(401, 'Akun tidak tersedia');
  const existing = await AISubscription.findOne({
    where: { user_id: userId, idempotency_key: idempotencyKey },
    transaction, lock: transaction.LOCK.UPDATE,
  });
  if (existing) {
    if (existing.token_bundle_id !== bundleId) {
      throw httpError(409, 'Idempotency-Key sudah dipakai untuk paket subscription yang berbeda');
    }
    const purchase = await TokenPurchase.findOne({ where: { order_id: existing.first_order_id }, transaction });
    if (!purchase) throw httpError(409, 'Order awal subscription tidak tersedia');
    return { subscription: existing, purchase, created: false };
  }
  const bundle = await TokenBundle.findByPk(bundleId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!bundle || !bundle.is_active) throw httpError(404, 'Paket aktif tidak tersedia');
  if (toCents(String(bundle.price_idr)) % 100n !== 0n) {
    throw httpError(409, 'Harga subscription harus berupa Rupiah bulat tanpa sen');
  }
  const active = await AISubscription.findOne({
    where: { user_id: userId, status: { [Op.in]: currentStatuses } },
    order: [['id', 'DESC']], transaction, lock: transaction.LOCK.UPDATE,
  });
  if (active) throw httpError(409, 'Akun sudah memiliki subscription yang belum berakhir');
  const paidThrough = await AISubscription.findOne({
    where: { user_id: userId, period_ends_at: { [Op.gt]: new Date() } },
    order: [['period_ends_at', 'DESC']], transaction, lock: transaction.LOCK.UPDATE,
  });
  if (paidThrough) throw httpError(409, 'Periode subscription sebelumnya masih berlaku');
  const usableGrant = await AISubscriptionGrant.findOne({
    where: { user_id: userId, expires_at: { [Op.gt]: new Date() }, remaining_tokens: { [Op.gt]: 0 } },
    transaction, lock: transaction.LOCK.UPDATE,
  });
  if (usableGrant) throw httpError(409, 'Kuota subscription saat ini masih berlaku hingga periode berakhir');

  const name = `SOA-${crypto.randomBytes(12).toString('hex')}`;
  const orderId = `SOA-${crypto.randomUUID()}`;
  const subscription = await AISubscription.create({
    user_id: userId, token_bundle_id: bundle.id, idempotency_key: idempotencyKey,
    name, first_order_id: orderId, status: 'awaiting_payment',
    bundle_name_snapshot: bundle.name, price_idr_snapshot: String(bundle.price_idr),
    token_quota_snapshot: bundle.token_quota,
  }, { transaction });
  const purchase = await TokenPurchase.create({
    order_id: orderId, user_id: userId, token_bundle_id: bundle.id,
    idempotency_key: `sub:${crypto.randomUUID()}`, status: 'pending',
    purchase_type: 'subscription', ai_subscription_id: subscription.id,
    bundle_name_snapshot: bundle.name, price_idr_snapshot: String(bundle.price_idr),
    token_quota_snapshot: bundle.token_quota, currency: 'IDR',
  }, { transaction });
  return { subscription, purchase, created: true };
});

const canDiscard = purchase => purchase?.status === 'pending' &&
  purchase.purchase_type === 'subscription' && !purchase.provider_response &&
  !purchase.provider_transaction_id && !purchase.provider_transaction_status;

const discardPending = (userId, orderId) => sequelize.transaction(async transaction => {
  const lock = transaction.LOCK.UPDATE;
  await User.findByPk(userId, { transaction, lock });
  const purchase = await TokenPurchase.findOne({
    where: { user_id: userId, order_id: orderId, purchase_type: 'subscription' }, transaction, lock,
  });
  if (!purchase) throw httpError(404, 'Order awal tidak ditemukan');
  const row = await AISubscription.findOne({
    where: { user_id: userId, first_order_id: orderId, id: purchase.ai_subscription_id }, transaction, lock,
  });
  if (row?.status === 'cancelled' && purchase.status === 'cancelled') return present(row);
  if (row?.status !== 'awaiting_payment' || !canDiscard(purchase)) {
    throw httpError(409, 'Order sudah diproses. Periksa status pembayaran di detail order.');
  }
  await purchase.update({ status: 'cancelled' }, { transaction });
  await row.update({ status: 'cancelled', cancelled_at: new Date() }, { transaction });
  return present(row);
});

const subscriptionForUser = async (userId) => {
  const row = await AISubscription.findOne({
    where: { user_id: userId }, order: [['id', 'DESC']],
  });
  const data = present(row);
  if (data?.status === 'awaiting_payment') {
    const purchase = await TokenPurchase.findOne({ where: { user_id: userId, order_id: row.first_order_id } });
    data.can_discard = canDiscard(purchase);
  }
  return data;
};

// Called inside the same transaction as the verified order's transition to paid.
const creditInitial = async (purchase, transaction) => {
  const row = await AISubscription.findOne({
    where: { id: purchase.ai_subscription_id, user_id: purchase.user_id, first_order_id: purchase.order_id },
    transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!row || row.status !== 'awaiting_payment' ||
      !moneyMatches(row.price_idr_snapshot, purchase.price_idr_snapshot) ||
      row.token_quota_snapshot !== purchase.token_quota_snapshot) {
    throw httpError(409, 'Order awal dan subscription perlu diperiksa');
  }
  const expiresAt = addMonth(new Date());
  const grant = await tokenWallet.grantSubscriptionTokens({
    userId: row.user_id, subscriptionId: row.id, purchaseId: purchase.id,
    eventKey: 'subscription-initial:' + row.id, amount: row.token_quota_snapshot, expiresAt,
  }, transaction);
  if (!grant.granted) throw httpError(409, 'Kuota awal sudah tercatat');
  await row.update({ status: 'provisioning', period_ends_at: expiresAt }, { transaction });
  return { purchase, granted: true, provisionSubscription: row };
};

// Only the request that committed the first credit may register a recurring charge.
const activateInitialCharge = async (row, provider) => {
  let recurring = null;
  let nextDate = null;
  if (provider.payment_type === 'credit_card' && provider.saved_token_id) {
    try {
      const user = await User.findByPk(row.user_id);
      recurring = await createRecurringSubscription({
        name: row.name, amount: String(toCents(String(row.price_idr_snapshot)) / 100n),
        token: provider.saved_token_id, user, startTime: midtransDate(row.period_ends_at),
      });
      const scheduled = parseProviderDate(recurring.next_execution_at);
      if (scheduled > new Date()) nextDate = scheduled;
    } catch {
      console.warn('[ai-subscription] Periksa perpanjangan untuk subscription ' + row.id);
    }
  }
  return sequelize.transaction(async transaction => {
    await User.findByPk(row.user_id, { transaction, lock: transaction.LOCK.UPDATE });
    const locked = await AISubscription.findByPk(row.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (locked.status === 'provisioning') {
      if (nextDate) {
        await AISubscriptionGrant.update({ expires_at: nextDate }, {
          where: { event_key: 'subscription-initial:' + row.id }, transaction,
        });
      }
      await locked.update({
        provider_subscription_id: recurring?.id || null,
        period_ends_at: nextDate || locked.period_ends_at,
        status: nextDate ? 'active' : 'needs_review',
      }, { transaction });
    }
    return { subscription: present(locked), needs_review: locked.status === 'needs_review' };
  });
};

const cancelSubscription = async (userId, subscriptionId = null) => {
  const row = await AISubscription.findOne({
    where: { user_id: userId, ...(subscriptionId ? { id: subscriptionId } : {}) },
    order: [['id', 'DESC']],
  });
  if (!row) throw httpError(404, 'Subscription tidak ditemukan');
  if (row.status === 'cancelled') return present(row);
  if (row.status === 'awaiting_payment' || row.status === 'provisioning') {
    throw httpError(409, 'Selesaikan atau biarkan kedaluwarsa checkout awal sebelum mengelola perpanjangan');
  }
  if (row.status === 'needs_review' && !row.provider_subscription_id) {
    throw httpError(409, 'Subscription perlu pemeriksaan sebelum pembatalan dapat dipastikan');
  }
  if (row.provider_subscription_id) await cancelRecurringSubscription(row.provider_subscription_id);
  const cancelled = await sequelize.transaction(async (transaction) => {
    const owner = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!owner) throw httpError(404, 'Akun tidak tersedia');
    const locked = await AISubscription.findByPk(row.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (locked.status !== 'cancelled') {
      await locked.update({ status: 'cancelled', cancelled_at: new Date() }, { transaction });
    }
    return locked;
  });
  return present(cancelled);
};

const subscriptionChargeNotification = async (payload) => {
  const subscriptionId = payload.subscription?.id;
  const transactionId = payload.transaction?.transaction_id;
  if (payload.event_name !== 'subscription.charge' || typeof subscriptionId !== 'string') {
    throw httpError(400, 'Notifikasi recurring Midtrans tidak valid');
  }
  const local = await AISubscription.findOne({ where: { provider_subscription_id: subscriptionId } });
  if (!local) throw httpError(404, 'Subscription Midtrans tidak dikenal');
  const providerSubscription = await getRecurringSubscription(subscriptionId);
  if (providerSubscription.name !== local.name ||
      providerSubscription.metadata.soa_subscription !== local.name ||
      providerSubscription.amount !== String(BigInt(toCents(String(local.price_idr_snapshot)) / 100n)) ||
      providerSubscription.currency !== 'IDR') {
    throw httpError(400, 'Detail subscription Midtrans tidak cocok dengan snapshot lokal');
  }
  const statusCode = String(payload.transaction?.status_code || '');
  if (statusCode !== '200' || !transactionId) {
    if (providerSubscription.status === 'inactive') {
      await sequelize.transaction(async (transaction) => {
        const owner = await User.findByPk(local.user_id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!owner) throw httpError(404, 'Pemilik subscription tidak ditemukan');
        const locked = await AISubscription.findByPk(local.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (locked.status === 'active' && locked.period_ends_at <= new Date()) {
          await locked.update({ status: 'past_due' }, { transaction });
        }
      });
    }
    return { accepted: true, granted: false };
  }
  const payment = await getTransactionStatus({ transactionId });
  const orderPattern = new RegExp(`^${local.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-?\\d{32}$`);
  if (!payment || !orderPattern.test(payment.order_id) ||
      payment.status_code !== '200' || !['capture', 'settlement'].includes(payment.transaction_status) ||
      (payment.fraud_status && payment.fraud_status !== 'accept') ||
      payment.currency !== 'IDR' || !moneyMatches(local.price_idr_snapshot, payment.gross_amount)) {
    throw httpError(400, 'Transaksi recurring Midtrans tidak cocok atau belum terverifikasi');
  }
  const periodEnd = parseProviderDate(providerSubscription.next_execution_at);
  const paidAt = parseProviderDate(payment.transaction_time);
  const eventKey = 'subscription-charge:' + local.id + ':' + payment.transaction_id;
  const result = await sequelize.transaction(async (transaction) => {
    const owner = await User.findByPk(local.user_id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!owner) throw httpError(404, 'Pemilik subscription tidak ditemukan');
    const locked = await AISubscription.findByPk(local.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!['active', 'past_due'].includes(locked.status)) return { granted: false };
    const previous = await AISubscriptionGrant.findOne({ where: { event_key: eventKey }, transaction });
    // An old payment cannot use a newer schedule from the provider to extend credit.
    if (previous || paidAt < locked.period_ends_at) return { granted: false };
    if (periodEnd <= new Date() || periodEnd <= locked.period_ends_at || periodEnd <= paidAt) {
      throw httpError(503, 'Jadwal siklus berikutnya belum terkonfirmasi');
    }
    const grant = await tokenWallet.grantSubscriptionTokens({
      userId: local.user_id, subscriptionId: local.id, eventKey,
      amount: local.token_quota_snapshot, expiresAt: periodEnd,
    }, transaction);
    await locked.update({
      status: providerSubscription.status === 'active' ? 'active' : 'past_due',
      period_ends_at: periodEnd,
    }, { transaction });
    return grant;
  });
  return { accepted: true, granted: result.granted };
};

module.exports = {
  createSubscriptionOrder, subscriptionForUser, creditInitial, activateInitialCharge,
  cancelSubscription, discardPending, subscriptionChargeNotification, present,
};
