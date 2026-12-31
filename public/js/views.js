// The main screens: Home, Milk, Clothes, House help and Lists.
import { addDays, milkBill, milkByVendor, monthOf, nextService, num, salaryFor, sameName, today } from './calc.js';
import { naturalId } from './schema.js';
import { button, calendar, chip, empty, h, icon, longDay, monthName, openDialog, openForm, section, shortDay, toast, tryTo } from './ui.js';
import { groceryText, itemsFor, menuText, waLink, waNumber } from './share.js';
import { KINDS, openRecord, owedList, payBill, phoneLinks } from './records.js';

const byDate = (field) => (a, b) => (a[field] || '9999').localeCompare(b[field] || '9999');
export const stat = (label, value, strong) => h('div', { class: strong ? 'stat strong' : 'stat' }, h('span', {}, label), h('b', {}, value));

/* ---------- Milk ---------- */

const vendorsOf = ({ store }) => store.all('vendors').filter((v) => v.service === 'Milk').sort((a, b) => a.name.localeCompare(b.name));

// What a new entry starts with: the vendor's usual, or the last amount written down.
function usualMilk({ store }, vendor) {
  const s = (vendor ? vendor : store.get('settings-family')) || {};
  const last = store.all('milk').filter((r) => !r.skipped && (r.vendorId || '') === (vendor?.id || '')).sort(byDate('date')).at(-1) || {};
  return {
    vendorId: vendor?.id || '', vendor: vendor?.name || '', slot: vendor?.slot || 'Morning',
    litres: (vendor ? s.litres : s.milkLitres) || last.litres || '', price: (vendor ? s.price : s.milkPrice) || last.price || '',
  };
}

// Saving under a different day, time or vendor moves the record instead of copying it.
async function saveMilk(store, values, old) {
  const id = naturalId('milk', values);
  const there = store.get(id);
  if (there && there.id !== old?.id && !confirm(`${values.slot} milk${values.vendor ? ` from ${values.vendor}` : ''} is already written down for ${shortDay(values.date)}, by ${there.by || 'someone'}. Replace it?`)) return false;
  if (!await tryTo(() => store.save('milk', values), 'Milk saved')) return false;
  if (old && old.id !== id) await tryTo(() => store.remove(old.id));
}

function milkForm(ctx, values, old) {
  const names = new Map(vendorsOf(ctx).map((v) => [v.id, v.name]));
  // An entry may name a vendor who was since removed, or none at all.
  const choices = old && !names.has(old.vendorId) ? [[old.vendorId || '', old.vendor || 'Not set'], ...names] : [...names];
  openForm(old ? 'Change milk entry' : `Add milk${values.vendor ? ` from ${values.vendor}` : ''}`, [
    old && names.size > 0 && { name: 'vendorId', label: 'Vendor', type: 'choice', options: choices },
    { name: 'date', label: 'Date', type: 'date', required: true },
    { name: 'slot', label: 'When', type: 'choice', options: ['Morning', 'Evening'] },
    { name: 'litres', label: 'Litres', type: 'num' },
    { name: 'price', label: 'Price per litre', type: 'num' },
    { name: 'skipped', label: 'No milk came', type: 'bool' },
    { name: 'note', label: 'Note', type: 'text' },
  ].filter(Boolean), values, {
    by: old?.by,
    onsave: (v) => {
      if (!v.skipped && !(v.litres > 0 && v.price !== '')) { toast('Fill in litres and price, or tick "No milk came".'); return false; }
      if (v.skipped) v.litres = 0;
      const vendorId = v.vendorId ?? values.vendorId ?? '';
      const vendor = names.get(vendorId) || (vendorId === (values.vendorId || '') ? values.vendor : '') || '';
      return saveMilk(ctx.store, { ...v, vendorId, vendor }, old);
    },
    ondelete: old && (() => tryTo(() => ctx.store.remove(old.id), 'Deleted')),
  });
}

const milkText = (r) => (r.skipped ? 'No milk' : `${r.litres} L`);
const vendorName = (ctx, r) => ctx.store.get(r.vendorId)?.name || r.vendor;

