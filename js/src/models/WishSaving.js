const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');
module.exports = sequelize.define('WishSaving', {
  id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  wish_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  direction: { type: DataTypes.ENUM('deposit', 'withdrawal'), allowNull: false },
  amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  note: { type: DataTypes.STRING(255), allowNull: true },
  idempotency_key: { type: DataTypes.STRING(100), allowNull: false },
}, { tableName: 'wish_savings', timestamps: true });
