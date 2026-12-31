/**
 * Household app: the script behind the Google Sheet.
 * Paste this whole file into Extensions > Apps Script, run "setup" once, then
 * Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * See README.md for the steps.
 */
// This script does not know what the app records. The app describes its lists and
// columns, and the script keeps that description, so new features need no change here.
var VERSION = 3;
var SCHEMA = {}; // type -> { column: 'text' | 'num' | 'date' | 'bool' }
var TABS = {};   // type -> tab name

// Bookkeeping columns, kept to the right of the family's own columns.
var EXTRA = { by: 'text', deleted: 'bool', id: 'text', updatedAt: 'num', rev: 'num' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Household app').addItem('Show family code', 'setup').addToUi();
}

/** Makes the family code. Safe to run again. The tabs appear when the first phone connects. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var code = props.getProperty('FAMILY_CODE');
  if (!code) {
    code = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    props.setProperty('FAMILY_CODE', code);
  }
  var text = 'Your family code is: ' + code + '\n\nAnyone with this code and your app link can see and change your records.';
  try {
    SpreadsheetApp.getUi().alert(text);
  } catch (e) {
    console.log(text);
  }
}

function doGet() {
  return json({ ok: true, app: 'household' });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var code = PropertiesService.getScriptProperties().getProperty('FAMILY_CODE');
    if (!code || body.code !== code) return json({ ok: false, error: 'code' });
    return json(sync(Number(body.since) || 0, Array.isArray(body.changes) ? body.changes : [], body.schema, Number(body.needs) || 0));
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

/**
 * Saves the phone's changes, then returns everything newer than `since`.
 * `schema` is the app's description of its lists, sent when it may be news to us.
 * `needs` is the description the phone relies on: without it, nothing is saved.
 */
function sync(since, changes, schema, needs) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var props = PropertiesService.getScriptProperties();
    var known = loadSchema(props);
    if (schema && Number(schema.version) > known) known = learnSchema(props, schema);
    if (!known || known < needs) return { ok: false, error: 'schema' };
    var state = props.getProperties();
    var rev = Number(state.rev) || 0;
    var next = rev + 1;
    var now = Date.now();
    var acks = [], rejected = [], byType = {}, tabs = {}, answer = {};

    changes.forEach(function (c) {
      if (!c || !Object.prototype.hasOwnProperty.call(SCHEMA, c.type) || !/^[\w~-]{1,100}$/.test(c.id) || !(Number(c.updatedAt) > 0)) {
        rejected.push(c && c.id || null);
        return;
      }
      (byType[c.type] = byType[c.type] || []).push(c);
    });

    var newProps = {};
    Object.keys(byType).forEach(function (type) {
      var tab = tabs[type] = readTab(type);
      var touched = {};
      byType[type].forEach(function (c) {
        var sent = Number(c.updatedAt);
        var old = tab.byId[c.id];
        // A phone's clock may run a little fast, but never by more than a minute.
        var stamp = Math.min(sent, now + 60000);
        if (!old || stamp > old.updatedAt) {
          var record = clean(type, c, old);
          record.updatedAt = stamp;
          record.rev = next;
          record.row = old ? old.row : ++tab.lastRow;
          tab.byId[c.id] = record;
          touched[c.id] = record;
        }
        acks.push({ id: c.id, updatedAt: sent });
        answer[type + '/' + c.id] = true;
      });
      var list = Object.keys(touched).map(function (id) { return touched[id]; });
      if (list.length) {
        writeRows(tab, list);
        newProps['rev_' + type] = next;
      }
    });
    if (Object.keys(newProps).length) {
      SpreadsheetApp.flush();
      newProps.rev = next;
      props.setProperties(newProps);
      rev = next;
      Object.keys(newProps).forEach(function (k) { state[k] = newProps[k]; });
    }

    var records = [];
    Object.keys(SCHEMA).forEach(function (type) {
      if (!tabs[type] && !(Number(state['rev_' + type]) > since)) return;
      var tab = tabs[type] || readTab(type);
      Object.keys(tab.byId).forEach(function (id) {
        var r = tab.byId[id];
        if (r.rev > since || answer[type + '/' + id]) {
          var out = {};
          Object.keys(r).forEach(function (k) { if (k !== 'row' && k !== 'rev') out[k] = r[k]; });
          records.push(out);
        }
      });
    });
    return { ok: true, version: VERSION, schema: known, rev: rev, records: records, acks: acks, rejected: rejected };
  } finally {
    lock.releaseLock();
  }
}

