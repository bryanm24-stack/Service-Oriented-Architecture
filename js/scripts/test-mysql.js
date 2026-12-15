require('dotenv').config();
const { spawnSync } = require('node:child_process');
const files = process.argv.includes('--customer-dummy') ? ['tests/customer-dummy-mysql.test.js'] : process.argv.includes('--customer') ? ['tests/customer-demo-mysql.test.js'] : process.argv.includes('--wish') ? ['tests/wish-savings-mysql.test.js'] : process.argv.includes('--automatic') || process.argv.includes('--recurring') ? ['tests/recurring-automatic.test.js'] : process.argv.includes('--kenneth29') || process.argv.includes('--kenneth21') ? ['tests/kenneth29-mysql.test.js'] : ['tests/customer-dummy-mysql.test.js','tests/customer-demo-mysql.test.js','tests/wish-savings-mysql.test.js','tests/admin-subscription.test.js','tests/kenneth29-mysql.test.js','tests/profile-settings.test.js','tests/cashflow.test.js','tests/recurring-automatic.test.js','tests/tokens-mysql.test.js','tests/ai-wallet.test.js','tests/ai-flow-mysql.test.js','tests/auto-payment-categories.test.js','tests/payment-audit.test.js'];
const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  env: { ...process.env, RUN_MYSQL_TESTS: '1' },
});
process.exitCode = result.status === null ? 1 : result.status;
