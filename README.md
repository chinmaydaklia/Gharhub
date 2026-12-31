# Ghar: household records for the whole family

Milk, dry cleaning and washing, house help attendance and salary, phone numbers,
meals, groceries, to-dos, bills, gas and water, appliances and expenses, with as many
vendors as you like. It works on
Android and iPhone, opens without internet, and keeps everything in your own
Google Sheet.

## Set it up (one person, about 15 minutes, on a computer)

### 1. Make the Google Sheet
1. Open <https://sheets.new> and name the Sheet, for example "Ghar".
2. Choose **Extensions > Apps Script**. Delete what is there, paste in all of
   [`server/Code.gs`](server/Code.gs), and save.
3. At the top, pick **setup** and press **Run**. Google asks for permission. It is
   your own script, so it may say the app is not verified: choose **Advanced**,
   then **Go to (project name)**, then **Allow**.
4. Go back to the Sheet and note the **family code** in the pop-up. To see it again,
   reload the Sheet and use the **Household app** menu.
5. In Apps Script choose **Deploy > New deployment**, click the gear, pick
   **Web app**, and set **Execute as: Me** and **Who has access: Anyone**.
   Press **Deploy** and copy the **Web app URL** (it ends in `/exec`).

"Anyone" lets your family's phones reach the script without signing in to Google.
The script answers only to requests that carry your family code.

### 2. Put the app online
The app is the `public` folder. It holds none of your data or codes.

- **GitHub Pages:** in **Settings > Pages**, set **Source** to **Deploy from a branch**,
  pick `main` and `/ (root)`. The app is then at `https://<name>.github.io/<repository>/public/`,
  and the shorter address without `public/` sends people there. Do not change these
  settings later: phones that installed the app would lose it. Run the tests before
  changing the published branch, because every change to it goes online.
- **Any other host** with an `https://` address: upload the contents of `public`.

Never put your family code, invite link or web app URL in this repository.

### 3. Connect and invite
1. Open the app's address on your phone. On iPhone, add it to the Home Screen
   first (see below) and open it from there.
2. Write your name, choose **Connect a Google Sheet**, and enter the web app URL
   and family code.
3. Go to **Settings and family > Invite family** and send the link on WhatsApp.

## Joining (everyone else)
- **Android:** open the invite in Chrome, write your name, tap **Join family**.
  Then Chrome menu > **Add to Home screen**.
- **iPhone:** open the invite in Safari and tap **Copy invite**. Tap Share >
  **Add to Home Screen**. Open Ghar from the Home Screen, paste the invite, join.

## Good to know
- **Without internet** everything works and is saved on the phone. It is sent the next
  time the app is open with internet. Phones do not sync while the app is closed.
- **With internet** changes reach other open phones in about 20 to 40 seconds.
- If two people change the same entry, the later change is kept.
- **Salary** = monthly salary, minus a day's pay for each absence and half for a half
  day, minus what was already paid for that month. Paid leave costs nothing and blank
  days count as present. When someone stops working for you, fill in **Last day**
  instead of deleting them, so past months stay right.
- **Send on WhatsApp** opens WhatsApp with the menu or grocery list written out. You press
  Send there. Save a phone number for your cook (House help) or shop (Vendors, Groceries)
  to see them as choices.
- **In the Sheet** you may edit cells and add your own columns to the right. Do not
  rename tabs or column headings. Delete entries in the app, not by removing rows.
- **The invite is the key.** Anyone who has it can see and change everything. To lock
  someone out: Apps Script > Project Settings > Script Properties, delete
  `FAMILY_CODE`, run **setup** again, and have everyone leave and rejoin.

## Changing the app
    npm test        # sums, the Sheet script, and syncing
    npm run e2e     # two phones in a real browser (needs Playwright)
    npm run dev     # try it here with a pretend Google Sheet
    npm run stamp   # after any change in public/, so phones fetch it

To store something new, add it to `public/js/schema.js` and raise `SCHEMA_VERSION`. The
app tells the Sheet script, which adds the tab or columns itself.

`server/Code.gs` should rarely change. If it does, use **Deploy > Manage deployments > Edit > New
version**, which keeps the same address. If the app says the script is an older version,
do this with the newest `Code.gs`; entries wait safely on the phones until then.