function milkDay(ctx, day) {
  const list = ctx.store.all('milk').filter((r) => r.date === day);
  const vendors = vendorsOf(ctx);
  const from = (vendor) => list.filter((r) => (r.vendorId || '') === (vendor?.id || ''));
  const fresh = (vendor) => {
    const usual = usualMilk(ctx, vendor);
    if (from(vendor).some((r) => r.slot === usual.slot)) usual.slot = usual.slot === 'Morning' ? 'Evening' : 'Morning';
    milkForm(ctx, { date: day, ...usual });
  };
  const sources = vendors.length ? vendors : [undefined];
  if (!list.length && sources.length === 1) return fresh(sources[0]);
  const dialog = openDialog(longDay(day), h('div', {},
    list.map((r) => h('button', { type: 'button', class: 'row', onclick: () => { dialog.close(); milkForm(ctx, r, r); } },
      h('div', {}, h('strong', {}, `${vendorName(ctx, r) || r.slot || 'Milk'}: ${milkText(r)}`), h('small', {}, [vendorName(ctx, r) && r.slot, r.note, r.by && `added by ${r.by}`].filter(Boolean).join(', '))),
      !r.skipped && h('b', {}, ctx.money(num(r.litres) * num(r.price))))),
    sources.filter((v) => from(v).length < 2).map((v) => button(v ? `Add milk from ${v.name}` : `Add ${from(v)[0]?.slot === 'Morning' ? 'evening' : 'morning'} milk`, () => { dialog.close(); fresh(v); }))));
}

function milkToday(ctx) {
  const day = today();
  const all = ctx.store.all('milk').filter((r) => r.date === day);
  const vendors = vendorsOf(ctx);
  const known = new Set(vendors.map((v) => v.id));
  const others = all.filter((r) => !known.has(r.vendorId));
  const row = (list, name) => h('button', { type: 'button', class: 'row', onclick: () => milkDay(ctx, day) },
    h('div', {}, h('strong', {}, name || list.map((r) => `${r.slot}: ${milkText(r)}`).join(', ')), name && h('small', {}, list.map((r) => `${r.slot}: ${milkText(r)}`).join(', '))), chip('Change'));
  const ask = (vendor) => {
    const usual = usualMilk(ctx, vendor);
    const ready = usual.litres && usual.price;
    const form = () => milkForm(ctx, { date: day, ...usual });
    const quick = (extra) => tryTo(() => ctx.store.save('milk', { date: day, skipped: false, note: '', ...usual, ...extra }), 'Milk saved');
    return h('div', { class: 'btns', role: 'group', 'aria-label': vendor?.name },
      button(ready ? `Got ${usual.litres} L` : 'Add milk', () => (ready ? quick() : form()), 'main'),
      ready && button('Other amount', form),
      button('No milk', () => quick({ skipped: true, litres: 0 })));
  };
  if (!vendors.length) return all.length ? row(all) : ask();
  return [
    vendors.map((v) => {
      const list = all.filter((r) => r.vendorId === v.id);
      return list.length ? row(list, v.name) : h('div', { class: 'item vendor' }, h('strong', {}, v.name), ask(v));
    }),
    others.length > 0 && row(others, others[0].vendor || 'Vendor not set'),
  ].flat().filter(Boolean);
}

