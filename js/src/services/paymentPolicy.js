const httpError = require('../utils/httpError');

const paymentEnvironment = (env = process.env) => {
  const environment = env.MIDTRANS_ENVIRONMENT?.trim() || 'sandbox';
  if (!['sandbox', 'production'].includes(environment)) throw httpError(503, 'Environment pembayaran tidak valid');
  return environment;
};

const safeCheckoutUrl = (value, environment = paymentEnvironment()) => {
  if (typeof value !== 'string' || /[\u0000-\u0020\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    const host = environment === 'sandbox' ? 'app.sandbox.midtrans.com' : environment === 'production' ? 'app.midtrans.com' : null;
    return typeof value === 'string' && url.protocol === 'https:' && url.hostname === host &&
      !url.port && !url.username && !url.password && !url.hash && url.pathname.startsWith('/snap/');
  } catch { return false; }
};

const notificationUrl = (env = process.env) => {
  const value = env.MIDTRANS_NOTIFICATION_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash && !url.search &&
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        url.pathname === '/api/v1/payments/midtrans/notifications') return value;
  } catch {}
  throw httpError(503, 'MIDTRANS_NOTIFICATION_URL harus endpoint HTTPS publik notifikasi pembayaran');
};

const finishUrl = (orderId, env = process.env) => {
  try {
    const url = new URL(env.MIDTRANS_FINISH_URL || 'http://127.0.0.1:8000/app/token-purchases');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        (paymentEnvironment(env) === 'production' && url.protocol !== 'https:')) throw new Error();
    const prefix = url.pathname.replace(/\/$/, '').replace(/\/SOA-[0-9a-f-]{36}$/, '');
    url.pathname = prefix + '/' + encodeURIComponent(orderId);
    url.search = ''; url.hash = '';
    return url.toString();
  } catch { throw httpError(503, 'MIDTRANS_FINISH_URL belum valid untuk environment pembayaran'); }
};

module.exports = { paymentEnvironment, safeCheckoutUrl, notificationUrl, finishUrl };
