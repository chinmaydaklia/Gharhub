// Forms for every kind of record, and the simple list screens built from them.
import { monthOf, monthSummary, nextDue, nextService, num, owedByVendor, sameName, today } from './calc.js';
import { button, chip, empty, h, icon, monthBar, openForm, section, shortDay, toast, tryTo } from './ui.js';

const uses = (ctx, type, field) => [...new Set(ctx.store.all(type).map((r) => r[field]).filter(Boolean))].sort();
const people = (ctx) => [...new Set([...uses(ctx, 'todos', 'assignee'), ...uses(ctx, 'expenses', 'paidBy'), ctx.store.meta.me].filter(Boolean))].sort();
const note = { name: 'note', label: 'Note', type: 'text' };
const newest = (field) => (a, b) => (b[field] || '').localeCompare(a[field] || '');
const joined = (...parts) => parts.filter(Boolean).join(', ');

const SERVICES = ['Milk', 'Dry cleaning', 'Washing', 'Ironing', 'Gas', 'Water', 'Groceries', 'Repairs', 'Other'];
// Any number of vendors: pick a saved one, or just type a new name.
const vendorField = (ctx, type, label, ...services) => ({
  name: 'vendor', label, type: 'text',
  suggest: [...new Set([...ctx.store.all('vendors').filter((v) => !services.length || services.includes(v.service)).map((v) => v.name).sort(), ...uses(ctx, type, 'vendor')])],
});