/** Reads the saved description into SCHEMA and TABS, and returns its version. */
function loadSchema(props) {
  SCHEMA = {};
  TABS = {};
  var saved = JSON.parse(props.getProperty('SCHEMA') || '{"version":0,"types":{}}');
  Object.keys(saved.types).forEach(function (type) {
    SCHEMA[type] = saved.types[type].fields;
    TABS[type] = saved.types[type].tab;
  });
  return saved.version;
}

/** Adds new lists and columns. Never removes, renames or changes one that is there. */
function learnSchema(props, schema) {
  var word = /^[a-zA-Z]{1,40}$/;
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var types = schema.types || {};
  Object.keys(types).forEach(function (type) {
    var tab = types[type].tab, fields = types[type].fields || {};
    if (!word.test(type)) throw new Error('Bad list name');
    if (!has(SCHEMA, type)) {
      var taken = Object.keys(TABS).some(function (t) { return TABS[t].toLowerCase() === String(tab).toLowerCase(); });
      if (taken || !/^[A-Za-z][A-Za-z -]{0,40}$/.test(tab)) throw new Error('Bad tab name');
      SCHEMA[type] = {};
      TABS[type] = tab;
    }
    Object.keys(fields).forEach(function (f) {
      if (!word.test(f) || has(EXTRA, f) || f === 'type' || f === 'row') throw new Error('Bad column name');
      if (['text', 'num', 'date', 'bool'].indexOf(fields[f]) < 0) throw new Error('Bad column kind');
      if (!has(SCHEMA[type], f)) SCHEMA[type][f] = fields[f];
    });
  });
  var save = { version: Number(schema.version), types: {} };
  Object.keys(SCHEMA).forEach(function (type) { save.types[type] = { tab: TABS[type], fields: SCHEMA[type] }; });
  Object.keys(SCHEMA).forEach(openTab);
  props.setProperty('SCHEMA', JSON.stringify(save));
  return save.version;
}

/** Runs by itself when someone types in the Sheet, so phones hear about it. */
function onEdit(e) {
  var sheet = e.range.getSheet();
  loadSchema(PropertiesService.getScriptProperties());
  var type = Object.keys(TABS).filter(function (t) { return TABS[t] === sheet.getName(); })[0];
  if (!type) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var first = Math.max(2, e.range.getRow());
    var last = Math.min(e.range.getLastRow(), sheet.getLastRow());
    if (last < first) return;
    var tab = openTab(type);
    var values = sheet.getRange(first, 1, last - first + 1, tab.header.length).getValues();
    var props = PropertiesService.getScriptProperties();
    var next = (Number(props.getProperty('rev')) || 0) + 1;
    var own = Object.keys(SCHEMA[type]);
    var changed = false;
    values.forEach(function (row, i) {
      if (!own.some(function (f) { return row[tab.col[f]] !== ''; })) return;
      changed = true;
      var put = function (field, value) { sheet.getRange(first + i, tab.col[field] + 1).setValues([[value]]); };
      if (!row[tab.col.id]) put('id', Utilities.getUuid());
      if (!row[tab.col.by]) put('by', 'Sheet');
      put('updatedAt', Date.now());
      put('rev', next);
    });
    if (!changed) return;
    SpreadsheetApp.flush();
    var out = { rev: next };
    out['rev_' + type] = next;
    props.setProperties(out);
  } finally {
    lock.releaseLock();
  }
}

/** Finds or makes the tab for a record type, and adds any missing columns. */
function openTab(type) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(TABS[type]) || book.insertSheet(TABS[type]);
  var width = sheet.getLastColumn();
  var header = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(String) : [];
  var wanted = Object.keys(SCHEMA[type]).concat(Object.keys(EXTRA));
  var missing = wanted.filter(function (f) { return header.indexOf(f) < 0; });
  if (missing.length) {
    sheet.getRange(1, header.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    header = header.concat(missing);
    ['id', 'updatedAt', 'rev'].forEach(function (f) {
      if (missing.indexOf(f) >= 0) sheet.hideColumns(header.indexOf(f) + 1);
    });
  }
  var col = {};
  header.forEach(function (f, i) { if (!(f in col)) col[f] = i; });
  return { type: type, sheet: sheet, header: header, col: col };
}

