const Joi = require('joi');
const { Wish, InstallmentSchedule, WishPayment, WishSaving, Transaction, Category, sequelize } = require('../models');
const { parse, idSchema } = require('../utils/validation/resourceSchemas');
const httpError = require('../utils/httpError');
const { quote, buildSchedules } = require('../services/wishCalculator');
const { toCents, fromCents } = require('../utils/money');
const amount = Joi.alternatives().try(
  Joi.string().pattern(/^\d{1,13}(\.\d{1,2})?$/),
  Joi.number().min(0).max(9999999999999.99),
).custom((value, helpers) => /^\d{1,13}(\.\d{1,2})?$/.test(String(value)) ? String(value) : helpers.error('any.invalid'));
const positiveAmount = amount.custom((value, helpers) => toCents(value) > 0n ? value : helpers.error('any.invalid'));


const wishSchema = Joi.object({
  name: Joi.string().trim().min(2).max(180).required(),
  price: positiveAmount.required(),
  payment_method: Joi.string().valid('cash', 'installment').required(),
  down_payment: amount.default('0'),
  tenor_months: Joi.number().integer().min(1).max(120),
  tenor_years: Joi.number().integer().min(1).max(10),
  interest_method: Joi.string().valid('flat', 'effective', 'annuity', 'manual').default('flat'),
  manual_schedule: Joi.array().min(1).max(120).items(Joi.object({due_date: require('../utils/validation/recurringCostSchemas').date.required(), principal: positiveAmount.required(), interest: amount.default('0')}).unknown(false)),
  interest_rate: Joi.number().min(0).max(100).precision(2).default(0),
}).custom((value, helpers) => {
  if (value.payment_method === 'cash') {
    if (toCents(value.down_payment || '0') !== 0n || value.tenor_months || value.tenor_years || (value.interest_rate || 0) !== 0) {
      return helpers.error('any.invalid', { message: 'Pembayaran cash tidak memakai uang muka atau tenor' });
    }
  } else {
    if (toCents(value.down_payment || '0') >= toCents(value.price)) return helpers.error('any.invalid', { message: 'Uang muka harus lebih kecil dari harga barang' });
    if (Boolean(value.tenor_months) === Boolean(value.tenor_years)) return helpers.error('any.invalid', { message: 'Isi salah satu: tenor bulan atau tenor tahun' });
  }
  if (value.payment_method === 'cash' && (value.manual_schedule || value.interest_method !== 'flat')) return helpers.error('any.invalid');
  if (value.payment_method === 'installment' && value.interest_method !== 'manual' && value.manual_schedule) return helpers.error('any.invalid');
  return value;
}).unknown(false);

const simulationSchema = wishSchema;

const cents = (value) => Number(toCents(value));
const decimal = (value) => fromCents(BigInt(value));
const owner = (req) => ({ user_id: req.user.id });
const ownedWish = async (req, id, options = {}) => {
  const wish = await Wish.findOne({ where: { id_wish: parse(idSchema, id), ...owner(req) }, ...options });
  if (!wish) throw httpError(404, 'Wish tidak ditemukan');
  return wish;
};
const savingsBalance = rows => rows.reduce((n, row) => n + (row.direction === 'deposit' ? toCents(row.amount) : -toCents(row.amount)), 0n);
const serialized = wish => {
  const value = wish.toJSON ? wish.toJSON() : wish;
  if (value.price === undefined) return value;
  const saved = savingsBalance(value.savings || []);
  return { ...value, saved_amount: fromCents(saved),
    savings_remaining: fromCents(saved < toCents(value.price) ? toCents(value.price) - saved : 0n),
    savings_ready: saved >= toCents(value.price), savings_closed: value.status === 'paid' };
};
const savingInclude = {model:WishSaving, as:'savings', separate:true, order:[['id','ASC']]};

const list = async (req, res) => {
  const rows = await Wish.findAll({
    where: owner(req),
    include: [savingInclude,
      { model: InstallmentSchedule, as: 'installment_schedules', separate: true, order: [['period_number', 'ASC']] },
      { model: WishPayment, as: 'payments', attributes: ['id_wish_payment','payment_type','installment_id','amount','transaction_id','createdAt'], separate: true, order: [['createdAt','ASC']] },
    ],
    order: [['createdAt', 'DESC']],
  });
  res.json({ success: true, data: rows.map(serialized) });
};

