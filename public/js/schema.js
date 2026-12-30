// The record types and their fields. server/Code.gs holds the same table;
// test/server.test.mjs fails if the two drift apart.
export const SCHEMA = {
  milk: { date: 'date', slot: 'text', litres: 'num', price: 'num', skipped: 'bool', note: 'text' },
  laundry: { kind: 'text', items: 'text', count: 'num', returned: 'num', cost: 'num', sentOn: 'date', dueOn: 'date', vendor: 'text', paid: 'bool', note: 'text' },
  helpers: { name: 'text', role: 'text', phone: 'text', salary: 'num', startedOn: 'date', leftOn: 'date', note: 'text' },
  attendance: { helperId: 'text', helper: 'text', date: 'date', status: 'text', note: 'text' },
  payments: { helperId: 'text', helper: 'text', date: 'date', month: 'text', kind: 'text', amount: 'num', note: 'text' },
  contacts: { name: 'text', trade: 'text', phone: 'text', note: 'text' },
  groceries: { item: 'text', qty: 'text', done: 'bool' },
  todos: { task: 'text', assignee: 'text', dueOn: 'date', done: 'bool', note: 'text' },
  bills: { name: 'text', amount: 'num', dueOn: 'date', repeat: 'text', anchorDay: 'num', paid: 'bool', paidOn: 'date', note: 'text' },
  deliveries: { kind: 'text', date: 'date', qty: 'num', price: 'num', paid: 'bool', note: 'text' },
  appliances: { name: 'text', brand: 'text', boughtOn: 'date', warrantyUntil: 'date', lastService: 'date', serviceEvery: 'num', phone: 'text', note: 'text' },
  expenses: { date: 'date', what: 'text', category: 'text', amount: 'num', paidBy: 'text', note: 'text' },
  settings: { household: 'text', currency: 'text', milkPrice: 'num', milkLitres: 'num' },
};

// Records that describe one real-world event get an id built from that event,
// so two people logging the same delivery end up with one record, not two.
export function naturalId(type, f) {
  if (type === 'milk') return `milk-${f.date}-${f.slot}`;
  if (type === 'attendance') return `att-${f.helperId}-${f.date}`;
  if (type === 'settings') return 'settings-family';
  return null;
}
