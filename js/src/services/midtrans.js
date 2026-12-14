const axios = require('axios');
const crypto = require('node:crypto');
const { requestUpstream, mapUpstreamError } = require('./upstream');
const httpError = require('../utils/httpError');
const { safeCheckoutUrl, notificationUrl, finishUrl } = require('./paymentPolicy');

const hosts = {
  sandbox: 'https://api.sandbox.midtrans.com',
  production: 'https://api.midtrans.com',
};

// Snap checkout uses app.*; Core status inquiry continues to use api.*.
const snapHosts = {
  sandbox: 'https://app.sandbox.midtrans.com',
  production: 'https://app.midtrans.com',
};

const transactionStatuses = new Set([
  'authorize',
  'capture',
  'settlement',
  'pending',
  'deny',
  'cancel',
  'expire',
  'failure',
  'refund',
  'partial_refund',
  'chargeback',
  'partial_chargeback',
]);

const validIdentifier = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 255 &&
  value === value.trim() &&
  !/[\u0000-\u001f\u007f]/.test(value) &&
  value !== '.' &&
  value !== '..';

const configurationError = () =>
  httpError(503, 'MIDTRANS_ORDER_IDS harus memetakan ID user ke order unik yang valid');

const getProviderConfig = (env = process.env) => {
  const environment = env.MIDTRANS_ENVIRONMENT?.trim() || 'sandbox';
  if (!Object.hasOwn(hosts, environment)) {
    throw httpError(503, 'MIDTRANS_ENVIRONMENT harus sandbox atau production');
  }
  const serverKey = env.MIDTRANS_SERVER_KEY?.trim();
  const prefix = environment === 'sandbox' ? 'SB-Mid-server-' : 'Mid-server-';
  if (!serverKey || !serverKey.startsWith(prefix) || serverKey.length <= prefix.length ||
      /[\s:]/.test(serverKey) ||
      /dummy|placeholder|isi[_-]|your[_-]|change[_-]me/i.test(serverKey)) {
    throw httpError(503, 'MIDTRANS_SERVER_KEY belum valid atau tidak sesuai environment');
  }
  return { environment, baseUrl: hosts[environment], serverKey };
};

// Pemetaan ini milik operator aplikasi, tidak pernah diambil dari body/query client.
// String lama tetap didukung. Object dapat menyertakan transaction_id dari provider.
const getMidtransConfig = (userId, env = process.env) => {
  const environment = env.MIDTRANS_ENVIRONMENT?.trim() || 'sandbox';

  if (!Object.hasOwn(hosts, environment)) {
    throw httpError(503, 'MIDTRANS_ENVIRONMENT harus sandbox atau production');
  }

  const serverKey = env.MIDTRANS_SERVER_KEY?.trim();
  const prefix = environment === 'sandbox' ? 'SB-Mid-server-' : 'Mid-server-';

  if (
    !serverKey ||
    !serverKey.startsWith(prefix) ||
    serverKey.length <= prefix.length ||
    /[\s:]/.test(serverKey) ||
    /dummy|placeholder|isi[_-]|your[_-]|change[_-]me/i.test(serverKey)
  ) {
    throw httpError(503, 'MIDTRANS_SERVER_KEY belum valid atau tidak sesuai environment');
  }

  let mappings;

  try {
    mappings = JSON.parse(env.MIDTRANS_ORDER_IDS || '{}');
  } catch {
    throw configurationError();
  }

  if (!mappings || typeof mappings !== 'object' || Array.isArray(mappings)) {
    throw configurationError();
  }

  const orders = new Map();
  const orderIds = new Set();
  const transactionIds = new Set();

  for (const [id, entry] of Object.entries(mappings)) {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      throw configurationError();
    }

    const order = typeof entry === 'string' ? { order_id: entry } : entry;

    if (
      !order ||
      typeof order !== 'object' ||
      Array.isArray(order) ||
      Object.keys(order).some((key) => !['order_id', 'transaction_id'].includes(key)) ||
      !validIdentifier(order.order_id) ||
      (Object.hasOwn(order, 'transaction_id') && !validIdentifier(order.transaction_id)) ||
      orderIds.has(order.order_id) ||
      (order.transaction_id && transactionIds.has(order.transaction_id))
    ) {
      throw configurationError();
    }

    orderIds.add(order.order_id);
    if (order.transaction_id) transactionIds.add(order.transaction_id);
    orders.set(id, order);
  }

  const order = orders.get(String(userId));

  if (!order) {
    throw httpError(503, 'Order Midtrans untuk user ini belum dikonfigurasi');
  }

  return { environment, baseUrl: hosts[environment], serverKey, order };
};

