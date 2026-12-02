const { toCents, fromCents } = require('../utils/money');
const jakarta = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' });
const monthNumber = month => Number(month.slice(0,4)) * 12 + Number(month.slice(5));
const project = (goal, now = new Date()) => {
  const months = Math.max(0, monthNumber(goal.target_month) - monthNumber(jakarta.format(now)) + 1);
  const gap = toCents(goal.amount_target) - toCents(goal.amount_saved);
  const remaining = gap > 0n ? gap : 0n;
  // Round upwards to whole rupiah, so the recommended deposit actually reaches the target.
  const monthly = remaining && months ? (remaining + BigInt(months) * 100n - 1n) / (BigInt(months) * 100n) : 0n;
  return { ...goal, remaining: fromCents(remaining), months_remaining: months,
    monthly_required: remaining && !months ? null : fromCents(monthly * 100n),
    status: !remaining ? 'reached' : months ? 'active' : 'overdue' };
};
module.exports = { project };