export function milk(ctx) {
  const all = ctx.store.all('milk');
  const vendors = vendorsOf(ctx);
  const { month } = ctx.state;
  const bill = milkBill(all, month);
  const mark = (day) => {
    const list = all.filter((r) => r.date === day);
    if (!list.length) return null;
    const got = list.filter((r) => !r.skipped);
    const litres = Math.round(got.reduce((s, r) => s + num(r.litres), 0) * 100) / 100;
    return got.length ? { text: `${litres} L`, label: `${litres} litres`, tone: 'good' } : { text: 'none', label: 'no milk', tone: 'bad' };
  };
  return [
    h('h1', {}, 'Milk'),
    month === monthOf(today()) && milkToday(ctx),
    calendar(month, mark, (day) => milkDay(ctx, day), ctx.setMonth),
    h('div', { class: 'stats' }, stat('Litres', bill.litres), stat('Days', bill.days), stat('No milk', bill.skipped), stat(vendors.length > 1 ? 'Total bill' : 'Bill', ctx.money(bill.amount), true)),
    vendors.length > 0 && section(`Bill for each vendor, ${monthName(month)}`, milkByVendor(all, vendors, month).map((v) => h('div', { class: 'row plain' },
      h('div', {}, h('strong', {}, v.name), h('small', {}, `${v.litres} L over ${v.days} ${v.days === 1 ? 'day' : 'days'}${v.skipped ? `, no milk ${v.skipped}` : ''}`)), h('b', {}, ctx.money(v.amount))))),
    section('Milk vendors',
      vendors.length ? vendors.map((v) => h('div', { class: 'item' },
        h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, 'vendors', v) },
          h('div', {}, h('strong', {}, v.name), h('small', {}, [v.litres && `${v.litres} L`, v.price && `${ctx.money(v.price)} a litre`, v.slot].filter(Boolean).join(', '))), chip('Edit')),
        phoneLinks(v))) : empty('Add your vendors to get a separate bill for each one.'),
      button('Add vendor', () => openRecord(ctx, 'vendors', null, { service: 'Milk' }))),
  ];
}

/* ---------- Clothes ---------- */

const outstanding = (r) => Math.max(0, (num(r.count) || 1) - num(r.returned));

function clothesRow(ctx, r) {
  const left = outstanding(r), late = left && r.dueOn && r.dueOn < today();
  return h('div', { class: 'item' },
    h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, 'laundry', r) },
      h('div', {},
        h('strong', {}, r.items),
        h('small', {}, [r.kind, r.vendor, r.sentOn && `sent ${shortDay(r.sentOn)}`, num(r.cost) && `${ctx.money(r.cost)}${r.paid ? ' paid' : ' to pay'}`].filter(Boolean).join(', '))),
      left ? chip(`${left} of ${num(r.count) || 1} out${r.dueOn ? `, due ${shortDay(r.dueOn)}` : ''}`, late ? 'bad' : '') : chip('All back', 'good')),
    left > 0 && button('All back', () => tryTo(() => ctx.store.save('laundry', { returned: num(r.count) || 1 }, r.id), 'Marked as back')));
}

export function clothes(ctx) {
  const all = ctx.store.all('laundry').sort(byDate('dueOn'));
  const out = all.filter(outstanding);
  const back = all.filter((r) => !outstanding(r)).sort((a, b) => (b.sentOn || '').localeCompare(a.sentOn || ''));
  const owed = all.filter((r) => !r.paid).reduce((s, r) => s + num(r.cost), 0);
  return [
    h('div', { class: 'title' }, h('h1', {}, 'Clothes'), button('Add', () => openRecord(ctx, 'laundry'), 'main')),
    h('div', { class: 'stats' }, stat('Pieces out', out.reduce((s, r) => s + outstanding(r), 0)), stat('To pay', ctx.money(owed), true)),
    owedList(ctx, all, []),
    section('Out now', out.length ? out.map((r) => clothesRow(ctx, r)) : empty('Nothing is out for cleaning or washing.')),
    back.length > 0 && section('Back home', back.slice(0, 50).map((r) => clothesRow(ctx, r))),
  ];
}

/* ---------- House help ---------- */

const STATUS = [['present', 'Present', 'P', 'good'], ['half', 'Half day', '½', 'warn'], ['leave', 'Paid leave', 'L', 'cool'], ['absent', 'Absent', 'A', 'bad']];
const working = (p, day) => (!p.startedOn || p.startedOn <= day) && (!p.leftOn || p.leftOn >= day);

const setAttendance = (ctx, person, date, status) => tryTo(() =>
  ctx.store.save('attendance', { helperId: person.id, helper: person.name, date, status, note: '' }));

function attendanceButtons(ctx, person, date, after) {
  const now = ctx.store.get(naturalId('attendance', { helperId: person.id, date }))?.status;
  return h('div', { class: 'marks', role: 'group', 'aria-label': `${person.name}, ${shortDay(date)}` }, STATUS.map(([value, label, , tone]) =>
    h('button', { type: 'button', 'aria-pressed': String(now === value), class: `mark ${tone}`, onclick: async () => { await setAttendance(ctx, person, date, value); after?.(); } }, label)));
}

