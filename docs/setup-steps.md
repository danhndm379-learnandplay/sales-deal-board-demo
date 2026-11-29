# How to set up the demo Sheet and try the live updating

Illustrative data. Every name and number in this demo is made up.

Pushing to GitHub does **not** change a Google Sheet. The Sheet changes only after the script files are in it and `setupDemo` has run.

## 1. Put the script files in the Sheet

The 9 files in the `apps_script` folder:
`appsscript.json`, `ConfigStarter.js`, `Config.js`, `SetupData.js`, `Setup.js`, `Menu.js`, `Engine.js`, `Refresh.js`, `Triggers.js`.

They can be sent with `clasp` (Google's command-line tool), or pasted by hand:

1. In the Sheet, open **Extensions, then Apps Script**.
2. For each `.js` file: open the file with the same name in the editor, or click `+`, **Script**, and type the name without an extension (`Engine`, `Refresh` and `Triggers` are new). Select all the text, paste the new text and save.
3. To copy a file from GitHub, click **Copy raw file** (two overlapping squares, top right). Use it for `SetupData.js` in particular, because the file is long.

## 2. Run setup once

1. Setup **clears every tab it builds**, including anything typed on them.
2. In the script editor choose **`setupDemo`** in the function list and click **Run**.
3. The first time, Google asks for permission. Click **Review permissions** and choose your account. If you see "Google hasn't verified this app", click **Advanced**, then **Go to (project name)**, then **Allow**. The script only works on this one Sheet.
4. If tabs already exist, a question appears on the Sheet's browser tab. Click **Yes**.
5. Wait about a minute. A message says: "Setup complete: 34 tabs, 906 deals in 6 region tabs."

## 3. What you should see

34 tabs. The main ones:

| Tab | What it holds after setup |
|---|---|
| Six region tabs, together | 906 deals |
| `All Deals` | 900 deals (6 repeats left out), highest close probability first, a link on every row. The banner says "Last updated" |
| `Issues` | 41 problems, the same as `Answer Key` |
| `Checks` | 8 checks, all PASS |
| `Notes` | empty until you type a note |
| 11 report tabs | the line "Built in a later step" |

Other data rows: `Last Week` 892, `Targets` 216, `Spend History` 183, `Delivery Tracker` 450, `Contacts` 126, `Name Map` 68, `Accounts` 61, `Salespeople` 18, `Calling Codes` 12.

## 4. Try the live updating

1. **Change a probability.** On a region tab, change an open deal's `Close probability (%)` to 90. The region tab re-sorts, and `All Deals` shows the new value and position. This takes a few seconds.
2. **Open the source.** On `All Deals`, click **Open row**. It jumps to that deal on its region tab.
3. **Type a note** in the `Note` column of `All Deals`. A message says it was saved. Check the `Notes` tab.
4. **Move that deal.** Change its probability on the region tab. The note moves with the deal.
5. **Enter a deal twice.** Copy a deal row to the bottom of its region tab and give it a new Deal ID. `All Deals` does not count it, and `Issues` lists it as a repeat.
6. **Deleted rows (switch on once).** Choose **Deal Board > Also update after rows are deleted**, allow the permission, then delete the copy you made.
7. **If something looks out of date,** choose **Deal Board > Refresh now**.

After you edit deals, two checks about planted problems may show FAIL. That is expected: they compare with the demo data as first loaded. Run `setupDemo` again to reset the demo.

## 5. What to send back

1. A screenshot of the `Checks` tab after setup.
2. Whether each of the steps in part 4 worked.
3. Any red error message, copied as text.

## If something goes wrong

- **"NOT UPDATED" in the `All Deals` banner:** the message after it says what to fix, usually a setting on the `Config` tab. The list below it is the last good one.
- **"Another update is still running":** wait a few seconds, then choose **Deal Board > Refresh now**.
- **"SetupData.js is missing"** or **"old or cut short":** add the new `SetupData` file again.
- **"Config tab problems" or a missing tab:** check that all the files are the new versions, then run `setupDemo`.
- **No Deal Board menu:** reload the Sheet's browser tab.

## Limits

- Edits made by another script or a connected program start no trigger. Use **Refresh now**.
- A view-only visitor cannot edit, so they see the finished list but not the updating. A short recording shows it.
- If a note is typed in the second or so while the list is rebuilding, check that it landed on the right deal.
