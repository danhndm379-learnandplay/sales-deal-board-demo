# Sales deal board (demo)

> **Illustrative data.** Every name, company, person and number in this project is made up. No real business data is used. This is a small demonstration, not a production system.

A sales deal board built in **Google Sheets and Apps Script** (Google's scripting language for Sheets). Six regional teams type their deals on their own tabs. The board combines them into one live list, cleans it, ranks it, and feeds a set of reports that anyone can read.

| | |
|---|---|
| **Open the demo** (view only) | [Sales deal board demo (Illustrative data)](https://docs.google.com/spreadsheets/d/1e_HmmFfMLIy9vxROGR7Cb5WZgNhWdt7EDs4BMrbeO0o/view) |
| **See the code** | this repository: [`apps_script/`](apps_script) |
| **How it works, in one picture** | [`docs/architecture.svg`](docs/architecture.svg) |

![How the pieces fit](docs/architecture.svg)

## Problem

A sales team is often split into regions. Each region keeps its own table of deals. The people who read the results want one list, one set of totals and a few reports. They also need to trust the numbers.

Combining the tables by hand is slow, and mistakes creep in:

- the same firm is typed in different styles ("Solvik Group", "Solvik  Group");
- a deal is typed twice;
- an owner is missing, or a date does not exist;
- a won deal is not at 100%;
- last week's list is gone, so nobody can say what changed.

This demo shows one way to fix that. It combines the regional tables into one board, finds the problems, builds the reports from the board, and proves that the totals agree.

## Data

All data is made up. A Python script (`generate_data.py`, with `extra_data.py`) creates it with a fixed random seed, so running it again gives the same files.

| What | How many |
|---|---:|
| Regions (made-up names) | 6 |
| Deals typed on the region tabs | 906 (900 clean deals and 6 repeats) |
| Deals on the saved "last week" copy | 892 |
| Salespeople | 18 |
| Firms (including parent firms) | 61 |
| Typed names that map to a firm | 68 |
| **Planted mistakes**, with an answer key | 41 |

The planted mistakes are repeated deals, names typed differently, missing owners, impossible dates and similar problems. The answer key lets the engine be tested against a known result.

The files are in [`data/`](data). [`data/ABOUT.txt`](data/ABOUT.txt) describes each one.

## Method

1. **People type deals** on a region tab. A formula adds up the amounts, so the deal value and the region totals appear at once.
2. **An Apps Script engine** runs by itself after each edit. It reads the region tabs, builds the master list, and writes only the rows that changed. It never holds a setting: it reads them from the `Config` tab.
3. **The report tabs are formulas** that read the master list. A person can click any cell and see how its number is worked out. The script writes these formulas at setup and when you choose **Deal Board > Refresh now**.
4. **Everything is checked.** The `Checks` tab compares each report with the master list and shows PASS or FAIL.
5. **Lead routing and the weekly copy are scripts**, because they write results or copies that formulas do not.

Design choices, in plain words:

- **Settings live in the `Config` tab, never in code.** Tab names, region names, words, limits and colours are all settings. To add a region you add a row and a tab: no code change. A test checks that no tab or region name appears in the code.
- **Formulas for what a person should see at once, script for the rest.** Script does the combining, name matching, removing repeats, notes, `Issues`, `Checks`, lead routing and the weekly copy.
- **Read first, then write.** The code that builds the report tabs reads what it needs once, then only writes. Every request to a Sheet costs time.
- **One piece of work at a time.** A lock stops two quick edits from rewriting the master list at the same moment.
- **Report tabs are rebuilt from scratch each time**, so a formula that was typed over or deleted comes back.
- **If an update fails, the last good list stays** and the top line says it was not updated, so nobody mistakes an old list for a current one.
- **Time limit.** Google stops an edit-triggered script after 30 seconds. A deal edit took about 9 to 11 seconds in the demo Sheet (measured 1 to 2 December 2026), so the report formulas are rebuilt only at **Refresh now**.

## Checks

What was verified, and how:

| What | How | Result |
|---|---|---|
| Setup code | `node tests/test_setup.js`, offline on a pretend Sheet | 22 of 22 passed |
| Engine and report formulas (what each formula points at) | `node tests/test_engine.js`, offline | 84 of 84 passed |
| The made-up data | `python tests/check_extra_data.py` | 38 of 38 passed |
| Expected report values | `python tests/expected_reports.py` works out every report again from the CSV files, with no code shared with the script | all its own checks pass |
| Live values against the expected ones | Values that Google Sheets calculated in the demo Sheet were read back and compared with the expected values (2 December 2026) | every report table matched, and the account view matched for three firms |
| The `Checks` tab in the live Sheet | Opened and read (6 December 2026) | 27 of 27 PASS, 0 FAIL |
| Opening the Sheet without signing in | Every tab was requested as a stranger (7 December 2026) | all 36 tabs open, each shows "Illustrative data" in cell A1, no formula error text was found, and `Checks` shows 27 PASS |
| The data generator repeats | Run again | the same files came out |
| Pre-publish scan (secrets, emails, leftover placeholders, links) | `python tools/prepublish_scan.py` (7 December 2026) | 7 of 7 passed |

Offline tests cannot calculate Google's formulas, only show where they point. That is why the expected values and the live comparison exist.

The 27 checks on the `Checks` tab of the demo Sheet, as they stood on 2 December 2026 and again on 6 December 2026:

| # | What is checked | Expected | Found | Result | Worked out by |
|---:|---|---:|---:|:---:|---|
| 1 | Every region deal is in the master list or logged as removed | 906 | 906 | PASS | the script |
| 2 | Master total value = region total minus removed repeats | 18,371,100 | 18,371,100 | PASS | the script |
| 3 | Deal values on the region tabs agree with the script's own sums | 906 | 906 | PASS | the script |
| 4 | Repeated deals left in the master list | 0 | 0 | PASS | the script |
| 5 | Deal IDs used twice in the master list | 0 | 0 | PASS | the script |
| 6 | Company names not matched to a firm | 0 | 0 | PASS | the script |
| 7 | Planted problems found (demo data as first loaded) | 41 | 41 | PASS | the script |
| 8 | Problems found that were not planted (demo data as first loaded) | 0 | 0 | PASS | the script |
| 9 | Master list rows out of sort order | 0 | 0 | PASS | the script |
| 10 | Pipeline total counts every open deal on the master list | 138 | 138 | PASS | a formula on the Sheet |
| 11 | Pipeline total value equals the open value on the master list | 2,668,000 | 2,668,000 | PASS | a formula on the Sheet |
| 12 | Won deal report lists every won deal | 454 | 454 | PASS | a formula on the Sheet |
| 13 | Won deal report value equals the won value on the master list | 9,737,300 | 9,737,300 | PASS | a formula on the Sheet |
| 14 | Renewal report lists every won contract that ends in the window | 84 | 84 | PASS | a formula on the Sheet |
| 15 | Every won deal has a delivery row or is listed as missing | 454 | 454 | PASS | a formula on the Sheet |
| 16 | Month report: counted and left-out won deals add up to every won deal | 454 | 454 | PASS | a formula on the Sheet |
| 17 | Month report: counted and left-out values add up to the won value | 9,737,300 | 9,737,300 | PASS | a formula on the Sheet |
| 18 | Month report: counted and left-out new account wins add up to all of them | 157 | 157 | PASS | a formula on the Sheet |
| 19 | The product columns add up to the won value | 9,737,300 | 9,737,300 | PASS | a formula on the Sheet |
| 20 | Both rankings list every salesperson for the chosen month | 36 | 36 | PASS | a formula on the Sheet |
| 21 | Account summary: the firms add up to the won value | 9,737,300 | 9,737,300 | PASS | a formula on the Sheet |
| 22 | Account summary: the firms add up to the open value | 2,668,000 | 2,668,000 | PASS | a formula on the Sheet |
| 23 | Account view: the chosen firm agrees with the account summary | 460,200 | 460,200 | PASS | a formula on the Sheet |
| 24 | Parent groups: the groups and the other firms add up to the won value | 9,737,300 | 9,737,300 | PASS | a formula on the Sheet |
| 25 | Weekly comparison: the region table adds up to the change counts | 64 | 64 | PASS | a formula on the Sheet |
| 26 | Weekly comparison: this week's open value agrees with the pipeline | 2,668,000 | 2,668,000 | PASS | a formula on the Sheet |
| 27 | Lead routing: every lead has a result | 6 | 6 | PASS | a formula on the Sheet |

## Result

**What it does**

- **Combines six region tabs into one master list** (`All Deals`), tags each firm New or Existing, matches names typed in different styles to one firm, leaves out deals entered twice, sorts by close probability, and links every row back to its source. It updates by itself a few seconds after an edit.
- **Keeps notes with their deal.** A note typed beside a deal is saved by deal ID, so it follows the deal when the list re-sorts.
- **Finds data problems** (a missing owner, an impossible date, a won deal that is not at 100%) and lists them on `Issues`, with a message saying what was done.
- **Sales results**: pipeline by region, won deals, contracts ending soon, results by salesperson and month against target, a ranking for any month, a ranking of new-account wins, and won value by product.
- **Customers**: every firm on one tab with its spend history and a **white space** flag (a firm that spent before and has nothing won or open now), a one-firm view with its deals and contacts, and parent firms rolled up with their subsidiaries.
- **Week on week**: what was added, removed, closed, or changed in value or probability since last week, by region.
- **Lead routing**: a lead arrives as JSON (structured text). Its phone number is cut down to digits, the calling code gives the market and owner, and anything the table cannot place is marked for a person to review, with the reason.

**A tour of the 36 tabs**

| Group | Tabs |
|---|---|
| Start | `Start Here` (key figures, bar charts and a link to every tab), `Config` |
| Deal entry | six region tabs, one per region |
| Deal lists | `All Deals`, `Closed Won`, `Pipeline Summary`, `Renewals`, `Delivery Tracker` |
| Performance | `Monthly Results`, `Monthly Leaderboard`, `New Client Ranking`, `Sales by Product`, `Weekly Comparison`, `Targets` |
| Customers | `Accounts`, `Contacts`, `Spend History`, `Account Summary`, `Account View`, `Hierarchy` |
| History and routing | `Last Week`, `Calling Codes`, `Lead Routing` |
| Admin | `Admin Lists`, `Products`, `Salespeople`, `Name Map` |
| Support | `Notes`, `Issues`, `Checks`, `Answer Key` |

## How to run

- **Look at it:** open the view-only link at the top. Start on `Start Here`.
- **Set it up in your own Google account** in a few minutes: [`docs/setup-steps.md`](docs/setup-steps.md).
- **Use it**: [`docs/user-guide.md`](docs/user-guide.md), one page.
- **Add a region without changing any code**: [`docs/add-a-region.md`](docs/add-a-region.md).
- **Run the offline tests** (needs Node.js and Python):
  ```
  node tests/test_setup.js
  node tests/test_engine.js
  python tests/check_extra_data.py
  python tests/expected_reports.py
  ```

What is in this repository:

| Folder or file | What it holds |
|---|---|
| `apps_script/` | The Apps Script code: engine, report builders, lead routing, setup |
| `data/` | The made-up data as CSV files, and an `ABOUT.txt` that describes it |
| `generate_data.py`, `extra_data.py` | The data generator (fixed random seed, so it repeats) |
| `tests/` | Offline tests, and the independent expected values |
| `tools/` | The script that packs the data into the setup file, and a pre-publish scan |
| `docs/` | Setup steps, user guide, how to add a region, the diagram |

## Limits

- It is **smaller than a real working board**. It shows the ideas on invented data: combining many tables, one engine driven by settings, formula-first reports, and checks that prove the totals.
- It has **no login, no permissions model and no audit log**. Anyone who can edit the Sheet can edit everything.
- A **view-only visitor cannot change a drop-down or edit a deal**, so they see the finished reports but not the live updating.
- Google limits a trigger (a script Google starts by itself after an edit) to 30 seconds. The engine is built to stay well inside that limit, and it rebuilds the report formulas only when you choose **Refresh now**.
- Edits made by another script or program start no trigger. For those, choose **Refresh now**.
- The 27 checks were read from the live Sheet. The **Set up demo** menu command (which rebuilds every tab from the made-up data) was not proven end to end inside Google. The demo Sheet was finished with the setup code plus a few changes made by hand, so a fresh copy may differ in small ways, such as column widths.

## AI statement

I directed an AI assistant, supplied the logic, tested the output and validated it against the source data.

I own this project. I had created a deal board before, working with an earlier generation of AI tools, and I used that experience to direct this demo. The assistant used here is **Claude**, made by Anthropic. I did not write the code myself.

| Who | Which parts |
|---|---|
| **Me** | Chose the project. Approved the list of tabs and set their order. Decided that the board must update by itself. Ran the setup in my Google account, looked at the Sheet and said what to fix or keep. Created the view-only link. Set the rules (made-up data, private first). Gave the go-ahead before code was sent to Google. |
| **Both of us** | What the board must do. What counts as a data problem and what to do about it. Which reports and checks to build. The lead routing idea. What to leave out. Creating the Sheet and sending the code to Google. Reading the reports to see whether the numbers make sense. |
| **Claude, which I approved or checked** | The made-up names and data. The design: settings in a `Config` tab, formulas for reports and script for combining, and automatic updating. The Apps Script code. The test code (I tested too). The second calculator that re-checks the reports, and the comparison with the Sheet. This README, the guides, the diagram and the safety scan. |
