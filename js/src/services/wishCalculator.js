const httpError = require('../utils/httpError');
const { toCents, fromCents } = require('../utils/money');
const { todayJakarta, addPeriod } = require('./recurringCalendar');
const MAX = 999999999999999n;
const cents = value => Number(toCents(value));
const decimal = value => fromCents(BigInt(value));
const round = (numerator, denominator) => (numerator + denominator / 2n) / denominator;
const checked = value => {
  if (value < 0n || value > MAX) throw httpError(400, 'Nominal rencana melebihi batas penyimpanan.');
  return fromCents(value);
};

// Annual nominal rate; monthly interest is rounded to cents. The final period
// settles the remaining principal exactly, including the rounding remainder.
function quote(input) {
  const price = toCents(input.price);
  const down = input.payment_method === 'cash' ? 0n : toCents(input.down_payment || '0');
  if (price <= 0n || down >= price) throw httpError(400, 'Harga dan uang muka tidak valid.');
  checked(price);
  if (input.payment_method === 'cash') return {
    price: checked(price), payment_method: 'cash', down_payment: '0.00', tenor_months: null,
    interest_method: 'flat', interest_rate: '0.00', interest_total: '0.00',
    installment_amount: null, total_installment: '0.00', total_payment: checked(price),
  };
  const tenor = input.tenor_months || input.tenor_years * 12;
  if (!Number.isInteger(tenor) || tenor < 1 || tenor > 120) throw httpError(400, 'Tenor harus 1 sampai 120 bulan.');
  const principal = price - down;
  if (principal < BigInt(tenor)) throw httpError(400, 'Pokok harus cukup untuk setiap periode cicilan.');
  const method = input.interest_method || 'flat';
  if (!['flat', 'effective', 'annuity', 'manual'].includes(method)) throw httpError(400, 'Metode bunga tidak valid.');
  const bps = BigInt(Math.round(Number(input.interest_rate || 0) * 100));
  if (bps < 0n || bps > 10000n) throw httpError(400, 'Bunga harus 0 sampai 100 persen per tahun.');
  const rate = 120000n;
  let balance = principal;
  let rows;
  if (method === 'manual') {
    rows = input.manual_schedule;
    if (!Array.isArray(rows) || rows.length !== tenor) throw httpError(400, 'Jumlah baris jadwal manual harus sama dengan tenor.');
    let previous = '';
    rows = rows.map(row => {
      const date = new Date(row.due_date + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.due_date) || !Number.isFinite(date.getTime()) ||
          date.toISOString().slice(0, 10) !== row.due_date || row.due_date <= previous)
        throw httpError(400, 'Tanggal jadwal manual harus valid dan berurutan.');
      previous = row.due_date;
      const p = toCents(row.principal), interest = toCents(row.interest || '0');
      if (p <= 0n || p > balance) throw httpError(400, 'Pokok jadwal manual tidak sesuai sisa pinjaman.');
      balance -= p;
      return { due_date: row.due_date, principal_snapshot: checked(p), interest_snapshot: checked(interest), amount_snapshot: checked(p + interest) };
    });
    if (balance !== 0n) throw httpError(400, 'Total pokok jadwal manual harus sama dengan harga dikurangi uang muka.');
  } else {
    const totalFlatInterest = round(principal * bps * BigInt(tenor), rate);
    const flatTotal = principal + totalFlatInterest;
    const flatPayment = flatTotal / BigInt(tenor);
    const power = (rate + bps) ** BigInt(tenor);
    const annuity = bps === 0n ? principal / BigInt(tenor) :
      round(principal * bps * power, rate * (power - rate ** BigInt(tenor)));
    let previousFlatInterest = 0n;
    rows = Array.from({ length: tenor }, (_, index) => {
      const last = index === tenor - 1;
      let p, interest;
      if (method === 'flat') {
        const cumulative = totalFlatInterest * BigInt(index + 1) / BigInt(tenor);
        interest = cumulative - previousFlatInterest;
        previousFlatInterest = cumulative;
        const amount = last ? flatTotal - flatPayment * BigInt(tenor - 1) : flatPayment;
        p = last ? balance : amount - interest;
      } else {
        interest = round(balance * bps, rate);
        p = last ? balance : method === 'effective' ? principal / BigInt(tenor) : annuity - interest;
      }
      if (p <= 0n || p > balance) throw httpError(400, 'Nominal terlalu kecil untuk tenor dan tingkat bunga tersebut.');
      balance -= p;
      return { principal_snapshot: checked(p), interest_snapshot: checked(interest), amount_snapshot: checked(p + interest) };
    });
  }
  const total = rows.reduce((sum, row) => sum + toCents(row.amount_snapshot), 0n);
  return {
    price: checked(price), payment_method: 'installment', down_payment: checked(down),
    tenor_months: tenor, interest_method: method, interest_rate: method === 'manual' ? '0.00' : Number(input.interest_rate || 0).toFixed(2),
    interest_total: checked(total - principal), installment_amount: rows[0].amount_snapshot,
    last_installment_amount: rows.at(-1).amount_snapshot, total_installment: checked(total),
    total_payment: checked(total + down), schedule: rows,
  };
}

// Retain the numeric signature for existing seeders and legacy tests.
function buildSchedules(wishId, tenorMonths, totalOrQuote, businessDate = todayJakarta()) {
  const detailed = typeof totalOrQuote === 'object';
  const base = detailed ? 0 : Math.floor(totalOrQuote / tenorMonths);
  const anchorDay = Number(businessDate.slice(-2));
  return Array.from({ length: tenorMonths }, (_, index) => {
    const row = detailed ? totalOrQuote.schedule[index] : {
      amount_snapshot: decimal(index === tenorMonths - 1 ? totalOrQuote - base * (tenorMonths - 1) : base),
    };
    return {
      wish_id: wishId, period_number: index + 1,
      due_date: addPeriod(businessDate, 'monthly', index + 1, anchorDay), ...row, status: 'planned',
    };
  });
}
module.exports = { quote, buildSchedules, cents, decimal };
