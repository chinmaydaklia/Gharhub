# Household app: design

Status: approved in conversation, 2026-12-29.

## Intent
One shared place for a family's daily household records, so nobody relies on
memory or paper, especially when paying the milkman, dry cleaner or house help.

## Goals
- Same app on Android and iPhone, installed from a link to the home screen.
- Opens and saves with no internet; syncs when back online.
- Data lives in a Google Sheet in the owner's own Google account.
- Online, changes reach other open phones within about a minute.

## Non-goals
- Phone-to-phone sync with no internet at all.
- App store listings, push notifications, individual logins/passwords.

## Anti-goals
- Losing an entry made offline.
- Wrong money totals.

## Features
- **Home:** today's milk, who's present, clothes due back, pending to-dos.
- **Milk:** daily litres and price, skipped days, monthly bill.
- **Clothes:** dry cleaning or washing; items, count, cost, due date, returned count.
- **House help:** attendance, half days, leave, advances, salary due.
- **Contacts:** trade, name, number; tap to call or WhatsApp.
- **Lists:** groceries; to-dos assigned to a person.
- **Extras:** bills and due dates; gas cylinder and water can deliveries;
  appliance servicing and warranties; household expenses; monthly summary.
- **Access:** family code to join; each entry shows who added it.

## Approaches
1. **Home-screen web app + Google Apps Script + Sheet (picked).** One codebase,
   no store fees, data in the family's Sheet. Trade-off: sync by polling, not instant.
2. **Native apps + Sheet.** Better background sync; needs an Apple developer fee
   and store or tester distribution. Dropped.
3. **Web app + realtime database (e.g. Firebase).** Instant updates; the data no
   longer lives in a Sheet, which was the family's idea. Dropped.

## Builder's calls
- Plain HTML/CSS/JavaScript, no framework or build step.
- Static HTTPS hosting is required: a page served by Apps Script itself cannot
  work offline. The hosted files contain no family data or code.
- Every record has a client-made id; edits and deletes merge by record, the
  latest edit wins, and deletes are kept as markers so they reach every phone.
- Local changes stay in an outbox on the phone until the server confirms them.
- The family code is checked by the script on every request. It is a shared
  secret, not per-person security.
- Currency defaults to rupees; changeable in settings.
- Salary due = monthly salary, less a day's pay per unpaid absence (half for a
  half day), less advances in that month. Paid leave costs nothing. Unmarked
  days count as present.
