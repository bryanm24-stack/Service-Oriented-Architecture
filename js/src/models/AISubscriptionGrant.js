const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');

module.exports = sequelize.define('AISubscriptionGrant', {
  id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
  subscription_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  event_key: { type: DataTypes.STRING(120), allowNull: false, unique: true },
  granted_tokens: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
  remaining_tokens: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  expired_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'ai_subscription_grants',
  timestamps: true,
  indexes: [
    { name: 'idx_ai_subscription_grant_owner_expiry', fields: ['user_id', 'expires_at', 'expired_at'] },
    { name: 'idx_ai_subscription_grant_subscription', fields: ['subscription_id', 'expires_at'] },
  ],
});
