const dateParts = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
};
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const addPeriod = (value, interval, periods = 1, anchorDay = null) => {
  const { year, month, day } = dateParts(value);
  if (interval === 'daily' || interval === 'weekly') {
    return new Date(Date.UTC(year, month - 1, day + periods * (interval === 'weekly' ? 7 : 1))).toISOString().slice(0, 10);
  }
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
  const every = cost.interval_every || 1;
  if (['daily', 'weekly'].includes(cost.interval)) {
    const span = Math.floor((Date.parse(day + 'T00:00:00Z') - Date.parse(cursor + 'T00:00:00Z')) / 86400000);
    const step = every * (cost.interval === 'weekly' ? 7 : 1);
    return addPeriod(cursor, cost.interval, Math.ceil(span / step) * every, cost.due_day);
  }
  const months = (target.year - start.year) * 12 + target.month - start.month;
  const steps = Math.floor(months / (cost.interval === 'monthly' ? every : every * 12)) * every;
  const candidate = addPeriod(cursor, cost.interval, steps, cost.due_day);
  return candidate >= day ? candidate : addPeriod(candidate, cost.interval, every, cost.due_day);
};
module.exports = { dateParts, addPeriod, todayJakarta, onOrAfter };
