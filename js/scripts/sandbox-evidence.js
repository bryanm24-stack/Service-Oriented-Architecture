require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const axios = require('axios');
const { TokenPurchase, TokenWallet, TokenLedger, sequelize } = require('../src/models');
const { getProviderConfig, getTransactionStatus } = require('../src/services/midtrans');
const { notificationUrl } = require('../src/services/paymentPolicy');

const main = async () => {
  if (getProviderConfig().environment !== 'sandbox') throw new Error('SANDBOX_ONLY');
  const orderId = process.argv[2];
  if (!/^SOA-[0-9a-f-]{36}$/.test(orderId || '')) throw new Error('ORDER_ID_REQUIRED');
  const order = await TokenPurchase.findOne({ where: { order_id: orderId } });
  if (!order) throw new Error('LOCAL_ORDER_NOT_FOUND');
  const inspect = async () => {
    await order.reload();
    const wallet = await TokenWallet.findByPk(order.user_id);
    return { status: order.status, available_tokens: String(wallet?.available_tokens || 0), reserved_tokens: String(wallet?.reserved_tokens || 0), purchase_credit_rows: await TokenLedger.count({ where: { token_purchase_id: order.id, entry_type: 'credit' } }) };
  };
  const report = { milestone: 'SOA-20261202-20', evidence_type: 'REAL_SANDBOX_STATUS_AND_HTTPS_REPLAY', environment: 'sandbox', created_at: new Date().toISOString(), order: 'SOA-…'+orderId.slice(-8), price_idr: order.price_idr_snapshot, token_quota: order.token_quota_snapshot, before: await inspect(), secret_logged: false };
  const official = await getTransactionStatus({ orderId, transactionId: order.provider_transaction_id });
  if (!official) throw new Error('PROVIDER_ORDER_NOT_FOUND');
  report.provider = { source: 'authenticated Midtrans GET Status API', status_code: official.status_code, transaction_status: official.transaction_status, gross_amount: official.gross_amount, currency: official.currency };
  const endpoint = notificationUrl();
  if (!endpoint) {
    report.result = 'incomplete_https_notification_url_required';
  } else {
    const payload = { order_id: orderId, transaction_id: official.transaction_id, status_code: official.status_code, transaction_status: official.transaction_status, gross_amount: official.gross_amount };
    if ((process.env.MIDTRANS_WEBHOOK_AUTH_MODE || 'status_api') === 'signature_and_status') {
      const secret = process.env.MIDTRANS_SIGNATURE_SECRET_KEY;
      if (!secret) throw new Error('SIGNATURE_SECRET_REQUIRED');
      payload.signature_key = crypto.createHash('sha512').update(orderId+official.status_code+official.gross_amount+secret).digest('hex');
    }
    report.notification_endpoint = new URL(endpoint).origin + '/api/v1/payments/midtrans/notifications';
    report.replay_source = 'manual replay derived from genuine authenticated provider status, not proof of automatic delivery by Midtrans';
    report.replays = await Promise.all(Array.from({ length: 10 }, async () => {
      try {
        const response = await axios.post(endpoint, payload, { timeout: 30000, maxRedirects: 0, validateStatus: () => true });
        return { http_status: response.status, granted: response.data?.data?.granted === true, accepted: response.data?.data?.accepted === true };
      } catch { return { http_status: null, granted: false, accepted: false }; }
    }));
    report.after = await inspect();
    const success = official.status_code === '200' && ['settlement','capture'].includes(official.transaction_status) && (!official.fraud_status || official.fraud_status === 'accept');
    const delta = BigInt(report.after.available_tokens) - BigInt(report.before.available_tokens);
    const expected = report.before.purchase_credit_rows === 0 ? BigInt(order.token_quota_snapshot) : 0n;
    report.result = success && report.replays.every(row=>row.http_status===200 && row.accepted) && report.after.status === 'paid' && report.after.purchase_credit_rows === 1 && delta === expected ? 'passed' : 'not_passed_or_order_not_settled';
  }
  const output = path.resolve(__dirname, '../../evidence/SOA-20261202-20/sandbox-results.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2)+'\n');
  console.log(JSON.stringify({ result: report.result, report: 'evidence/SOA-20261202-20/sandbox-results.json', before: report.before, after: report.after }));
  if (report.result !== 'passed') process.exitCode = 2;
};
if (require.main === module) main().catch(error => { console.error(JSON.stringify({ result: 'failed', code: /^[A-Z_]+$/.test(error.message || '') ? error.message : 'CHECK_CONFIGURATION_PROVIDER_AND_HTTPS_ENDPOINT' })); process.exitCode = 1; }).finally(()=>sequelize.close());
module.exports = { main };
