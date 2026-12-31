// Sends this phone's unsent changes and brings back everyone else's.
import { SCRIPT_VERSION } from './schema.js';

const BATCH = 200;

export async function syncOnce(store, send) {
  for (;;) {
    const since = store.meta.rev || 0;
    // An out-of-date script would quietly drop new fields, so ask before sending anything.
    const checked = store.meta.script === SCRIPT_VERSION;
    const changes = checked ? store.unsent().slice(0, BATCH).map(({ dirty, ...r }) => r) : [];
    const res = await send({ since, changes });
    if (!res.ok) throw new Error(res.error || 'server');
    if ((res.version || 1) < SCRIPT_VERSION) throw new Error('oldscript');
    if (!checked) await store.setMeta({ script: SCRIPT_VERSION });
    // A lower number than last time means the Sheet was replaced: refill it.
    if (res.rev < since) { await store.resendEverything(); continue; }
    await store.applyServer(res);
    if (res.rejected.length && !res.acks.length) throw new Error('rejected');
    if (!store.unsent().length || (checked && !changes.length)) return;
  }
}

export function sender({ url, code }) {
  return async (body) => {
    // Plain text avoids a browser pre-check that Apps Script cannot answer.
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ ...body, code }), signal: AbortSignal.timeout?.(45000) });
    const text = await res.text();
    try { return JSON.parse(text); } catch { throw new Error('setup'); }
  };
}

const allowed = (url, origin) => {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' && u.host === 'script.google.com' && u.pathname.endsWith('/exec')) || u.origin === origin;
  } catch { return false; }
};
export const isScriptUrl = allowed;

const encode = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

export const makeInvite = (page, { url, code }) => `${page.split('#')[0]}#join=${encode(JSON.stringify([url, code]))}`;

export function parseInvite(text, origin) {
  const found = /#join=([\w-]+)/.exec(text);
  if (!found) return null;
  try {
    const [url, code] = JSON.parse(decode(found[1]));
    return allowed(url, origin) && typeof code === 'string' && code ? { url, code } : null;
  } catch { return null; }
}
