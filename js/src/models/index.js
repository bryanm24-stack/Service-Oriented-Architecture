const { sequelize } = require('../databases/connection');

const User = require('./User');
const Category = require('./Category');
const Transaction = require('./Transaction');
const Budget = require('./Budget');
const BudgetCategory = require('./Budget_categories');
const ApiClient = require('./api/ApiClient');
const ApiTier = require('./api/ApiTier');
const ApiLog = require('./api/ApiLog');

const AuthSession = require('./AuthSession');
const TokenBundle = require('./TokenBundle');
const TokenPurchase = require('./TokenPurchase');
const TokenWallet = require('./TokenWallet');
const TokenLedger = require('./TokenLedger');
const AIUsage = require('./AIUsage');
const AISubscription = require('./AISubscription');
const AISubscriptionGrant = require('./AISubscriptionGrant');
const Wish = require('./Wish');
const InstallmentSchedule = require('./InstallmentSchedule');
const WishPayment = require('./WishPayment');
const RecurringCost = require('./RecurringCost');
const RecurringOccurrence = require('./RecurringOccurrence');

const WishSaving = require('./WishSaving');
const db = {
  AuthSession,
  TokenBundle,
  TokenPurchase,
  TokenWallet,
  TokenLedger,
  AIUsage,
  AISubscription,
  AISubscriptionGrant,
  Wish,
  InstallmentSchedule,
  WishPayment,
  WishSaving,
  RecurringCost,
  RecurringOccurrence,
  User,
  Category,
  Transaction,
  Budget,
  BudgetCategory,
  Budget_categories: BudgetCategory,
  ApiClient,
  ApiTier,
  ApiLog,
};

// Seluruh model sudah tersedia sebelum relasi dipasang.
User.hasMany(Category, { foreignKey: 'user_id', as: 'personal_categories', onDelete: 'RESTRICT' });
Category.belongsTo(User, { foreignKey: 'user_id', as: 'owner', onDelete: 'RESTRICT' });

User.hasMany(db.Transaction, {
  foreignKey: 'id_user',
  as: 'transactions',
  onDelete: 'RESTRICT',
});

Category.hasMany(db.Transaction, {
  foreignKey: 'id_category',
  as: 'transactions',
  onDelete: 'RESTRICT',
});

Transaction.belongsTo(db.Category, {
  foreignKey: 'id_category',
  as: 'category',
  onDelete: 'RESTRICT',
});

Transaction.belongsTo(db.User, {
  foreignKey: 'id_user',
  as: 'user',
  onDelete: 'RESTRICT',
});

Budget.belongsTo(db.User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'RESTRICT',
});

db.User.hasMany(Budget, {
  foreignKey: 'user_id',
  as: 'budgets',
  onDelete: 'RESTRICT',
});

Budget.belongsToMany(db.Category, {
  through: BudgetCategory,
  foreignKey: 'budget_id',
  otherKey: 'category_id',
  as: 'categories',
  onDelete: 'CASCADE',
});

db.Category.belongsToMany(Budget, {
  through: BudgetCategory,
  foreignKey: 'category_id',
  otherKey: 'budget_id',
  as: 'budgets',
  onDelete: 'RESTRICT',
});

// Model API dari Octavius memakai instance Sequelize dan User yang sama.
User.hasMany(ApiClient, {
  foreignKey: 'user_id',
  as: 'api_clients',
  onDelete: 'RESTRICT',
});
ApiClient.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
  onDelete: 'RESTRICT',
});
ApiTier.hasMany(ApiClient, {
  foreignKey: 'api_tier_id',
  as: 'api_clients',
  onDelete: 'RESTRICT',
});
ApiClient.belongsTo(ApiTier, {
  foreignKey: 'api_tier_id',
  as: 'api_tier',
  onDelete: 'RESTRICT',
});
ApiClient.hasMany(ApiLog, {
  foreignKey: 'api_client_id',
  as: 'api_logs',
  onDelete: 'RESTRICT',
});
ApiLog.belongsTo(ApiClient, {
  foreignKey: 'api_client_id',
  as: 'api_client',
  onDelete: 'RESTRICT',
});

