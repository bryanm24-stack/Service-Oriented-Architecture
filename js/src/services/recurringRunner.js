// The worker has only the recurring:record capability. Its credential is
// process-local; it cannot mint a user session or reach a confirmation route.
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { runScheduled } = require('./recurringExecution');
const wrap = require('../utils/asyncHandler');
const token = randomBytes(32).toString('hex');
const path = '/internal/recurring/run';

function mount(app) {
  app.post(path, wrap(async (req, res) => {
    const supplied = Buffer.from(req.get('Authorization') || '');
    const expected = Buffer.from('Bearer ' + token);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
      return res.sendStatus(401);
    if (Object.keys(req.body || {}).length || Object.keys(req.query).length)
      return res.sendStatus(400);
    res.set('Cache-Control', 'no-store').json({ service: 'recurring:record', data: await runScheduled() });
  }));
}

function start(server) {
  const { address, port } = server.address();
  const host = address === '0.0.0.0' ? '127.0.0.1' : address === '::' ? '[::1]' :
    address.includes(':') ? '[' + address + ']' : address;
  let busy = false, stopped = false, catchup;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch('http://' + host + ':' + port + path, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
        signal: AbortSignal.timeout(55000),
      });
      if (!response.ok) throw Error('HTTP ' + response.status);
      const { data } = await response.json();
      if (data.processed) console.info('[recurring:record] Periode diproses:', data.processed);
      if (data.more_due && !stopped) catchup = setTimeout(tick, 1500);
    } catch (error) {
      console.error('[recurring:record] Batch akan dicoba kembali:', error.message);
    } finally { busy = false; }
  };
  const timer = setInterval(tick, 60000);
  timer.unref();
  server.once('close', () => { stopped = true; clearInterval(timer); clearTimeout(catchup); });
  void tick();
}
module.exports = { mount, start };
