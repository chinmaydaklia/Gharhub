import test from 'node:test';
import assert from 'node:assert/strict';
import { groceryText, itemsFor, menuText, waLink, waNumber } from '../public/js/share.js';

test('phone numbers become WhatsApp numbers', () => {
  assert.deepEqual(['9800000001', '09800000001', '+91 98000-00001', '+1 415 555 0100', '100', ''].map(waNumber),
    ['919800000001', '919800000001', '919800000001', '14155550100', '', '']);
});

test('messages survive the link, whatever is typed', () => {
  const text = groceryText([{ item: 'Salt & pepper', qty: '1 kg' }, { item: 'दूध #2?', qty: '' }]);
  assert.equal(text, '*Grocery list*\n- Salt & pepper, 1 kg\n- दूध #2?');
  assert.equal(new URL(waLink('9800000001', text)).searchParams.get('text'), text);
  assert.ok(waLink('', text).startsWith('https://wa.me/?text='));
  assert.equal(waLink('9800000001'), 'https://wa.me/919800000001');
});

test('the menu lists only what is planned, with cook and note', () => {
  assert.equal(menuText('Friday, 1 January', [{ slot: 'Lunch', dish: 'Rajma' }, { slot: 'Dinner', dish: 'Paneer', cook: 'Sunita', note: 'less spicy' }]),
    '*Menu for Friday, 1 January*\nLunch: Rajma\nDinner: Paneer, made by Sunita (less spicy)');
});

test("a shop never gets another shop's items", () => {
  const items = [{ item: 'a', vendor: 'Sharma' }, { item: 'b', vendor: 'Gupta' }, { item: 'c' }];
  assert.deepEqual(itemsFor(items, 'sharma ').map((g) => g.item), ['a', 'c']);
});
