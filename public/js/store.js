// The phone's own copy of every record. Nothing here needs internet.
// A record with `dirty: true` has changes the Google Sheet has not confirmed.
import { naturalId } from './schema.js';

const newId = () => crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class Store {
  constructor(db) {
    this.db = db;
    this.records = new Map();
    this.meta = {};
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.now = () => Date.now();
  }

  async load() {
    const { records, meta } = await this.db.load();
    this.records = new Map(records.map((r) => [r.id, r]));
    this.meta = meta;
  }

  onChange(fn) { this.listeners.add(fn); }
  get(id) { const r = this.records.get(id); return r && !r.deleted ? r : undefined; }
  all(type) { return [...this.records.values()].filter((r) => r.type === type && !r.deleted); }
  unsent() { return [...this.records.values()].filter((r) => r.dirty); }

  // Writes happen one at a time, and reach the disk before the screen shows them.
  write(plan, source) {
    const run = this.queue.then(async () => {
      const { records = [], meta } = plan();
      if (!records.length && !meta) return;
      const nextMeta = meta ? { ...this.meta, ...meta } : this.meta;
      await this.db.put(records, nextMeta);
      for (const r of records) this.records.set(r.id, r);
      this.meta = nextMeta;
      for (const fn of this.listeners) fn({ source, records });
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async save(type, fields, id = naturalId(type, fields) ?? newId()) {
    let record;
    await this.write(() => {
      const old = this.records.get(id);
      record = this.stamp({ ...(old?.deleted ? {} : old), ...fields, id, type, deleted: false }, old);
      return { records: [record] };
    }, 'user');
    return record;
  }

  remove(id) {
    return this.write(() => {
      const old = this.records.get(id);
      return old ? { records: [this.stamp({ ...old, deleted: true }, old)] } : {};
    }, 'user');
  }

  // "by" keeps the first person's name: it answers "who added this?"
  stamp(record, old) {
    return {
      ...record,
      by: (old && !old.deleted && old.by) || this.meta.me || '',
      updatedAt: Math.max(this.now(), (old?.updatedAt || 0) + 1),
      dirty: true,
    };
  }

  setMeta(meta) { return this.write(() => ({ meta }), 'meta'); }

  applyServer({ rev, records, acks }) {
    return this.write(() => {
      const confirmed = new Map(acks.map((a) => [a.id, a.updatedAt]));
      const changed = new Map();
      for (const [id, updatedAt] of confirmed) {
        const local = this.records.get(id);
        if (local?.dirty && local.updatedAt === updatedAt) changed.set(id, { ...local, dirty: false });
      }
      for (const r of records) {
        const local = changed.get(r.id) ?? this.records.get(r.id);
        if (local?.dirty && local.updatedAt >= r.updatedAt) continue;
        if (local && !local.dirty && !changed.has(r.id) && local.updatedAt === r.updatedAt) continue;
        changed.set(r.id, { ...r, dirty: false });
      }
      return { records: [...changed.values()], meta: rev === this.meta.rev ? undefined : { rev } };
    }, 'sync');
  }

  resendEverything() {
    return this.write(() => ({
      records: [...this.records.values()].map((r) => ({ ...r, dirty: true })),
      meta: { rev: 0 },
    }), 'meta');
  }

  async clear() {
    await this.queue;
    await this.db.clear();
    this.records.clear();
    this.meta = {};
  }
}

export function memoryDb() {
  const records = new Map();
  let meta = {};
  return {
    load: async () => ({ records: [...records.values()], meta }),
    put: async (list, m) => { for (const r of list) records.set(r.id, structuredClone(r)); meta = { ...m }; },
    clear: async () => { records.clear(); meta = {}; },
  };
}

export function phoneDb(name = 'household') {
  let opening;
  const open = () => (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records', { keyPath: 'id' });
      req.result.createObjectStore('meta');
    };
    req.onsuccess = () => {
      req.result.onclose = () => { opening = null; };
      resolve(req.result);
    };
    req.onerror = () => { opening = null; reject(req.error); };
  }));
  const attempt = async (mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['records', 'meta'], mode);
      const result = work(tx.objectStore('records'), tx.objectStore('meta'));
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('Storage failed'));
    });
  };
  // iPhones can drop the storage connection while the app is in the background.
  const run = (mode, work) => attempt(mode, work).catch(() => { opening = null; return attempt(mode, work); });
  return {
    load: async () => {
      const [records, meta] = await run('readonly', (r, m) => [r.getAll(), m.get('meta')]);
      return { records: records.result, meta: meta.result || {} };
    },
    put: (list, meta) => run('readwrite', (r, m) => { for (const x of list) r.put(x); m.put(meta, 'meta'); }),
    clear: () => run('readwrite', (r, m) => { r.clear(); m.clear(); }),
  };
}
