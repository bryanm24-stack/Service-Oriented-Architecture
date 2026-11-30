const { DataTypes } = require('sequelize');
const { sequelize } = require('../databases/connection');

module.exports = sequelize.define('WishPayment', {
  id_wish_payment: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  wish_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  payment_type: { type: DataTypes.ENUM('cash', 'down_payment', 'installment'), allowNull: false },
  installment_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
  transaction_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  idempotency_key: { type: DataTypes.STRING(100), allowNull: false },
}, {
  tableName: 'wish_payments',
  timestamps: true,
  indexes: [
    { unique: true, fields: ['user_id', 'idempotency_key'], name: 'uq_wish_payment_idempotency' },
    { unique: true, fields: ['installment_id'], name: 'uq_wish_payment_installment' },
  ],
});
