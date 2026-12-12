// Legacy storage retained for additive migrations and historical foreign keys; no active feature API.
const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');
module.exports = sequelize.define('ManualAccount', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true },
  name: { type: DataTypes.STRING(80), allowNull: false },
  opening_balance: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
}, { tableName: 'manual_accounts', timestamps: false });
