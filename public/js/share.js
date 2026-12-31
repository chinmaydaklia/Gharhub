// Messages for WhatsApp. These only write the text and the link; the person presses Send.
import { sameName } from './calc.js';

// WhatsApp needs a country code; a bare 10-digit number is taken as Indian.
export function waNumber(phone) {
  const text = String(phone || '').replace(/[^\d+]/g, '');
  const digits = text.startsWith('+') ? text.slice(1) : text.replace(/^0+/, '').replace(/^(\d{10})$/, '91$1');
  return /^\d{8,15}$/.test(digits) ? digits : '';
}

// Without a number, WhatsApp asks who to send it to.
export const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export const menuText = (day, meals) => [`*Menu for ${day}*`,
  ...meals.map((m) => `${m.slot}: ${m.dish}${m.cook ? `, made by ${m.cook}` : ''}${m.note ? ` (${m.note})` : ''}`)].join('\n');

export const groceryText = (items) => ['*Grocery list*', ...items.map((g) => `- ${g.item}${g.qty ? `, ${g.qty}` : ''}`)].join('\n');

// A shop gets its own items and those not meant for any shop, never another shop's.
export const itemsFor = (items, shop) => items.filter((g) => !g.vendor || sameName(g.vendor) === sameName(shop));
