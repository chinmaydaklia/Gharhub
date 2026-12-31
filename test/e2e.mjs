// Two pretend phones, one pretend Google Sheet, and a real browser.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { start } from '../tools/dev-server.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const shots = process.env.SHOTS;
// The browser's own offline switch can let a request slip out around a reload, so
// the server also refuses phone B's (Vikram's) entries while it is meant to be offline.
let cutOff = false;
const { url, server, google } = await start(0, undefined, { refuse: (body) => cutOff && body.includes('Vikram') });
const browser = await chromium.launch();
const errors = [];

async function phone(options = {}) {
  const context = await browser.newContext({ ...devices['Pixel 7'], permissions: ['clipboard-read', 'clipboard-write'], ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|ERR_EMPTY_RESPONSE|ERR_CONNECTION/.test(m.text())) errors.push(m.text()); });
  page.context = () => context;
  return page;
}
const step = async (name, fn) => { await fn(); console.log('ok  ', name); };
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: false });
const btn = (p, name) => p.getByRole('button', { name, exact: true });
const go = (p, name) => p.evaluate((n) => { location.hash = `#/${n}`; }, name);
const synced = async (p) => { await new Promise((r) => setTimeout(r, 150)); await p.getByText('Up to date').first().waitFor(); }; // the pause lets a tap reach storage
const refresh = async (p) => { await go(p, 'settings'); await btn(p, 'Sync now').click(); await p.waitForTimeout(300); await synced(p.locator('#top')); };
const save = (p) => btn(p.locator('dialog'), 'Save').click();

