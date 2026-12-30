import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, milkBill, monthSummary, nextDue, nextService, salaryFor } from '../public/js/calc.js';
import { naturalId } from '../public/js/schema.js';

test('milk bill multiplies each day by its own price and ignores skipped days', () => {
  const r = [
    { date: '2026-12-01', litres: 1.5, price: 60 },
    { date: '2026-12-02', litres: 1, price: 62 },
    { date: '2026-12-02', litres: 0.5, price: 62 },
    { date: '2026-12-03', skipped: true, litres: 1, price: 62 },
    { date: '2026-11-30', litres: 9, price: 60 },
  ];
  assert.deepEqual(milkBill(r, '2026-12'), { litres: 3, amount: 183, days: 2, skipped: 1 });
});

test('milk litres do not show floating point dust', () => {
  const r = [1, 2, 3].map((d) => ({ date: `2026-12-0${d}`, litres: 0.1, price: 1 }));
  assert.equal(milkBill(r, '2026-12').litres, 0.3);
});

const helper = { id: 'h1', salary: 3100 };
const att = (date, status, helperId = 'h1') => ({ helperId, date, status });

test('salary: absence costs a day, half day costs half, paid leave is free', () => {
  const a = [att('2026-12-01', 'absent'), att('2026-12-02', 'half'), att('2026-12-03', 'leave'), att('2026-12-04', 'present'), att('2026-12-05', 'absent', 'other')];
  const p = [
    { helperId: 'h1', month: '2026-12', amount: 500 },
    { helperId: 'h1', month: '2026-11', amount: 999 },
    { helperId: 'other', month: '2026-12', amount: 999 },
  ];
  assert.deepEqual(salaryFor(helper, a, p, '2026-12'), { earned: 2950, paid: 500, due: 2450, absent: 1, half: 1, leave: 1 });
});

test('salary covers only the days employed', () => {
  assert.equal(salaryFor({ ...helper, startedOn: '2026-12-22' }, [att('2026-12-01', 'absent')], [], '2026-12').earned, 1000);
  assert.equal(salaryFor({ ...helper, leftOn: '2026-12-10' }, [], [], '2026-12').earned, 1000);
  assert.equal(salaryFor({ ...helper, startedOn: '2027-01-01' }, [], [], '2026-12').earned, 0);
  assert.equal(salaryFor({ ...helper, leftOn: '2026-11-30' }, [], [], '2026-12').earned, 0);
});

test('bills on the 31st land on the last day of short months and recover', () => {
  assert.equal(nextDue('2027-01-31', 'Monthly', 31), '2027-02-28');
  assert.equal(nextDue('2027-02-28', 'Monthly', 31), '2027-03-31');
  assert.equal(nextDue('2026-12-15', 'Quarterly', 15), '2027-03-15');
  assert.equal(nextDue('2028-02-29', 'Yearly', 29), '2029-02-28');
  assert.equal(nextDue('2026-12-15', 'Never', 15), null);
});

test('dates cross month and year ends', () => {
  assert.equal(addMonths('2026-12-31', 2), '2027-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(nextService({ lastService: '2026-08-31', serviceEvery: 6 }), '2027-02-28');
  assert.equal(nextService({ boughtOn: '2026-08-10', serviceEvery: 6 }), '2027-02-10');
  assert.equal(nextService({ lastService: '2026-08-31' }), null);
});

test('month summary adds every kind of spending once', () => {
  const s = monthSummary({
    milk: [{ date: '2026-12-01', litres: 1, price: 60 }],
    laundry: [{ sentOn: '2026-12-05', cost: 200 }, { sentOn: '2026-11-05', cost: 999 }],
    helpers: [helper], attendance: [], payments: [{ helperId: 'h1', month: '2026-12', amount: 500 }],
    deliveries: [{ date: '2026-12-02', qty: 2, price: 40 }],
    bills: [{ paid: true, paidOn: '2026-12-09', amount: 1000 }, { paid: false, dueOn: '2026-12-09', amount: 999 }],
    expenses: [{ date: '2026-12-10', amount: 25 }],
  }, '2026-12');
  assert.deepEqual(s.rows.map((r) => r.amount), [60, 200, 3100, 80, 1000, 25]);
  assert.equal(s.total, 4465);
});

test('the same delivery or attendance always has the same id', () => {
  assert.equal(naturalId('milk', { date: '2026-12-01', slot: 'Morning' }), 'milk-2026-12-01-Morning');
  assert.equal(naturalId('attendance', { helperId: 'h1', date: '2026-12-01' }), 'att-h1-2026-12-01');
  assert.equal(naturalId('todos', {}), null);
});
