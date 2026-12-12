const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');

const Transaction = sequelize.define(
  'Transaction',
  {
    id_transaction: {
      type: DataTypes.INTEGER.UNSIGNED,
      primaryKey: true,
      autoIncrement: true,
    },
    id_category: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
    },
    id_user: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    type: {
      type: DataTypes.ENUM('income', 'expense'),
      allowNull: false,
      defaultValue: 'expense',
      validate: { isIn: [['income', 'expense']] },
    },
    recurring_occurrence_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, unique: true },
    is_automatic: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    demo_key: { type: DataTypes.STRING(90), allowNull: true },
    recorded_at: { type: DataTypes.DATE, allowNull: true },
    nominal: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      validate: {
        min: 0,
      },
    },
    catatan: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    tableName: 'transactions',
    timestamps: true,
  },
);

module.exports = Transaction;