export const KINDS = {
  vendors: {
    title: 'Vendors', one: 'vendor', none: 'Add your milkmen, dry cleaners, gas agency, water supplier, shops and others. You can have as many as you like for each.',
    fields: () => {
      const milk = (v) => v.service === 'Milk';
      return [
        { name: 'name', label: 'Name', type: 'text', required: true },
        { name: 'service', label: 'What they do', type: 'choice', options: SERVICES },
        { name: 'phone', label: 'Phone', type: 'tel' },
        { name: 'litres', label: 'Usual litres', type: 'num', when: milk },
        { name: 'price', label: 'Price per litre', type: 'num', hint: 'Used for new entries. Past days keep their price.', when: milk },
        { name: 'slot', label: 'Usually comes in the', type: 'choice', options: ['Morning', 'Evening'], when: milk }, note,
      ];
    },
    sort: (a, b) => SERVICES.indexOf(a.service) - SERVICES.indexOf(b.service) || a.name.localeCompare(b.name),
    row: (ctx, r) => {
      const owed = r.service === 'Milk' ? 0 : owedByVendor(ctx.store.all('laundry'), ctx.store.all('deliveries')).get(sameName(r.name))?.amount;
      return [r.name, joined(r.service, r.note), owed ? `${ctx.money(owed)} to pay` : ''];
    },
    under: (ctx, r) => phoneLinks(r),
  },
  laundry: {
    one: 'clothes', fresh: () => ({ sentOn: today() }),
    fields: (ctx) => [
      { name: 'kind', label: 'Sent for', type: 'choice', options: ['Dry cleaning', 'Washing', 'Ironing'] },
      { name: 'items', label: 'Clothes', type: 'text', required: true, hint: 'For example: 3 shirts, 1 saree' },
      { name: 'count', label: 'Number of pieces', type: 'num', required: true },
      { name: 'returned', label: 'Pieces back so far', type: 'num' },
      { name: 'sentOn', label: 'Sent on', type: 'date', required: true },
      { name: 'dueOn', label: 'Due back on', type: 'date' },
      vendorField(ctx, 'laundry', 'Shop or person', 'Dry cleaning', 'Washing', 'Ironing'),
      { name: 'cost', label: 'Cost', type: 'num' },
      { name: 'paid', label: 'Paid', type: 'bool' }, note,
    ],
    check: (v) => (num(v.returned) > num(v.count) ? 'More pieces came back than were sent. Check the numbers.' : null),
  },
  helpers: {
    one: 'person', fresh: () => ({ startedOn: '' }),
    fields: (ctx) => [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'role', label: 'Work', type: 'text', suggest: [...new Set(['Cook', 'Maid', 'Driver', 'Gardener', 'Nanny', ...uses(ctx, 'helpers', 'role')])] },
      { name: 'phone', label: 'Phone', type: 'tel' },
      { name: 'salary', label: 'Monthly salary', type: 'num' },
      { name: 'startedOn', label: 'Started on', type: 'date', hint: 'Leave blank if they have been here a while.' },
      { name: 'leftOn', label: 'Last day', type: 'date', hint: 'Fill in only when they stop working here.' }, note,
    ],
  },
  payments: {
    one: 'payment', fresh: () => ({}),
    fields: () => [
      { name: 'kind', label: 'What for', type: 'choice', options: ['Salary', 'Advance'] },
      { name: 'amount', label: 'Amount', type: 'num', required: true },
      { name: 'date', label: 'Paid on', type: 'date', required: true },
      { name: 'month', label: 'Counts towards salary of', type: 'month', required: true, hint: 'Year and month, like 2026-12' }, note,
    ],
    check: (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v.month) ? null : 'Write the month like 2026-12.'),
  },
  groceries: { one: 'item', fields: (ctx) => [{ name: 'item', label: 'Item', type: 'text', required: true }, { name: 'qty', label: 'How much', type: 'text' }, vendorField(ctx, 'groceries', 'Buy from', 'Groceries')] },
  todos: {
    one: 'task',
    fields: (ctx) => [
      { name: 'task', label: 'Task', type: 'text', required: true },
      { name: 'assignee', label: 'Who will do it', type: 'text', suggest: people(ctx) },
      { name: 'dueOn', label: 'By when', type: 'date' }, note,
    ],
  },
  contacts: {
    title: 'Phone numbers', one: 'number', none: 'Save your electrician, plumber, carpenter and others here.',
    fields: (ctx) => [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'trade', label: 'Work', type: 'text', suggest: [...new Set(['Electrician', 'Plumber', 'Carpenter', 'Painter', 'AC repair', 'Milkman', 'Dry cleaner', 'Gas agency', 'Doctor', 'Society office', ...uses(ctx, 'contacts', 'trade')])] },
      { name: 'phone', label: 'Phone', type: 'tel', required: true }, note,
    ],
    sort: (a, b) => (a.trade || '').localeCompare(b.trade || '') || a.name.localeCompare(b.name),
    row: (ctx, r) => [r.name, joined(r.trade, r.note)], under: (ctx, r) => phoneLinks(r),
  },
  bills: {
    title: 'Bills', one: 'bill', none: 'Add electricity, internet, school fees, society charges and other bills.',
    fields: (ctx) => [
      { name: 'name', label: 'Bill', type: 'text', required: true, suggest: [...new Set(['Electricity', 'Internet', 'Mobile', 'Piped gas', 'Society maintenance', 'School fees', 'Insurance', ...uses(ctx, 'bills', 'name')])] },
      { name: 'amount', label: 'Amount', type: 'num' },
      { name: 'dueOn', label: 'Due on', type: 'date', required: true },
      { name: 'repeat', label: 'Comes again', type: 'choice', options: ['Never', 'Monthly', 'Quarterly', 'Yearly'] }, note,
    ],
    tidy: (v, old) => ({ ...v, anchorDay: old && old.dueOn === v.dueOn && old.anchorDay ? old.anchorDay : Number(v.dueOn.slice(8)) }),
    sort: (a, b) => a.paid - b.paid || (a.paid ? newest('paidOn')(a, b) : (a.dueOn || '').localeCompare(b.dueOn || '')),
    row: (ctx, r) => [r.name, joined(r.paid ? `Paid ${shortDay(r.paidOn)}` : `Due ${shortDay(r.dueOn)}`, r.repeat !== 'Never' && r.repeat, r.note), ctx.money(r.amount), !r.paid && r.dueOn < today()],
    under: (ctx, r) => (r.paid ? button('Not paid after all', () => tryTo(() => ctx.store.save('bills', { paid: false, paidOn: '' }, r.id))) : button('Mark paid', () => payBill(ctx, r))),
  },
  deliveries: {
    title: 'Gas and water', one: 'delivery', owes: true, none: 'Write down each gas cylinder and water can as it arrives.', fresh: () => ({ date: today(), qty: 1 }),
    fields: (ctx) => [
      { name: 'kind', label: 'What came', type: 'choice', options: ['Gas cylinder', 'Water can', 'Other'] },
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'qty', label: 'How many', type: 'num', required: true },
      vendorField(ctx, 'deliveries', 'Vendor', 'Gas', 'Water', 'Other'),
      { name: 'price', label: 'Price for each', type: 'num' },
      { name: 'paid', label: 'Paid', type: 'bool' }, note,
    ],
    sort: newest('date'),
    row: (ctx, r) => [`${r.qty} × ${r.kind}`, joined(shortDay(r.date), r.vendor, num(r.price) > 0 && (r.paid ? 'paid' : 'to pay'), r.note), ctx.money(num(r.qty) * num(r.price))],
  },
  appliances: {
    title: 'Appliances', one: 'appliance', none: 'Add the AC, fridge, RO purifier and so on to get service and warranty reminders on Home.',
    fields: (ctx) => [
      { name: 'name', label: 'Appliance', type: 'text', required: true },
      { name: 'brand', label: 'Brand and model', type: 'text' },
      { name: 'boughtOn', label: 'Bought on', type: 'date' },
      { name: 'warrantyUntil', label: 'Warranty until', type: 'date' },
      { name: 'lastService', label: 'Last serviced', type: 'date' },
      { name: 'serviceEvery', label: 'Service every (months)', type: 'num' },
      vendorField(ctx, 'appliances', 'Serviced by', 'Repairs'),
      { name: 'phone', label: 'Service centre phone', type: 'tel' }, note,
    ],
    check: (v) => (v.serviceEvery !== '' && !Number.isInteger(v.serviceEvery) ? 'Use whole months for the service gap.' : null),
    sort: (a, b) => a.name.localeCompare(b.name),
    row: (ctx, r) => [r.name, joined(r.brand, r.vendor && `serviced by ${r.vendor}`, nextService(r) && `next service ${shortDay(nextService(r))}`, r.warrantyUntil && `warranty ${r.warrantyUntil < today() ? 'ended' : 'until'} ${shortDay(r.warrantyUntil)}`), '', nextService(r) && nextService(r) < today()],
    under: (ctx, r) => h('div', { class: 'btns' }, num(r.serviceEvery) > 0 && button('Serviced today', () => tryTo(() => ctx.store.save('appliances', { lastService: today() }, r.id), 'Service date saved')), phoneLinks(r)),
  },
  expenses: {
    title: 'Expenses', one: 'expense', none: 'Write down anything the house spends that is not milk, clothes, salary, gas, water or a bill.',
    fresh: (ctx) => ({ date: today(), paidBy: ctx.store.meta.me }),
    fields: (ctx) => [
      { name: 'what', label: 'What for', type: 'text', required: true },
      { name: 'amount', label: 'Amount', type: 'num', required: true },
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'category', label: 'Type', type: 'text', suggest: [...new Set(['Groceries', 'Repairs', 'Medical', 'Travel', 'Eating out', 'Gifts', ...uses(ctx, 'expenses', 'category')])] },
      vendorField(ctx, 'expenses', 'Paid to'),
      { name: 'paidBy', label: 'Paid by', type: 'text', suggest: people(ctx) }, note,
    ],
    sort: newest('date'),
    row: (ctx, r) => [r.what, joined(shortDay(r.date), r.vendor, r.category, r.paidBy && `paid by ${r.paidBy}`, r.note), ctx.money(r.amount)],
  },
};

