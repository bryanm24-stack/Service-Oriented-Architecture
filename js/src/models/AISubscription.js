const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');

module.exports = sequelize.define('AISubscription', {
  id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  token_bundle_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  idempotency_key: { type: DataTypes.STRING(80), allowNull: false },
  name: { type: DataTypes.STRING(40), allowNull: false, unique: true },
  first_order_id: { type: DataTypes.STRING(40), allowNull: false, unique: true },
  status: {
    type: DataTypes.ENUM('awaiting_payment', 'provisioning', 'active', 'cancelled', 'past_due', 'needs_review'),
    allowNull: false,
    defaultValue: 'awaiting_payment',
  },
  bundle_name_snapshot: { type: DataTypes.STRING(100), allowNull: false },
  price_idr_snapshot: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  token_quota_snapshot: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  provider_subscription_id: { type: DataTypes.STRING(80), allowNull: true, unique: true },
  period_ends_at: { type: DataTypes.DATE, allowNull: true },
  cancelled_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'ai_subscriptions',
  timestamps: true,
  indexes: [
    { unique: true, name: 'uq_ai_subscription_owner_key', fields: ['user_id', 'idempotency_key'] },
    { name: 'idx_ai_subscription_owner_status', fields: ['user_id', 'status'] },
  ],
});
