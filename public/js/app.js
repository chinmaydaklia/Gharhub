// Starts the app: joining the family, moving between screens, and syncing.
import { monthOf, today } from './calc.js';
import { describeSchema } from './schema.js';
import { phoneDb, Store } from './store.js';
import { isScriptUrl, makeInvite, parseInvite, sender, syncOnce } from './sync.js';
import { button, h, icon, money, openForm, section, toast, tryTo } from './ui.js';
import { KINDS, recordList, summary } from './records.js';
import * as views from './views.js';

const POLL = 20000;
const store = new Store(phoneDb());
const $ = (id) => document.getElementById(id);
const state = { week: 0, month: monthOf(today()) };
const ctx = {
  store, state,
  money: (n) => money(n, store.get('settings-family')?.currency || '₹'),
  setState: (s) => { Object.assign(state, s); render(); },
  setMonth: (month) => ctx.setState({ month }),
};

/* ---------- Syncing ---------- */

let status = 'idle', running = null, paused = false, timer = null, installPrompt = null;
const connected = () => !!store.meta.url;
const PROBLEMS = {
  code: 'The family code is no longer right. Leave and join again with a new invite.',
  setup: 'The Google Sheet script did not answer properly. Its access should be set to "Anyone".',
  oldscript: 'The Google Sheet script is an older version. Paste in the new Code.gs and deploy it as a new version. Your entries are safe on this phone until then.',
  rejected: 'The Google Sheet refused some entries. Update its script to the newest version.',
};

function statusText() {
  const waiting = store.unsent().length;
  if (!connected()) return 'On this phone only';
  if (PROBLEMS[status] || status === 'error') return 'Not syncing';
  if (status === 'offline') return waiting ? `Offline, ${waiting} to send` : 'Offline';
  if (status === 'syncing' || waiting) return 'Syncing…';
  return 'Up to date';
}

function sync() {
  if (!connected() || paused || running) return running;
  setStatus(store.unsent().length || status === 'idle' ? 'syncing' : status);
  running = syncOnce(store, sender(store.meta))
    .then(() => setStatus('ok'))
    .catch((e) => {
      if (PROBLEMS[e.message]) { paused = e.message === 'code'; return setStatus(e.message); }
      // fetch reports every network failure as a TypeError; a slow one times out.
      setStatus(!navigator.onLine || e.name === 'TypeError' || e.name === 'TimeoutError' ? 'offline' : 'error');
      console.warn('Sync failed', e);
    })
    .finally(() => { running = null; if (status === 'ok' && store.unsent().length) soon(); });
  return running;
}
function soon() { clearTimeout(timer); timer = setTimeout(sync, 600); }
function setStatus(s) {
  if (status === s) return renderTop();
  status = s;
  renderTop();
  if (route().name === 'settings') render();
}

/* ---------- Joining ---------- */

const isIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function connect(link, me) {
  let res;
  try { res = await sender(link)({ since: Number.MAX_SAFE_INTEGER, changes: [], schema: describeSchema() }); } catch (e) {
    toast(e.message === 'setup' ? PROBLEMS.setup : 'Could not reach the Google Sheet. Check the internet and try again.');
    return false;
  }
  if (!res.ok) { toast(res.error === 'code' ? 'That family code is not right.' : `The Google Sheet said: ${res.error}`); return false; }
  if (!await tryTo(() => store.setMeta({ me: me || store.meta.me, ...link, rev: 0, schema: 0 }))) return false;
  history.replaceState(null, '', '#/');
  paused = false; status = 'idle';
  render(); sync();
  navigator.storage?.persist?.();
}

const askSheet = (me) => openForm('Connect your Google Sheet', [
  { name: 'url', label: 'Web app address', type: 'text', required: true, hint: 'Starts with https://script.google.com and ends with /exec' },
  { name: 'code', label: 'Family code', type: 'text', required: true, hint: 'In the Sheet: Household app menu, Show family code' },
], {}, {
  saveLabel: 'Connect',
  onsave: ({ url, code }) => {
    if (!isScriptUrl(url, location.origin)) { toast('That does not look like the web app address. It should end with /exec.'); return false; }
    return connect({ url, code }, me());
  },
});

