const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');

const RecurringOccurrence = sequelize.define('RecurringOccurrence', {
  id_occurrence: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  recurring_cost_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  scheduled_for: { type: DataTypes.DATEONLY, allowNull: false },
  due_date: { type: DataTypes.DATEONLY, allowNull: false },
  category_id_snapshot: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
  name_snapshot: { type: DataTypes.STRING(180), allowNull: true },
  type_snapshot: { type: DataTypes.ENUM('income', 'expense'), allowNull: false, defaultValue: 'expense' },
  recorded_automatically: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  amount_snapshot: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  status: { type: DataTypes.ENUM('planned', 'paid', 'locked'), allowNull: false, defaultValue: 'planned' },
  transaction_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
  locked_at: { type: DataTypes.DATE, allowNull: true },
}, { tableName: 'recurring_occurrences', timestamps: true, indexes: [
  { unique: true, fields: ['recurring_cost_id', 'scheduled_for'] },
  { unique: true, fields: ['transaction_id'] },
] });

module.exports = RecurringOccurrence;