function attendanceDay(ctx, person, day) {
  const id = naturalId('attendance', { helperId: person.id, date: day });
  const old = ctx.store.get(id);
  const dialog = openDialog(`${person.name}, ${longDay(day)}`, h('div', {},
    attendanceButtons(ctx, person, day, () => dialog.close()),
    old && h('p', { class: 'by' }, `Marked by ${old.by || 'someone'}`),
    old && button('Clear this day', async () => { await tryTo(() => ctx.store.remove(id)); dialog.close(); })));
}

function helpToday(ctx) {
  return ctx.store.all('helpers').filter((p) => working(p, today())).map((p) =>
    h('div', { class: 'item' },
      h('a', { class: 'row', href: `#/help/${p.id}` }, h('div', {}, h('strong', {}, p.name), h('small', {}, p.role)), chip('Details')),
      attendanceButtons(ctx, p, today())));
}

export function help(ctx, id) {
  const { store, money, state } = ctx;
  if (id) return helperPage(ctx, store.get(id));
  const past = store.all('helpers').filter((p) => !working(p, today()));
  const now = helpToday(ctx);
  return [
    h('div', { class: 'title' }, h('h1', {}, 'House help'), button('Add', () => openRecord(ctx, 'helpers'), 'main')),
    section(`Today, ${shortDay(today()) === 'today' ? longDay(today()) : ''}`, now.length ? now : empty('Add your cook, maid, driver or anyone else who works at home.')),
    now.length > 0 && section(`Salary due for ${monthName(state.month)}`, store.all('helpers').filter((p) => working(p, today())).map((p) => {
      const s = salaryFor(p, store.all('attendance'), store.all('payments'), state.month);
      return h('a', { class: 'row', href: `#/help/${p.id}` }, h('strong', {}, p.name), h('b', {}, money(s.due)));
    })),
    past.length > 0 && section('Not working now', past.map((p) => h('a', { class: 'row', href: `#/help/${p.id}` }, h('strong', {}, p.name), h('small', {}, p.role)))),
  ];
}

function helperPage(ctx, p) {
  if (!p) return [h('h1', {}, 'House help'), empty('This person is no longer in the list.'), h('a', { class: 'btn', href: '#/help' }, 'Back to house help')];
  const { store, money, state } = ctx;
  const attendance = store.all('attendance').filter((a) => a.helperId === p.id);
  const payments = store.all('payments').filter((x) => x.helperId === p.id && x.month === state.month).sort(byDate('date'));
  const s = salaryFor(p, attendance, payments, state.month);
  const statusOn = new Map(attendance.map((a) => [a.date, a.status]));
  const mark = (day) => {
    if (!working(p, day)) return { label: 'not working here' };
    const found = STATUS.find(([v]) => v === statusOn.get(day));
    return found && { text: found[2], label: found[1], tone: found[3] };
  };
  const pay = (kind) => openRecord(ctx, 'payments', null, { helperId: p.id, helper: p.name, date: today(), month: state.month, kind, amount: kind === 'Salary' ? Math.max(0, s.due) || '' : '' });
  return [
    h('a', { class: 'back', href: '#/help' }, '‹ House help'),
    h('div', { class: 'title' }, h('div', {}, h('h1', {}, p.name), h('small', {}, [p.role, num(p.salary) && `${money(p.salary)} a month`].filter(Boolean).join(', '))), button('Edit', () => openRecord(ctx, 'helpers', p))),
    phoneLinks(p),
    calendar(state.month, mark, (day) => attendanceDay(ctx, p, day), ctx.setMonth),
    h('p', { class: 'hint' }, 'Tap a day to mark it. Days left blank count as present.'),
    h('div', { class: 'stats' }, stat('Absent', s.absent), stat('Half days', s.half), stat('Paid leave', s.leave), stat('Earned', money(s.earned)), stat('Paid so far', money(s.paid)),
      stat(s.due < 0 ? 'Paid extra' : 'Due', money(Math.abs(s.due)), true)),
    h('div', { class: 'btns' }, button('Pay salary', () => pay('Salary'), 'main'), button('Give advance', () => pay('Advance'))),
    payments.length > 0 && section('Paid for this month', payments.map((x) => h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, 'payments', x) },
      h('div', {}, h('strong', {}, x.kind), h('small', {}, [shortDay(x.date), x.note].filter(Boolean).join(', '))), h('b', {}, money(x.amount))))),
  ];
}

