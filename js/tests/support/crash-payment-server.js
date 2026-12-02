// Test-only worker: never run against a normal application database.
if (process.env.RUN_MYSQL_TESTS !== '1' || !/^soa_payment_audit_/.test(process.env.DB_NAME || '')) process.exit(90);
const axios = require('axios');
const db = require('../../src/models');
axios.defaults.adapter = async config => ({ status: 200, config, data: {
  order_id: process.env.QA_ORDER_ID, transaction_id: process.env.QA_TRANSACTION_ID,
  status_code: '200', transaction_status: 'settlement', gross_amount: '15000.00', currency: 'IDR', fraud_status: 'accept',
} });
if (process.env.QA_CRASH_MODE === 'before_commit') db.TokenLedger.addHook('afterCreate', 'crash-before-commit', () => process.exit(92));
if (process.env.QA_CRASH_MODE === 'after_commit') {
  const checkout = require('../../src/services/tokenCheckout');
  const original = checkout.reconcileByOrder;
  checkout.reconcileByOrder = async input => { await original(input); process.exit(93); };
}
const server = require('../../index').listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
