# Household App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Execution is inline; the owner approved the design and said to build.

**Goal:** An installable, offline-first household record app synced through a Google Sheet.
**Architecture:** Static web app keeps all records in IndexedDB and flags unsent ones. A Google Apps Script bound to a Sheet merges changes and returns whatever changed since the phone's last revision.
**Tech Stack:** Plain ES modules, service worker, Apps Script; Node test runner and Playwright for tests. No runtime dependencies.
**Spec:** `docs/superpowers/specs/2026-12-29-household-app-design.md`

## Global Constraints
- Works from any HTTPS subpath: relative URLs only.
- User text is only ever added to the page as text, never HTML.
- Dates are local `YYYY-MM-DD` strings; `updatedAt` is ms since epoch.
- Every record: `{id, type, by, updatedAt, deleted, ...fields}`.

## Review Focus
- Two people log the same milk delivery or attendance: one record, not double billing (Task 2, 5).
- An entry is edited while its sync is in flight: the newer edit survives (Task 3).
- A phone clock is wrong: it cannot win forever or get stuck resending (Task 2, 3).
- Phone numbers like `+91…`/`098…` and text starting `=` survive the Sheet (Task 2).
- Helper joins or leaves mid-month; 31st-of-month bills repeat into short months (Task 1).

### Task 1: Schema and sums
Files: `public/js/schema.js`, `public/js/calc.js`, `test/calc.test.mjs`
- [ ] Tests, then `milkBill(records, month) -> {litres, amount, days, skipped}`, `salaryFor(helper, attendance, payments, month) -> {earned, paid, due, absent, half, leave}`, `nextDue(date, repeat, anchorDay)`, `addMonths`, `monthSummary(all, month)`, `naturalId(type, fields)`; `SCHEMA[type]` = `{field: 'text'|'num'|'date'|'bool'}`.
- [ ] `node --test test/calc.test.mjs` passes; commit.

### Task 2: Google Sheet script
Files: `server/Code.gs`, `tools/fake-google.mjs`, `test/server.test.mjs`
- [ ] Tests against a fake Sheet, then `doPost({code, since, changes}) -> {ok, rev, records, acks, rejected}`; `onEdit` stamps hand edits; `onOpen` menu shows the family code. Script schema must equal the app schema.
- [ ] Tests pass; commit.

### Task 3: Phone storage and sync
Files: `public/js/store.js`, `public/js/sync.js`, `test/sync.test.mjs`
- [ ] Tests with two in-memory phones and the real script, then `Store(db)` with `load/all/get/save/remove`, and `syncOnce(store, send)`.
- [ ] Tests pass; commit.

### Task 4: Screens
Files: `public/index.html`, `public/styles.css`, `public/js/{ui,views,records,app}.js`
- [ ] Every feature in the spec has a screen; commit.

### Task 5: Install, offline, end-to-end
Files: `public/sw.js`, `public/manifest.webmanifest`, icons, `tools/dev-server.mjs`, `tools/stamp.mjs`, `test/e2e.mjs`, `README.md`
- [ ] Two browser phones: join, sync, go offline, reload offline, add, come back, converge.
- [ ] Setup guide for the owner and the family; commit.