/* ---------- WhatsApp ---------- */

// Each choice is { label, detail, phone, text }. WhatsApp opens with the message ready; nothing is sent until you press Send there.
function sendDialog(title, preview, choices) {
  const dialog = openDialog(title, h('div', {},
    h('p', { class: 'message' }, preview),
    choices.map((c) => h('a', { class: 'row', href: waLink(c.phone, c.text), target: '_blank', rel: 'noopener', onclick: () => setTimeout(() => dialog.close(), 100) },
      h('div', {}, h('strong', {}, c.label), c.detail && h('small', {}, c.detail)), icon('chat')))));
}
const sendButton = (onclick, label = 'Send on WhatsApp') => h('button', { type: 'button', class: 'btn', 'aria-label': label, onclick }, icon('chat'), 'Send on WhatsApp');

function sendMenu(ctx, day) {
  const planned = plannedMeals(ctx, day);
  const text = menuText(longDay(day), planned);
  const cooks = new Set(planned.map((m) => sameName(m.cook)));
  const first = (p) => (cooks.has(sameName(p.name)) ? 0 : /cook/i.test(p.role) ? 1 : 2);
  const people = ctx.store.all('helpers').filter((p) => working(p, today()) && waNumber(p.phone)).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name));
  sendDialog('Send menu', text, [...people.map((p) => ({ label: p.name, detail: p.role, phone: p.phone, text })), { label: 'Someone else', detail: 'Choose in WhatsApp', text }]);
}

function sendGroceries(ctx, items) {
  const count = (n) => `${n} ${n === 1 ? 'item' : 'items'}`;
  const shops = ctx.store.all('vendors').filter((v) => v.service === 'Groceries' && waNumber(v.phone)).sort((a, b) => a.name.localeCompare(b.name))
    .map((v) => ({ v, list: itemsFor(items, v.name) })).filter(({ list }) => list.length);
  sendDialog('Send grocery list', groceryText(items), [
    ...shops.map(({ v, list }) => ({ label: v.name, detail: list.length < items.length ? `${count(list.length)}, leaving out other shops' items` : count(list.length), phone: v.phone, text: groceryText(list) })),
    { label: 'Someone else', detail: `${count(items.length)}, choose in WhatsApp`, text: groceryText(items) },
  ]);
}

/* ---------- Lists ---------- */

function quickAdd(label, inputs, onadd) {
  const form = h('form', { class: 'quick', onsubmit: async (e) => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(form)].map(([k, x]) => [k, String(x).trim()]));
    if (!v[inputs[0].name]) return;
    if (await tryTo(() => onadd(v))) document.querySelector(`#main [name="${inputs[0].name}"]`)?.focus();
  } }, inputs.map((i) => h('input', { type: 'text', autocomplete: 'off', ...i })), h('button', { class: 'btn main' }, label));
  return form;
}

function tickRow(ctx, type, r, title, sub, tone) {
  return h('div', { class: r.done ? 'tickrow done' : 'tickrow' },
    h('label', {}, h('input', { type: 'checkbox', checked: r.done, 'aria-label': `${title} done`, onchange: (e) => tryTo(() => ctx.store.save(type, { done: e.target.checked }, r.id)) })),
    h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, type, r) }, h('strong', {}, title), sub && chip(sub, tone)));
}
const todoRow = (ctx, r) => tickRow(ctx, 'todos', r, r.task, [r.assignee, r.dueOn && shortDay(r.dueOn)].filter(Boolean).join(', '), !r.done && r.dueOn && r.dueOn < today() ? 'bad' : '');

async function clearDone(ctx, type) {
  const done = ctx.store.all(type).filter((r) => r.done);
  if (confirm(`Remove ${done.length} ticked for everyone?`)) await tryTo(async () => { for (const r of done) await ctx.store.remove(r.id); }, 'Removed');
}

