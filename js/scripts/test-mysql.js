require('dotenv').config();
const { spawnSync } = require('node:child_process');
const files = process.argv.includes('--automatic') ? ['tests/recurring-automatic.test.js'] : process.argv.includes('--kenneth21') ? ['tests/kenneth21-mysql.test.js'] : process.argv.includes('--recurring') ? ['tests/recurring-execution.test.js'] : ['tests/kenneth21-mysql.test.js', 'tests/cashflow.test.js', 'tests/tokens-mysql.test.js', 'tests/ai-wallet.test.js', 'tests/ai-flow-mysql.test.js', 'tests/bank-free-mysql.test.js', 'tests/recurring-execution.test.js'];
const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  env: { ...process.env, RUN_MYSQL_TESTS: '1' },
});
process.exitCode = result.status === null ? 1 : result.status;
