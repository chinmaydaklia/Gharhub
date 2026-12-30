// The main screens: Home, Milk, Clothes, House help and Lists.
import { addDays, milkBill, monthOf, nextService, num, salaryFor, today } from './calc.js';
import { naturalId } from './schema.js';
import { button, calendar, chip, empty, h, icon, longDay, monthName, openDialog, openForm, section, shortDay, toast, tryTo } from './ui.js';
import { KINDS, openRecord, payBill, phoneLinks } from './records.js';

const byDate = (field) => (a, b) => (a[field] || '9999').localeCompare(b[field] || '9999');
export const stat = (label, value, strong) => h('div', { class: strong ? 'stat strong' : 'stat' }, h('span', {}, label), h('b', {}, value));

/* ---------- Milk ---------- */

function usualMilk({ store }) {
  const s = store.get('settings-family') || {};
  const last = store.all('milk').filter((r) => !r.skipped).sort(byDate('date')).at(-1) || {};
  return { litres: s.milkLitres || last.litres || '', price: s.milkPrice || last.price || '' };
}

// Saving under a different day or time moves the record instead of copying it.
async function saveMilk(store, values, old) {
  const id = naturalId('milk', values);
  const there = store.get(id);
  if (there && there.id !== old?.id && !confirm(`${values.slot} milk is already written down for ${shortDay(values.date)}, by ${there.by || 'someone'}. Replace it?`)) return false;
  if (!await tryTo(() => store.save('milk', values), 'Milk saved')) return false;
  if (old && old.id !== id) await tryTo(() => store.remove(old.id));
}

function milkForm(ctx, values, old) {
  openForm(old ? 'Change milk entry' : 'Add milk', [
    { name: 'date', label: 'Date', type: 'date', required: true },
    { name: 'slot', label: 'When', type: 'choice', options: ['Morning', 'Evening'] },
    { name: 'litres', label: 'Litres', type: 'num' },
    { name: 'price', label: 'Price per litre', type: 'num' },
    { name: 'skipped', label: 'No milk came', type: 'bool' },
    { name: 'note', label: 'Note', type: 'text' },
  ], values, {
    by: old?.by,
    onsave: (v) => {
      if (!v.skipped && !(v.litres > 0 && v.price !== '')) { toast('Fill in litres and price, or tick "No milk came".'); return false; }
      if (v.skipped) v.litres = 0;
      return saveMilk(ctx.store, v, old);
    },
    ondelete: old && (() => tryTo(() => ctx.store.remove(old.id), 'Deleted')),
  });
}

const milkText = (r) => (r.skipped ? 'No milk' : `${r.litres} L`);

function milkDay(ctx, day) {
  const list = ctx.store.all('milk').filter((r) => r.date === day);
  const fresh = (slot) => milkForm(ctx, { date: day, slot, ...usualMilk(ctx) });
  if (!list.length) return fresh('Morning');
  const dialog = openDialog(longDay(day), h('div', {},
    list.map((r) => h('button', { type: 'button', class: 'row', onclick: () => { dialog.close(); milkForm(ctx, r, r); } },
      h('div', {}, h('strong', {}, `${r.slot || 'Milk'}: ${milkText(r)}`), h('small', {}, [r.note, r.by && `added by ${r.by}`].filter(Boolean).join(', '))),
      !r.skipped && h('b', {}, ctx.money(num(r.litres) * num(r.price))))),
    ['Morning', 'Evening'].filter((s) => !list.some((r) => r.slot === s)).map((s) => button(`Add ${s.toLowerCase()} milk`, () => { dialog.close(); fresh(s); }))));
}

function milkToday(ctx) {
  const day = today();
  const list = ctx.store.all('milk').filter((r) => r.date === day);
  if (list.length) {
    return h('button', { type: 'button', class: 'row', onclick: () => milkDay(ctx, day) },
      h('div', {}, h('strong', {}, list.map((r) => `${r.slot}: ${milkText(r)}`).join(', '))), chip('Change'));
  }
  const usual = usualMilk(ctx);
  const known = usual.litres && usual.price;
  const quick = (extra) => tryTo(() => ctx.store.save('milk', { date: day, slot: 'Morning', skipped: false, note: '', ...usual, ...extra }), 'Milk saved');
  return h('div', { class: 'btns' },
    button(known ? `Got ${usual.litres} L` : 'Add milk', () => (known ? quick() : milkDay(ctx, day)), 'main'),
    known && button('Other amount', () => milkDay(ctx, day)),
    button('No milk', () => quick({ skipped: true, litres: 0 })));
}

export function milk(ctx) {
  const all = ctx.store.all('milk');
  const bill = milkBill(all, ctx.state.month);
  const mark = (day) => {
    const list = all.filter((r) => r.date === day);
    if (!list.length) return null;
    const got = list.filter((r) => !r.skipped);
    const litres = Math.round(got.reduce((s, r) => s + num(r.litres), 0) * 100) / 100;
    return got.length ? { text: `${litres} L`, label: `${litres} litres`, tone: 'good' } : { text: 'none', label: 'no milk', tone: 'bad' };
  };
  return [
    h('h1', {}, 'Milk'),
    ctx.state.month === monthOf(today()) && milkToday(ctx),
    calendar(ctx.state.month, mark, (day) => milkDay(ctx, day), ctx.setMonth),
    h('div', { class: 'stats' }, stat('Litres', bill.litres), stat('Days', bill.days), stat('No milk', bill.skipped), stat('Bill', ctx.money(bill.amount), true)),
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
      groceries.length ? groceries.map((r) => tickRow(ctx, 'groceries', r, r.item, r.qty)) : empty('Nothing to buy.'),
      groceries.some((r) => r.done) && button('Remove ticked', () => clearDone(ctx, 'groceries'))),
    section('To-do',
      quickAdd('Add', [{ name: 'task', placeholder: 'What needs doing', 'aria-label': 'Task' }, { name: 'assignee', placeholder: 'Who', 'aria-label': 'Who will do it', class: 'small' }],
        (v) => ctx.store.save('todos', { ...v, dueOn: '', note: '', done: false })),
      todos.length ? todos.map((r) => todoRow(ctx, r)) : empty('Nothing to do.'),
      todos.some((r) => r.done) && button('Remove ticked', () => clearDone(ctx, 'todos'))),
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
      ['contacts', 'bills', 'deliveries', 'appliances', 'expenses'].map((k) => h('a', { href: `#/${k}` }, KINDS[k].title)),
      h('a', { href: '#/summary' }, 'Monthly summary'), h('a', { href: '#/settings' }, 'Settings and family'))),
  ];
}