export function lists(ctx) {
  const oldest = (a, b) => a.done - b.done || a.updatedAt - b.updatedAt;
  const groceries = ctx.store.all('groceries').sort(oldest);
  const todos = ctx.store.all('todos').sort((a, b) => a.done - b.done || byDate('dueOn')(a, b));
  return [
    h('h1', {}, 'Lists'),
    section('Groceries',
      quickAdd('Add', [{ name: 'item', placeholder: 'Item', 'aria-label': 'Grocery item', enterkeyhint: 'done' }, { name: 'qty', placeholder: 'How much', 'aria-label': 'Quantity', class: 'small' }],
        (v) => ctx.store.save('groceries', { ...v, done: false })),
      groceries.length ? groceries.map((r) => tickRow(ctx, 'groceries', r, r.item, [r.qty, r.vendor].filter(Boolean).join(', '))) : empty('Nothing to buy.'),
      h('div', { class: 'btns' }, groceries.some((r) => !r.done) && sendButton(() => sendGroceries(ctx, groceries.filter((r) => !r.done))),
        groceries.some((r) => r.done) && button('Remove ticked', () => clearDone(ctx, 'groceries')))),
    section('To-do',
      quickAdd('Add', [{ name: 'task', placeholder: 'What needs doing', 'aria-label': 'Task' }, { name: 'assignee', placeholder: 'Who', 'aria-label': 'Who will do it', class: 'small' }],
        (v) => ctx.store.save('todos', { ...v, dueOn: '', note: '', done: false })),
      todos.length ? todos.map((r) => todoRow(ctx, r)) : empty('Nothing to do.'),
      todos.some((r) => r.done) && button('Remove ticked', () => clearDone(ctx, 'todos'))),
  ];
}

/* ---------- Meals ---------- */

const MEALS = ['Breakfast', 'Lunch', 'Dinner'];

function mealForm(ctx, day, slot) {
  const { store } = ctx;
  const id = naturalId('meals', { date: day, slot });
  const old = store.get(id);
  const seen = (field) => [...new Set(store.all('meals').map((m) => m[field]).filter(Boolean))].sort();
  openForm(`${slot}, ${longDay(day)}`, [
    { name: 'dish', label: 'What to make', type: 'text', required: true, suggest: seen('dish') },
    { name: 'cook', label: 'Who will cook', type: 'text', suggest: [...new Set([...store.all('helpers').map((p) => p.name), ...seen('cook')])] },
    { name: 'note', label: 'Note', type: 'text' },
    { name: 'buy', label: 'Add to groceries', type: 'text', hint: 'Separate items with commas: paneer, cream' },
  ], old || {}, {
    by: old?.by,
    onsave: ({ buy, ...v }) => tryTo(async () => {
      await store.save('meals', { ...v, date: day, slot });
      const listed = new Set(store.all('groceries').filter((g) => !g.done).map((g) => sameName(g.item)));
      for (const item of buy.split(',').map((x) => x.trim()).filter(Boolean)) {
        if (listed.has(sameName(item))) continue;
        listed.add(sameName(item));
        await store.save('groceries', { item, qty: '', vendor: '', done: false });
      }
    }, buy ? 'Saved, and groceries updated' : 'Saved'),
    ondelete: old && (() => tryTo(() => store.remove(id), 'Deleted')),
  });
}

const plannedMeals = (ctx, day) => MEALS.map((slot) => ctx.store.get(naturalId('meals', { date: day, slot }))).filter(Boolean);
const menuButton = (ctx, day) => plannedMeals(ctx, day).length > 0 && sendButton(() => sendMenu(ctx, day), `Send ${longDay(day)} menu on WhatsApp`);

const mealRows = (ctx, day) => MEALS.map((slot) => {
  const m = ctx.store.get(naturalId('meals', { date: day, slot }));
  return h('button', { type: 'button', class: 'row meal', onclick: () => mealForm(ctx, day, slot) },
    h('div', {}, h('small', {}, slot), m ? h('strong', {}, m.dish) : h('span', { class: 'empty' }, 'Not decided'), m && (m.cook || m.note) && h('small', {}, [m.cook, m.note].filter(Boolean).join(', '))),
    chip(m ? 'Change' : 'Add'));
});

