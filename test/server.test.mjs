import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from '../tools/fake-google.mjs';
import { describeSchema, SCHEMA, SCHEMA_VERSION, TABS } from '../public/js/schema.js';

const code = 'test-family-code';
const rec = (over = {}) => ({ id: 'c1', type: 'contacts', by: 'Asha', updatedAt: 1000, deleted: false, name: 'Ravi', trade: 'Electrician', phone: '+919800000001', note: '', ...over });
const send = (g, changes = [], since = 0) => g.post({ code, since, changes, schema: describeSchema() });

test('every list has its own tab name', () => {
  assert.deepEqual(Object.keys(TABS).sort(), Object.keys(SCHEMA).sort());
  assert.equal(new Set(Object.values(TABS)).size, Object.keys(TABS).length);
});

test('the first phone makes every tab', () => {
  const g = fakeGoogle();
  send(g);
  for (const tab of Object.values(TABS)) assert.ok(g.book.getSheetByName(tab), tab);
});

const future = () => {
  const s = structuredClone(describeSchema());
  s.version++;
  s.types.birthdays = { tab: 'Birthdays', fields: { who: 'text', on: 'date' } };
  s.types.contacts.fields.email = 'text';
  return s;
};

test('a new feature needs no script change: new list, new column, old rows safe', () => {
  const g = fakeGoogle(), schema = future();
  send(g, [rec()]);
  const r = g.post({ code, since: 0, needs: schema.version, schema, changes: [
    { id: 'b1', type: 'birthdays', by: 'A', updatedAt: 5, who: 'Dadi', on: '1950-03-04' }, rec({ id: 'c2', email: 'r@example.com' })] });
  assert.equal(r.schema, schema.version);
  const all = g.post({ code, since: 0, changes: [] }).records;
  assert.equal(all.find((x) => x.id === 'b1').on, '1950-03-04');
  assert.equal(all.find((x) => x.id === 'c2').email, 'r@example.com');
  assert.equal(all.find((x) => x.id === 'c1').phone, '+919800000001');
});

test('a phone with an older app neither undoes the new lists nor blanks new columns', () => {
  const g = fakeGoogle(), schema = future();
  g.post({ code, since: 0, schema, changes: [rec({ email: 'r@example.com' })] });
  const r = send(g, [rec({ updatedAt: 2000, name: 'New name' })]);
  assert.equal(r.schema, schema.version);
  assert.deepEqual([r.records[0].name, r.records[0].email], ['New name', 'r@example.com']);
});

test('nothing is saved while the script lacks what the phone relies on', () => {
  const g = fakeGoogle();
  assert.equal(g.post({ code, since: 0, changes: [rec()] }).error, 'schema');
  send(g);
  assert.equal(g.post({ code, since: 0, needs: SCHEMA_VERSION + 1, changes: [rec()] }).error, 'schema');
  assert.equal(send(g).records.length, 0);
});

test('a bad description is refused and changes nothing', () => {
  const bad = [
    (s) => { s.types.sneaky = { tab: 'Milk', fields: { a: 'text' } }; }, (s) => { s.types.x = { tab: "a'!b", fields: {} }; },
    (s) => { s.types.milk.fields.rev = 'num'; }, (s) => { s.types.milk.fields.a = 'formula'; }, (s) => { s.types['no good'] = { tab: 'X', fields: {} }; },
  ];
  for (const spoil of bad) {
    const g = fakeGoogle(); send(g);
    const schema = future(); spoil(schema);
    assert.equal(g.post({ code, since: 0, schema, changes: [] }).ok, false);
    assert.equal(send(g).schema, SCHEMA_VERSION);
  }
});

test('a Sheet made by the first version of the script keeps its rows and gains the new columns', () => {
  const g = fakeGoogle(), sheet = g.book.insertSheet('Milk');
  const head = ['date', 'slot', 'litres', 'price', 'skipped', 'note', 'by', 'deleted', 'id', 'updatedAt', 'rev'];
  sheet.cells = [head, ['2026-12-31', 'Morning', 1.5, 55, '', '', 'A', '', 'milk-2026-12-31-Morning', 1000, 1]];
  g.props.set('rev', 1); g.props.set('rev_milk', 1);
  const day = { type: 'milk', by: 'A', date: '2026-12-31', slot: 'Morning', litres: 1, price: 60, vendorId: 'v1', vendor: 'Ramesh' };
  send(g, [{ ...day, id: 'milk-2026-12-31-Morning-v1', updatedAt: 2000 }], 1);
  assert.deepEqual(send(g).records.map((r) => [r.litres, r.price, r.vendor]), [[1.5, 55, ''], [1, 60, 'Ramesh']]);
});

test('a wrong, missing or not-yet-made code is refused', () => {
  assert.equal(fakeGoogle().post({ code: 'nope', since: 0, changes: [] }).error, 'code');
  assert.equal(fakeGoogle().post({ since: 0 }).error, 'code');
  assert.equal(fakeGoogle({ code: '' }).post({ code: '', since: 0 }).error, 'code');
  assert.equal(fakeGoogle().post('not json').ok, false);
});

test('a record survives the trip through the Sheet exactly', () => {
  const g = fakeGoogle();
  const tricky = [
    rec({ id: 'a', phone: '+919800000001' }), rec({ id: 'b', phone: '09800000001' }),
    rec({ id: 'c', note: '=1+1' }), rec({ id: 'd', note: '2026-12-01' }), rec({ id: 'e', note: 'दूध ₹60' }),
  ];
  assert.equal(send(g, tricky).acks.length, 5);
  const back = send(g).records;
  assert.deepEqual(back.map((r) => [r.id, r.phone, r.note]), tricky.map((r) => [r.id, r.phone, r.note]));
  assert.equal(back[0].updatedAt, 1000);
  assert.equal(back[0].deleted, false);
});

