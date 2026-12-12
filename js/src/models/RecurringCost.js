const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');

const RecurringCost = sequelize.define('RecurringCost', {
  id_recurring_cost: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  category_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  name: { type: DataTypes.STRING(180), allowNull: false, validate: { notEmpty: true, len: [1, 180] } },
  demo_key: { type: DataTypes.STRING(90), allowNull: true },
  amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false, validate: { min: 0.01 } },
  type: { type: DataTypes.ENUM('income', 'expense'), allowNull: false, defaultValue: 'expense' },
  execution_mode: { type: DataTypes.ENUM('automatic', 'confirmation'), allowNull: false, defaultValue: 'confirmation' },
  interval: { type: DataTypes.ENUM('daily', 'weekly', 'monthly', 'yearly'), allowNull: false },
  interval_every: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
  start_date: { type: DataTypes.DATEONLY, allowNull: false },
  next_due_date: { type: DataTypes.DATEONLY, allowNull: false },
  due_day: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, validate: { min: 1, max: 31 } },
  status: { type: DataTypes.ENUM('active', 'paused'), allowNull: false, defaultValue: 'active' },
  stopped_on: { type: DataTypes.DATEONLY, allowNull: true },
  end_date: { type: DataTypes.DATEONLY, allowNull: true },
}, { tableName: 'recurring_costs', timestamps: true, paranoid: true });

module.exports = RecurringCost;
