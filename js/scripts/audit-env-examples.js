const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const files = ['js/.env.example', 'laravel/.env.example'];
const failures = [];
for (const file of files) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match) continue;
    const [, key, raw] = match;
    const value = raw.trim().replace(/^['"]|['"]$/g, '');
    if ((/(?:SECRET|PASSWORD|API_KEY|SERVER_KEY|CLIENT_KEY|APP_KEY)$/.test(key) && value !== '') ||
        /(?:SB-)?Mid-(?:server|client)-[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]{10,}|AIza[A-Za-z0-9_-]{20,}/.test(value)) {
      failures.push({ file, field: key, reason: 'secret_example_must_be_empty' });
    }
  }
}
console.log(JSON.stringify({ check: 'env_examples', passed: failures.length === 0, files_checked: files, failures }, null, 2));
if (failures.length) process.exitCode = 1;