const providerStatusError = (status) => {
  if (Number(status) === 404) {
    return httpError(404, 'Order user belum ditemukan di Midtrans pada environment ini');
  }

  if ([401, 403].includes(Number(status))) {
    return httpError(502, 'Autentikasi/izin Midtrans ditolak; periksa Server Key, environment, serta izin Core API Read dan Snap Checkout Write');
  }

  return null;
};

const mapMidtransError = (error) => {
  if (axios.isAxiosError(error)) {
    const mapped = providerStatusError(error.response?.status);
    if (mapped) return mapped;
  }

  return mapUpstreamError(error);
};

const optionalText = (value) => (typeof value === 'string' && value.trim() ? value : null);

// Snap orders also use the Core Status API. No MIDTRANS_ORDER_IDS mapping is
// needed: callers take the order ID from the local purchase, never a client price.
const getTransactionStatus = async ({ orderId = null, transactionId = null }) => {
  if ((!orderId && !transactionId) || (orderId && !validIdentifier(orderId)) ||
      (transactionId && !validIdentifier(transactionId))) {
    throw httpError(400, 'Identitas order Midtrans tidak valid');
  }
  const { baseUrl, serverKey } = getProviderConfig();
  let response;
  try {
    response = await requestUpstream({
      method: 'GET', url: `${baseUrl}/v2/${encodeURIComponent(transactionId || orderId)}/status`,
      headers: {
        Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
        Accept: 'application/json', 'Content-Type': 'application/json',
      },
    }, mapMidtransError);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw httpError(502, 'Respons status Midtrans tidak valid');
  }
  if (Number(data.status_code) === 404) return null;
  const failure = providerStatusError(data.status_code);
  if (failure) throw failure;
  const status = typeof data.transaction_status === 'string' ? data.transaction_status.toLowerCase() : '';
  const fraud = data.fraud_status == null || data.fraud_status === '' ? null : String(data.fraud_status).toLowerCase();
  // The documented Core API amount is IDR; some older responses omit currency.
  const currency = data.currency === undefined ? 'IDR' : data.currency;
  if (!validIdentifier(data.order_id) || (orderId && data.order_id !== orderId) || !validIdentifier(data.transaction_id) ||
      (transactionId && data.transaction_id !== transactionId) ||
      !transactionStatuses.has(status) || !/^\d{3}$/.test(String(data.status_code)) ||
      Number(data.status_code) >= 500 || typeof data.gross_amount !== 'string' ||
      !/^\d{1,13}(\.\d{1,2})?$/.test(data.gross_amount) || currency !== 'IDR' ||
      (fraud !== null && !['accept', 'challenge', 'deny'].includes(fraud))) {
    throw httpError(502, 'Identitas, nominal, atau status respons Midtrans tidak cocok');
  }
  const selected = {
    order_id: data.order_id, status_code: String(data.status_code),
    gross_amount: data.gross_amount, currency,
    transaction_id: data.transaction_id, transaction_status: status,
    fraud_status: fraud, payment_type: optionalText(data.payment_type),
    transaction_time: optionalText(data.transaction_time),
  };
  const savedToken = optionalText(data.saved_token_id);
  return { ...selected, ...(savedToken ? { saved_token_id: savedToken } : {}), selected_response: selected };
};

