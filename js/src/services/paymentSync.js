const { Op } = require('sequelize');
const { TokenPurchase } = require('../models');
const checkout = require('./tokenCheckout');
const { getProviderConfig } = require('./midtrans');

const bounded = (value, fallback, min, max) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
};
const runPaymentSync = async ({ batchSize = 10 } = {}) => {
  getProviderConfig();
  const rows = await TokenPurchase.findAll({
    where: { status: 'pending', order_id: { [Op.like]: 'SOA-%' } },
    order: [['payment_checked_at', 'ASC'], ['id', 'ASC']], limit: bounded(batchSize, 10, 1, 50),
  });
  const result = { checked: 0, paid: 0, deferred: 0 };
  // Bounded concurrency. Mark the inquiry time even when the provider is offline
  // so a failing old order cannot starve a new payment in the next batch.
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(3, rows.length) }, async () => {
    while (index < rows.length) {
      const row = rows[index++];
      try {
        await row.update({ payment_checked_at: new Date() });
        const response = await checkout.syncOwnedPayment({ userId: row.user_id, orderId: row.order_id });
        result.checked++;
        if (response.purchase.status === 'paid') result.paid++;
      } catch { result.deferred++; }
    }
  }));
  return result;
};
const startPaymentSync = ({ intervalMs, initialDelayMs = 1000, onError = () => console.warn('[payment-sync] Pemeriksaan ditunda; periksa koneksi database/Midtrans.') } = {}) => {
  if (process.env.MIDTRANS_AUTO_SYNC === 'false') return { stop() {}, enabled: false };
  const interval = intervalMs ?? bounded(process.env.MIDTRANS_SYNC_INTERVAL_MS, 15000, 1000, 300000);
  const batchSize = bounded(process.env.MIDTRANS_SYNC_BATCH_SIZE, 10, 1, 50);
  let timer, stopped = false;
  const tick = async () => {
    try { await runPaymentSync({ batchSize }); } catch { onError(); }
    if (!stopped) { timer = setTimeout(tick, interval); timer.unref?.(); }
  };
  timer = setTimeout(tick, initialDelayMs); timer.unref?.();
  return { enabled: true, stop() { stopped = true; clearTimeout(timer); } };
};
module.exports = { runPaymentSync, startPaymentSync };