function readTab(type) {
  var tab = openTab(type);
  tab.lastRow = Math.max(1, tab.sheet.getLastRow());
  tab.byId = {};
  if (tab.lastRow < 2) return tab;
  var zone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  var values = tab.sheet.getRange(2, 1, tab.lastRow - 1, tab.header.length).getValues();
  values.forEach(function (row, i) {
    var id = String(row[tab.col.id]);
    if (!id) return;
    var record = { id: id, type: type };
    eachField(type, function (f, kind) { record[f] = fromCell(row[tab.col[f]], kind, zone); });
    record.updatedAt = Number(record.updatedAt) || 1;
    record.rev = Number(record.rev) || 1;
    record.row = i + 2;
    tab.byId[id] = record;
  });
  return tab;
}

function writeRows(tab, records) {
  var fields = fieldsOf(tab.type);
  var room = tab.lastRow - tab.sheet.getMaxRows();
  if (room > 0) tab.sheet.insertRowsAfter(tab.sheet.getMaxRows(), room + 200);
  records.sort(function (a, b) { return a.row - b.row; });

  // Columns the family added themselves (and their formulas) are never written to.
  var spans = [];
  tab.header.forEach(function (f, c) {
    if (!fields[f] || tab.col[f] !== c) return;
    var span = spans[spans.length - 1];
    if (span && span.start + span.names.length === c) span.names.push(f);
    else spans.push({ start: c, names: [f] });
  });

  // Neighbouring rows go in one write.
  for (var i = 0; i < records.length;) {
    var j = i + 1;
    while (j < records.length && records[j].row === records[j - 1].row + 1) j++;
    var rows = records.slice(i, j);
    spans.forEach(function (span) {
      tab.sheet.getRange(rows[0].row, span.start + 1, rows.length, span.names.length)
        .setNumberFormats(rows.map(function () {
          return span.names.map(function (f) { return fields[f] === 'num' ? 'General' : '@'; });
        }))
        .setValues(rows.map(function (r) {
          return span.names.map(function (f) { return toCell(r[f], fields[f]); });
        }));
    });
    i = j;
  }
}

function fieldsOf(type) {
  var out = {};
  [SCHEMA[type], EXTRA].forEach(function (s) { Object.keys(s).forEach(function (f) { out[f] = s[f]; }); });
  return out;
}

function eachField(type, fn) {
  var fields = fieldsOf(type);
  Object.keys(fields).forEach(function (f) { fn(f, fields[f]); });
}

// A phone with an older app may not know every column; those keep what they had.
function clean(type, c, old) {
  var out = { id: c.id, type: type };
  eachField(type, function (f, kind) { if (f !== 'id') out[f] = c[f] === undefined && old ? old[f] : fromCell(c[f], kind); });
  return out;
}

function toCell(v, kind) {
  if (kind === 'bool') return v ? 'yes' : '';
  // An apostrophe tells Sheets "this is text", so "+91..." and "=..." stay as typed.
  if (kind !== 'num' && /^[=+']/.test(v)) return "'" + v;
  return v;
}

function fromCell(v, kind, zone) {
  if (v === null || v === undefined) v = '';
  if (kind === 'bool') return v === true || /^(yes|y|true|1)$/i.test(String(v).trim());
  if (kind === 'num') return v === '' || !isFinite(Number(v)) ? '' : Number(v);
  // Dates made by the Sheet itself (not a phone) arrive as date objects.
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, zone, 'yyyy-MM-dd');
  var s = String(v).slice(0, 2000);
  if (kind === 'date') {
    var typed = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s.trim());
    if (typed) s = typed[3] + '-' + ('0' + typed[2]).slice(-2) + '-' + ('0' + typed[1]).slice(-2);
    return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) ? s : '';
  }
  return s;
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