const getUserPaymentStatus = async (userId) => {
  const { baseUrl, serverKey, order } = getMidtransConfig(userId);
  const identifier = order.transaction_id || order.order_id;
  const response = await requestUpstream(
    {
      method: 'GET',
      url: `${baseUrl}/v2/${encodeURIComponent(identifier)}/status`,
      headers: {
        Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
    },
    mapMidtransError,
  );

  const data = response.data;

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw httpError(502, 'Respons layanan Midtrans tidak valid');
  }

  // Get Status juga dapat membawa error di JSON walaupun HTTP-nya 200.
  const providerError = providerStatusError(data.status_code);
  if (providerError) throw providerError;

  if (
    data.order_id !== order.order_id ||
    (order.transaction_id && data.transaction_id !== order.transaction_id)
  ) {
    throw httpError(502, 'Respons Midtrans tidak cocok dengan order user');
  }

  const status =
    typeof data.transaction_status === 'string' ? data.transaction_status.toLowerCase() : '';

  if (!transactionStatuses.has(status) || Number(data.status_code) >= 500) {
    throw httpError(502, 'Respons layanan Midtrans tidak valid');
  }

  // Hanya field terpilih. Tidak mengirim signature_key, key, atau payload mentah.
  // Status pembayaran tidak otomatis menentukan masa aktif langganan.
  return {
    id_order: data.order_id,
    id_transaksi: optionalText(data.transaction_id),
    status_pembayaran: status,
    status_fraud: optionalText(data.fraud_status),
    metode_pembayaran: optionalText(data.payment_type),
    waktu_transaksi: optionalText(data.transaction_time),
    sumber_data: 'Midtrans API',
  };
};

const createSnapTransaction = async ({ purchase, user, subscription = false }) => {
  const { environment, serverKey } = getProviderConfig();
  const notify = notificationUrl();
  const response = await requestUpstream({
    method: 'POST',
    url: `${snapHosts[environment]}/snap/v1/transactions`,
    headers: {
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(notify ? { 'X-Override-Notification': notify } : {}),
    },
    data: {
      ...(subscription ? { enabled_payments: ['credit_card'], recurring: { required: true, interval_unit: 'month' } } : {}),
      transaction_details: {
        order_id: purchase.order_id,
        gross_amount: Number(purchase.price_idr_snapshot),
      },
      item_details: [{
        id: String(purchase.token_bundle_id),
        price: Number(purchase.price_idr_snapshot),
        quantity: 1,
        name: purchase.bundle_name_snapshot,
      }],
      customer_details: { first_name: user.name, email: user.email },
      callbacks: {
        finish: finishUrl(purchase.order_id),
      },
    },
  }, mapMidtransError);
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      typeof data.token !== 'string' || !data.token || !safeCheckoutUrl(data.redirect_url, environment)) {
    throw httpError(502, 'Respons checkout Midtrans tidak valid');
  }
  return {
    token: data.token,
    redirect_url: data.redirect_url,
    provider_transaction_status: 'pending',
  };
};

const createRecurringSubscription = async ({ name, amount, token, user, startTime }) => {
  if (!validIdentifier(name) || !/^[1-9]\d{0,12}$/.test(String(amount)) ||
      typeof token !== 'string' || !token.trim() || !user ||
      typeof user.name !== 'string' || typeof user.email !== 'string') {
    throw httpError(400, 'Data subscription Midtrans tidak valid');
  }
  const { baseUrl, serverKey } = getProviderConfig();
  const response = await requestUpstream({
    method: 'POST',
    url: `${baseUrl}/v1/subscriptions`,
    headers: {
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Idempotency-Key': name,
    },
    data: {
      name, amount: String(amount), currency: 'IDR', payment_type: 'credit_card', token,
      schedule: { interval: 1, interval_unit: 'month', start_time: startTime },
      retry_schedule: { interval: 1, interval_unit: 'day', max_interval: 3 },
      metadata: { soa_subscription: name },
      customer_details: { first_name: user.name, email: user.email },
    },
  }, mapMidtransError);
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      !validIdentifier(data.id) || data.name !== name || String(data.amount) !== String(amount) ||
      data.currency !== 'IDR' || data.status !== 'active' ||
      !data.schedule || typeof data.schedule.next_execution_at !== 'string' ||
      !Number.isFinite(Date.parse(data.schedule.next_execution_at))) {
    throw httpError(502, 'Respons pembuatan subscription Midtrans tidak valid');
  }
  return {
    id: data.id, name: data.name, status: data.status, amount: String(data.amount),
    currency: data.currency, next_execution_at: data.schedule.next_execution_at,
  };
};

