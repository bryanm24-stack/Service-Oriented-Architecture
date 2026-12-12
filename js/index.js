require('dotenv').config();

const express = require('express');
const app = express();
const routes = require('./src/routes');
const { getService } = require('./src/controllers/service');
const { testConnection } = require('./src/databases/connection');
const methodNotAllowed = require('./src/middlewares/methodNotAllowed');

app.disable('x-powered-by');
app.use(require('cookie-parser')());
app.use(
  require('cors')({ origin: process.env.WEB_ORIGIN || 'http://localhost:8000', credentials: true }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(require('./src/middlewares/logger'));
app.route('/').get(getService).all(methodNotAllowed('GET'));

const recurringRunner = require('./src/services/recurringRunner');
recurringRunner.mount(app);
app.use('/api/v1/auth', require('./src/routes/auth'));
app.post('/api/v1/payments/midtrans/notifications', require('./src/utils/asyncHandler')(
  require('./src/controllers/tokenPurchases').notification,
));
app.use('/api/v1', require('./src/middlewares/auth').verifyJWT, (req, res, next) => {
  res.set('Cache-Control', 'no-store, private, max-age=0');
  res.set('Pragma', 'no-cache');
  res.set('Vary', 'Authorization, Cookie');
  next();
});
const aiController = require('./src/controllers/ai');
app.post('/api/v1/ai/api-key', require('./src/utils/asyncHandler')(aiController.apiKey));
app.post('/api/v1/admin/ai/reconcile-expired', require('./src/middlewares/auth').checkRoles(['admin']), require('./src/utils/asyncHandler')(aiController.reconcileExpired));
app.post('/api/v1/admin/ai/usages/:id/resolve', require('./src/middlewares/auth').checkRoles(['admin']), require('./src/utils/asyncHandler')(aiController.resolveUsage));
app.use('/api/v1/ai', require('./src/middlewares/aiApiKey').verifyOwnedApiKey, require('./src/routes/ai'));
app.use('/api/v1', routes.transactionRouter);
app.use('/api/v1/users', routes.userRouter);
app.use('/api/v1/categories', routes.categoryRouter);
app.use('/api/v1/budgets', routes.budgetRouter);
app.use('/api/v1', require('./src/routes/tokens'));
app.get('/api/v1/recommendations/free', require('./src/utils/asyncHandler')(require('./src/controllers/recommendations').free));
app.use('/api/v1/bank', (req, res) => res.status(410).json({
  msg: 'Fitur bank dan impor mutasi sudah dihentikan. Catat pemasukan/pengeluaran secara manual melalui /api/v1/transactions.',
}));
app.use('/api/v1', require('./src/routes/planning'));
app.use('/api/v1/wishes', require('./src/routes/wish'));
app.use('/api/v1/reports', require('./src/routes/reportRoutes'));
app.use('/api/v1/recurring-costs', routes.recurringCostRouter);

app.use(require('./src/middlewares/notFound'));
app.use(require('./src/middlewares/errorHandler'));

function startServer() {
  const port = process.env.PORT || 3001;

  const host = process.env.HOST || '127.0.0.1';
  const server = app.listen(port, host, () => {
    recurringRunner.start(server);
    console.log(`Server berjalan di port ${port}`);
    testConnection();
    const sync = require('./src/services/paymentSync').startPaymentSync();
    server.on('close', () => sync.stop());
  });
}

app.startServer = startServer;
if (require.main === module) startServer();
module.exports = app;
