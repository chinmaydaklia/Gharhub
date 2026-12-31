// The record types and their fields. The app sends this to the Google Sheet script,
// which adds any tab or column it does not have yet. Only ever add to these tables:
// renaming or removing something would leave its old records behind.
export const SCHEMA = {
  milk: { date: 'date', slot: 'text', litres: 'num', price: 'num', skipped: 'bool', note: 'text', vendorId: 'text', vendor: 'text' },
  vendors: { name: 'text', service: 'text', phone: 'text', litres: 'num', price: 'num', slot: 'text', note: 'text' },
  meals: { date: 'date', slot: 'text', dish: 'text', cook: 'text', note: 'text' },
  laundry: { kind: 'text', items: 'text', count: 'num', returned: 'num', cost: 'num', sentOn: 'date', dueOn: 'date', vendor: 'text', paid: 'bool', note: 'text' },
  helpers: { name: 'text', role: 'text', phone: 'text', salary: 'num', startedOn: 'date', leftOn: 'date', note: 'text' },
  attendance: { helperId: 'text', helper: 'text', date: 'date', status: 'text', note: 'text' },
  payments: { helperId: 'text', helper: 'text', date: 'date', month: 'text', kind: 'text', amount: 'num', note: 'text' },
  contacts: { name: 'text', trade: 'text', phone: 'text', note: 'text' },
  groceries: { item: 'text', qty: 'text', done: 'bool', vendor: 'text' },
  todos: { task: 'text', assignee: 'text', dueOn: 'date', done: 'bool', note: 'text' },
  bills: { name: 'text', amount: 'num', dueOn: 'date', repeat: 'text', anchorDay: 'num', paid: 'bool', paidOn: 'date', note: 'text' },
  deliveries: { kind: 'text', date: 'date', qty: 'num', price: 'num', paid: 'bool', note: 'text', vendor: 'text' },
  appliances: { name: 'text', brand: 'text', boughtOn: 'date', warrantyUntil: 'date', lastService: 'date', serviceEvery: 'num', phone: 'text', note: 'text', vendor: 'text' },
  expenses: { date: 'date', what: 'text', category: 'text', amount: 'num', paidBy: 'text', note: 'text', vendor: 'text' },
  settings: { household: 'text', currency: 'text', milkPrice: 'num', milkLitres: 'num' },
};

export const TABS = {
  milk: 'Milk', vendors: 'Vendors', meals: 'Meals', laundry: 'Clothes', helpers: 'House help', attendance: 'Attendance',
  payments: 'Salary and advances', contacts: 'Contacts', groceries: 'Groceries', todos: 'To-do', bills: 'Bills',
  deliveries: 'Gas and water', appliances: 'Appliances', expenses: 'Expenses', settings: 'Settings',
};

// Raise this by one whenever SCHEMA or TABS changes, so the script is told.
export const SCHEMA_VERSION = 3;
export const describeSchema = () => ({
  version: SCHEMA_VERSION,
  types: Object.fromEntries(Object.keys(SCHEMA).map((t) => [t, { tab: TABS[t], fields: SCHEMA[t] }])),
});

// Records that describe one real-world event get an id built from that event,
// so two people logging the same delivery end up with one record, not two.
export function naturalId(type, f) {
  if (type === 'milk') return `milk-${f.date}-${f.slot}${f.vendorId ? `-${f.vendorId}` : ''}`;
  if (type === 'attendance') return `att-${f.helperId}-${f.date}`;
  if (type === 'meals') return `meal-${f.date}-${f.slot}`;
  if (type === 'settings') return 'settings-family';
  return null;
}
