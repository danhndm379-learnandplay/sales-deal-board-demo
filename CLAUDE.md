# CLAUDE.md - sales-deal-board-demo

Project notes for anyone (person or AI assistant) who works on this repo. The shared rules in the parent folder's CLAUDE.md also apply.

## Purpose

A portfolio piece: a sales deal board built in Google Sheets and Apps Script, using entirely made-up data. It shows how regional sales tables can be combined into one live, reliable view, with reports that follow it and checks that prove the totals.

The finished result is:
1. This repository, readable in about two minutes: README, diagram, the Apps Script code, the data generator and a Checks table that shows how the output was verified.
2. A view-only Google Sheet demo that anyone can open without signing in.
3. Honest wording: made-up data labelled "Illustrative data", the demo described as smaller than a real board, and the AI statement in the README.

The repo stays PRIVATE until Danh says it goes public.

## Status (2026-12-06)

All of it is built. The offline tests pass, and the report values were read back from the demo Sheet and matched `tests/expected_reports.py` (every table, and the account view for three firms). The README follows the shared heading order and holds the demo link. The Sheet is view-only, and its 36 tabs are the agreed list. Still to do before the repo goes public:
- Danh describes which parts he did himself, and the README AI statement is rewritten to say exactly that;
- publish from a clean Git history (back it up first, and ask before any force push);
- run `python tools/prepublish_scan.py --history` again after that, and fix anything it finds;
- open the view-only link while signed out and check every tab;
- a licence is optional: Danh chooses one or leaves none.

## How it is built

- **Settings live in the `Config` tab, never in code.** Tab names, region names, words, limits, colours and the meaning of each tab are all settings. A test checks that no tab or region name appears in the code.
- **Formulas for what a person should see at once; script for the rest.** Region tabs: the deal value on each row and a totals line. Report tabs: formulas that read `All Deals`. Script: combining the region tabs, name matching, removing repeats, notes, `Issues`, `Checks`, lead routing and the weekly copy.
- **The script writes the report formulas only at setup and at Refresh now**, never on an edit. A `Config` edit updates the list and marks each report tab "Settings changed: choose Deal Board > Refresh now to update this tab".
- **Read first, then write.** The functions that build the report tabs only write: everything they need from other tabs is read once before the first report is written, and a test checks that. Reading a tab is one request, because every request costs time.
- **Edits must finish well inside Google's 30 s trigger limit.** A deal edit took about 9 to 11 s and a `Config` edit about 19 s before reports were removed from it (timings measured in the demo Sheet, 1 to 2 December 2026). The timing note on the top cell of `All Deals` shows the time of each part of the last update.
- **Report tabs are rebuilt from scratch each time**, so a formula that was typed over or deleted comes back.

## Files

| Where | What |
|---|---|
| `apps_script/` | `Engine.js` (combine, map names, checks), `Refresh.js` (read, build, write), `Triggers.js` (edit triggers), `Formulas.js` (region tab formulas), `Format.js` (colours, drop-downs), `Reports.js` and `Performance.js` and `AccountReports.js` and `Weekly.js` and `StartHere.js` (report formulas), `Leads.js` (lead routing), `Setup.js` and `SetupData.js` and `ConfigStarter.js` (one-time setup), `Config.js` (reads and checks the settings) |
| `tests/` | `test_setup.js`, `test_engine.js` (offline, on a pretend Sheet), `check_extra_data.py` (the data), `expected_reports.py` (every report worked out again from the CSV files) |
| `tools/` | `build_setup_data.py` packs `data/` into `SetupData.js`; `prepublish_scan.py` is the pre-publish gate |
| `docs/` | `setup-steps.md`, `user-guide.md`, `add-a-region.md`, `architecture.svg` |

## Commands

```
node tests/test_setup.js
node tests/test_engine.js
python tests/check_extra_data.py
python tests/expected_reports.py                     # the expected values and their own checks
python tests/expected_reports.py --compare live.json # compare values read from the Sheet
python tools/build_setup_data.py                     # after changing anything in data/
python tools/prepublish_scan.py --history
```

The offline tests check what each formula points at. Only a real Sheet can show that a formula calculates correctly, so every new report is also compared with `expected_reports.py` using values read from the demo Sheet.

## Working rules

- Write the Apps Script from scratch in a generic form. Use made-up region, company and person names only.
- Keep settings in the `Config` tab. After adding a setting, add it to `ConfigStarter.js`, `Config.js` (required list) and the tests; the demo Sheet then needs `setupDemo`.
- Stop and ask before: changing the plan, creating or sharing any Google file, adding a library, pushing, or making anything public.
- Use clasp (Google's Apps Script command-line tool) on the demo Sheet only. Before a push, download the live files into an empty scratch folder and compare them: a push replaces the whole script project. Never commit the clasp login file, `.clasp.json` or any `.clasprc.json`.
- The Sheet is shared view-only. Do not share edit access.
- Stage files by name and put commit messages in a file. Scan the changes for keys and long dashes before a push.