const getRecurringSubscription = async (subscriptionId) => {
  if (!validIdentifier(subscriptionId)) throw httpError(400, 'ID subscription Midtrans tidak valid');
  const { baseUrl, serverKey } = getProviderConfig();
  const response = await requestUpstream({
    method: 'GET', url: `${baseUrl}/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    headers: {
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
      Accept: 'application/json', 'Content-Type': 'application/json',
    },
  }, mapMidtransError);
  const data = response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      data.id !== subscriptionId || !validIdentifier(data.name) ||
      !['active', 'inactive'].includes(data.status) || String(data.currency) !== 'IDR' ||
      !/^[1-9]\d{0,12}$/.test(String(data.amount)) ||
      !data.schedule || typeof data.schedule.next_execution_at !== 'string' ||
      !Number.isFinite(Date.parse(data.schedule.next_execution_at))) {
    throw httpError(502, 'Respons subscription Midtrans tidak valid');
  }
  return {
    id: data.id, name: data.name, status: data.status, amount: String(data.amount),
    currency: data.currency, next_execution_at: data.schedule.next_execution_at,
    metadata: data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata) ? data.metadata : {},
  };
};

const cancelRecurringSubscription = async (subscriptionId) => {
  if (!validIdentifier(subscriptionId)) throw httpError(400, 'ID subscription Midtrans tidak valid');
  const { baseUrl, serverKey } = getProviderConfig();
  const response = await requestUpstream({
    method: 'POST', url: `${baseUrl}/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    headers: {
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
      Accept: 'application/json', 'Content-Type': 'application/json',
    },
    data: {},
  }, mapMidtransError);
  if (!response.data || response.data.status_message !== 'Subscription is updated.') {
    throw httpError(502, 'Midtrans tidak mengonfirmasi pembatalan subscription');
  }
  return true;
};

const verifyNotificationSignature = (payload, env = process.env) => {
  const { serverKey } = getProviderConfig(env);
  // Strict webhook mode requires the separate secret before using this helper.
  // The server-key fallback remains only for legacy helper compatibility.
  const signatureSecret = env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim() || serverKey;
  const source = `${payload.order_id}${payload.status_code}${payload.gross_amount}${signatureSecret}`;
  const expected = crypto.createHash('sha512').update(source).digest('hex');
  const received = typeof payload.signature_key === 'string' ? payload.signature_key : '';
  return /^[0-9a-f]{128}$/i.test(received) &&
    crypto.timingSafeEqual(Buffer.from(received.toLowerCase(), 'hex'), Buffer.from(expected, 'hex'));
};

const authenticateNotification = (payload, env = process.env) => {
  const mode = env.MIDTRANS_WEBHOOK_AUTH_MODE?.trim() || 'status_api';
  if (!['status_api', 'signature_and_status'].includes(mode)) throw httpError(503, 'Mode autentikasi webhook tidak valid');
  if (mode === 'signature_and_status') {
    if (!env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim()) throw httpError(503, 'Signature Secret Key belum dikonfigurasi');
    if (typeof payload.status_code !== 'string' || !/^\d{3}$/.test(payload.status_code) ||
        typeof payload.gross_amount !== 'string' || !/^\d{1,13}(\.\d{1,2})?$/.test(payload.gross_amount) ||
        !verifyNotificationSignature(payload, env)) {
      throw httpError(401, 'Signature notifikasi tidak valid', 'INVALID_NOTIFICATION_SIGNATURE');
    }
  }
  return mode;
};

module.exports = {
  getUserPaymentStatus, getMidtransConfig, getProviderConfig,
  createSnapTransaction, createRecurringSubscription, getRecurringSubscription, cancelRecurringSubscription,
  verifyNotificationSignature, authenticateNotification, getTransactionStatus,
};
