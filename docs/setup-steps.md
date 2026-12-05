# How to set up the demo Sheet and try the live updating

Illustrative data. Every name and number in this demo is made up.

Pushing to GitHub does **not** change a Google Sheet. The Sheet changes only after the script files are in it and `setupDemo` has run.

## 1. Put the script files in the Sheet

The 17 files in the `apps_script` folder:
`appsscript.json`, `ConfigStarter.js`, `Config.js`, `SetupData.js`, `Setup.js`, `Menu.js`, `Engine.js`, `Refresh.js`, `Triggers.js`, `Format.js`, `Formulas.js`, `Reports.js`, `Performance.js`, `AccountReports.js`, `Weekly.js`, `Leads.js`, `StartHere.js`.

After loading new files, run `setupDemo` (part 2). The `Config` tab gains settings in some versions, and until they are there an edit shows `NOT UPDATED` with a message that names the missing setting. A Sheet that already has all the settings only needs **Deal Board > Refresh now**, which keeps your notes.

They can be sent with `clasp` (Google's command-line tool), or pasted by hand:

1. In the Sheet, open **Extensions, then Apps Script**.
2. For each `.js` file: open the file with the same name in the editor, or click `+`, **Script**, and type the name without an extension (for example `Format`). Select all the text, paste the new text and save.
3. To copy a file from GitHub, click **Copy raw file** (two overlapping squares, top right). Use it for `SetupData.js` in particular, because the file is long.

## 2. Run setup once

1. Setup **clears every tab it builds**, including anything typed on them.
2. In the script editor choose **`setupDemo`** in the function list and click **Run**.
3. The first time, Google asks for permission. Click **Review permissions** and choose your account. If you see "Google hasn't verified this app", click **Advanced**, then **Go to (project name)**, then **Allow**. The script only works on this one Sheet.
4. If tabs already exist, a question appears on the Sheet's browser tab. Click **Yes**.
5. Wait one to two minutes. A message says: "Setup complete: 36 tabs, 906 deals in 6 region tabs."

## 3. What you should see

36 tabs. The main ones:

| Tab | What it holds after setup |
|---|---|
| Six region tabs, together | 906 deals |
| `All Deals` | 900 deals (6 repeats left out), highest close probability first, a link on every row. The banner says "Last updated" |
| `Issues` | 41 problems, the same as `Answer Key` |
| `Checks` | 27 checks, all PASS: 9 worked out by the script, then 18 worked out by formulas |
| `Notes` | empty until you type a note |
| `Admin Lists` | the choices behind the drop-down lists, one column per list, then the region list copied from `Config` |
| `Pipeline Summary` | 6 region rows and a total: 138 open deals, value 2,668,000, value x probability 1,400,960 |
| `Closed Won` | 454 won deals, newest close date first |
| `Renewals` | 84 contracts that end within 90 days of the demo's today |
| `Delivery Tracker` | calculated columns beside the typed ones, 33 overdue jobs, and 4 won deals that have no row yet. The top line counts: Done 395, In progress 30, Not started 25 |
| `Monthly Results` | 216 rows: 18 salespeople for each of 12 months. Beside them: 450 won deals counted (9,660,500) and what is left out, adding up to 454 (9,737,300). Further right: the list of won deals that have a real close date |
| `Monthly Leaderboard` | 18 salespeople ranked for the month in cell G1. It opens on 2026-11, a part month |
| `New Client Ranking` | the same ranking for new accounts only, with its own month in G1 |
| `Sales by Product` | won value by salesperson and product, a line for owners not on the list, and a total of 9,737,300 |
| `Account Summary` | 61 firms, with won and open value, spend by year, and 10 white-space firms. The total row shows 454 won deals worth 9,737,300 |
| `Account View` | one firm: totals, spend, won and open deals, and contacts. Cell B3 picks the firm. It opens on the firm with the most won value |
| `Hierarchy` | 12 parent groups with their subsidiaries, then the 12 firms with no group, and a total of 9,737,300 |
| `Weekly Comparison` | 11 added, 3 removed, 15 closed, 10 value changed and 25 probability changed since last week, by region, then the list of those 64 deals |
| `Lead Routing` | 6 test leads: 4 routed (market and owner shown) and 2 marked for review, each with a reason |
| `Start Here` | ten key figures, two bar charts made with formulas, and a link to every tab |

Other data rows: `Last Week` 892, `Targets` 216, `Spend History` 183, `Delivery Tracker` 450, `Contacts` 126, `Name Map` 68, `Accounts` 61, `Salespeople` 18, `Calling Codes` 12.

A **formula** is a calculation typed in a cell. On each region tab, `Deal value (calculated)` is a formula on every deal row and on 25 empty rows below. The top line of each region tab shows three formula totals: `Won`, `Open 50%+` and `Open <50%`. These totals add every row on that tab, including a repeated deal that `All Deals` leaves out, so the six tabs can add up to more than `All Deals`.

Tabs are coloured by group. On region tabs and `All Deals`, status, close probability and billing status are colour-coded. On region tabs a red Deal ID means the deal is listed on `Issues`. A few account names show a small red corner: these are the names typed differently on purpose.

### How the report tabs work

The numbers on the report tabs are formulas that read `All Deals`, so they follow it without the script. The script writes the formulas at setup and on **Deal Board > Refresh now**, and at no other time. A deal edit does not touch them, and neither does an edit on `Config`: building the reports takes too long for an edit. After an edit on `Config`, every report tab says "Settings changed: choose Deal Board > Refresh now to update this tab", and a message says the same. Until you choose **Refresh now**, the reports keep their old formulas.

- Some formulas fill many cells from one cell. If something is typed in the cells such a formula needs, it shows `#REF!`. Delete what was typed, or choose **Refresh now**.
- On `Delivery Tracker`, type only in the first six columns.
- Reports by region read the region list at the right end of `Admin Lists`. Change regions on `Config`, not there. After you add, switch off or delete a region on `Config`, choose **Refresh now**. So adding a region needs settings only, then one click.
- On each of the two rankings, pick a month in cell G1. The ranking follows by itself, and no script runs.
- After you add a salesperson, a product or a target month, choose **Refresh now**. The script then adds the new rows or columns.
- The month reports leave out a won deal that has no real close date or no owner on the salesperson list. The block beside `Monthly Results` shows how many, so the totals still add up.
- On `Account View`, pick the firm in cell B3. On `Weekly Comparison`, a probability change counts only for a deal that was open in both weeks.
- After you add a firm, a parent firm or a spend year, choose **Refresh now**: the customer tabs get their new rows.
- **Deal Board > Save this week as last week** (it asks first) replaces `Last Week` with a copy of the master list. `Weekly Comparison` then shows no changes until deals change. `setupDemo` brings back the made-up last week.
- `Lead Routing` is written by the script, not by formulas. It runs when you edit a lead or the calling codes, and at **Refresh now**. The words, the number of digits and the name of the phone field are on `Config`.

## 4. Try the drop-down lists and totals

1. On a region tab, click any cell under `Owner`, `Product`, `Package tier`, `Delivery site`, `Status`, `Close probability (%)`, `Setup`, `Training`, `Support` or `Billing status`. A list opens.
2. Change an amount, for example `Other amount`. `Deal value (calculated)` and one total on the top line change straight away, because they are formulas. `All Deals` follows when the script finishes.
3. Type words in an amount cell. The deal value shows `Check amounts` in red. Press **Ctrl+Z** to undo.
4. Type a number over a deal value. The next update puts the formula back.
5. On `Admin Lists`, type a new package under the last one in `Package tier`. It now appears in the `Package tier` drop-down.

## 5. Try the live updating

1. **Change a probability.** On a region tab, change an open deal's `Close probability (%)` to 90. The region tab re-sorts, and `All Deals` shows the new value and position. The `All Deals` top line ends with how long the script took, for example `(update took 6.2 s)`. After setup or **Refresh now** it says `(full rebuild took ...)` instead, because that run builds every report as well. Google can add a short wait before the script starts. Point at that top cell to see a note with the time taken by each part, and how many rows were rewritten. After **Refresh now**, the note also has one line for each report, then a line that adds the report lines up. Google calculates while the script works, so some of one report's time can show on a later line.
2. **Open the source.** On `All Deals`, click **Open row**. It jumps to that deal on its region tab.
3. **Type a note** in the `Note` column of `All Deals`. A message says it was saved. Check the `Notes` tab.
4. **Move that deal.** Change its probability on the region tab. The note moves with the deal.
5. **Enter a deal twice.** Copy a deal row to the bottom of its region tab and give it a new Deal ID. `All Deals` does not count it, and `Issues` lists it as a repeat.
6. **Deleted rows (switch on once).** Choose **Deal Board > Also update after rows are deleted**, allow the permission, then delete the copy you made.
7. **If something looks out of date,** choose **Deal Board > Refresh now**. A normal update writes only the rows that differ. **Refresh now** writes every row again, so it takes longer.

After you edit deals, two checks about planted problems may show FAIL. That is expected: they compare with the demo data as first loaded. Run `setupDemo` again to reset the demo.

## 6. What to send back

1. A screenshot of the `Checks` tab after setup.
2. The update time. Change the same amount three times, and each time copy the note on the top cell of `All Deals`. We use the middle of the three times, because Google's speed varies.
3. How long it takes from pressing Enter on an open deal's amount until the total on `Pipeline Summary` changes.
4. Whether each of the steps in parts 4 and 5 worked.
5. Any red error message, copied as text.

## If something goes wrong

- **"NOT UPDATED" in the `All Deals` banner:** the message after it says what to fix, usually a setting on the `Config` tab. The list below it is the last good one.
- **"Another update is still running":** wait a few seconds, then choose **Deal Board > Refresh now**.
- **"SetupData.js is missing"** or **"old or cut short":** add the new `SetupData` file again.
- **"Config tab problems" or a missing tab:** check that all the files are the new versions, then run `setupDemo`.
- **No Deal Board menu:** reload the Sheet's browser tab.
- **A deal value or total shows an old or typed number:** choose **Deal Board > Refresh now**. It puts the formulas back.
- **A report tab shows `#REF!`, a blank or a typed number:** choose **Deal Board > Refresh now**.
- **A report tab says "Settings changed: choose Deal Board > Refresh now":** you edited `Config`. Choose **Refresh now**. The words go away and the reports follow the new settings.
- **A report check shows FAIL:** the report does not agree with `All Deals`. Choose **Refresh now**. If it still fails, send a screenshot. A message "The list was updated, but the report tabs were not" says what to fix. Until it is fixed, no report is rewritten: each keeps the formulas it had.
- **Changed a colour or limit on `Config`:** choose **Deal Board > Apply colours and drop-downs**.

## Limits

- Edits made by another script or a connected program start no trigger. Use **Refresh now**.
- A view-only visitor cannot edit, so they see the finished list but not the updating. A short recording shows it.
- If a note is typed in the second or so while the list is rebuilding, check that it landed on the right deal.
