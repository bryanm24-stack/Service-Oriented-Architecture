const { Op } = require('sequelize');
const { User, TokenWallet, TokenLedger, TokenPurchase, AIUsage, AISubscriptionGrant, sequelize } = require('../models');
const httpError = require('../utils/httpError');

const MAX_TOKENS = 2147483647n;
const safe = (value) => {
  const number = BigInt(String(value));
  if (number < 0n || number > MAX_TOKENS) throw httpError(409, 'Nilai kuota melewati batas aman');
  return number;
};
const ensureWallet = async (userId, transaction) => {
  // A locking read sees the latest committed wallet after waiting for the
  // owner's lock. findOrCreate can read an older REPEATABLE READ snapshot and
  // try to insert a wallet that another payment request has just created.
  const wallet = await TokenWallet.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
  if (wallet) return wallet;
  return TokenWallet.create({ user_id: userId, balance: 0, available_tokens: 0, reserved_tokens: 0 }, { transaction });
};
const writeLedger = async ({ userId, eventKey, purchaseId = null, type, status = 'completed', amount, wallet, reason }, transaction) => TokenLedger.create({
  user_id: userId, token_purchase_id: purchaseId, event_key: eventKey, entry_type: type, status,
  amount: safe(amount).toString(), available_after: safe(wallet.available_tokens).toString(),
  reserved_after: safe(wallet.reserved_tokens).toString(), balance_after: safe(wallet.available_tokens).toString(), reason,
}, { transaction });

const expireSubscriptionGrants = async ({ userId, transaction, subscriptionId = null, force = false }) => {
  const where = {
    user_id: userId,
    expired_at: null,
    remaining_tokens: { [Op.gt]: 0 },
    ...(subscriptionId ? { subscription_id: subscriptionId } : {}),
    ...(!force ? { expires_at: { [Op.lte]: new Date() } } : {}),
  };
  const grants = await AISubscriptionGrant.findAll({
    where, order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE,
  });
  if (!grants.length) return 0n;
  const wallet = await ensureWallet(userId, transaction);
  let available = safe(wallet.available_tokens);
  let expired = 0n;
  for (const grant of grants) {
    const amount = safe(grant.remaining_tokens);
    if (amount === 0n) continue;
    if (available < amount) throw httpError(409, 'Saldo kuota subscription tidak konsisten');
    available -= amount;
    expired += amount;
    await grant.update({ remaining_tokens: 0, expired_at: new Date() }, { transaction });
    await wallet.update({ available_tokens: available.toString(), balance: available.toString() }, { transaction });
    await writeLedger({
      userId, eventKey: `subscription-expire:${grant.id}`, type: 'expire',
      amount, wallet, reason: 'subscription_quota_expired',
    }, transaction);
  }
  return expired;
};

const reserve = async ({ userId, idempotencyKey, promptHash, legacyPromptHash, reserveTokens, provider, model }) => sequelize.transaction(async (transaction) => {
  await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE }).then((user) => { if (!user) throw httpError(401, 'Akun tidak tersedia'); });
  const existing = await AIUsage.findOne({ where: { user_id: userId, idempotency_key: idempotencyKey }, transaction, lock: transaction.LOCK.UPDATE });
  if (existing) {
    if (existing.prompt_hash !== promptHash && existing.prompt_hash !== legacyPromptHash) throw httpError(409, 'Idempotency-Key sudah digunakan untuk permintaan berbeda');
    return { usage: existing, replay: true };
  }
  const wallet = await ensureWallet(userId, transaction);
  await expireSubscriptionGrants({ userId, transaction });
  await wallet.reload({ transaction });
  const available = safe(wallet.available_tokens); const held = safe(reserveTokens);
  if (safe(safe(wallet.reserved_tokens) + held) > MAX_TOKENS) throw httpError(409, 'Total reservasi melewati batas aman');
  if (available < held) throw httpError(409, 'Saldo token tidak mencukupi', 'INSUFFICIENT_TOKENS');
  const grant = await AISubscriptionGrant.findOne({
    where: { user_id: userId, expired_at: null, expires_at: { [Op.gt]: new Date() }, remaining_tokens: { [Op.gt]: 0 } },
    order: [['expires_at', 'ASC'], ['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE,
  });
  const grantBalance = grant ? safe(grant.remaining_tokens) : 0n;
  const subscriptionHeld = grantBalance < held ? grantBalance : held;
  if (grant && subscriptionHeld > 0n) {
    await grant.update({ remaining_tokens: (grantBalance - subscriptionHeld).toString() }, { transaction });
  }
  await wallet.update({ available_tokens: (available - held).toString(), reserved_tokens: (safe(wallet.reserved_tokens) + held).toString(), balance: (available - held).toString() }, { transaction });
  const usage = await AIUsage.create({ user_id: userId, idempotency_key: idempotencyKey, prompt_hash: promptHash, provider, model, status: 'reserved', reserved_tokens: held.toString(), subscription_grant_id: subscriptionHeld > 0n ? grant.id : null, subscription_reserved_tokens: subscriptionHeld.toString(), reservation_expires_at: new Date(Date.now() + 15 * 60 * 1000) }, { transaction });
  await writeLedger({ userId, eventKey: `ai:${usage.id}:reserve`, type: 'reserve', status: 'reserved', amount: held, wallet, reason: 'ai_reservation' }, transaction);
  return { usage, replay: false };
});

