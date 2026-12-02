# Sales deal board (demo)

> **Illustrative data.** Every name, company, person and number in this project is made up. Nothing here comes from a real business. This is a small demonstration, not a production system.

A sales deal board built in **Google Sheets and Apps Script** (Google's scripting language for Sheets). Six regional teams type their deals on their own tabs. The board combines them into one live list, cleans it, ranks it, and feeds a set of reports that anyone can read.

| | |
|---|---|
| **Open the demo** (view only) | [[ADD: link to the view-only demo Sheet]] |
| **See the code** | this repository: [`apps_script/`](apps_script) |
| **How it works, in one picture** | [`docs/architecture.svg`](docs/architecture.svg) |

![How the pieces fit](docs/architecture.svg)

## What it does

- **Combines six region tabs into one master list** (`All Deals`), tags each firm New or Existing, matches names typed in different styles to one firm, leaves out deals entered twice, sorts by close probability, and links every row back to its source. It updates by itself a few seconds after an edit.
- **Keeps notes with their deal.** A note typed beside a deal is saved by deal ID, so it follows the deal when the list re-sorts.
- **Finds data problems** (a missing owner, an impossible date, a won deal that is not at 100%) and lists them on `Issues`, with a message saying what was done.
- **Sales results**: pipeline by region, won deals, contracts ending soon, results by salesperson and month against target, a ranking for any month, a ranking of new-account wins, and won value by product.
- **Customers**: every firm on one tab with its spend history and a **white space** flag (a firm that spent before and has nothing won or open now), a one-firm view with its deals and contacts, and parent firms rolled up with their subsidiaries.
- **Week on week**: what was added, removed, closed, or changed in value or probability since last week, by region.
- **Lead routing**: a lead arrives as JSON (structured text). Its phone number is cut down to digits, the calling code gives the market and owner, and anything the table cannot place is marked for a person to review, with the reason.
- **One `Config` tab drives everything.** Regions, columns, words, limits and colours are settings, not code. To add a region you add a row and a tab: no code change.

## A tour of the 36 tabs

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

## How it works

1. **People type deals** on a region tab. A formula adds up the amounts, so the deal value and the region totals appear at once.
2. **An Apps Script engine** runs by itself after each edit. It reads the region tabs, builds the master list, and writes only the rows that changed. It never holds a setting: it reads them from `Config`.
3. **The report tabs are formulas** that read the master list. A person can click any cell and see how its number is worked out. The script writes these formulas at setup and when you choose **Deal Board > Refresh now**.
4. **Everything is checked.** The `Checks` tab compares each report with the master list and shows PASS or FAIL.
5. **Lead routing and the weekly copy are scripts**, because they write results or copies that formulas do not.

The demo data includes **41 planted mistakes** (repeated deals, names typed differently, missing owners, impossible dates and more), with an answer key, so the engine can be tested against a known result.

## How it was checked

There are three layers.

1. **Offline tests** run on a pretend Sheet on a computer. They check what every formula points at, how the engine behaves after each kind of edit, and that the code holds no tab names or settings. Run them with:
   ```
   node tests/test_setup.js
   node tests/test_engine.js
   python tests/check_extra_data.py
   ```
2. **Independent expected values.** `tests/expected_reports.py` works out every report again from the data files alone, with no code shared with the script, so a wrong formula cannot hide itself. `python tests/expected_reports.py` checks that these values agree with each other.
3. **A live comparison.** The values that Google Sheets calculated in the demo Sheet were read back and compared, cell by cell, with the expected values. Every report table matched, and the account view matched for three firms.

The `Checks` tab of the demo Sheet shows 27 checks, all passing when this was written (2 December 2026):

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

Offline tests cannot calculate Google's formulas, only show where they point. That is why layers 2 and 3 exist.

## Try it yourself

- **Set it up in your own Google account** in a few minutes: [`docs/setup-steps.md`](docs/setup-steps.md).
- **Use it**: [`docs/user-guide.md`](docs/user-guide.md), one page.
- **Add a region without changing any code**: [`docs/add-a-region.md`](docs/add-a-region.md).

## What this demo is not

- It is **smaller than a real working board**. It shows the ideas on invented data: combining many tables, one engine driven by settings, formula-first reports, and checks that prove the totals.
- It has **no login, no permissions model and no audit log**. Anyone who can edit the Sheet can edit everything.
- A **view-only visitor cannot change a drop-down or edit a deal**, so they see the finished reports but not the live updating. [[ADD: link to a short screen recording of the live updating, or delete this sentence]]
- Google limits a trigger (a script Google starts by itself after an edit) to 30 seconds. The engine is built to stay well inside that limit, and it rebuilds the report formulas only when you choose **Refresh now**.

## How it was built

This project was designed by Danh Nguyen and written with the help of **Claude**, an AI assistant made by Anthropic. Danh decided what to build and reviewed the results; Claude wrote most of the code, the data generator and the tests under that direction. Every report was checked against values worked out separately from the data files.

## What is in this repository

| Folder or file | What it holds |
|---|---|
| `apps_script/` | The Apps Script code: engine, report builders, lead routing, setup |
| `data/` | The made-up data as CSV files, and an `ABOUT.txt` that describes it |
| `generate_data.py`, `extra_data.py` | The data generator (fixed random seed, so it repeats) |
| `tests/` | Offline tests, and the independent expected values |
| `tools/` | The script that packs the data into the setup file, and a pre-publish scan |
| `docs/` | Setup steps, user guide, how to add a region, the diagram |