test('numbers, dates and ticks keep their kind', () => {
  const g = fakeGoogle();
  send(g, [{ id: 'milk-2026-12-01-Morning', type: 'milk', by: 'A', updatedAt: 5, date: '2026-12-01', slot: 'Morning', litres: 1.5, price: 60, skipped: false }]);
  const [r] = send(g).records;
  assert.deepEqual([r.date, r.litres, r.price, r.skipped], ['2026-12-01', 1.5, 60, false]);
});

test('only what changed since the last visit comes back', () => {
  const g = fakeGoogle();
  const first = send(g, [rec()]);
  assert.equal(send(g, [], first.rev).records.length, 0);
  const second = send(g, [rec({ id: 'c2' })], first.rev);
  assert.deepEqual(second.records.map((r) => r.id), ['c2']);
});

test('the latest edit wins, and the losing phone is told', () => {
  const g = fakeGoogle();
  const { rev } = send(g, [rec({ updatedAt: 2000, name: 'New' })]);
  const r = send(g, [rec({ updatedAt: 1000, name: 'Old' })], rev);
  assert.equal(r.records[0].name, 'New');
  assert.deepEqual(r.acks, [{ id: 'c1', updatedAt: 1000 }]);
  assert.equal(send(g, [rec({ updatedAt: 3000, name: 'Newest' })], rev).records[0].name, 'Newest');
});

test('sending the same change twice adds nothing', () => {
  const g = fakeGoogle();
  const a = send(g, [rec()]);
  assert.equal(send(g, [rec()]).rev, a.rev);
  assert.equal(send(g).records.length, 1);
});

test('a phone with a clock far ahead cannot win forever', () => {
  const g = fakeGoogle();
  const ahead = Date.now() + 1e10;
  const r = send(g, [rec({ updatedAt: ahead })]);
  assert.deepEqual(r.acks, [{ id: 'c1', updatedAt: ahead }]);
  assert.ok(r.records[0].updatedAt <= Date.now() + 60000);
});

test('deletes reach the other phones', () => {
  const g = fakeGoogle();
  const { rev } = send(g, [rec()]);
  send(g, [rec({ updatedAt: 2000, deleted: true })]);
  assert.equal(send(g, [], rev).records[0].deleted, true);
});

test('bad records are refused without blocking good ones', () => {
  const g = fakeGoogle();
  const r = send(g, [rec({ type: 'constructor' }), rec({ id: 'bad id!' }), rec({ id: 'ok' }), null]);
  assert.deepEqual(r.acks.map((a) => a.id), ['ok']);
  assert.equal(r.rejected.length, 3);
});

test('the Sheet grows past its starting size, and same-batch repeats keep one row', () => {
  const g = fakeGoogle();
  send(g, Array.from({ length: 60 }, (_, i) => rec({ id: `n${i}` })));
  assert.equal(send(g).records.length, 60);
  send(g, [rec({ id: 'n1', updatedAt: 2000 }), rec({ id: 'n1', updatedAt: 3000, name: 'Last' })]);
  const all = send(g).records;
  assert.equal(all.length, 60);
  assert.equal(all.find((r) => r.id === 'n1').name, 'Last');
});

test('hand edits in the Sheet are picked up, including new rows', () => {
  const g = fakeGoogle();
  const { rev } = send(g, [rec()]);
  const sheet = g.book.getSheetByName('Contacts');
  const cols = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const col = cols.indexOf('name') + 1;
  sheet.getRange(2, col).setValues([['Ravi Kumar']]);
  sheet.getRange(3, col).setValues([['Plumber Joe']]);
  g.context.onEdit({ range: sheet.getRange(2, col, 2, 1) });
  const back = send(g, [], rev).records;
  assert.deepEqual(back.map((r) => r.name), ['Ravi Kumar', 'Plumber Joe']);
  assert.ok(back[1].id);
  assert.ok(back[0].updatedAt > 1000);
});

test('dates typed by hand are read day first', () => {
  const g = fakeGoogle();
  send(g, [{ id: 'x1', type: 'expenses', by: 'A', updatedAt: 5, date: '2026-12-01', what: 'Soap', amount: 40 }]);
  const sheet = g.book.getSheetByName('Expenses');
  sheet.getRange(2, 1).setValues([['9/12/2026']]);
  assert.equal(send(g).records[0].date, '2026-12-09');
});

test('setting up makes one strong code and keeps it', () => {
  const g = fakeGoogle({ code: '' });
  g.context.setup();
  const made = g.props.get('FAMILY_CODE');
  assert.match(made, /^[a-z0-9]{16}$/);
  g.context.setup();
  assert.equal(g.props.get('FAMILY_CODE'), made);
  assert.ok(g.alerts[0].includes(made));
});

test("a column the family added is never touched", () => {
  const g = fakeGoogle();
  send(g, [rec()]);
  const sheet = g.book.getSheetByName('Contacts');
  const col = sheet.getLastColumn() + 1;
  sheet.cells[0][col - 1] = 'my column';
  sheet.cells[1][col - 1] = 'mine'; (sheet.formats[1] ??= [])[col - 1] = 'my format';
  send(g, [rec({ updatedAt: 2000, name: 'New' })]);
  assert.equal(sheet.cells[1][col - 1], 'mine');
  assert.equal(sheet.formats[1][col - 1], 'my format');
  assert.equal(send(g).records[0].name, 'New');
});