const a = await phone(), b = await phone();
let invite;
try {
  await step('first person connects the Sheet, and a wrong code is refused', async () => {
    await a.goto(url);
    await shot(a, '0-welcome');
    await a.getByLabel('Your name').fill('Asha');
    await btn(a, 'Connect a Google Sheet').click();
    await a.getByLabel('Web app address').fill(`${url}exec`);
    await a.getByLabel('Family code').fill('wrong');
    await btn(a, 'Connect').click();
    await a.getByText('That family code is not right.').waitFor();
    await a.getByLabel('Family code').fill('test-family-code');
    await btn(a, 'Connect').click();
    await synced(a);
  });
  await step('second person joins with the invite', async () => {
    await go(a, 'settings');
    await a.evaluate(() => { navigator.share = undefined; });
    await btn(a, 'Invite family').click();
    await a.getByText('Invite copied').waitFor();
    invite = await a.evaluate(() => navigator.clipboard.readText());
    await b.goto(invite);
    await b.getByLabel('Your name').fill('Vikram');
    await btn(b, 'Join family').click();
    await synced(b);
    assert.ok(!b.url().includes('join='), 'the code must leave the address bar');
  });
  await step('milk: add, change, quick add, and see it on the other phone', async () => {
    await go(a, 'milk');
    await btn(a, 'Add milk').click();
    await a.getByLabel('Litres', { exact: true }).fill('1.5');
    await a.getByLabel('Price per litre').fill('60');
    await save(a);
    await a.locator('.stat.strong', { hasText: '₹90' }).waitFor();
    await synced(a);
    await refresh(b);
    await go(b, 'milk');
    await b.locator('.stat.strong', { hasText: '₹90' }).waitFor();
    await b.locator('.day.today').click();
    await b.getByText('added by Asha').click();
    await b.getByLabel('Litres', { exact: true }).fill('2');
    await save(b);
    await b.locator('.stat.strong', { hasText: '₹120' }).waitFor();
  });
  await step('house help: attendance changes the salary due', async () => {
    await go(a, 'help');
    await btn(a, 'Add').click();
    await a.getByLabel('Name', { exact: true }).fill('Sunita');
    await a.getByLabel('Work', { exact: true }).fill('Cook');
    await a.getByLabel('Phone').fill('9800000001');
    await a.getByLabel('Monthly salary').fill('9000');
    await save(a);
    await a.locator('.mark', { hasText: 'Absent' }).click();
    await a.getByRole('link', { name: 'Sunita Cook Details' }).click();
    await a.locator('.day.today', { hasText: 'A' }).waitFor();
    const days = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    const due = Math.round((9000 - 9000 / days - 500) * 100) / 100;
    await btn(a, 'Give advance').click();
    await a.getByLabel('Amount', { exact: true }).fill('500');
    await save(a);
    await a.locator('.stat.strong', { hasText: due.toLocaleString('en-IN') }).waitFor();
    assert.equal(await a.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'), 'https://wa.me/919800000001');
    await shot(a, '3-help');
  });
  await step('clothes: part back, then all back', async () => {
    await go(a, 'clothes');
    await btn(a, 'Add').click();
    await a.getByLabel('Clothes', { exact: true }).fill('3 shirts, 1 saree');
    await a.getByLabel('Number of pieces').fill('4');
    await a.getByLabel('Pieces back so far').fill('5');
    await a.getByLabel('Cost', { exact: true }).fill('320');
    await save(a);
    await a.getByText('More pieces came back than were sent').waitFor();
    await a.getByLabel('Pieces back so far').fill('1');
    await save(a);
    await a.getByText('3 of 4 out').waitFor();
    await shot(a, '4-clothes');
    await btn(a, 'All back').click();
    await a.locator('.chip.good', { hasText: 'All back' }).waitFor();
  });
  await step('every other kind of record can be added', async () => {
    const day = await a.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    const add = async (screen, fields, see) => {
      await go(a, screen);
      await btn(a, 'Add').click();
      for (const [label, value] of Object.entries(fields)) await a.locator('dialog').getByLabel(label, { exact: true }).fill(value);
      await save(a);
      await a.getByText(see).first().waitFor();
    };
    await add('contacts', { Name: 'Ravi', Work: 'Electrician', Phone: '+91 98000 00002' }, 'Electrician');
    await add('deliveries', { 'Price for each': '900' }, '1 × Gas cylinder');
    await add('appliances', { Appliance: 'AC', 'Last serviced': '2026-01-01', 'Service every (months)': '3' }, 'next service');
    await add('expenses', { 'What for': 'Tap washer', Amount: '40' }, 'Tap washer');
    await go(a, 'bills');
    await btn(a, 'Add').click();
    await a.getByLabel('Bill', { exact: true }).fill('Internet');
    await a.getByLabel('Amount', { exact: true }).fill('799');
    await a.getByLabel('Due on').fill(day);
    await a.getByText('Monthly', { exact: true }).click();
    await save(a);
    await btn(a, 'Mark paid').click();
    await a.getByText('Paid. The next one is due').waitFor();
    assert.equal(await a.locator('.item').count(), 2);
    await go(a, 'summary');
    await a.locator('.row.total').waitFor();
    await shot(a, '6-summary');
  });
  await step('offline: opens, saves, reopens, then catches up', async () => {
    await b.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    await b.reload(); // from here the kept copy is in charge
    cutOff = true;
    await b.context().setOffline(true);
    await b.reload();
    await b.getByText('Offline').first().waitFor();
    await go(b, 'lists');
    for (const [item, qty] of [['Atta', '5 kg'], ['=Tomatoes', '1 kg']]) {
      await b.getByLabel('Grocery item').fill(item);
      await b.getByLabel('Quantity').fill(qty);
      await b.getByLabel('Quantity').press('Enter');
      await b.getByText(item).waitFor();
    }
    await b.getByText('Offline, 2 to send').waitFor();
    await b.reload();
    await b.getByText('Atta').waitFor();
    await refresh(a);
    await go(a, 'lists');
    await a.getByText('Nothing to buy.').waitFor();
    cutOff = false;
    await b.context().setOffline(false);
    await synced(b);
    await refresh(a);
    await go(a, 'lists');
    await a.getByText('=Tomatoes').waitFor();
    await a.getByLabel('Atta done').check();
    await synced(a);
    await refresh(b);
    await go(b, 'lists');
    assert.equal(await b.getByLabel('Atta done').isChecked(), true);
    await shot(b, '5-lists');
  });
  await step("someone else's change does not wipe out what is being typed", async () => {
    await go(a, 'lists');
    await a.getByLabel('Task', { exact: true }).fill('Call the plum');
    await b.getByLabel('Task', { exact: true }).fill('Pay school fees');
    await b.getByLabel('Task', { exact: true }).press('Enter');
    await synced(b);
    await a.evaluate(() => dispatchEvent(new Event('online')));
    await a.waitForTimeout(500);
    assert.equal(await a.getByLabel('Task', { exact: true }).inputValue(), 'Call the plum');
    await a.getByLabel('Task', { exact: true }).fill('');
    await a.getByRole('heading', { name: 'Lists' }).click();
    await a.getByText('Pay school fees').waitFor();
  });
  await step('the Sheet holds readable rows', () => {
    const rows = google.book.getSheetByName('Milk').cells;
    assert.equal(rows.length, 2);
    assert.equal(rows[1][2], 2);
  });
  await step('iPhone: told to add to the Home Screen first; nothing overflows', async () => {
    const i = await phone({ ...devices['iPhone SE'], defaultBrowserType: undefined });
    await i.goto(invite);
    await i.getByText('On iPhone, add it to your Home Screen first').waitFor();
    await shot(i, '7-iphone');
    await i.getByLabel('Your name').fill('Meera');
    await btn(i, 'Join family').click();
    await synced(i);
    for (const s of ['', 'milk', 'clothes', 'help', 'lists', 'meals', 'vendors', 'contacts', 'bills', 'deliveries', 'appliances', 'expenses', 'summary', 'settings']) {
      await go(i, s);
      await i.waitForTimeout(60);
      assert.ok(await i.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${s || 'home'} is too wide`);
    }
  });
  await step('leaving clears the phone', async () => {
    await refresh(b);
    await btn(b, 'Leave family on this phone').click();
    await btn(b, 'Join family').waitFor();
  });
  await step('two milk vendors: quick add for each, and separate bills', async () => {
    await go(a, 'milk');
    for (const [name, litres, price] of [['Ramesh', '1', '60'], ['Suresh', '2', '50']]) {
      await btn(a, 'Add vendor').click();
      await a.getByLabel('Name', { exact: true }).fill(name);
      await a.getByLabel('Usual litres').fill(litres);
      await a.getByLabel('Price per litre').fill(price);
      await save(a);
      await a.getByRole('group', { name }).getByRole('button', { name: `Got ${litres} L` }).waitFor();
    }
    // The entry from before there were vendors can be given to one of them.
    await a.locator('.row', { hasText: 'Vendor not set' }).first().click();
    await a.getByText('added by Asha').click();
    await a.locator('dialog .choice').getByText('Ramesh', { exact: true }).click();
    await save(a);
    await a.locator('.row.plain', { hasText: 'Ramesh' }).getByText('₹120').waitFor();
    await a.getByRole('group', { name: 'Suresh' }).getByRole('button', { name: 'Got 2 L' }).click();
    await a.locator('.row.plain', { hasText: 'Suresh' }).getByText('₹100').waitFor();
    await a.locator('.stat.strong', { hasText: '₹220' }).waitFor();
    assert.equal(await a.locator('.row.plain').count(), 2);
    await synced(a);
    if (shots) await a.screenshot({ path: `${shots}/2b-vendors.png`, fullPage: true });
  });
  await step('several vendors for other things, each with what is owed', async () => {
    await go(a, 'vendors');
    for (const name of ['Aqua Pure', 'Blue Drop']) {
      await btn(a, 'Add').click();
      await a.locator('dialog').getByText('Water', { exact: true }).click();
      assert.equal(await a.getByLabel('Usual litres').isVisible(), false, 'milk questions are only for milk');
      await a.getByLabel('Name', { exact: true }).fill(name);
      await save(a);
    }
    await go(a, 'deliveries');
    for (const [vendor, price] of [['Aqua Pure', '40'], ['Blue Drop', '35']]) {
      await btn(a, 'Add').click();
      await a.locator('dialog').getByText('Water can', { exact: true }).click();
      assert.equal(await a.locator('dialog datalist option[value="Blue Drop"]').count(), 1);
      await a.getByLabel('Vendor', { exact: true }).fill(vendor);
      await a.getByLabel('Price for each').fill(price);
      await save(a);
      await a.locator('.row.plain', { hasText: vendor }).getByText(`₹${price}`).waitFor();
    }
    await go(a, 'vendors');
    await a.getByText('₹35 to pay').waitFor();
    await shot(a, '2c-all-vendors');
  });
  await step('meals: plan dinner, and what is missing joins the groceries once', async () => {
    await go(a, 'meals');
    await a.locator('.row.meal', { hasText: 'Dinner' }).first().click();
    await a.getByLabel('What to make').fill('Paneer butter masala');
    await a.getByLabel('Add to groceries').fill('Paneer, cream, paneer');
    await save(a);
    await a.getByText('Paneer butter masala').waitFor();
    await shot(a, '2d-meals');
    await go(a, '');
    await a.getByText('Paneer butter masala').waitFor();
    await go(a, 'lists');
    await a.getByLabel('cream done').waitFor();
    assert.equal(await a.getByLabel('Paneer done').count(), 1);
    await synced(a);
    assert.equal(google.book.getSheetByName('Meals').cells[1][2], 'Paneer butter masala');
  });
  await step('WhatsApp: the menu to the cook, and each shop gets only its own items', async () => {
    const message = async (label) => { const u = new URL(await a.locator('dialog a.row', { hasText: label }).getAttribute('href')); return [u.pathname, u.searchParams.get('text')]; };
    await go(a, '');
    await a.getByRole('button', { name: /Send .* menu on WhatsApp/ }).click();
    const [to, menu] = await message('Sunita');
    assert.equal(to, '/919800000001');
    assert.match(menu, /^\*Menu for .*\*\nDinner: Paneer butter masala$/);
    assert.equal((await message('Someone else'))[0], '/');
    await shot(a, '2e-send');
    await btn(a, 'Close').click();
    await go(a, 'vendors');
    await btn(a, 'Add').click();
    await a.locator('dialog').getByText('Groceries', { exact: true }).click();
    await a.getByLabel('Name', { exact: true }).fill('Sharma Store');
    await a.getByLabel('Phone').fill('9800000003');
    await save(a);
    await go(a, 'lists');
    await a.locator('.tickrow .row', { hasText: 'cream' }).click();
    await a.getByLabel('Buy from').fill('Dairy');
    await save(a);
    await btn(a, 'Send on WhatsApp').click();
    const [shop, list] = await message('Sharma Store');
    assert.equal(shop, '/919800000003');
    assert.ok(list.includes('- Paneer') && !list.includes('cream') && !list.includes('Atta'), list);
    assert.ok((await message('Someone else'))[1].includes('- cream'));
    await shot(a, '2f-send-list');
    await btn(a, 'Close').click();
  });
  if (shots) {
    await go(a, ''); await a.waitForTimeout(200); await shot(a, '1-home');
    await go(a, 'milk'); await a.waitForTimeout(200); await shot(a, '2-milk');
    await a.emulateMedia({ colorScheme: 'dark' }); await shot(a, '8-dark');
    await a.locator('.day.today').click(); await a.getByText('added by Asha').first().click(); await shot(a, '9-form');
  }
  // A refused code is answered normally, so no browser errors are expected at all.
  assert.deepEqual(errors, []);
  console.log('All good');
} catch (e) {
  console.error(e.message, '\nBrowser errors:', errors);
  await a.screenshot({ path: `${shots || '.'}/fail-a.png` }); await b.screenshot({ path: `${shots || '.'}/fail-b.png` });
  process.exitCode = 1;
} finally { await browser.close(); server.close(); }