function welcome() {
  const invite = parseInvite(location.hash, location.origin);
  const name = h('input', { id: 'me', type: 'text', autocomplete: 'given-name', value: store.meta.me || '' });
  const link = h('input', { id: 'invite', type: 'text', autocomplete: 'off', value: invite ? location.href : '' });
  const me = () => name.value.trim();
  const named = (go) => async () => { if (!me()) { toast('Write your name first.'); return name.focus(); } await go(); };
  const mustInstall = isIphone && !installed();
  return h('div', { class: 'welcome' },
    h('h1', {}, 'Ghar'),
    h('p', {}, 'Milk, clothes, house help, bills and lists for the whole family.'),
    mustInstall && h('div', { class: 'notice' },
      h('strong', {}, 'On iPhone, add it to your Home Screen first'),
      h('ol', {}, invite && h('li', {}, 'Copy your invite. ', button('Copy invite', async () => { await navigator.clipboard.writeText(location.href); toast('Invite copied'); })),
        h('li', {}, 'Tap Share, then "Add to Home Screen".'), h('li', {}, 'Open Ghar from the Home Screen and paste the invite there.')),
      h('small', {}, 'Entries made here in the browser do not move to the Home Screen app.')),
    h('div', { class: 'field' }, h('label', { for: 'me' }, 'Your name'), name),
    h('div', { class: 'field' }, h('label', { for: 'invite' }, 'Invite link from your family'), link),
    button('Join family', named(async () => {
      const found = parseInvite(link.value, location.origin);
      if (!found) return toast('Paste the whole invite link your family sent you.');
      await connect(found, me());
    }), 'main'),
    h('h2', {}, 'First one here?'),
    h('div', { class: 'btns' }, button('Connect a Google Sheet', named(() => askSheet(me))),
      button('Try on this phone only', named(async () => { if (await tryTo(() => store.setMeta({ me: me() }))) { history.replaceState(null, '', '#/'); render(); } }))));
}

/* ---------- Settings ---------- */

async function share() {
  const url = makeInvite(location.href, store.meta);
  const text = 'Join our household app. On iPhone, add it to the Home Screen first, then paste this link inside.';
  try {
    if (navigator.share) await navigator.share({ text, url });
    else { await navigator.clipboard.writeText(url); toast('Invite copied. Send it only to family.'); }
  } catch (e) { if (e.name !== 'AbortError') prompt('Copy this invite:', url); }
}

async function leave() {
  const waiting = store.unsent().length;
  if (!confirm(connected()
    ? `Remove everything from this phone?${waiting ? ` ${waiting} entries have not been sent and will be lost.` : ' The Google Sheet and other phones keep it all.'}`
    : 'Remove everything? These records are only on this phone and will be lost.')) return;
  paused = true;
  await running;
  if (await tryTo(() => store.clear())) location.replace(location.pathname);
}

function settings() {
  const family = store.get('settings-family') || {};
  const problem = PROBLEMS[status];
  const vendors = store.all('vendors').some((v) => v.service === 'Milk');
  return [
    h('a', { class: 'back', href: '#/' }, '‹ Home'),
    h('h1', {}, 'Settings and family'),
    connected()
      ? section('Family sync', h('p', {}, statusText()), problem && h('p', { class: 'notice' }, problem),
        h('div', { class: 'btns' }, button('Invite family', share, 'main'), button('Sync now', () => { paused = false; sync(); })),
        h('p', { class: 'hint' }, 'Anyone with the invite can see and change everything, so send it only to family.'))
      : section('Family sync', h('p', {}, 'Your records are only on this phone. Connect a Google Sheet to share them and keep a copy.'),
        button('Connect a Google Sheet', () => askSheet(() => store.meta.me), 'main')),
    installPrompt && section('Install', button('Add to Home Screen', async () => { await installPrompt.prompt(); installPrompt = null; render(); }, 'main')),
    section('You', h('p', {}, `Your entries are marked "${store.meta.me}".`),
      button('Change name', () => openForm('Your name', [{ name: 'me', label: 'Name', type: 'text', required: true }], store.meta, { onsave: ({ me }) => tryTo(() => store.setMeta({ me }), 'Name saved') }))),
    section('Household', h('p', {}, vendors ? 'Shared by everyone. Milk amounts and prices are set for each vendor on the Milk screen.' : 'Usual milk amount, price and currency, shared by everyone.'),
      button('Change', () => openForm('Household', [
        ...(vendors ? [] : [
          { name: 'milkLitres', label: 'Usual milk, litres a day', type: 'num' },
          { name: 'milkPrice', label: 'Milk price per litre', type: 'num', hint: 'Used for new entries. Past days keep their price.' },
        ]),
        { name: 'currency', label: 'Currency sign', type: 'text' },
      ], { currency: '₹', ...family }, { onsave: (v) => tryTo(() => store.save('settings', v), 'Saved') }))),
    section('This phone', button(connected() ? 'Leave family on this phone' : 'Erase everything', leave, 'danger')),
  ];
}