const getOne = async (req, res) => {
  const wish = await ownedWish(req, req.params.id, {
    include: [savingInclude,
      { model: InstallmentSchedule, as: 'installment_schedules', separate: true, order: [['period_number', 'ASC']] },
      { model: WishPayment, as: 'payments', attributes: ['id_wish_payment','payment_type','installment_id','amount','transaction_id','createdAt'], separate: true, order: [['createdAt','ASC']] },
    ],
  });
  res.json({ success: true, data: serialized(wish) });
};

const simulate = async (req, res) => {
  const input = parse(simulationSchema, req.body);
  if (input.tenor_years) input.tenor_months = input.tenor_years * 12;
  const data = quote(input);
  res.json({ success: true, data: { ...data, name: input.name } });
};

const create = async (req, res) => {
  const input = parse(wishSchema, req.body);
  if (input.tenor_years) input.tenor_months = input.tenor_years * 12;
  const userId = req.user.id;
  const result = await sequelize.transaction(async (transaction) => {
    const data = quote(input);
    const wish = await Wish.create({
      user_id: userId, name: input.name, price: data.price, payment_method: input.payment_method,
      down_payment: data.down_payment, tenor_months: data.tenor_months,
      installment_amount: data.installment_amount, interest_method: data.interest_method, interest_rate: data.interest_rate, interest_total: data.interest_total, status: 'planned',
    }, { transaction });
    if (input.payment_method === 'installment') {
      const schedules = buildSchedules(wish.id_wish, data.tenor_months, data);
      await InstallmentSchedule.bulkCreate(schedules, { transaction });
    }
    return Wish.findByPk(wish.id_wish, {
      include: [{ model: InstallmentSchedule, as: 'installment_schedules', separate: true, order: [['period_number', 'ASC']] }],
      transaction,
    });
  });
  res.location(`/api/v1/wishes/${result.id_wish}`).status(201).json({ success: true, data: serialized(result) });
};