User.hasMany(Wish, { foreignKey: 'user_id', as: 'wishes', onDelete: 'RESTRICT' });
Wish.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
Wish.hasMany(InstallmentSchedule, { foreignKey: 'wish_id', as: 'installment_schedules', onDelete: 'CASCADE' });
InstallmentSchedule.belongsTo(Wish, { foreignKey: 'wish_id', as: 'wish', onDelete: 'CASCADE' });
InstallmentSchedule.belongsTo(Transaction, { foreignKey: 'transaction_id', as: 'transaction', onDelete: 'RESTRICT' });
Wish.belongsTo(Transaction, { foreignKey: 'paid_transaction_id', as: 'paid_transaction', onDelete: 'RESTRICT' });
Wish.hasMany(WishPayment, { foreignKey: 'wish_id', as: 'payments', onDelete: 'RESTRICT' });
WishPayment.belongsTo(Wish, { foreignKey: 'wish_id', as: 'wish', onDelete: 'RESTRICT' });
User.hasMany(WishPayment, { foreignKey: 'user_id', as: 'wish_payments', onDelete: 'RESTRICT' });
WishPayment.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
WishPayment.belongsTo(Transaction, { foreignKey: 'transaction_id', as: 'transaction', onDelete: 'RESTRICT' });
Transaction.hasMany(WishPayment, { foreignKey: 'transaction_id', as: 'wish_payments', onDelete: 'RESTRICT' });
WishPayment.belongsTo(InstallmentSchedule, { foreignKey: 'installment_id', as: 'installment', onDelete: 'RESTRICT' });

Wish.hasMany(WishSaving, {foreignKey:'wish_id', as:'savings', onDelete:'RESTRICT'});
WishSaving.belongsTo(Wish, {foreignKey:'wish_id', as:'wish', onDelete:'RESTRICT'});
WishSaving.belongsTo(User, {foreignKey:'user_id', as:'user', onDelete:'RESTRICT'});

User.hasMany(RecurringCost, { foreignKey: 'user_id', as: 'recurring_costs', onDelete: 'RESTRICT' });
Category.hasMany(RecurringCost, { foreignKey: 'category_id', as: 'recurring_costs', onDelete: 'RESTRICT' });
RecurringCost.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
RecurringCost.belongsTo(Category, { foreignKey: 'category_id', as: 'category', onDelete: 'RESTRICT' });
RecurringCost.hasMany(RecurringOccurrence, { foreignKey: 'recurring_cost_id', as: 'occurrences', onDelete: 'RESTRICT' });
RecurringOccurrence.belongsTo(RecurringCost, { foreignKey: 'recurring_cost_id', as: 'recurring_cost', onDelete: 'RESTRICT' });
RecurringOccurrence.belongsTo(Category, { foreignKey: 'category_id_snapshot', as: 'snapshot_category', onDelete: 'RESTRICT' });
RecurringOccurrence.belongsTo(Transaction, { foreignKey: 'transaction_id', as: 'transaction', onDelete: 'RESTRICT' });

User.hasMany(AuthSession, { foreignKey: 'user_id', as: 'auth_sessions', onDelete: 'RESTRICT' });
AuthSession.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });

