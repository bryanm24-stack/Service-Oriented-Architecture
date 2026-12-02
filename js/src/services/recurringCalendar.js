const dateParts = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
};
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const addPeriod = (value, interval, periods = 1, anchorDay = null) => {
  const { year, month, day } = dateParts(value);
  const targetMonth = month + (interval === 'monthly' ? periods : 12 * periods);
  const target = new Date(Date.UTC(year, targetMonth - 1, 1));
  const targetYear = target.getUTCFullYear();
  const targetMonthNumber = target.getUTCMonth() + 1;
  const clampedDay = Math.min(anchorDay || day, lastDay(targetYear, targetMonthNumber));
  return `${targetYear}-${String(targetMonthNumber).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
};

const todayJakarta = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

// Preserve the anchor even when the previous month was shorter.
const onOrAfter = (cost, day) => {
  const cursor = cost.next_due_date;
  if (cursor >= day) return cursor;
  const start = dateParts(cursor);
  const target = dateParts(day);
  const months = (target.year - start.year) * 12 + target.month - start.month;
  const steps = cost.interval === 'monthly' ? months : Math.floor(months / 12);
  const candidate = addPeriod(cursor, cost.interval, steps, cost.due_day);
  return candidate >= day ? candidate : addPeriod(candidate, cost.interval, 1, cost.due_day);
};
module.exports = { dateParts, addPeriod, todayJakarta, onOrAfter };