const update = async (req, res) => {
  const input = parse(wishSchema, req.body);
  if (input.tenor_years) input.tenor_months = input.tenor_years * 12;
  const result = await sequelize.transaction(async (transaction) => {
    const wish = await ownedWish(req, req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    const schedules = await InstallmentSchedule.findAll({ where: { wish_id: wish.id_wish }, order: [['period_number','ASC']], transaction, lock: transaction.LOCK.UPDATE });
    const payments = await WishPayment.findAll({ where: { wish_id: wish.id_wish }, transaction, lock: transaction.LOCK.UPDATE });
    if (wish.status === 'paid') throw httpError(409, 'Wish sudah lunas dan riwayat pembayarannya tidak dapat diubah');
    if (payments.length === 0 && schedules.some((schedule) => schedule.status === 'paid')) {
      throw httpError(409, 'Riwayat cicilan lama belum tersinkron. Jalankan migrasi terbaru sebelum mengubah rencana');
    }
    const savings = await WishSaving.findAll({where:{wish_id:wish.id_wish},transaction});
    if (savings.length && input.payment_method !== 'cash') throw httpError(409, 'Tarik seluruh tabungan dan arsipkan rencana ini sebelum berganti metode.');
    if (payments.length && (wish.interest_method !== 'flat' || input.interest_method !== 'flat'))
      throw httpError(409, 'Rencana yang sudah dibayar tidak dihitung ulang. Ubah bunga periode mendatang melalui jadwal sesuai tagihan.');
    if (payments.length === 0) {
      const data = quote(input);
      await InstallmentSchedule.destroy({ where: { wish_id: wish.id_wish }, transaction });
      await wish.update({
        name: input.name, price: data.price, payment_method: input.payment_method,
        down_payment: data.down_payment, tenor_months: data.tenor_months,
        installment_amount: data.installment_amount, interest_method: data.interest_method, interest_rate: data.interest_rate, interest_total: data.interest_total, status: 'planned',
      }, { transaction });
      if (input.payment_method === 'installment') {
        const rows = buildSchedules(wish.id_wish, data.tenor_months, data);
        await InstallmentSchedule.bulkCreate(rows, { transaction });
      }
    } else {
      if (wish.payment_method !== 'installment' || input.payment_method !== 'installment') {
        throw httpError(409, 'Metode pembayaran tidak dapat diganti setelah ada pembayaran; histori paid dipertahankan');
      }
      const dpPaid = payments.some((p) => p.payment_type === 'down_payment');
      if (dpPaid && cents(input.down_payment) !== cents(wish.down_payment)) {
        throw httpError(409, 'DP sudah dibayar. Nilai DP pada histori tidak dapat diubah; rencanakan hanya sisa cicilan');
      }
      const data = quote(input);
      const paidTotal = payments.reduce((sum, p) => sum + cents(p.amount), 0);
      const nextPrice = cents(input.price);
      if (cents(data.total_payment) <= paidTotal) throw httpError(409, 'Total rencana baru harus lebih besar dari total yang sudah dibayar');
      const plannedSchedules = schedules.filter((s) => s.status === 'planned');
      const unpaidCount = input.tenor_months || input.tenor_years * 12;
      const paidScheduleCount = schedules.filter((s) => s.status === 'paid').length;
      const maxPaidPeriod = schedules.filter((s) => s.status === 'paid').reduce((max, row) => Math.max(max, Number(row.period_number)), 0);
      const remainingPeriods = unpaidCount - paidScheduleCount;
      if (remainingPeriods < 1 || plannedSchedules.length === 0) {
        throw httpError(409, 'Tidak ada periode mendatang yang dapat diubah');
      }
      const nextDown = dpPaid ? cents(wish.down_payment) : cents(input.down_payment);
      const paidInstallments = payments.filter((p) => p.payment_type === 'installment').reduce((sum,p)=>sum+cents(p.amount),0);
      const remainingPrincipal = cents(data.total_installment) - paidInstallments;
      if (remainingPrincipal <= 0 || remainingPrincipal < remainingPeriods) {
        throw httpError(400, 'Sisa rencana harus cukup untuk setiap periode cicilan mendatang');
      }
      const firstDue = plannedSchedules[0].due_date;
      const start = new Date(`${firstDue}T00:00:00Z`);
      const base = Math.floor(remainingPrincipal / remainingPeriods);
      const newRows = Array.from({length: remainingPeriods}, (_, index) => {
        const monthDate = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth()+index, 1));
        const lastDay = new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth()+1, 0)).getUTCDate();
        const day = Math.min(start.getUTCDate(), lastDay);
        const due = `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
        const amount = index === remainingPeriods-1 ? remainingPrincipal-base*(remainingPeriods-1) : base;
        return { wish_id:wish.id_wish, period_number:maxPaidPeriod+index+1, due_date:due, amount_snapshot:decimal(amount), status:'planned' };
      });
      await InstallmentSchedule.destroy({ where: { wish_id: wish.id_wish, status: 'planned' }, transaction });
      await wish.update({
        name: input.name, price: decimal(nextPrice), down_payment: decimal(nextDown),
        tenor_months: maxPaidPeriod+remainingPeriods,
        installment_amount: decimal(base), interest_rate: data.interest_rate,
        interest_total: data.interest_total, status:'planned',
      }, { transaction });
      await InstallmentSchedule.bulkCreate(newRows, { transaction });
    }
    return Wish.findByPk(wish.id_wish, { include: [
      savingInclude, { model: InstallmentSchedule, as: 'installment_schedules', separate: true, order:[['period_number','ASC']] },
      { model: WishPayment, as: 'payments', separate: true },
    ], transaction });
  });
  res.json({ success: true, data: serialized(result) });
};

const remove = async (req, res) => {
  await sequelize.transaction(async (transaction) => {
    const wish = await ownedWish(req, req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    const paid = await InstallmentSchedule.count({ where: { wish_id: wish.id_wish, status: 'paid' }, transaction });
    const payments = await WishPayment.count({ where: { wish_id: wish.id_wish }, transaction });
    if (savingsBalance(await WishSaving.findAll({where:{wish_id:wish.id_wish},transaction})) > 0n) throw httpError(409, 'Tarik tabungan terlebih dahulu sebelum mengarsipkan rencana.');
    if (paid || payments || wish.status === 'paid') throw httpError(409, 'Wish yang sudah memiliki pembayaran tidak dapat dihapus');
    await wish.destroy({ transaction });
  });
  res.status(204).send();
};

const recordExpense = async (userId, amount, note, transaction) => {
  const [category] = await Category.findOrCreate({
    where: { user_id: null, name: 'Wishlist/Cicilan' }, defaults: { name: 'Wishlist/Cicilan', icon: 'wallet' }, transaction,
  });
  return Transaction.create({
    id_user: userId, id_category: category.id, type: 'expense', nominal: decimal(amount), catatan: note,
  }, { transaction });
};


const idempotencyKey = (req) => {
  const key = String(req.get('Idempotency-Key') || '').trim();
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(key)) throw httpError(400, 'Header Idempotency-Key wajib diisi (8-100 karakter)');
  return key;
};
const actualAmountSchema = Joi.object({
  actual_amount: positiveAmount.required(),
}).unknown(false);
const paymentResult = async (payment, wish) => ({
  wish: serialized(await Wish.findByPk(wish.id_wish, {include:[savingInclude]})),
  payment: {
    id: payment.id_wish_payment,
    type: payment.payment_type,
    amount: payment.amount,
    transaction_id: payment.transaction_id,
    idempotency_key: payment.idempotency_key,
  },
});
const findReplay = async (userId, key, transaction) =>
  WishPayment.findOne({ where: { user_id: userId, idempotency_key: key }, transaction, lock: transaction.LOCK.UPDATE });

const payCash = async (req, res) => {
  const key = idempotencyKey(req);
  const input = parse(actualAmountSchema, req.body);
  const result = await sequelize.transaction(async (transaction) => {
    const wish = await ownedWish(req, req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    const replay = await findReplay(req.user.id, key, transaction);
    if (replay) {
      if (replay.wish_id !== wish.id_wish || replay.payment_type !== 'cash') throw httpError(409, 'Idempotency-Key sudah digunakan untuk pembayaran lain');
      if (cents(replay.amount) !== cents(input.actual_amount)) throw httpError(409, 'Idempotency-Key sudah digunakan dengan nominal berbeda');
      return { wish, payment: replay, replay: true };
    }
    if (wish.payment_method !== 'cash') throw httpError(400, 'Wish ini menggunakan pembayaran cicilan');
    if (wish.status === 'paid') throw httpError(409, 'Wish sudah dibayar');
    const actual = cents(input.actual_amount);
    if (actual <= 0) throw httpError(400, 'Harga aktual harus lebih dari nol');
    const savings = await WishSaving.findAll({where:{wish_id:wish.id_wish},transaction});
    if (savingsBalance(savings) < BigInt(actual)) throw httpError(409, 'Tabungan belum cukup untuk harga beli aktual. Tambahkan tabungan terlebih dahulu.');
    const expense = await recordExpense(wish.user_id, actual, `Pembelian cash: ${wish.name}`, transaction);
    const payment = await WishPayment.create({
      wish_id: wish.id_wish, user_id: wish.user_id, payment_type: 'cash',
      transaction_id: expense.id_transaction, amount: decimal(actual), idempotency_key: key,
    }, { transaction });
    await wish.update({ price: decimal(actual), status: 'paid', paid_transaction_id: expense.id_transaction }, { transaction });
    return { wish, payment, replay: false };
  });
  res.json({ success: true, replayed: result.replay, data: await paymentResult(result.payment, result.wish) });
};

const payDownPayment = async (req, res) => {
  const key = idempotencyKey(req);
  const result = await sequelize.transaction(async (transaction) => {
    const wish = await ownedWish(req, req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    const replay = await findReplay(req.user.id, key, transaction);
    if (replay) {
      if (replay.wish_id !== wish.id_wish || replay.payment_type !== 'down_payment') throw httpError(409, 'Idempotency-Key sudah digunakan untuk pembayaran lain');
      return { wish, payment: replay, replay: true };
    }
    if (wish.payment_method !== 'installment') throw httpError(400, 'Wish ini bukan pembayaran cicilan');
    const existing = await WishPayment.findOne({ where: { wish_id: wish.id_wish, payment_type: 'down_payment' }, transaction, lock: transaction.LOCK.UPDATE });
    if (existing) throw httpError(409, 'Uang muka sudah dicatat; riwayat pembayaran tidak dapat ditulis ulang');
    const amount = cents(wish.down_payment);
    if (amount <= 0) throw httpError(400, 'Wish ini tidak memiliki uang muka yang perlu dicatat');
    const expense = await recordExpense(wish.user_id, amount, `Uang muka: ${wish.name}`, transaction);
    const payment = await WishPayment.create({
      wish_id: wish.id_wish, user_id: wish.user_id, payment_type: 'down_payment',
      transaction_id: expense.id_transaction, amount: decimal(amount), idempotency_key: key,
    }, { transaction });
    const unpaid = await InstallmentSchedule.count({ where: { wish_id: wish.id_wish, status: 'planned' }, transaction });
    if (unpaid === 0) await wish.update({ status: 'paid' }, { transaction });
    return { wish, payment, replay: false };
  });
  res.json({ success: true, replayed: result.replay, data: await paymentResult(result.payment, result.wish) });
};

const payInstallment = async (req, res) => {
  const key = idempotencyKey(req);
  const scheduleId = parse(idSchema, req.params.installmentId);
  const result = await sequelize.transaction(async (transaction) => {
    const wish = await ownedWish(req, req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    const replay = await findReplay(req.user.id, key, transaction);
    if (replay) {
      if (replay.wish_id !== wish.id_wish || replay.payment_type !== 'installment' || replay.installment_id !== scheduleId) throw httpError(409, 'Idempotency-Key sudah digunakan untuk pembayaran atau cicilan lain');
      return { wish, schedule: await InstallmentSchedule.findByPk(replay.installment_id, { transaction }), payment: replay, replay: true };
    }
    if (wish.payment_method !== 'installment') throw httpError(400, 'Wish ini bukan pembayaran cicilan');
    const schedule = await InstallmentSchedule.findOne({
      where: { id_installment: scheduleId, wish_id: wish.id_wish }, transaction, lock: transaction.LOCK.UPDATE,
    });
    if (!schedule) throw httpError(404, 'Jadwal cicilan tidak ditemukan');
    if (schedule.status === 'paid') throw httpError(409, 'Cicilan ini sudah dibayar; histori paid tidak dapat ditulis ulang');
    const expense = await recordExpense(wish.user_id, cents(schedule.amount_snapshot), `Cicilan ${schedule.period_number}/${wish.tenor_months}: ${wish.name}`, transaction);
    const payment = await WishPayment.create({
      wish_id: wish.id_wish, user_id: wish.user_id, payment_type: 'installment',
      installment_id: schedule.id_installment, transaction_id: expense.id_transaction,
      amount: schedule.amount_snapshot, idempotency_key: key,
    }, { transaction });
    await schedule.update({ status: 'paid', transaction_id: expense.id_transaction }, { transaction });
    const unpaid = await InstallmentSchedule.count({ where: { wish_id: wish.id_wish, status: 'planned' }, transaction });
    const downPayment = await WishPayment.findOne({ where: { wish_id: wish.id_wish, payment_type: 'down_payment' }, transaction });
    const allPaid = unpaid === 0 && (cents(wish.down_payment) === 0 || Boolean(downPayment));
    if (allPaid) await wish.update({ status: 'paid' }, { transaction });
    return { wish, schedule, payment, replay: false, completed: allPaid };
  });
  res.json({ success: true, replayed: result.replay, data: {
    ...(await paymentResult(result.payment, result.wish)),
    installment: serialized(result.schedule),
    wish_completed: Boolean(result.completed || result.wish.status === 'paid'),
  } });
};

const savingSchema = Joi.object({
  direction: Joi.string().valid('deposit','withdrawal').default('deposit'),
  amount: positiveAmount.required(), note: Joi.string().trim().max(255).allow('').default(''),
}).unknown(false);
const saveMoney = async (req,res) => {
  const key = idempotencyKey(req), input = parse(savingSchema,req.body);
  const result = await sequelize.transaction(async transaction => {
    // One owner lock also protects keys reused concurrently across two wishes.
    await require('../models').User.findByPk(req.user.id,{transaction,lock:transaction.LOCK.UPDATE});
    const wish = await ownedWish(req,req.params.id,{transaction,lock:transaction.LOCK.UPDATE});
    const replay = await WishSaving.findOne({where:{user_id:req.user.id,idempotency_key:key},transaction});
    if (replay) {
      if (replay.wish_id !== wish.id_wish || replay.direction !== input.direction || toCents(replay.amount) !== toCents(input.amount) || (replay.note || '') !== input.note)
        throw httpError(409,'Kunci permintaan sudah digunakan untuk setoran berbeda.');
      return {row:replay,replayed:true};
    }
    if (wish.payment_method !== 'cash' || wish.status === 'paid') throw httpError(409,'Tabungan hanya untuk rencana tunai yang belum dibeli.');
    const balance = savingsBalance(await WishSaving.findAll({where:{wish_id:wish.id_wish},transaction}));
    const next = balance + (input.direction === 'deposit' ? toCents(input.amount) : -toCents(input.amount));
    if (next < 0n || next > 999999999999999n) throw httpError(409,'Nominal penarikan melebihi tabungan atau saldo melampaui batas.');
    return {row:await WishSaving.create({...input,wish_id:wish.id_wish,user_id:req.user.id,idempotency_key:key},{transaction}),replayed:false};
  });
  res.status(result.replayed?200:201).json({data:result.row,replayed:result.replayed});
};
const updateManualSchedule = async (req,res) => {
  const input = parse(Joi.object({interest: amount.required(), due_date: require('../utils/validation/recurringCostSchemas').date}).unknown(false),req.body);
  const result = await sequelize.transaction(async transaction => {
    const wish = await ownedWish(req,req.params.id,{transaction,lock:transaction.LOCK.UPDATE});
    if (wish.interest_method !== 'manual' || wish.status === 'paid') throw httpError(409,'Perubahan ini hanya untuk jadwal sesuai tagihan yang belum lunas.');
    const rows = await InstallmentSchedule.findAll({where:{wish_id:wish.id_wish},order:[['period_number','ASC']],transaction,lock:transaction.LOCK.UPDATE});
    const index = rows.findIndex(row=>row.id_installment===parse(idSchema,req.params.installmentId));
    const row = rows[index];
    if (!row) throw httpError(404,'Jadwal tidak ditemukan.');
    if (row.status === 'paid' || row.transaction_id) throw httpError(409,'Pembayaran yang sudah dicatat tidak dapat diubah.');
    if (input.due_date && ((rows[index-1] && input.due_date<=rows[index-1].due_date) || (rows[index+1] && input.due_date>=rows[index+1].due_date)))
      throw httpError(400,'Tanggal jatuh tempo harus tetap berurutan.');
    const totalInterest=rows.reduce((sum,item)=>sum+toCents(item.id_installment===row.id_installment?input.interest:item.interest_snapshot),0n);
    const totalPayment=toCents(wish.price)+totalInterest;
    if(totalPayment>999999999999999n)throw httpError(400,'Total pembayaran melebihi batas penyimpanan.');
    await row.update({interest_snapshot:input.interest,amount_snapshot:fromCents(toCents(row.principal_snapshot)+toCents(input.interest)),...(input.due_date?{due_date:input.due_date}:{})},{transaction});
    await wish.update({interest_total:fromCents(totalInterest),installment_amount:rows[0].amount_snapshot},{transaction});
    return row;
  });
  res.json({data:result});
};
module.exports = { saveMoney, updateManualSchedule, list, getOne, simulate, create, update, remove, payCash, payDownPayment, payInstallment };
