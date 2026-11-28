# How to set up the demo Sheet (steps 2 and 4a)

Illustrative data. Every name and number in this demo is made up.

This takes about 10 minutes. You paste 6 files into Google's script editor and press one button. You do not need to install anything. Pushing to GitHub does **not** change a Google Sheet: the Sheet changes only after you paste the files and run setup.

## What you need

- A Google account.
- The 6 files in the `apps_script` folder of this repo:
  `appsscript.json`, `ConfigStarter.js`, `Config.js`, `SetupData.js`, `Setup.js`, `Menu.js`.

To copy a file from GitHub, open it and click the **Copy raw file** button (two overlapping squares, top right of the file). Use it for `SetupData.js` in particular, because the file is long.

## A. New Sheet

1. Go to Google Sheets and create a **blank** Sheet. Name it `Sales deal board demo (Illustrative data)`. Do not share it.
2. In the Sheet, open **Extensions, then Apps Script**. A new tab opens with the script editor.
3. **Show the settings file.** Click the gear icon (Project Settings) on the left. Tick **Show "appsscript.json" manifest file in editor**. Go back to the editor with the `<>` icon.
4. Open `appsscript.json` in the file list. Select all its text and replace it with the text of `appsscript.json` from this repo. Save (the disk icon).
5. **Remove the starter file.** The editor starts with a file called `Code.gs` that holds an empty `myFunction`. Delete it (the three dots next to it, then Delete).
6. **Add the 5 script files, one at a time.** Click the `+` next to Files, choose **Script**, type the name WITHOUT an extension, press Enter, then select all text and paste the matching file. Use these names exactly:
   `ConfigStarter`, `Config`, `SetupData`, `Setup`, `Menu`.
   The editor adds `.gs` itself. Save after each paste.
7. Go to **Run setup** below.

## B. You already set up the 15-tab Sheet

Setup **clears every tab it builds**, including anything you typed. Use a Sheet with no work you need.

1. Open the Sheet, then **Extensions, then Apps Script**.
2. In each of these 4 files, select all the old text, paste the new text and save: `ConfigStarter`, `Config`, `SetupData`, `Setup`. (`Menu` and `appsscript.json` did not change.)
3. Go to **Run setup** below. It asks before it clears anything. Switch to the Sheet's browser tab to see the question, then click **Yes**.

## Run setup

1. In the function list at the top (it may say `onOpen` or `myFunction`), choose **`setupDemo`**, then click **Run**.
2. Google asks for permission the first time. This is normal for your own script:
   - Click **Review permissions**, choose your account.
   - If you see "Google hasn't verified this app", click **Advanced**, then **Go to (project name) (unsafe)**, then **Allow**.
   - The script only reads and writes this one Sheet.
3. Wait. This can take a minute or so. Go back to the Sheet tab. You should see a small message "Setup complete: 34 tabs, 306 deals in 6 region tabs."

## What you should see

34 tabs, in this order. To see them as a list, click the **All Sheets** button (three lines) at the bottom left.

| Group | Tabs |
|---|---|
| Front | `Start Here`, `Config` |
| Regions | `Aldermoor`, `Brightvale`, `Coralreach`, `Dunmere`, `Eastholm`, `Fernhaven` |
| Deals | `All Deals`, `Closed Won`, `Pipeline Summary`, `Renewals` |
| Performance | `Monthly Performance`, `Monthly Leaderboard`, `New Business Leaderboard`, `Product Performance`, `Targets` |
| Admin | `Products`, `Delivery Tracker` |
| Customers | `Accounts`, `Contacts`, `Spend History`, `Account View`, `Hierarchy` |
| History | `Last Week`, `Weekly Comparison` |
| Routing | `Calling Codes`, `Lead Routing` |
| Support | `Salespeople`, `Name Map`, `Notes`, `Issues`, `Checks`, `Answer Key` |

| Tab | Rows of data |
|---|---|
| Six region tabs, together | 306 deals |
| Last Week | 299 |
| Targets | 216 |
| Spend History | 171 |
| Delivery Tracker | 131 |
| Contacts | 120 |
| Name Map | 67 |
| Accounts | 57 |
| Answer Key | 35 |
| Salespeople | 18 |
| Calling Codes | 12 |
| Products, Lead Routing | 6 each |
| All Deals, Notes, Issues, Checks | headings only (part 4b and later fill them) |
| The other 11 tabs | the line "Built in a later step" |

Data starts in row 3, so a tab with 216 rows ends at row 218. Every tab has the banner "Illustrative data" in row 1.

## Spot checks

- `Targets`: cell B3 shows `2025-12`, not a full date.
- `Calling Codes`: cell A3 shows `99901`, with no comma.
- `Spend History`: the year shows as `2023`, not `2,023`.
- `Lead Routing`: column B shows text that starts with `{`.

## What to send back

1. A screenshot of the **All Sheets** list.
2. A screenshot of the **Execution log** (in the script editor, click **Execution log** after the run).
3. Whether each spot check passed.
4. Any red error message, copied as text.

## If something goes wrong

- **"Some tabs already exist..."**: open the Sheet in its own browser tab and run `setupDemo` again. It asks before it clears anything.
- **"SetupData.js is missing"** or **"old or cut short"**: paste the new `SetupData` file again, using Copy raw file.
- **"Config tab problems"** or an error naming a missing tab: check that all of the files you pasted are the new versions.
- **Run again any time.** `setupDemo` rebuilds the same Sheet. It asks first, and anything you typed on those tabs is lost.