User.hasMany(TokenPurchase, { foreignKey: 'user_id', as: 'token_purchases', onDelete: 'RESTRICT' });
TokenPurchase.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
AISubscription.hasMany(TokenPurchase, { foreignKey: 'ai_subscription_id', as: 'purchases', onDelete: 'RESTRICT' });
TokenPurchase.belongsTo(AISubscription, { foreignKey: 'ai_subscription_id', as: 'ai_subscription', onDelete: 'RESTRICT' });
TokenBundle.hasMany(AISubscription, { foreignKey: 'token_bundle_id', as: 'subscriptions', onDelete: 'RESTRICT' });
AISubscription.belongsTo(TokenBundle, { foreignKey: 'token_bundle_id', as: 'bundle', onDelete: 'RESTRICT' });
TokenBundle.hasMany(TokenPurchase, { foreignKey: 'token_bundle_id', as: 'purchases', onDelete: 'RESTRICT' });
TokenPurchase.belongsTo(TokenBundle, { foreignKey: 'token_bundle_id', as: 'bundle', onDelete: 'RESTRICT' });
User.hasOne(TokenWallet, { foreignKey: 'user_id', as: 'token_wallet', onDelete: 'RESTRICT' });
TokenWallet.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
User.hasMany(TokenLedger, { foreignKey: 'user_id', as: 'token_ledgers', onDelete: 'RESTRICT' });
User.hasMany(AIUsage, { foreignKey: 'user_id', as: 'ai_usages', onDelete: 'RESTRICT' });
AIUsage.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
User.hasMany(AISubscription, { foreignKey: 'user_id', as: 'ai_subscriptions', onDelete: 'RESTRICT' });
AISubscription.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
AISubscription.hasMany(AISubscriptionGrant, { foreignKey: 'subscription_id', as: 'grants', onDelete: 'RESTRICT' });
AISubscriptionGrant.belongsTo(AISubscription, { foreignKey: 'subscription_id', as: 'subscription', onDelete: 'RESTRICT' });
User.hasMany(AISubscriptionGrant, { foreignKey: 'user_id', as: 'ai_subscription_grants', onDelete: 'RESTRICT' });
AISubscriptionGrant.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
TokenWallet.hasMany(TokenLedger, { foreignKey: 'user_id', sourceKey: 'user_id', as: 'ledger', constraints: false });
TokenLedger.belongsTo(User, { foreignKey: 'user_id', as: 'user', onDelete: 'RESTRICT' });
TokenPurchase.hasOne(TokenLedger, { foreignKey: 'token_purchase_id', as: 'token_ledger', onDelete: 'RESTRICT' });
TokenLedger.belongsTo(TokenPurchase, { foreignKey: 'token_purchase_id', as: 'purchase', onDelete: 'RESTRICT' });

const BankConnection = require('./BankConnection');
const BankImportBatch = require('./BankImportBatch');
const BankImportItem = require('./BankImportItem');
Object.assign(db,{BankConnection,BankImportBatch,BankImportItem});
User.hasMany(BankConnection,{foreignKey:'user_id',as:'bank_connections',onDelete:'RESTRICT'});
BankConnection.belongsTo(User,{foreignKey:'user_id',as:'user',onDelete:'RESTRICT'});
User.hasMany(BankImportBatch,{foreignKey:'user_id',as:'bank_import_batches',onDelete:'RESTRICT'});
BankConnection.hasMany(BankImportBatch,{foreignKey:'connection_id',as:'batches',onDelete:'RESTRICT'});
BankImportBatch.belongsTo(BankConnection,{foreignKey:'connection_id',as:'connection',onDelete:'RESTRICT'});
BankImportBatch.hasMany(BankImportItem,{foreignKey:'batch_id',as:'items',onDelete:'RESTRICT'});
BankImportItem.belongsTo(BankImportBatch,{foreignKey:'batch_id',as:'batch',onDelete:'RESTRICT'});
BankConnection.hasMany(BankImportItem,{foreignKey:'connection_id',as:'imported_items',onDelete:'RESTRICT'});
BankImportItem.belongsTo(BankConnection,{foreignKey:'connection_id',as:'connection',onDelete:'RESTRICT'});
BankImportItem.belongsTo(Transaction,{foreignKey:'transaction_id',as:'transaction',onDelete:'RESTRICT'});
Transaction.hasOne(BankImportItem,{foreignKey:'transaction_id',as:'bank_import_item',onDelete:'RESTRICT'});
const ManualAccount = require('./ManualAccount');
const SavingsGoal = require('./SavingsGoal');
Object.assign(db, { ManualAccount, SavingsGoal });
User.hasOne(ManualAccount, { foreignKey: 'user_id', as: 'manual_account', onDelete: 'RESTRICT' });
ManualAccount.belongsTo(User, { foreignKey: 'user_id', as: 'owner', onDelete: 'RESTRICT' });
User.hasMany(SavingsGoal, { foreignKey: 'user_id', as: 'savings_goals', onDelete: 'RESTRICT' });
SavingsGoal.belongsTo(User, { foreignKey: 'user_id', as: 'owner', onDelete: 'RESTRICT' });
db.sequelize = sequelize;

module.exports = db;
