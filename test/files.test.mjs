import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fingerprint, stamped } from '../tools/stamp.mjs';

test('the app was stamped after its last change (npm run stamp)', () => assert.equal(stamped(), fingerprint()));

test('every script is kept for offline use', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const f of readdirSync(new URL('../public/js/', import.meta.url))) assert.ok(sw.includes(`'js/${f}'`), f);
});