const commitUsage = async ({ usageId, userId, inputTokens, outputTokens, providerTotal, thinkingTokens = 0, cacheTokens = 0, toolTokens = 0, responseText }) => sequelize.transaction(async (transaction) => {
  const usage = await AIUsage.findOne({ where: { id: usageId, user_id: userId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!usage) throw httpError(404, 'Permintaan AI tidak ditemukan');
  if (usage.status === 'completed') return { usage, replay: true };
  if (usage.status !== 'reserved') throw httpError(409, 'Penggunaan AI memerlukan pemeriksaan manual');
  const actual = safe(safe(inputTokens) + safe(outputTokens));
  const reserved = safe(usage.reserved_tokens);
  const wallet = await ensureWallet(userId, transaction);
  const currentReserved = safe(wallet.reserved_tokens);
  if (currentReserved < reserved) throw httpError(409, 'Saldo reservasi tidak konsisten');
  const available = safe(wallet.available_tokens);
  if (actual > reserved && available < actual - reserved) {
    await usage.update({ status: 'needs_reconciliation', input_tokens: Number(inputTokens), output_tokens: Number(outputTokens), provider_total_tokens: providerTotal == null ? null : Number(providerTotal), actual_tokens: actual.toString(), error_code: 'ACTUAL_EXCEEDS_RESERVATION' }, { transaction });
    await TokenLedger.update({ status: 'needs_reconciliation' }, { where: { user_id: userId, event_key: `ai:${usage.id}:reserve` }, transaction });
    return { usage, replay: false, needsReconciliation: true };
  }
  const nextReserved = safe(currentReserved - reserved);
  const grant = usage.subscription_grant_id ? await AISubscriptionGrant.findOne({
    where: { id: usage.subscription_grant_id, user_id: userId }, transaction, lock: transaction.LOCK.UPDATE,
  }) : null;
  const subscriptionReserved = safe(usage.subscription_reserved_tokens || 0);
  const subscriptionConsumed = actual < subscriptionReserved ? actual : subscriptionReserved;
  const subscriptionUnused = subscriptionReserved - subscriptionConsumed;
  const restoreSubscription = grant && !grant.expired_at && new Date(grant.expires_at) > new Date() ? subscriptionUnused : 0n;
  const unusedReserved = actual < reserved ? reserved - actual : 0n;
  const restorePurchased = unusedReserved - subscriptionUnused;
  if (actual > reserved) {
    const extra = actual - reserved;
    const activeGrant = await AISubscriptionGrant.findOne({
      where: { user_id: userId, expired_at: null, expires_at: { [Op.gt]: new Date() }, remaining_tokens: { [Op.gt]: 0 } },
      order: [['expires_at', 'ASC'], ['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE,
    });
    if (activeGrant) {
      const activeBalance = safe(activeGrant.remaining_tokens);
      const extraSubscription = activeBalance < extra ? activeBalance : extra;
      await activeGrant.update({ remaining_tokens: (activeBalance - extraSubscription).toString() }, { transaction });
    }
  }
  const extra = actual > reserved ? actual - reserved : 0n;
  const nextAvailable = safe(available - extra + restorePurchased + restoreSubscription);
  if (grant && restoreSubscription > 0n) {
    await grant.update({ remaining_tokens: (safe(grant.remaining_tokens) + restoreSubscription).toString() }, { transaction });
  }
  await wallet.update({ available_tokens: nextAvailable.toString(), reserved_tokens: nextReserved.toString(), balance: nextAvailable.toString() }, { transaction });
  await usage.update({ status: 'completed', input_tokens: Number(inputTokens), output_tokens: Number(outputTokens), provider_total_tokens: providerTotal == null ? null : Number(providerTotal), thinking_tokens: thinkingTokens == null ? null : Number(thinkingTokens), cache_tokens: cacheTokens == null ? null : Number(cacheTokens), tool_tokens: toolTokens == null ? null : Number(toolTokens), actual_tokens: actual.toString(), response_text: responseText, completed_at: new Date(), error_code: null }, { transaction });
  await writeLedger({ userId, eventKey: `ai:${usage.id}:debit`, type: 'debit', amount: actual, wallet, reason: 'ai_usage' }, transaction);
  if (restorePurchased + restoreSubscription > 0n) {
    await writeLedger({
      userId, eventKey: `ai:${usage.id}:release`, type: 'release',
      amount: restorePurchased + restoreSubscription, wallet, reason: 'unused_reservation',
    }, transaction);
  }
  if (subscriptionUnused > restoreSubscription) {
    await writeLedger({
      userId, eventKey: `ai:${usage.id}:subscription-expire`, type: 'expire',
      amount: subscriptionUnused - restoreSubscription, wallet, reason: 'subscription_quota_expired',
    }, transaction);
  }
  await TokenLedger.update({ status: 'completed' }, { where: { user_id: userId, event_key: `ai:${usage.id}:reserve` }, transaction });
  return { usage, replay: false };
});

const markDispatched = async ({ usageId, userId }) => sequelize.transaction(async (transaction) => {
  const usage = await AIUsage.findOne({ where: { id: usageId, user_id: userId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!usage || usage.status !== 'reserved' || new Date(usage.reservation_expires_at) <= new Date()) throw httpError(409, 'Reservasi tidak lagi aktif untuk dikirim ke provider');
  await usage.update({ dispatch_started_at: new Date() }, { transaction });
  return usage;
});

const release = async ({ usageId, userId, reason = 'ai_failed_before_dispatch', allowAfterDispatch = false }) => sequelize.transaction(async (transaction) => {
  const usage = await AIUsage.findOne({ where: { id: usageId, user_id: userId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!usage || usage.status !== 'reserved' || (usage.dispatch_started_at && !allowAfterDispatch)) return { released: false, usage };
  const wallet = await ensureWallet(userId, transaction);
  const reserved = safe(usage.reserved_tokens); const current = safe(wallet.reserved_tokens);
  if (current < reserved) throw httpError(409, 'Saldo reservasi tidak konsisten');
  const grant = usage.subscription_grant_id ? await AISubscriptionGrant.findOne({
    where: { id: usage.subscription_grant_id, user_id: userId }, transaction, lock: transaction.LOCK.UPDATE,
  }) : null;
  const subscriptionReserved = safe(usage.subscription_reserved_tokens || 0);
  const restoreSubscription = grant && !grant.expired_at && new Date(grant.expires_at) > new Date() ? subscriptionReserved : 0n;
  const available = safe(safe(wallet.available_tokens) + reserved - subscriptionReserved + restoreSubscription);
  const nextReserved = safe(current - reserved);
  if (grant && restoreSubscription > 0n) {
    await grant.update({ remaining_tokens: (safe(grant.remaining_tokens) + restoreSubscription).toString() }, { transaction });
  }
  await wallet.update({ available_tokens: available.toString(), reserved_tokens: nextReserved.toString(), balance: available.toString() }, { transaction });
  await usage.update({ status: 'failed', error_code: reason, completed_at: new Date() }, { transaction });
  const restored = reserved - subscriptionReserved + restoreSubscription;
  if (restored > 0n) await writeLedger({ userId, eventKey: `ai:${usage.id}:release`, type: 'release', amount: restored, wallet, reason }, transaction);
  if (subscriptionReserved > restoreSubscription) {
    await writeLedger({
      userId, eventKey: `ai:${usage.id}:subscription-expire`, type: 'expire',
      amount: subscriptionReserved - restoreSubscription, wallet, reason: 'subscription_quota_expired',
    }, transaction);
  }
  await TokenLedger.update({ status: 'failed' }, { where: { user_id: userId, event_key: `ai:${usage.id}:reserve` }, transaction });
  return { released: true, usage };
});

const markNeedsReconciliation = async ({ usageId, userId, reason }) => sequelize.transaction(async (transaction) => {
  const usage = await AIUsage.findOne({ where: { id: usageId, user_id: userId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!usage || usage.status !== 'reserved') return usage;
  await usage.update({ status: 'needs_reconciliation', error_code: reason }, { transaction });
  await TokenLedger.update({ status: 'needs_reconciliation' }, { where: { user_id: userId, event_key: `ai:${usage.id}:reserve` }, transaction });
  return usage;
});

const grantPurchase = async (purchaseId, externalTransaction = null) => {
  const execute = async (transaction) => {
    const purchase = await TokenPurchase.findByPk(purchaseId, { transaction, lock: transaction.LOCK.UPDATE });
    if (purchase?.purchase_type === 'subscription') throw httpError(409, 'Gunakan kredit kuota subscription');
    if (!purchase || purchase.status !== 'paid') throw httpError(409, 'Pembelian belum berstatus paid');
    const previous = await TokenLedger.findOne({ where: { token_purchase_id: purchase.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (previous) return { granted: false, ledgerId: previous.id };
    const wallet = await ensureWallet(purchase.user_id, transaction);
    const available = safe(safe(wallet.available_tokens) + safe(purchase.token_quota_snapshot));
    safe(available + safe(wallet.reserved_tokens));
    await wallet.update({ available_tokens: available.toString(), balance: available.toString() }, { transaction });
    const ledger = await writeLedger({ userId: purchase.user_id, purchaseId: purchase.id, eventKey: `purchase:${purchase.id}`, type: 'credit', amount: purchase.token_quota_snapshot, wallet, reason: 'purchase' }, transaction);
    return { granted: true, ledgerId: ledger.id, balance: available.toString() };
  };
  return externalTransaction ? execute(externalTransaction) : sequelize.transaction(execute);
};

const grantSubscriptionTokens = async ({ userId, subscriptionId, eventKey, amount, expiresAt, purchaseId = null }, externalTransaction = null) => {
  const execute = async (transaction) => {
    const owner = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!owner) throw httpError(404, 'Pemilik subscription tidak ditemukan');
    const wallet = await ensureWallet(userId, transaction);
    const existing = await AISubscriptionGrant.findOne({ where: { event_key: eventKey }, transaction, lock: transaction.LOCK.UPDATE });
    if (existing) return { granted: false, grantId: existing.id };
    await expireSubscriptionGrants({ userId, transaction, subscriptionId, force: true });
    await wallet.reload({ transaction });
    const quota = safe(amount);
    if (quota === 0n) throw httpError(400, 'Kuota subscription harus lebih dari nol');
    const available = safe(safe(wallet.available_tokens) + quota);
    safe(available + safe(wallet.reserved_tokens));
    const grant = await AISubscriptionGrant.create({
      user_id: userId, subscription_id: subscriptionId, event_key: eventKey,
      granted_tokens: quota.toString(), remaining_tokens: quota.toString(), expires_at: expiresAt,
    }, { transaction });
    await wallet.update({ available_tokens: available.toString(), balance: available.toString() }, { transaction });
    await writeLedger({ userId, purchaseId, eventKey: `subscription-credit:${grant.id}`, type: 'credit', amount: quota, wallet, reason: 'subscription_quota' }, transaction);
    return { granted: true, grantId: grant.id, balance: available.toString() };
  };
  return externalTransaction ? execute(externalTransaction) : sequelize.transaction(execute);
};

const recoverExpiredReservations = async () => {
  const expired = await AIUsage.findAll({ where: { status: 'reserved', reservation_expires_at: { [Op.lte]: new Date() } }, order: [['id','ASC']], limit: 100 });
  const result = { inspected: expired.length, released_before_dispatch: 0, marked_for_reconciliation: 0 };
  for (const row of expired) {
    if (!row.dispatch_started_at) {
      const outcome = await release({ usageId: row.id, userId: row.user_id, reason: 'RESERVATION_EXPIRED_BEFORE_DISPATCH' });
      if (outcome.released) result.released_before_dispatch += 1;
      else if (outcome.usage?.status === 'reserved' && outcome.usage.dispatch_started_at) {
        await markNeedsReconciliation({ usageId: row.id, userId: row.user_id, reason: 'RESERVATION_EXPIRED_AFTER_DISPATCH' });
        result.marked_for_reconciliation += 1;
      }
    } else {
      await markNeedsReconciliation({ usageId: row.id, userId: row.user_id, reason: 'RESERVATION_EXPIRED_AFTER_DISPATCH' });
      result.marked_for_reconciliation += 1;
    }
  }
  return result;
};

const walletSummary = async (userId) => {
  const wallet = await sequelize.transaction(async (transaction) => {
    const user = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!user) throw httpError(401, 'Akun tidak tersedia');
    const current = await ensureWallet(userId, transaction);
    await expireSubscriptionGrants({ userId, transaction });
    return current.reload({ transaction });
  });
  return { balance: String(wallet.available_tokens), available_tokens: String(wallet.available_tokens), reserved_tokens: String(wallet.reserved_tokens), total_tokens: safe(safe(wallet.available_tokens) + safe(wallet.reserved_tokens)).toString() };
};

const jakartaDateRange = (startDate, endDate) => ({
  ...(startDate ? { [Op.gte]: new Date(`${startDate}T00:00:00+07:00`) } : {}),
  ...(endDate ? { [Op.lt]: new Date(new Date(`${endDate}T00:00:00+07:00`).getTime() + 86400000) } : {}),
});

const monthRange = period => {
  const [year, month] = period.split('-').map(Number);
  const bound = index => new Date(Date.UTC(year, index, 1) - 7 * 3600000);
  return { start: bound(month - 1), end: bound(month) };
};

const usageList = async ({ userId, limit, offset, status, period, startDate, endDate,
  sortBy = 'createdAt', sort = 'DESC' }) => {
  const where = { user_id: userId };
  if (status) where.status = status;
  if (period) {
    const { start, end } = monthRange(period);
    where.createdAt = { [Op.gte]: start, [Op.lt]: end };
  } else if (startDate || endDate) where.createdAt = jakartaDateRange(startDate, endDate);
  return AIUsage.findAndCountAll({
    where, limit, offset, order: [[sortBy, sort], ['id', sort]],
    attributes: { exclude: ['prompt_hash', 'response_text', 'idempotency_key', 'resolution_reason', 'resolution_reference'] },
    include: [{ model: User, as: 'user', attributes: ['id'], required: true }],
  });
};

const ledgerList = async ({ userId, limit, offset, type, startDate, endDate }) => {
  const where = { user_id: userId, ...(type ? { entry_type: type } : {}), ...(startDate || endDate ? { createdAt: jakartaDateRange(startDate, endDate) } : {}) };
  const { rows, count } = await TokenLedger.findAndCountAll({ where, limit, offset, order: [['id', 'DESC']] });
  return { rows, count };
};

// Explicit operator decision only, after checking provider evidence outside this API.
// The usage lock and the unique ai:* event keys make repeated decisions idempotent.
const resolveUsage = ({ usageId, actorId, action, inputTokens, outputTokens, reason, reference }) =>
  sequelize.transaction(async transaction => {
    const usage = await AIUsage.findByPk(usageId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!usage) throw httpError(404, 'Permintaan AI tidak ditemukan');
    if (usage.resolved_at) {
      const same = usage.resolution_action === action && usage.resolution_reason === reason && usage.resolution_reference === reference &&
        (action !== 'debit' || (Number(usage.input_tokens) === inputTokens && Number(usage.output_tokens) === outputTokens));
      if (!same) throw httpError(409, 'Usage sudah diselesaikan dengan keputusan berbeda');
      return { id: String(usage.id), status: usage.status, replayed: true };
    }
    if (usage.status !== 'needs_reconciliation') throw httpError(409, 'Hanya usage perlu rekonsiliasi yang dapat diselesaikan');
    const account = await ensureWallet(usage.user_id, transaction);
    const held = safe(usage.reserved_tokens), currentHeld = safe(account.reserved_tokens), available = safe(account.available_tokens);
    if (currentHeld < held) throw httpError(409, 'Saldo reservasi tidak konsisten');
    const actual = action === 'debit' ? safe(safe(inputTokens) + safe(outputTokens)) : 0n;
    if (actual > available + held) throw httpError(409, 'Saldo belum cukup untuk debit terverifikasi');
    const grant = usage.subscription_grant_id ? await AISubscriptionGrant.findOne({
      where: { id: usage.subscription_grant_id, user_id: usage.user_id }, transaction, lock: transaction.LOCK.UPDATE,
    }) : null;
    const subscriptionHeld = safe(usage.subscription_reserved_tokens || 0);
    const subscriptionConsumed = actual < subscriptionHeld ? actual : subscriptionHeld;
    const subscriptionUnused = subscriptionHeld - subscriptionConsumed;
    const restoreSubscription = grant && !grant.expired_at && new Date(grant.expires_at) > new Date() ? subscriptionUnused : 0n;
    const unused = actual < held ? held - actual : 0n;
    const restorePurchased = unused - subscriptionUnused;
    const extra = actual > held ? actual - held : 0n;
    let extraGrant = null;
    let extraFromSubscription = 0n;
    if (extra > 0n) {
      extraGrant = await AISubscriptionGrant.findOne({
        where: { user_id: usage.user_id, expired_at: null, expires_at: { [Op.gt]: new Date() }, remaining_tokens: { [Op.gt]: 0 } },
        order: [['expires_at', 'ASC'], ['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE,
      });
      if (extraGrant) {
        const remaining = safe(extraGrant.remaining_tokens);
        extraFromSubscription = remaining < extra ? remaining : extra;
      }
    }
    const next = safe(available - extra + restorePurchased + restoreSubscription);
    if (grant && (restoreSubscription > 0n || (extraGrant?.id === grant.id && extraFromSubscription > 0n))) {
      await grant.update({
        remaining_tokens: (safe(grant.remaining_tokens) -
          (extraGrant?.id === grant.id ? extraFromSubscription : 0n) + restoreSubscription).toString(),
      }, { transaction });
    }
    if (extraGrant && extraGrant.id !== grant?.id && extraFromSubscription > 0n) {
      await extraGrant.update({ remaining_tokens: (safe(extraGrant.remaining_tokens) - extraFromSubscription).toString() }, { transaction });
    }
    await account.update({ available_tokens: String(next), balance: String(next), reserved_tokens: String(currentHeld - held) }, { transaction });
    const status = action === 'debit' ? 'completed' : 'failed';
    await usage.update({ status, completed_at: new Date(), resolved_at: new Date(), resolved_by: actorId,
      resolution_action: action, resolution_reason: reason, resolution_reference: reference,
      error_code: action === 'release' ? 'MANUAL_PROVIDER_NOT_PROCESSED' : null,
      ...(action === 'debit' ? { input_tokens: inputTokens, output_tokens: outputTokens, actual_tokens: String(actual),
        response_text: usage.response_text || 'Pemakaian token telah diverifikasi operator. Jawaban asli tidak tersedia untuk ditampilkan kembali.' } : {}),
    }, { transaction });
    if (action === 'debit') await writeLedger({ userId: usage.user_id, eventKey: `ai:${usage.id}:debit`, type: 'debit', amount: actual, wallet: account, reason: 'operator_verified_usage' }, transaction);
    if (restorePurchased + restoreSubscription > 0n) {
      await writeLedger({
        userId: usage.user_id, eventKey: `ai:${usage.id}:release`, type: 'release',
        amount: restorePurchased + restoreSubscription, wallet: account, reason: 'operator_verified_resolution',
      }, transaction);
    }
    if (subscriptionUnused > restoreSubscription) {
      await writeLedger({
        userId: usage.user_id, eventKey: `ai:${usage.id}:subscription-expire`, type: 'expire',
        amount: subscriptionUnused - restoreSubscription, wallet: account, reason: 'subscription_quota_expired',
      }, transaction);
    }
    await TokenLedger.update({ status }, { where: { user_id: usage.user_id, event_key: `ai:${usage.id}:reserve` }, transaction });
    return { id: String(usage.id), status, replayed: false };
  });
module.exports = { resolveUsage, monthRange, reserve, markDispatched, commitUsage, release, grantPurchase, grantSubscriptionTokens, expireSubscriptionGrants, markNeedsReconciliation, recoverExpiredReservations, walletSummary, usageList, ledgerList, MAX_TOKENS };
