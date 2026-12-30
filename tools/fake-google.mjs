// A small stand-in for the parts of Google Sheets that server/Code.gs uses, so
// the real script can be tested and run on this computer. It copies the Sheets
// habits that bite: guessing at dates and numbers, eating a leading apostrophe,
// treating "=" as a formula, and refusing to write past the last row.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const START_ROWS = 20;

class Sheet {
  constructor(name) { this.name = name; this.max = START_ROWS; this.cells = []; this.formats = []; this.hidden = []; }
  getName() { return this.name; }
  getMaxRows() { return this.max; }
  insertRowsAfter(_row, n) { this.max += n; }
  setFrozenRows() {}
  hideColumns(c, n = 1) { this.hidden.push([c, n]); }
  getLastRow() {
    for (let r = this.cells.length; r > 0; r--) if ((this.cells[r - 1] || []).some((v) => v !== '' && v != null)) return r;
    return 0;
  }
  getLastColumn() { return Math.max(0, ...this.cells.map((r) => (r || []).length)); }
  getRange(row, col, rows = 1, cols = 1) {
    if (row < 1 || col < 1 || rows < 1 || cols < 1 || row + rows - 1 > this.max) throw new Error(`Range outside the sheet: ${this.name} ${row},${col} ${rows}x${cols}`);
    const sheet = this;
    const each = (f) => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => f(row - 1 + i, col - 1 + j, i, j)));
    return {
      getSheet: () => sheet, getRow: () => row, getLastRow: () => row + rows - 1,
      getValues: () => each((r, c) => sheet.cells[r]?.[c] ?? ''),
      setNumberFormats(f) { each((r, c, i, j) => { (sheet.formats[r] ??= [])[c] = f[i][j]; }); return this; },
      setFontWeight() { return this; },
      setValues(v) {
        if (v.length !== rows || v.some((x) => x.length !== cols)) throw new Error('Wrong number of rows or columns');
        each((r, c, i, j) => { (sheet.cells[r] ??= [])[c] = coerce(v[i][j], sheet.formats[r]?.[c]); });
        return this;
      },
    };
  }
}

function coerce(v, format) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith('=')) return '#ERROR!';
  if (format === '@' || v === '') return v;
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return new Date(`${v}T00:00:00`);
  return Number.isNaN(Number(v)) ? v : Number(v);
}

export function fakeGoogle({ code = 'test-family-code' } = {}) {
  const sheets = [], props = new Map(code ? [['FAMILY_CODE', code]] : []);
  const alerts = [];
  const book = {
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(n); sheets.push(s); return s; },
    getSpreadsheetTimeZone: () => 'local',
  };
  const store = {
    getProperty: (k) => props.get(k) ?? null,
    getProperties: () => Object.fromEntries(props),
    setProperty: (k, v) => { props.set(k, String(v)); return store; },
    setProperties: (o) => { for (const k in o) props.set(k, String(o[k])); return store; },
  };
  const menu = { addItem: () => menu, addToUi: () => {} };
  const lock = { waitLock() {}, releaseLock() {} };
  const context = vm.createContext({
    Date, Math,
    SpreadsheetApp: { getActiveSpreadsheet: () => book, getUi: () => ({ createMenu: () => menu, alert: (...a) => alerts.push(a.join('\n')), ButtonSet: { OK: 'OK' } }), flush() {} },
    PropertiesService: { getScriptProperties: () => store },
    LockService: { getScriptLock: () => lock },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
  });
  vm.runInContext(readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8'), context);
  return {
    context, book, props, alerts,
    post: (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text),
  };
}
