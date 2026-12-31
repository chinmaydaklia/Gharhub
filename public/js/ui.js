// Small building blocks for the screens. Text always goes in as text, never as HTML.
import { addDays, daysInMonth, monthOf, shiftMonth, today } from './calc.js';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  milk: 'M9 3h6v3l2 4v11H7V10l2-4zM7 13h10',
  clothes: 'M9 4a3 3 0 0 0 6 0l5 3-2 4-2-1v10H8V10l-2 1-2-4z',
  help: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-7 8-7s8 3 8 7',
  lists: 'M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M4 20l1.5 1.5L8 19M11 6h9M11 13h9M11 20h9',
  phone: 'M6 3h3l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z',
  chat: 'M4 20l1.3-4A8 8 0 1 1 8 18.7z',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}

const asDate = (day) => new Date(`${day}T12:00:00`);
const format = (day, options) => asDate(day).toLocaleDateString('en-IN', options);
export const longDay = (day) => format(day, { weekday: 'long', day: 'numeric', month: 'long' });
export const monthName = (month) => format(`${month}-01`, { month: 'long', year: 'numeric' });
export function shortDay(day) {
  if (!day) return '';
  if (day === today()) return 'today';
  if (day === addDays(today(), 1)) return 'tomorrow';
  if (day === addDays(today(), -1)) return 'yesterday';
  return format(day, day.slice(0, 4) === today().slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
export function money(n, currency = '₹') {
  const v = Number(n) || 0;
  const text = Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '−' : ''}${currency}${text}`;
}

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3500);
}

// Runs a save; if the phone could not store it, says so instead of pretending.
export async function tryTo(work, done) {
  try {
    const result = await work();
    if (done) toast(done);
    return result ?? true;
  } catch (e) {
    console.error(e);
    toast('That did not save. Check that the phone has free space, then try again.');
    return false;
  }
}

export const button = (label, onclick, kind = '') => h('button', { type: 'button', class: `btn ${kind}`, onclick }, label);
export const chip = (label, tone = '') => h('span', { class: `chip ${tone}` }, label);
export const empty = (text) => h('p', { class: 'empty' }, text);
export const section = (title, ...body) => h('section', {}, h('h2', {}, title), ...body);

export function openDialog(title, body, { onclose } = {}) {
  const dialog = h('dialog', { 'aria-label': title },
    h('div', { class: 'dialog-head' }, h('h2', {}, title), h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => dialog.close() }, '×')),
    body);
  dialog.addEventListener('close', () => { dialog.remove(); onclose?.(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

let fieldCount = 0;
function field(spec, value) {
  const id = `f${++fieldCount}`;
  const base = { id, name: spec.name, required: spec.required };
  let input;
  if (spec.type === 'choice') {
    return h('fieldset', { class: 'choice' }, h('legend', {}, spec.label),
      h('div', {}, spec.options.map((o) => {
        const [v, label] = Array.isArray(o) ? o : [o, o];
        return h('label', {}, h('input', { type: 'radio', name: spec.name, value: v, checked: v === (value || (Array.isArray(spec.options[0]) ? spec.options[0][0] : spec.options[0])) }), h('span', {}, label));
      })));
  }
  if (spec.type === 'bool') {
    return h('label', { class: 'tick' }, h('input', { ...base, required: false, type: 'checkbox', checked: !!value }), h('span', {}, spec.label));
  }
  if (spec.type === 'area') input = h('textarea', { ...base, rows: 2, value: value ?? '' });
  else {
    const kind = { num: { type: 'number', inputmode: 'decimal', step: 'any', min: 0 }, date: { type: 'date' }, month: { type: 'month', pattern: '\\d{4}-\\d{2}' }, tel: { type: 'tel', autocomplete: 'off' } }[spec.type] || { type: 'text' };
    const list = spec.suggest?.length ? `${id}-list` : null;
    input = h('input', { ...base, ...kind, list, value: value ?? '', autocomplete: 'off' });
    if (list) input = [input, h('datalist', { id: list }, spec.suggest.map((s) => h('option', { value: s })))];
  }
  return h('div', { class: 'field' }, h('label', { for: id }, spec.label), input, spec.hint && h('small', {}, spec.hint));
}

export function readForm(form, fields) {
  const data = new FormData(form), out = {};
  for (const f of fields) {
    const v = data.get(f.name);
    out[f.name] = f.type === 'bool' ? v != null : f.type === 'num' ? (v === '' || v == null ? '' : Number(v)) : String(v ?? '').trim();
  }
  return out;
}

// onsave and ondelete return false to keep the form open.
export function openForm(title, fields, values, { onsave, ondelete, by, saveLabel = 'Save' }) {
  let busy = false;
  const guard = async (work) => {
    if (busy) return;
    busy = true;
    try { if (await work() !== false) dialog.close(); } finally { busy = false; }
  };
  const parts = fields.map((f) => field(f, values[f.name]));
  const showOnlyWhatApplies = () => {
    const now = readForm(form, fields);
    fields.forEach((f, i) => { if (f.when) parts[i].hidden = !f.when(now); });
  };
  const form = h('form', { onchange: () => showOnlyWhatApplies(), onsubmit: (e) => { e.preventDefault(); guard(() => onsave(readForm(form, fields))); } },
    parts,
    by && h('p', { class: 'by' }, `Added by ${by}`),
    h('div', { class: 'actions' },
      ondelete && button('Delete', () => { if (confirm('Delete this for everyone?')) guard(ondelete); }, 'danger'),
      h('button', { class: 'btn main' }, saveLabel)));
  showOnlyWhatApplies();
  const dialog = openDialog(title, form);
  return dialog;
}

export function monthBar(month, onpick) {
  return h('div', { class: 'monthbar' },
    h('button', { type: 'button', 'aria-label': 'Previous month', onclick: () => onpick(shiftMonth(month, -1)) }, '‹'),
    h('h2', {}, monthName(month)),
    h('button', { type: 'button', 'aria-label': 'Next month', disabled: month >= monthOf(today()), onclick: () => onpick(shiftMonth(month, 1)) }, '›'));
}

// The kitchen-wall calendar: big dates, red Sundays, and what happened written on each day.
export function calendar(month, mark, onpick, onmonth) {
  const offset = asDate(`${month}-01`).getDay();
  const now = today();
  const cells = Array.from({ length: daysInMonth(month) }, (_, i) => {
    const day = `${month}-${String(i + 1).padStart(2, '0')}`;
    const m = mark(day) || {};
    return h('button', {
      type: 'button', disabled: day > now, 'data-day': day, 'aria-label': `${longDay(day)}${m.label ? `, ${m.label}` : ''}`,
      class: ['day', (offset + i) % 7 === 0 && 'sunday', day === now && 'today', m.tone].filter(Boolean).join(' '),
      onclick: () => onpick(day),
    }, h('b', {}, i + 1), h('span', {}, m.text || ''));
  });
  if (offset) cells[0].style.gridColumnStart = offset + 1;
  return h('div', { class: 'calendar' }, monthBar(month, onmonth),
    h('div', { class: 'week', 'aria-hidden': 'true' }, ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => h('i', {}, d))),
    h('div', { class: 'days' }, cells));
}