export function meals(ctx) {
  const start = addDays(today(), ctx.state.week * 7);
  const move = (n) => ctx.setState({ week: ctx.state.week + n });
  return [
    h('a', { class: 'back', href: '#/' }, '‹ Home'),
    h('h1', {}, 'Meals'),
    h('div', { class: 'btns' }, button('Earlier week', () => move(-1)), ctx.state.week !== 0 && button('This week', () => ctx.setState({ week: 0 })), button('Next week', () => move(1))),
    Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((day) => section(day === today() ? `Today, ${longDay(day)}` : longDay(day), h('div', { class: 'item' }, mealRows(ctx, day)), menuButton(ctx, day))),
  ];
}

/* ---------- Home ---------- */

export function home(ctx) {
  const { store, money } = ctx;
  const now = today(), soon = addDays(now, 7);
  const dueClothes = store.all('laundry').filter((r) => outstanding(r) && r.dueOn && r.dueOn <= addDays(now, 1)).sort(byDate('dueOn'));
  const todos = store.all('todos').filter((r) => !r.done).sort(byDate('dueOn'));
  const bills = store.all('bills').filter((b) => !b.paid && b.dueOn && b.dueOn <= soon).sort(byDate('dueOn'));
  const upkeep = store.all('appliances').flatMap((a) => {
    const service = nextService(a);
    return [
      service && service <= soon && { a, text: `Service due ${shortDay(service)}`, tone: service < now ? 'bad' : 'warn' },
      a.warrantyUntil && a.warrantyUntil >= now && a.warrantyUntil <= addDays(now, 30) && { a, text: `Warranty ends ${shortDay(a.warrantyUntil)}`, tone: 'warn' },
    ].filter(Boolean);
  });
  const toBuy = store.all('groceries').filter((r) => !r.done).length;
  const people = helpToday(ctx);
  return [
    h('div', { class: 'leaf' }, h('b', {}, Number(now.slice(8))), h('div', {}, h('h1', {}, longDay(now).split(',')[0].split(' ')[0]), h('span', {}, monthName(monthOf(now))))),
    section('Milk today', milkToday(ctx)),
    section('Meals today', h('div', { class: 'item' }, mealRows(ctx, now)), h('div', { class: 'btns' }, h('a', { class: 'btn', href: '#/meals' }, 'Plan the week'), menuButton(ctx, now))),
    section('House help today', people.length ? people : h('a', { class: 'row', href: '#/help' }, h('span', {}, 'Add the people who work at home'), chip('Add'))),
    dueClothes.length > 0 && section('Clothes due back', dueClothes.map((r) => clothesRow(ctx, r))),
    bills.length > 0 && section('Bills due', bills.map((b) => h('div', { class: 'item' },
      h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, 'bills', b) }, h('div', {}, h('strong', {}, b.name), h('small', {}, `Due ${shortDay(b.dueOn)}`)), h('b', { class: b.dueOn < now ? 'late' : '' }, money(b.amount))),
      button('Mark paid', () => payBill(ctx, b))))),
    upkeep.length > 0 && section('Appliances', upkeep.map(({ a, text, tone }) => h('button', { type: 'button', class: 'row', onclick: () => openRecord(ctx, 'appliances', a) }, h('strong', {}, a.name), chip(text, tone)))),
    section('To-do', todos.length ? todos.slice(0, 5).map((r) => todoRow(ctx, r)) : empty('Nothing to do.'),
      todos.length > 5 && h('a', { class: 'btn', href: '#/lists' }, `See all ${todos.length}`)),
    toBuy > 0 && h('a', { class: 'row', href: '#/lists' }, h('strong', {}, 'Groceries'), chip(`${toBuy} to buy`)),
    section('More records', h('div', { class: 'tiles' },
      ['vendors', 'contacts', 'bills', 'deliveries', 'appliances', 'expenses'].map((k) => h('a', { href: `#/${k}` }, KINDS[k].title)),
      h('a', { href: '#/summary' }, 'Monthly summary'), h('a', { href: '#/settings' }, 'Settings and family'))),
  ];
}
