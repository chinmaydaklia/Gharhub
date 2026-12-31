// Sums and date arithmetic. No storage, no screen: everything here is a pure function.
const pad = (n) => String(n).padStart(2, '0');
export const num = (v) => Number(v) || 0;
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const toDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toDay(new Date());
export const monthOf = (date) => String(date || '').slice(0, 7);
export const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
export const addDays = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  return toDay(new Date(y, m - 1, d + n));
};
export function addMonths(date, n, day = Number(date.slice(8))) {
  const [y, m] = date.split('-').map(Number);
  const first = new Date(y, m - 1 + n, 1);
  const month = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
  return `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
}
export const shiftMonth = (month, n) => monthOf(addMonths(`${month}-01`, n));

export function milkBill(records, month) {
  let litres = 0, amount = 0, skipped = 0;
  const days = new Set();
  for (const r of records) {
    if (monthOf(r.date) !== month) continue;
    if (r.skipped) { skipped++; continue; }
    litres += num(r.litres);
    amount += num(r.litres) * num(r.price);
    days.add(r.date);
  }
  return { litres: round2(litres), amount: round2(amount), days: days.size, skipped };
}

// One bill for each vendor, then one for entries that do not say who brought the milk.
export function milkByVendor(records, vendors, month) {
  const names = new Map(vendors.map((v) => [v.id, v.name]));
  for (const r of records) if (monthOf(r.date) === month && !names.has(r.vendorId || '')) names.set(r.vendorId || '', r.vendor || 'Vendor not set');
  return [...names].map(([id, name]) => ({ id, name, ...milkBill(records.filter((r) => (r.vendorId || '') === id), month) }));
}

// What is still unpaid, by shop or person. Names match whatever the capitals or spaces.
export const sameName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
export function owedByVendor(laundry, deliveries) {
  const owed = new Map();
  const add = (r, amount) => {
    if (r.paid || !amount) return;
    const key = sameName(r.vendor);
    const row = owed.get(key) || { name: r.vendor || 'Vendor not set', amount: 0 };
    row.amount = round2(row.amount + amount);
    owed.set(key, row);
  };
  for (const r of laundry) add(r, num(r.cost));
  for (const r of deliveries) add(r, num(r.qty) * num(r.price));
  return owed;
}

// Unmarked days count as present. A day's pay is the monthly salary divided by
// the days in that month.
export function salaryFor(helper, attendance, payments, month) {
  const total = daysInMonth(month);
  const first = `${month}-01`, last = `${month}-${pad(total)}`;
  const from = helper.startedOn && helper.startedOn > first ? helper.startedOn : first;
  const to = helper.leftOn && helper.leftOn < last ? helper.leftOn : last;
  const employed = from > to ? 0 : Number(to.slice(8)) - Number(from.slice(8)) + 1;
  const count = { absent: 0, half: 0, leave: 0 };
  for (const a of attendance) {
    if (a.helperId !== helper.id || a.date < from || a.date > to) continue;
    if (a.status in count) count[a.status]++;
  }
  const earned = round2((num(helper.salary) / total) * (employed - count.absent - count.half / 2));
  const paid = round2(payments
    .filter((p) => p.helperId === helper.id && p.month === month)
    .reduce((s, p) => s + num(p.amount), 0));
  return { earned, paid, due: round2(earned - paid), ...count };
}

const EVERY = { Monthly: 1, Quarterly: 3, Yearly: 12 };
export const nextDue = (date, repeat, anchorDay) =>
  date && EVERY[repeat] ? addMonths(date, EVERY[repeat], num(anchorDay) || undefined) : null;

export function nextService(a) {
  const from = a.lastService || a.boughtOn;
  return from && num(a.serviceEvery) ? addMonths(from, num(a.serviceEvery)) : null;
}

export function monthSummary(all, month) {
  const sum = (list, date, amount) => round2(list
    .filter((r) => monthOf(r[date]) === month)
    .reduce((s, r) => s + amount(r), 0));
  const rows = [
    { key: 'milk', label: 'Milk', amount: milkBill(all.milk, month).amount },
    { key: 'laundry', label: 'Clothes', amount: sum(all.laundry, 'sentOn', (r) => num(r.cost)) },
    { key: 'helpers', label: 'House help', amount: round2(all.helpers.reduce((s, h) => s + salaryFor(h, all.attendance, all.payments, month).earned, 0)) },
    { key: 'deliveries', label: 'Gas and water', amount: sum(all.deliveries, 'date', (r) => num(r.qty) * num(r.price)) },
    { key: 'bills', label: 'Bills paid', amount: sum(all.bills.filter((b) => b.paid), 'paidOn', (r) => num(r.amount)) },
    { key: 'expenses', label: 'Other expenses', amount: sum(all.expenses, 'date', (r) => num(r.amount)) },
  ];
  return { rows, total: round2(rows.reduce((s, r) => s + r.amount, 0)) };
}
