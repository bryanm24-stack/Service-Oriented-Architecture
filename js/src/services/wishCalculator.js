const httpError = require('../utils/httpError');
const { toCents, fromCents } = require('../utils/money');
const { todayJakarta, addPeriod } = require('./recurringCalendar');
const cents = (value) => Number(toCents(value));
const decimal = (value) => fromCents(BigInt(value));

const quote = (input) => {
  const price = cents(input.price);
  const down = input.payment_method === 'cash' ? 0 : cents(input.down_payment);
  if (down > price) throw httpError(400, 'Uang muka tidak boleh melebihi harga barang');
  if (input.payment_method === 'cash') {
    return { price: decimal(price), payment_method: 'cash', down_payment: '0.00', tenor_months: null, interest_rate: '0.00', interest_total: '0.00', installment_amount: null, total_installment: '0.00', total_payment: decimal(price) };
  }
  const tenor = input.tenor_months || input.tenor_years * 12;
  if (!tenor || tenor < 1 || tenor > 120) throw httpError(400, 'Tenor harus 1 sampai 120 bulan');
  const principal = price - down;
  const rateBps = BigInt(Math.round(Number(input.interest_rate || 0) * 100));
  const denominator = 120000n;
  const interestNumerator = BigInt(principal) * rateBps * BigInt(tenor);
  const interestBig = (interestNumerator + denominator / 2n) / denominator;
  const maxCents = 999999999999999n; // DECIMAL(15,2)
  if (interestBig > BigInt(Number.MAX_SAFE_INTEGER) || interestBig > maxCents) throw httpError(400, 'Nominal bunga melebihi batas angka aman');
  const interest = Number(interestBig);
  const remaining = principal + interest;
  if (!Number.isSafeInteger(remaining) || !Number.isSafeInteger(price + interest) || BigInt(remaining) > maxCents || BigInt(price + interest) > maxCents || remaining < tenor) throw httpError(400, 'Sisa pembayaran harus minimal Rp0,01 untuk setiap periode cicilan');
  const each = Math.floor(remaining / tenor);
  const last = remaining - each * (tenor - 1);
  return {
    price: decimal(price), payment_method: 'installment', down_payment: decimal(down),
    tenor_months: tenor, interest_rate: Number(input.interest_rate || 0).toFixed(2),
    interest_total: decimal(interest), installment_amount: decimal(each), last_installment_amount: decimal(last),
    total_installment: decimal(remaining), total_payment: decimal(price + interest),
  };
};
const buildSchedules = (wishId, tenorMonths, remainingCents, businessDate = todayJakarta()) => {
  const baseAmount = Math.floor(remainingCents / tenorMonths);
  const anchorDay = Number(businessDate.slice(-2));

  return Array.from({ length: tenorMonths }, (_, index) => {
    const dueDate = addPeriod(businessDate, 'monthly', index + 1, anchorDay);
    const amount = index === tenorMonths - 1
      ? remainingCents - baseAmount * (tenorMonths - 1)
      : baseAmount;

    return {
      wish_id: wishId,
      period_number: index + 1,
      due_date: dueDate,
      amount_snapshot: decimal(amount),
      status: 'planned',
    };
  });
};


module.exports = { quote, buildSchedules, cents, decimal };
