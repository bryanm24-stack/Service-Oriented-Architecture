const { Op } = require('sequelize');
const { Category } = require('../models');
const httpError = require('../utils/httpError');

const visibleWhere = userId => ({ [Op.or]: [{ user_id: null }, { user_id: userId }] });
const assertForOwner = async (id, userId, options = {}) => {
  const category = await Category.findByPk(id, options);
  if (!category || (category.user_id != null && Number(category.user_id) !== Number(userId))) {
    throw httpError(404, 'Kategori tidak ditemukan');
  }
  return category;
};
const assertManageable = (category, user) => {
  if (category.user_id == null && user.role !== 'admin') throw httpError(403, 'Kategori bawaan hanya dapat diubah administrator');
  if (category.user_id != null && Number(category.user_id) !== Number(user.id)) throw httpError(404, 'Kategori tidak ditemukan');
};
module.exports = { visibleWhere, assertForOwner, assertManageable };