export function openRecord(ctx, type, record, values) {
  const kind = KINDS[type];
  openForm(record ? `Change ${kind.one}` : `Add ${kind.one}`, kind.fields(ctx), record || values || kind.fresh?.(ctx) || {}, {
    by: record?.by,
    onsave: (v) => {
      const problem = kind.check?.(v);
      if (problem) { toast(problem); return false; }
      const fields = kind.tidy ? kind.tidy(v, record) : v;
      return tryTo(() => ctx.store.save(type, { ...values, ...fields }, record?.id), 'Saved');
    },
    ondelete: record && (() => tryTo(() => ctx.store.remove(record.id), 'Deleted')),
  });
}

// The next bill's id comes from this one, so two people tapping "Mark paid" make one new bill.
export function payBill({ store }, bill) {
  const due = nextDue(bill.dueOn, bill.repeat, bill.anchorDay);
  return tryTo(async () => {
    await store.save('bills', { paid: true, paidOn: today() }, bill.id);
    if (!due) return;
    const id = `${bill.id.replace(/~.*$/, '')}~${due}`;
    const { name, amount, repeat, anchorDay, note } = bill;
    if (!store.get(id)) await store.save('bills', { name, amount, repeat, anchorDay, note, dueOn: due, paid: false, paidOn: '' }, id);
  }, due ? `Paid. The next one is due ${shortDay(due)}.` : 'Marked paid');
}

