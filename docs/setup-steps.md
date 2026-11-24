# How to set up the demo Sheet (step 2)

Illustrative data. Every name and number in this demo is made up.

This takes about 10 minutes. You paste 6 files into Google's script editor and press one button. You do not need to install anything or log in to any tool.

## What you need

- A Google account.
- The 6 files in the `apps_script` folder of this repo:
  `appsscript.json`, `ConfigStarter.js`, `Config.js`, `SetupData.js`, `Setup.js`, `Menu.js`.

## Steps

1. Go to Google Sheets and create a **blank** Sheet. Name it `Sales deal board demo (Illustrative data)`. Do not share it.
2. In the Sheet, open **Extensions, then Apps Script**. A new tab opens with the script editor.
3. **Show the settings file.** Click the gear icon (Project Settings) on the left. Tick **Show "appsscript.json" manifest file in editor**. Go back to the editor with the `<>` icon.
4. Open `appsscript.json` in the file list. Select all its text and replace it with the text of `appsscript.json` from this repo. Save (the disk icon).
5. **Remove the starter file.** The editor starts with a file called `Code.gs` that holds an empty `myFunction`. Delete it (the three dots next to it, then Delete).
6. **Add the 5 script files, one at a time.** Click the `+` next to Files, choose **Script**, type the name WITHOUT an extension, press Enter, then select all text and paste the matching file. Use these names exactly:
   `ConfigStarter`, `Config`, `SetupData`, `Setup`, `Menu`.
   The editor adds `.gs` itself. Save after each paste.
7. In the function list at the top (it may say `onOpen` or `myFunction`), choose **`setupDemo`**, then click **Run**.
8. Google asks for permission the first time. This is normal for your own script:
   - Click **Review permissions**, choose your account.
   - If you see "Google hasn't verified this app", click **Advanced**, then **Go to (project name) (unsafe)**, then **Allow**.
   - The script only reads and writes this one Sheet.
9. Wait a few seconds. Go back to the Sheet tab. You should see a small message "Setup complete: 15 tabs, 306 deals in 6 region tabs."

## What you should see

15 tabs, in this order: `Config`, six region tabs (`Aldermoor`, `Brightvale`, `Coralreach`, `Dunmere`, `Eastholm`, `Fernhaven`), `All Deals`, `Accounts`, `Name Map`, `Salespeople`, `Notes`, `Issues`, `Answer Key`, `Checks`.

| Tab | Rows of data |
|---|---|
| Six region tabs, together | 306 deals |
| Accounts | 57 |
| Name Map | 67 |
| Salespeople | 18 |
| Answer Key | 35 |
| All Deals, Notes, Issues, Checks | none yet (later steps fill them) |

Every tab has the banner "Illustrative data" in row 1.

## What to send back

1. A screenshot of the list of tabs at the bottom of the Sheet.
2. A screenshot of the **Execution log** (in the script editor, click **Execution log** at the bottom after the run).
3. Any red error message, copied as text.

## If something goes wrong

- **"Some tabs already exist..."**: open the Sheet in its own browser tab and run `setupDemo` again. It asks before it clears anything.
- **"SetupData.js is missing"**: you did not paste the `SetupData` file, or it has a different name.
- **"cut short"**: the `SetupData` paste was not complete. Paste it again.
- **Run again any time.** `setupDemo` rebuilds the same Sheet. It asks first, and anything you typed on those tabs is lost.
