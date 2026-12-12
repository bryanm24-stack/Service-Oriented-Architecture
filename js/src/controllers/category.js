const { Category, Transaction, RecurringCost, RecurringOccurrence, BudgetCategory, User, sequelize } = require('../models');
const { parse, idSchema, categoryCreate, categoryPatch, categoryPut } = require('../utils/validation/resourceSchemas');
const { visibleWhere, assertForOwner, assertManageable } = require('../services/categoryAccess');
const httpError = require('../utils/httpError');

const createCategory = async (req, res) => {
  const { scope, ...input } = parse(categoryCreate, req.body);
  const shared = scope === 'shared' || (scope === undefined && req.user.role === 'admin');
  if (shared && req.user.role !== 'admin') throw httpError(403, 'Kategori bersama hanya dapat dibuat administrator');
  const values = { ...input, name: input.name.trim().replace(/\s+/g, ' '), user_id: shared ? null : req.user.id };
  const category = await sequelize.transaction(async transaction => {
    await User.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
    const duplicate = await Category.findOne({ where: { user_id: values.user_id, name: values.name }, transaction, lock: transaction.LOCK.UPDATE });
    if (duplicate) throw httpError(409, 'Nama kategori ini sudah tersedia');
    return Category.create(values, { transaction });
  });
  res.location(`/api/v1/categories/${category.id}`).status(201).json({ msg: 'Kategori berhasil ditambahkan', data: category });
};
const getCategories = async (req, res) => res.json({ data: await Category.findAll({ where: visibleWhere(req.user.id), order: [['id','ASC']] }) });
const getCategoryById = async (req, res) => res.json({ data: await assertForOwner(parse(idSchema, req.params.id), req.user.id) });
const save = full => async (req, res) => {
  const values = parse(full ? categoryPut : categoryPatch, req.body);
  const category = await assertForOwner(parse(idSchema, req.params.id), req.user.id);
  assertManageable(category, req.user);
  await category.update(values);
  res.json({ msg: 'Kategori berhasil diperbarui', data: category });
};
const deleteCategory = async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const category = await assertForOwner(id, req.user.id);
  assertManageable(category, req.user);
  if (await Transaction.count({where:{id_category:id}}) || await BudgetCategory.count({where:{category_id:id}}) || await RecurringCost.count({where:{category_id:id},paranoid:false}) || await RecurringOccurrence.count({where:{category_id_snapshot:id}})) {
    throw httpError(409, 'Kategori masih digunakan pada transaksi, jadwal, atau data historis');
  }
  await category.destroy();
  res.status(204).send();
};
module.exports = { createCategory, getCategories, getCategoryById, updateCategory: save(false), replaceCategory: save(true), deleteCategory };
