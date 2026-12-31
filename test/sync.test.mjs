import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from '../tools/fake-google.mjs';
import { Store, memoryDb } from '../public/js/store.js';
import { syncOnce, parseInvite, makeInvite } from '../public/js/sync.js';

const code = 'test-family-code';
async function phone(name, g, db = memoryDb()) {
  const store = new Store(db);
  await store.load();
  await store.setMeta({ me: name });
  return { store, db, sync: (send = (b) => g.post({ ...b, code })) => syncOnce(store, async (b) => send(structuredClone(b))) };
}
const names = (p) => p.store.all('contacts').map((r) => r.name).sort();

test('an entry on one phone shows up on the other, with who added it', async () => {
  const g = fakeGoogle(), a = await phone('Asha', g), b = await phone('Vikram', g);
  await a.store.save('contacts', { name: 'Ravi' });
  await a.sync(); await b.sync();
  assert.deepEqual(names(b), ['Ravi']);
  assert.equal(b.store.all('contacts')[0].by, 'Asha');
  assert.equal(a.store.unsent().length, 0);
});

test('entries made offline survive closing the app and go out later', async () => {
  const g = fakeGoogle(), db = memoryDb(), a = await phone('Asha', g, db);
  await a.store.save('contacts', { name: 'Offline' });
  await assert.rejects(a.sync(() => { throw new Error('offline'); }));
  const again = await phone('Asha', g, db);
  assert.equal(again.store.unsent().length, 1);
  await again.sync();
  const b = await phone('B', g); await b.sync();
  assert.deepEqual(names(b), ['Offline']);
});

test('an edit made while the sync is in flight is kept and sent next', async () => {
  const g = fakeGoogle(), a = await phone('A', g), b = await phone('B', g);
  const r = await a.store.save('contacts', { name: 'First' });
  let once = true;
  await a.sync(async (body) => {
    const res = g.post({ ...body, code });
    if (once) { once = false; await a.store.save('contacts', { name: 'Second' }, r.id); }
    return res;
  });
  await a.sync(); await b.sync();
  assert.deepEqual([names(a), names(b)], [['Second'], ['Second']]);
});

test('two people logging the same delivery make one record', async () => {
  const g = fakeGoogle(), a = await phone('A', g), b = await phone('B', g);
  const milk = { date: '2026-12-01', slot: 'Morning', litres: 1, price: 60 };
  await a.store.save('milk', milk); await b.store.save('milk', milk);
  await a.sync(); await b.sync(); await a.sync();
  assert.equal(a.store.all('milk').length, 1);
  assert.equal(b.store.all('milk').length, 1);
});

test('deletes travel, and a deleted record can be made again', async () => {
  const g = fakeGoogle(), a = await phone('A', g), b = await phone('B', g);
  const milk = { date: '2026-12-01', slot: 'Morning', litres: 1, price: 60 };
  const r = await a.store.save('milk', milk);
  await a.sync(); await b.sync();
  await b.store.remove(r.id); await b.sync(); await a.sync();
  assert.equal(a.store.all('milk').length, 0);
  await a.store.save('milk', milk); await a.sync(); await b.sync();
  assert.equal(b.store.all('milk').length, 1);
});

test('a phone whose clock is far ahead settles instead of resending forever', async () => {
  const g = fakeGoogle(), a = await phone('A', g);
  a.store.now = () => Date.now() + 1e10;
  await a.store.save('contacts', { name: 'Future' });
  await a.sync();
  assert.equal(a.store.unsent().length, 0);
  assert.ok(a.store.all('contacts')[0].updatedAt <= Date.now() + 60000);
});

test('a slow clock still lets you change what you can see', async () => {
  const g = fakeGoogle(), a = await phone('A', g), b = await phone('B', g);
  const r = await a.store.save('contacts', { name: 'One' });
  await a.sync(); await b.sync();
  b.store.now = () => 1000;
  await b.store.save('contacts', { name: 'Two' }, r.id);
  await b.sync(); await a.sync();
  assert.deepEqual(names(a), ['Two']);
});

test('large backlogs go in several trips', async () => {
  const g = fakeGoogle(), a = await phone('A', g), b = await phone('B', g);
  for (let i = 0; i < 450; i++) await a.store.save('contacts', { name: `n${i}` });
  await a.sync(); await b.sync();
  assert.equal(b.store.all('contacts').length, 450);
});

test('if the Sheet is replaced by an empty one, phones refill it', async () => {
  const g = fakeGoogle(), a = await phone('A', g);
  await a.store.save('contacts', { name: 'Kept' }); await a.sync();
  await a.store.save('contacts', { name: 'Kept too' }); await a.sync();
  const fresh = fakeGoogle();
  await a.sync((b) => fresh.post({ ...b, code }));
  const b = await phone('B', fresh); await b.sync();
  assert.deepEqual(names(b), ['Kept', 'Kept too']);
});

test('errors from the script are reported by name', async () => {
  const g = fakeGoogle(), a = await phone('A', g);
  await a.store.save('contacts', { name: 'X' });
  await assert.rejects(a.sync((b) => g.post({ ...b, code: 'wrong' })), { message: 'code' });
  assert.equal(a.store.unsent().length, 1);
});

test('invite links carry the address and code, and refuse other sites', () => {
  const url = 'https://script.google.com/macros/s/abc/exec';
  const link = makeInvite('https://x.github.io/home/', { url, code: 'k1' });
  assert.deepEqual(parseInvite(`Join us: ${link} `, 'https://x.github.io'), { url, code: 'k1' });
  assert.equal(parseInvite(makeInvite('https://x.github.io/', { url: 'https://evil.example/exec', code: 'k' }), 'https://x.github.io'), null);
  assert.equal(parseInvite('hello', 'https://x.github.io'), null);
});

test('nothing is sent to an out-of-date script, and it all goes once updated', async () => {
  const g = fakeGoogle(), a = await phone('A', g), sent = [];
  await a.store.save('milk', { date: '2026-12-01', slot: 'Morning', litres: 1, price: 60, vendorId: 'v1', vendor: 'Ramesh' });
  await assert.rejects(a.sync((b) => { sent.push(...b.changes); const { schema, ...old } = g.post({ ...b, code }); return old; }), { message: 'oldscript' });
  assert.deepEqual([sent.length, a.store.unsent().length], [0, 1]);
  await a.sync();
  const b = await phone('B', g); await b.sync();
  assert.equal(b.store.all('milk')[0].vendor, 'Ramesh');
});

test('if the script forgets the lists, the phone tells it again and nothing is lost', async () => {
  const g = fakeGoogle(), a = await phone('A', g);
  await a.store.save('contacts', { name: 'One' }); await a.sync();
  g.props.delete('SCHEMA');
  await a.store.save('contacts', { name: 'Two' }); await a.sync();
  const b = await phone('B', g); await b.sync();
  assert.deepEqual(names(b), ['One', 'Two']);
});
