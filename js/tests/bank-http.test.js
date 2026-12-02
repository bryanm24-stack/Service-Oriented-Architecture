const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

test('Retired bank routes require JWT, return 410 and never create imports or transactions', async () => {
  const db = require('../src/models');
  process.env.JWT_ACCESS_SECRET = 'retired-bank-regression-only-'.repeat(3);
  const originals = [];
  const replace = (object, key, value) => { originals.push([object, key, object[key]]); object[key] = value; };
  replace(db.User, 'findByPk', async id => ({ id, role: 'user' }));
  replace(db.AuthSession, 'findByPk', async id => ({ id, user_id: Number(id), expires_at: new Date(Date.now() + 60000) }));
  for (const model of [db.BankConnection, db.BankImportBatch, db.BankImportItem, db.Transaction]) {
    replace(model, 'create', async () => assert.fail('Retired endpoint must not write data'));
  }
  const server = require('../index').listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1/bank`;
  const token = jwt.sign({ sid: '2' }, process.env.JWT_ACCESS_SECRET, { subject: '2', issuer: 'projectsoa', audience: 'projectsoa-clients', expiresIn: 60 });
  try {
    assert.equal((await fetch(base + '/status')).status, 401);
    for (const [method, path] of [['GET', '/status'], ['POST', '/connections'], ['POST', '/imports/preview'], ['POST', '/imports/1/confirm']]) {
      const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}` } });
      assert.equal(response.status, 410);
      assert.match((await response.json()).msg, /manual/);
    }
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    for (const [object, key, value] of originals.reverse()) object[key] = value;
    await db.sequelize.close();
  }
});
