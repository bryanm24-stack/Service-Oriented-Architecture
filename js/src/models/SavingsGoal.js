// Legacy storage retained for additive migrations and historical foreign keys; no active feature API.
const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');
module.exports = sequelize.define('SavingsGoal', {
  id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(100), allowNull: false },
  amount_target: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  amount_saved: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  target_month: { type: DataTypes.CHAR(7), allowNull: false },
}, { tableName: 'savings_goals', timestamps: false });