export function phoneLinks({ phone }) {
  const text = String(phone || '').replace(/[^\d+]/g, '');
  if (!text) return null;
  // WhatsApp needs a country code; a bare 10-digit number is taken as Indian.
  const digits = text.startsWith('+') ? text.slice(1) : text.replace(/^0+/, '').replace(/^(\d{10})$/, '91$1');
  return h('div', { class: 'btns' },
    h('a', { class: 'btn', href: `tel:${text}` }, icon('phone'), `Call ${phone}`),
    h('a', { class: 'btn', href: `https://wa.me/${digits}`, target: '_blank', rel: 'noopener' }, icon('chat'), 'WhatsApp'));
}

export function owedList(ctx, laundry, deliveries) {
  const owed = [...owedByVendor(laundry, deliveries).values()].sort((a, b) => b.amount - a.amount);
  return owed.length > 0 && section('To pay each vendor', owed.map((v) => h('div', { class: 'row plain' }, h('strong', {}, v.name), h('b', {}, ctx.money(v.amount)))));
}

export function recordList(ctx, type) {
  const kind = KINDS[type];
  const all = ctx.store.all(type).sort(kind.sort);
  const row = (r) => {
    const [title, sub, side, late] = kind.row(ctx, r);
    return h('div', { class: 'item' },
      h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, type, r) }, h('div', {}, h('strong', {}, title), h('small', { class: late ? 'late' : null }, sub)), side && h('b', {}, side)),
      kind.under?.(ctx, r));
  };
  const helpers = type === 'contacts' ? ctx.store.all('helpers').filter((p) => p.phone) : [];
  const shown = all.slice(0, ctx.state.more ? undefined : 100);
  return [
    h('a', { class: 'back', href: '#/' }, '‹ Home'),
    h('div', { class: 'title' }, h('h1', {}, kind.title), button('Add', () => openRecord(ctx, type), 'main')),
    kind.owes && owedList(ctx, [], ctx.store.all(type)),
    type === 'contacts' && h('a', { class: 'row', href: '#/vendors' }, h('span', {}, 'Milkmen, dry cleaners, gas and shops'), chip('Vendors')),
    all.length ? shown.map(row) : empty(kind.none),
    shown.length < all.length && button(`Show all ${all.length}`, () => ctx.setState({ more: true })),
    helpers.length > 0 && section('House help', helpers.map((p) => h('div', { class: 'item' }, h('a', { class: 'row', href: `#/help/${p.id}` }, h('strong', {}, p.name), p.role && chip(p.role)), phoneLinks(p)))),
  ];
}

export function summary(ctx) {
  const types = ['milk', 'laundry', 'helpers', 'attendance', 'payments', 'deliveries', 'bills', 'expenses'];
  const { rows, total } = monthSummary(Object.fromEntries(types.map((t) => [t, ctx.store.all(t)])), ctx.state.month);
  const link = { milk: 'milk', laundry: 'clothes', helpers: 'help' };
  return [
    h('a', { class: 'back', href: '#/' }, '‹ Home'),
    h('h1', {}, 'Monthly summary'),
    monthBar(ctx.state.month, ctx.setMonth),
    rows.map((r) => h('a', { class: 'row', href: `#/${link[r.key] || r.key}` }, h('span', {}, r.label), h('b', {}, ctx.money(r.amount)))),
    h('div', { class: 'row total' }, h('strong', {}, 'Total'), h('b', {}, ctx.money(total))),
    h('p', { class: 'hint' }, `House help is the full month's salary after absences${ctx.state.month === monthOf(today()) ? ', even though the month is not over' : ''}. Bills count in the month they were paid.`),
  ];
}