/* ---------- Screens ---------- */

const NAV = [['', 'Home', 'home'], ['milk', 'Milk', 'milk'], ['clothes', 'Clothes', 'clothes'], ['help', 'Help', 'help'], ['lists', 'Lists', 'lists']];
const route = () => {
  const [name = '', id] = location.hash.replace(/^#\/?/, '').split('/');
  return { name, id };
};

function screen({ name, id }) {
  if (name === 'settings') return settings();
  if (name === 'summary') return summary(ctx);
  if (KINDS[name]?.title) return recordList(ctx, name);
  if (['milk', 'clothes', 'help', 'lists', 'meals'].includes(name)) return views[name](ctx, id);
  return views.home(ctx);
}

function renderTop() {
  if (!store.meta.me) return $('top').replaceChildren();
  const bad = PROBLEMS[status] || status === 'error';
  $('top').replaceChildren(h('a', { href: '#/', class: 'brand' }, 'Ghar'), h('a', { href: '#/settings', class: bad ? 'sync bad' : `sync ${status}` }, statusText()));
}

let late = false;
const typing = () => $('main').contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';

function render() {
  late = false;
  renderTop();
  const joined = !!store.meta.me;
  $('nav').hidden = !joined;
  if (!joined) return $('main').replaceChildren(welcome());
  const now = route();
  $('main').replaceChildren(...[screen(now)].flat(Infinity).filter(Boolean));
  $('nav').replaceChildren(...NAV.map(([name, label, i]) => h('a', { href: `#/${name}`, 'aria-current': now.name === name ? 'page' : null }, icon(i), label)));
}

store.onChange(({ source }) => {
  // Someone else's change must not wipe out what is being typed here.
  if (source === 'sync' && typing()) { late = true; renderTop(); } else render();
  if (source === 'user') soon();
});
$('main').addEventListener('focusout', () => setTimeout(() => { if (late && !typing()) render(); }, 200));
addEventListener('hashchange', () => {
  if (location.hash.startsWith('#join=')) {
    if (connected()) toast('This phone already belongs to a family. Leave it in Settings first.');
    else if (store.meta.me) {
      const link = parseInvite(location.hash, location.origin);
      if (link && confirm('Join this family? Records already on this phone will be shared with them.')) return connect(link);
    } else return render();
    return history.replaceState(null, '', '#/'), render();
  }
  Object.assign(state, { more: false, week: 0, month: monthOf(today()) });
  document.querySelectorAll('dialog').forEach((d) => d.close());
  render();
  scrollTo(0, 0);
});
addEventListener('online', sync);
addEventListener('offline', () => { if (connected()) setStatus('offline'); });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (route().name === 'settings') render(); });
let seenDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (seenDay !== today()) { seenDay = today(); state.month = monthOf(seenDay); render(); }
  sync();
});
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, POLL);

try {
  await store.load();
  if (store.meta.me && location.hash.startsWith('#join=')) dispatchEvent(new Event('hashchange'));
  else render();
  sync();
} catch (e) {
  console.error(e);
  $('main').replaceChildren(h('p', { class: 'notice' }, 'This browser is not letting the app keep records on the phone. Turn off private browsing and open it again.'));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline start is not available', e));
