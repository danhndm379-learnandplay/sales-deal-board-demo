/**
 * OFFLINE TESTS FOR THE LIVE ENGINE
 *
 * What this does: runs setup and the engine on the pretend Google Sheet, then compares
 * the result with an answer worked out again here, straight from the CSV files. The
 * expected answer uses none of the engine's code, so a mistake in the engine cannot
 * hide itself. It then edits the pretend Sheet the way a person would, and checks that
 * the board updates correctly.
 * It is NOT a replacement for trying it in a real Google Sheet.
 *
 * Run:  node tests/test_engine.js      (uses only Node's built-in modules)
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { makeEnv, readCsv, dataRows } = require("./test_setup.js");
const { NOT_CALCULATED } = require("./mock_formulas.js");

/** A CSV file as a list of objects, one per row. */
function table(file) {
  const rows = readCsv(file);
  return rows.slice(1).map(r => Object.fromEntries(rows[0].map((h, i) => [h, r[i]])));
}
const deals = table("deals.csv");
const planted = table("planted_problems.csv");
const firms = Object.fromEntries(table("companies.csv").map(f => [f.company_id, f]));
const typedToFirm = Object.fromEntries(table("name_map.csv").map(r => [r.typed_name, r.company_id]));
const people = Object.fromEntries(table("salespeople.csv").map(r => [r.salesperson_id, r.salesperson_name]));
const regionNames = Object.fromEntries(table("regions.csv").map(r => [r.region_id, r.region_name]));
const repeats = new Set(planted.filter(k => k.problem_type === "repeated_deal").map(k => k.deal_id));

/** The master list we expect, worked out independently from the CSV files. */
function expectedMaster() {
  return deals.filter(d => !repeats.has(d.deal_id)).sort((a, b) =>
    Number(b.close_probability) - Number(a.close_probability)
    || Number(b.deal_value) - Number(a.deal_value)
    || (a.deal_id < b.deal_id ? -1 : 1));
}

/** A freshly set-up Sheet. */
function board() {
  const env = makeEnv();
  env.api.setupDemo();
  env.tab = name => env.ss.getSheetByName(name);
  env.config = env.api.readConfig_(env.ss);
  return env;
}

const headerOf = sheet => {
  const lastColumn = sheet.getLastColumn();
  return [...Array(lastColumn).keys()].map(c => String(sheet.get(2, c + 1)));
};
/** The data rows of a tab as objects keyed by header text. */
function records(sheet) {
  const header = headerOf(sheet);
  return dataRows(sheet).map((row, i) => {
    const o = { _row: i + 3 };
    header.forEach((h, c) => { o[h] = row[c] === undefined ? "" : row[c]; });
    return o;
  });
}
const master = env => records(env.tab("All Deals"));
const issues = env => records(env.tab("Issues"));
const checks = env => Object.fromEntries(records(env.tab("Checks")).map(c => [c.Check, c]));
const columnNumber = (sheet, header) => headerOf(sheet).indexOf(header) + 1;

/** Type into one cell the way a person would, then let the edit trigger run. */
function typeInto(env, tabName, row, header, value) {
  const sheet = env.tab(tabName);
  const column = columnNumber(sheet, header);
  assert.ok(column > 0, `${tabName} has no column ${header}`);
  sheet.set(row, column, value);
  env.api.onEdit({ source: env.ss, range: sheet.getRange(row, column, 1, 1) });
}
/** Where a deal currently is on a region tab. */
function findDeal(env, tabName, dealId) {
  const found = records(env.tab(tabName)).filter(r => r["Deal ID"] === dealId)[0];
  assert.ok(found, `${dealId} not found on ${tabName}`);
  return found;
}
/** An open deal with no planted problem. */
function cleanOpenDeal() {
  const flagged = new Set(planted.map(k => k.deal_id));
  return deals.filter(d => d.status === "Open" && !flagged.has(d.deal_id))[0];
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("the master list is exactly the region deals minus the planted repeats, in the right order", () => {
  const env = board();
  assert.deepStrictEqual(master(env).map(r => r["Deal ID"]), expectedMaster().map(d => d.deal_id));
  assert.strictEqual(master(env).length, deals.length - repeats.size);
});

test("every master row matches the answer worked out from the CSV files", () => {
  const env = board();
  const rows = master(env);
  expectedMaster().forEach((d, i) => {
    const row = rows[i], firm = firms[typedToFirm[d.account_name_typed]];
    const want = {
      "Region": regionNames[d.region_id],
      "Owner": d.salesperson_id ? people[d.salesperson_id] : "UNASSIGNED",
      "Account": firm.company_name, "Account ID": firm.company_id, "Product": d.product,
      "Deal value": Number(d.deal_value), "Close probability (%)": Number(d.close_probability),
      "Status": d.status, "Created date": d.created_date, "Expected close date": d.expected_close_date,
      "Package tier": d.package_tier, "Delivery site": d.delivery_site, "Billing status": d.billing_status,
      "Invoice number": d.invoice_number, "Setup": d.setup_choice, "Setup amount": Number(d.setup_amount),
      "Training": d.training_choice, "Training amount": Number(d.training_amount), "Support": d.support_choice,
      "Support amount": Number(d.support_amount), "Other amount": Number(d.other_amount),
      "Account type (New or Existing)": firm.account_type, "Note": ""
    };
    Object.keys(want).forEach(h => assert.strictEqual(row[h], want[h], `${d.deal_id} ${h}`));
    const hasProblem = planted.some(k => k.deal_id === d.deal_id);
    assert.strictEqual(row["Check result"] === "OK", !hasProblem, `${d.deal_id} check result`);
  });
});

test("the Issues tab lists exactly the planted problems, no more and no fewer", () => {
  const env = board();
  const found = issues(env).map(r => r["Deal ID"] + "|" + r["Problem type"]).sort();
  assert.deepStrictEqual(found, planted.map(k => k.deal_id + "|" + k.problem_type).sort());
});

test("all checks pass on the untouched demo data, and the totals match a separate sum", () => {
  const env = board();
  const all = records(env.tab("Checks"));
  assert.strictEqual(all.length, 27);
  all.slice(0, 9).forEach(c => assert.strictEqual(c.Result, "PASS", `${c.Check}: expected ${c.Expected}, got ${c.Actual}`));
  // the eighteen report checks are formulas that only Google can work out, except lead routing, which the script works out
  all.slice(9).forEach(c => assert.strictEqual(c.Result, NOT_CALCULATED, c.Check));
  const total = expectedMaster().reduce((sum, d) => sum + Number(d.deal_value), 0);
  assert.strictEqual(master(env).reduce((sum, r) => sum + r["Deal value"], 0), total);
});

test("every source link opens the row that holds that deal", () => {
  const env = board();
  const bySheetId = Object.fromEntries(env.ss.getSheets().map(s => [s.getSheetId(), s]));
  master(env).forEach(row => {
    const m = /^=HYPERLINK\("#gid=(\d+)&range=A(\d+)","Open row"\)$/.exec(row["Source"]);
    assert.ok(m, row["Deal ID"] + " has no link");
    const sheet = bySheetId[m[1]];
    assert.strictEqual(sheet.getName(), row["Region"]);
    assert.strictEqual(sheet.get(Number(m[2]), 1), row["Deal ID"]);
  });
});

test("changing a probability re-sorts that region tab and updates the master list and its links", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const others = Object.values(regionNames).filter(n => n !== region);
  const before = others.map(n => JSON.stringify(dataRows(env.tab(n))));
  env.clock.now = "2026-11-29 11:11";
  const target = deal.close_probability === "90" ? 10 : 90;
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Close probability (%)", target);

  const probabilities = records(env.tab(region)).map(r => r["Close probability (%)"]);
  assert.deepStrictEqual(probabilities, probabilities.slice().sort((a, b) => b - a), "region tab must be sorted");
  assert.strictEqual(records(env.tab(region)).length, deals.filter(d => d.region_id === deal.region_id).length);
  assert.deepStrictEqual(others.map(n => JSON.stringify(dataRows(env.tab(n)))), before, "other regions untouched");
  const row = master(env).filter(r => r["Deal ID"] === deal.deal_id)[0];
  assert.strictEqual(row["Close probability (%)"], target);
  const linkRow = Number(/range=A(\d+)/.exec(row["Source"])[1]);
  assert.strictEqual(env.tab(region).get(linkRow, 1), deal.deal_id, "link must follow the re-sorted row");
  assert.ok(String(env.tab("All Deals").get(1, 1)).endsWith("Last updated 2026-11-29 11:11 (update took 0.0 s)"));
});

test("editing another column leaves the region tab order alone", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const order = records(env.tab(region)).map(r => r["Deal ID"]);
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Product", "Plan Premium");
  assert.deepStrictEqual(records(env.tab(region)).map(r => r["Deal ID"]), order);
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === deal.deal_id)[0]["Product"], "Plan Premium");
});

test("a note typed in the master list is saved by deal ID and follows the deal when it moves", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const startRow = master(env).filter(r => r["Deal ID"] === deal.deal_id)[0]._row;
  typeInto(env, "All Deals", startRow, "Note", "Call back on Friday");
  assert.deepStrictEqual(records(env.tab("Notes")).map(r => [r["Deal ID"], r["Note"]]), [[deal.deal_id, "Call back on Friday"]]);

  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Close probability (%)",
    deal.close_probability === "90" ? 10 : 90);
  const moved = master(env).filter(r => r["Deal ID"] === deal.deal_id)[0];
  assert.notStrictEqual(moved._row, startRow, "the deal should have moved");
  assert.strictEqual(moved["Note"], "Call back on Friday");
  assert.strictEqual(master(env).filter(r => r["Note"] !== "").length, 1, "no other deal may show the note");

  typeInto(env, "All Deals", moved._row, "Note", "Meeting booked");
  assert.deepStrictEqual(records(env.tab("Notes")).map(r => r["Note"]), ["Meeting booked"]);
  typeInto(env, "All Deals", moved._row, "Note", "");
  assert.strictEqual(env.tab("Notes").getLastRow(), 2, "a cleared note is removed");
});

test("a note that looks like a formula stays plain text", () => {
  const env = board();
  const row = master(env)[0];
  const column = columnNumber(env.tab("All Deals"), "Note");
  env.tab("All Deals").cells.set(`${row._row},${column}`, "=1+1");   // what getValues returns for text typed as '=1+1
  env.api.onEdit({ source: env.ss, range: env.tab("All Deals").getRange(row._row, column) });
  assert.strictEqual(records(env.tab("Notes"))[0]["Note"], "=1+1");
});

test("typing over the master list is undone by a rebuild", () => {
  const env = board();
  const row = master(env)[0];
  typeInto(env, "All Deals", row._row, "Account", "Something else");
  assert.strictEqual(master(env)[0]["Account"], row["Account"]);
  assert.ok(env.ss.toasts.some(t => /built from the region tabs/.test(t)));
});

test("a name typed in a new style is mapped, and an unknown name is flagged", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const official = firms[typedToFirm[deal.account_name_typed]].company_name;
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Account (as typed)", "  " + official.toUpperCase() + "  ");
  let row = master(env).filter(r => r["Deal ID"] === deal.deal_id)[0];
  assert.strictEqual(row["Account"], official);
  assert.ok(issues(env).some(i => i["Deal ID"] === deal.deal_id && i["Problem type"] === "typed_name_variant"));

  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Account (as typed)", "Nobody Holdings");
  row = master(env).filter(r => r["Deal ID"] === deal.deal_id)[0];
  assert.strictEqual(row["Account"], "Nobody Holdings");
  assert.strictEqual(row["Account type (New or Existing)"], "");
  assert.strictEqual(checks(env)["Company names not matched to a firm"].Result, "FAIL");
});

test("mistakes made while editing are each flagged", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const types = () => issues(env).filter(i => i["Deal ID"] === deal.deal_id).map(i => i["Problem type"]).sort();
  const at = () => findDeal(env, region, deal.deal_id)._row;
  typeInto(env, region, at(), "Owner", "Somebody Else");
  assert.deepStrictEqual(types(), ["unknown_owner"]);
  typeInto(env, region, at(), "Owner", people[deal.salesperson_id]);
  typeInto(env, region, at(), "Status", "Maybe");
  assert.deepStrictEqual(types(), ["unknown_status"]);
  typeInto(env, region, at(), "Status", "Open");
  typeInto(env, region, at(), "Close probability (%)", 150);
  assert.deepStrictEqual(types(), ["probability_out_of_range"]);
  typeInto(env, region, at(), "Close probability (%)", Number(deal.close_probability));
  typeInto(env, region, at(), "Other amount", "lots");
  assert.deepStrictEqual(types(), ["bad_value"]);
  typeInto(env, region, at(), "Other amount", Number(deal.other_amount));
  typeInto(env, region, at(), "Expected close date", "2026-02-30");
  assert.deepStrictEqual(types(), ["impossible_date"]);
});

test("entering a deal twice removes the second copy; a new deal is added", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const sheet = env.tab(region);
  const source = findDeal(env, region, deal.deal_id)._row, newRow = sheet.getLastRow() + 1;
  const copyRow = id => {
    for (let c = 1; c <= 21; c++) sheet.set(newRow, c, c === 1 ? id : sheet.get(source, c));
    env.api.onEdit({ source: env.ss, range: sheet.getRange(newRow, 1, 1, 21) });
  };
  const count = master(env).length;
  copyRow("D9001");
  assert.strictEqual(master(env).length, count, "the repeat must not be counted");
  assert.ok(issues(env).some(i => i["Deal ID"] === "D9001" && i["Problem type"] === "repeated_deal"));

  const at = findDeal(env, region, "D9001")._row;
  typeInto(env, region, at, "Other amount", Number(deal.other_amount) + 700);
  assert.strictEqual(master(env).length, count + 1, "once it differs it is a new deal");
  assert.ok(master(env).some(r => r["Deal ID"] === "D9001"));
});

test("a deleted row updates the board through the rows-changed trigger", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const sheet = env.tab(region), row = findDeal(env, region, deal.deal_id)._row, last = sheet.getLastRow();
  // delete the row the way Google does: the rows below move up
  for (let r = row; r <= last; r++) for (let c = 1; c <= 21; c++) {
    const next = sheet.cells.get(`${r + 1},${c}`);
    if (next === undefined) sheet.cells.delete(`${r},${c}`); else sheet.cells.set(`${r},${c}`, next);
  }
  const count = master(env).length;
  env.api.onRowsChanged({ source: env.ss, changeType: "EDIT" });
  assert.strictEqual(master(env).length, count, "other change types do nothing");
  env.api.onRowsChanged({ source: env.ss, changeType: "REMOVE_ROW" });
  assert.strictEqual(master(env).length, count - 1);
  assert.ok(!master(env).some(r => r["Deal ID"] === deal.deal_id));
});

test("switching row updates on twice leaves one trigger, and switching off removes it", () => {
  const env = board();
  env.api.turnOnRowUpdates();
  env.api.turnOnRowUpdates();
  assert.strictEqual(env.triggers.length, 1);
  env.api.turnOffRowUpdates();
  assert.strictEqual(env.triggers.length, 0);
});

test("an edit on a tab that does not feed the board changes nothing", () => {
  const env = board();
  const before = env.ss.snapshot();
  env.clock.now = "2026-12-01 09:00";
  env.api.onEdit({ source: env.ss, range: env.tab("Contacts").getRange(3, 3) });
  assert.strictEqual(env.ss.snapshot(), before);
});

test("bad settings keep the last good list and say it was not updated", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const list = JSON.stringify(dataRows(env.tab("All Deals")));
  const config = env.tab("Config");
  for (let r = 1; r <= config.getLastRow(); r++) if (config.get(r, 1) === "missing_owner") config.set(r, 2, "explode");
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Product", "Plan Premium");
  assert.strictEqual(JSON.stringify(dataRows(env.tab("All Deals"))), list);
  assert.ok(/NOT UPDATED/.test(env.tab("All Deals").get(1, 1)));
});

test("a second update while one is running does not write, and says so", () => {
  const env = board();
  const before = env.ss.snapshot();
  env.lockState.busy = true;
  env.api.refreshBoard();
  assert.strictEqual(env.ss.snapshot(), before);
  assert.ok(env.ss.toasts.some(t => /still running/.test(t)));
  env.lockState.busy = false;
  env.api.refreshBoard();
  assert.strictEqual(env.lockState.held, false, "the lock must be released");
});

test("a new region is added with settings only, no code change", () => {
  const env = board();
  const sample = env.tab(Object.values(regionNames)[0]);
  const added = env.ss.insertSheet("Gullhaven");
  for (let c = 1; c <= 21; c++) { added.set(1, c, c === 1 ? "Illustrative data" : ""); added.set(2, c, sample.get(2, c)); }
  const firm = Object.values(firms)[0];
  ["D9100", "R07", "S01", firm.company_name, "Plan Starter", "Plus", "Online", "Open", 40, "2026-11-01",
    "2027-01-15", "Basic setup", 15000, "None", 0, "None", 0, 0, "", "Not invoiced", ""]
    .forEach((v, i) => { added.formats.set(`3,${i + 1}`, i === 9 || i === 10 ? "@" : "General"); added.set(3, i + 1, v); });
  const config = env.tab("Config");
  let at = 1;
  while (config.get(at, 1) !== "[Regions]") at++;
  while (config.get(at, 1) !== "") at++;
  const last = config.getLastRow();
  for (let r = last; r >= at; r--) for (let c = 1; c <= 3; c++) {      // insert one row inside the section
    const v = config.cells.get(`${r},${c}`);
    if (v === undefined) config.cells.delete(`${r + 1},${c}`); else config.cells.set(`${r + 1},${c}`, v);
  }
  ["R07", "Gullhaven", "Yes"].forEach((v, i) => config.set(at, i + 1, v));
  const count = master(env).length;
  env.api.onEdit({ source: env.ss, range: config.getRange(at, 1, 1, 3) });
  assert.strictEqual(master(env).length, count + 1);
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === "D9100")[0]["Region"], "Gullhaven");

  // the reports follow at Refresh now: the region list, one more pipeline row, and the checks
  assert.deepStrictEqual(regionList(env), Object.values(regionNames), "an edit leaves the region list alone");
  env.api.refreshBoard();
  assert.deepStrictEqual(regionList(env), Object.values(regionNames).concat("Gullhaven"));
  assertPipeline(env, 7);
  // the weekly region table and the start tab's bars follow too, with no change to the code
  const weekly = env.tab("Weekly Comparison");
  assert.strictEqual(weekly.get(9, 6) === "" ? "" : formulaAt(weekly, 9, 6), "='Admin Lists'!$M$9");
  assert.strictEqual(weekly.get(10, 6), "Total");
  assert.strictEqual(rowTexts(weekly, 12, 1, 3).join("|"), "Deal ID|Region|Status last week", "the list moves down one row");
  const bars = [...env.tab("Start Here").cells.values()].filter(v => v && v.formula && v.formula.startsWith("=SPARKLINE(")).length;
  assert.strictEqual(bars, 7 + 6, "one bar for each of the seven regions and six products");
  assert.strictEqual(formulaAt(env.tab("Start Here"), 11, 2), `=COUNTIF('Weekly Comparison'!$A$13:$A,"?*")`);
});

/** How many filled cells of each drop-down column hold a value that is not on the list. */
function notOnList(env, sheet) {
  const header = headerOf(sheet), counts = {};
  sheet.validations.forEach(({ range, rule }) => {
    let list = rule.list;
    if (!list) {
      list = [];
      for (let r = 0; r < rule.source.nr; r++) {
        const v = rule.source.sheet.get(rule.source.r + r, rule.source.c);
        if (v !== "") list.push(String(v));
      }
    }
    const allowed = new Set(list);
    let bad = 0;
    for (let r = range.r; r <= sheet.getLastRow(); r++) {
      const v = sheet.get(r, range.c);
      if (v !== "" && !allowed.has(String(v))) bad++;
    }
    counts[header[range.c - 1]] = bad;
  });
  return counts;
}

test("typing an amount works out the deal value on the region tab and the master list", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const at = () => findDeal(env, region, deal.deal_id);
  typeInto(env, region, at()._row, "Other amount", 2500);
  const wanted = Number(deal.deal_value) - Number(deal.other_amount) + 2500;
  assert.strictEqual(at()["Deal value (calculated)"], wanted);
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === deal.deal_id)[0]["Deal value"], wanted);
  typeInto(env, region, at()._row, "Deal value (calculated)", 1);
  assert.strictEqual(at()["Deal value (calculated)"], wanted, "a typed total is replaced by the sum");
  typeInto(env, region, at()._row, "Other amount", "");
  assert.strictEqual(at()["Deal value (calculated)"], wanted - 2500, "an empty amount counts as nothing");
});

// ---------------------------------------------------------------------------
// Cell formulas on the region tabs
// ---------------------------------------------------------------------------
const VALUE = "Deal value (calculated)";
const AMOUNTS = ["setup_amount", "training_amount", "support_amount", "other_amount"];
/** The formula stored in a cell, or "" when the cell holds a typed value. */
const formulaAt = (sheet, row, column) => sheet.getRange(row, column, 1, 1).getFormulas()[0][0];
/** The formula we expect on one row, written out here rather than taken from the script. */
function expectedFormula(sheet, row) {
  const letters = ["Setup amount", "Training amount", "Support amount", "Other amount"]
    .map(h => String.fromCharCode(64 + columnNumber(sheet, h)));
  const cells = letters.map(l => l + row).join(",");
  return `=IF(COUNTA(${cells})=0,"",IF(OR(COUNT(${cells})<COUNTA(${cells}),MIN(${cells})<0),"Check amounts",SUM(${cells})))`;
}
/** Every row that should hold a formula does, and it points at its own row. */
function assertFormulasInPlace(env, region, dealCount, spare = 25) {
  const sheet = env.tab(region), column = columnNumber(sheet, VALUE);
  for (let row = 3; row < 3 + dealCount + spare; row++) {
    assert.strictEqual(formulaAt(sheet, row, column), expectedFormula(sheet, row), `${region} row ${row}`);
  }
}
const countIn = region => deals.filter(d => regionNames[d.region_id] === region).length;
/** The totals line of a region tab as { label: value }. */
function totalsLine(env, region) {
  const sheet = env.tab(region), out = {};
  [6, 8, 10].forEach(c => { out[sheet.get(1, c)] = sheet.get(1, c + 1); });
  return out;
}

test("every deal row and 25 empty rows hold the value formula, and the empty rows look empty", () => {
  const env = board();
  Object.values(regionNames).forEach(region => {
    assertFormulasInPlace(env, region, countIn(region));
    const sheet = env.tab(region), column = columnNumber(sheet, VALUE);
    assert.strictEqual(formulaAt(sheet, 3 + countIn(region) + 25, column), "", "no formula beyond the spare rows");
    for (let row = 3 + countIn(region); row < 3 + countIn(region) + 25; row++) {
      assert.strictEqual(sheet.get(row, column), "");
    }
  });
});

test("each region's totals line matches a separate sum from the CSV files", () => {
  const env = board();
  Object.values(regionNames).forEach(region => {
    const mine = deals.filter(d => regionNames[d.region_id] === region);
    const sum = test => mine.filter(test).reduce((total, d) => total + Number(d.deal_value), 0);
    const want = {
      "Won": sum(d => d.status === "Won"),
      "Open 50%+": sum(d => d.status === "Open" && Number(d.close_probability) >= 50),
      "Open <50%": sum(d => d.status === "Open" && Number(d.close_probability) < 50)
    };
    assert.deepStrictEqual(totalsLine(env, region), want, region);
    assert.ok(want["Won"] > 0 && want["Open 50%+"] > 0 && want["Open <50%"] > 0, "each total must have something to add");
  });
});

test("value and totals change as soon as an amount is typed, before any script runs", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const sheet = env.tab(region), row = findDeal(env, region, deal.deal_id)._row;
  const label = Number(deal.close_probability) >= 50 ? "Open 50%+" : "Open <50%";
  const before = totalsLine(env, region)[label];
  const masterBefore = JSON.stringify(master(env));
  sheet.set(row, columnNumber(sheet, "Other amount"), Number(deal.other_amount) + 1000);   // no trigger
  assert.strictEqual(sheet.get(row, columnNumber(sheet, VALUE)), Number(deal.deal_value) + 1000);
  assert.strictEqual(totalsLine(env, region)[label], before + 1000);
  assert.strictEqual(JSON.stringify(master(env)), masterBefore, "the master list waits for the script");
});

test("a typed-over value or total gets its formula back at the next update", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const sheet = env.tab(region), row = findDeal(env, region, deal.deal_id)._row;
  const column = columnNumber(sheet, VALUE), won = totalsLine(env, region)["Won"];
  sheet.set(1, 7, 5);
  typeInto(env, region, row, VALUE, 1);
  assert.strictEqual(formulaAt(sheet, row, column), expectedFormula(sheet, row));
  assert.strictEqual(sheet.get(row, column), Number(deal.deal_value));
  assert.strictEqual(totalsLine(env, region)["Won"], won);
});

test("an update with nothing missing does not rewrite any formula", () => {
  const env = board();
  const writes = () => Object.values(regionNames).map(r => env.tab(r).formulaWrites);
  const before = writes();
  env.api.refreshBoard();
  assert.deepStrictEqual(writes(), before);
});

test("a new deal in an empty row has its value at once, and the empty rows are topped up", () => {
  const env = board();
  const region = Object.values(regionNames)[0], sheet = env.tab(region), row = 3 + countIn(region);
  const firm = Object.values(firms)[0];
  const typed = { "Deal ID": "D9200", "Account (as typed)": firm.company_name, "Other amount": 4000,
    "Setup amount": 1500 };
  Object.keys(typed).forEach(h => sheet.set(row, columnNumber(sheet, h), typed[h]));
  assert.strictEqual(sheet.get(row, columnNumber(sheet, VALUE)), 5500, "before any script runs");
  env.api.onEdit({ source: env.ss, range: sheet.getRange(row, 1, 1, 21) });
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === "D9200")[0]["Deal value"], 5500);
  assertFormulasInPlace(env, region, countIn(region) + 1);
});

test("a deal typed far below the empty rows still gets a formula", () => {
  const env = board();
  const region = Object.values(regionNames)[0], sheet = env.tab(region), row = 3 + countIn(region) + 60;
  sheet.set(row, 1, "D9300");
  sheet.set(row, columnNumber(sheet, "Other amount"), 700);
  env.api.onEdit({ source: env.ss, range: sheet.getRange(row, 1, 1, 21) });
  // the row has no probability yet, so the sort that follows this edit moves it up to the other deals
  const found = findDeal(env, region, "D9300");
  assert.strictEqual(found._row, 3 + countIn(region));
  assert.strictEqual(found[VALUE], 700);
  assertFormulasInPlace(env, region, countIn(region) + 1);

  // and without any sort: only one amount cell is edited
  const far = found._row + 60;
  sheet.set(far, 1, "D9301");
  typeInto(env, region, far, "Other amount", 800);
  assert.strictEqual(sheet.get(far, columnNumber(sheet, VALUE)), 800);
  assert.strictEqual(formulaAt(sheet, far, columnNumber(sheet, VALUE)), expectedFormula(sheet, far));
});

test("words or a minus amount show a warning, not a wrong total", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const at = () => findDeal(env, region, deal.deal_id);
  ["about 500", -500].forEach(bad => {
    typeInto(env, region, at()._row, "Other amount", bad);
    assert.strictEqual(at()[VALUE], "Check amounts", String(bad));
    assert.ok(issues(env).some(i => i["Deal ID"] === deal.deal_id && i["Problem type"] === "bad_value"));
    assert.strictEqual(checks(env)["Deal values on the region tabs agree with the script's own sums"].Result, "PASS");
  });
  AMOUNTS.map(f => f.charAt(0).toUpperCase() + f.slice(1).replace("_", " "))
    .forEach(h => typeInto(env, region, at()._row, h, ""));
  assert.strictEqual(at()[VALUE], "", "no amounts at all leaves the value blank");
  assert.strictEqual(checks(env)["Deal values on the region tabs agree with the script's own sums"].Result, "PASS");
});

test("the value check fails when a region tab shows a different number", () => {
  const env = board();
  const rules = env.config.rules;
  const deal = { deal_id: "D1", region_id: "R01", region_name: "x", row: 3, sheet_id: 1, salesperson_id: "S01",
    account_name_typed: "A", product: "p", package_tier: "q", status: "Open", close_probability: 40,
    created_date: "2026-01-01", expected_close_date: "2027-01-01", setup_choice: "None", setup_amount: 0,
    training_choice: "None", training_amount: 0, support_choice: "None", support_amount: 0, other_amount: 900,
    billing_status: "Not invoiced", invoice_number: "" };
  const wrong = shown => env.api.buildBoard_({ rules, sort: env.config.sort, problems: env.config.problems,
    today: "2026-11-24", deals: [Object.assign({}, deal, { shown_value: shown })], accounts: [], nameMap: [],
    salespeople: [], notes: {} }).wrongValues;
  assert.strictEqual(wrong(900), 0);
  assert.strictEqual(wrong(899), 1);
  assert.strictEqual(wrong(""), 1);
  assert.strictEqual(wrong("Check amounts"), 1);
});

test("sorting keeps every formula pointing at its own row", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Close probability (%)",
    deal.close_probability === "90" ? 10 : 90);
  assertFormulasInPlace(env, region, countIn(region));
  const byId = Object.fromEntries(deals.map(d => [d.deal_id, Number(d.deal_value)]));
  records(env.tab(region)).forEach(r => assert.strictEqual(r[VALUE], byId[r["Deal ID"]], r["Deal ID"]));
});

test("a new split limit in Config changes the totals line, with no code change", () => {
  const env = board();
  const region = Object.values(regionNames)[0], config = env.tab("Config");
  let row = 1;
  while (config.get(row, 1) !== "likely_probability") row++;
  config.set(row, 2, "80");
  env.api.onEdit({ source: env.ss, range: config.getRange(row, 2, 1, 1) });
  const want = deals.filter(d => regionNames[d.region_id] === region && d.status === "Open"
    && Number(d.close_probability) >= 80).reduce((total, d) => total + Number(d.deal_value), 0);
  assert.strictEqual(totalsLine(env, region)["Open 80%+"], want);
});

/** A stopwatch that moves one second each time it is read. */
const tickingClock = env => require("vm").runInContext("(() => { let t = 0; Date.now = () => (t += 1000); })()", env.context);
const bannerNote = env => env.tab("All Deals").notes["1,1"];

test("the banner says how long the update took, and its note times each part", () => {
  const env = board();
  tickingClock(env);
  env.api.refreshBoard();
  assert.ok(String(env.tab("All Deals").get(1, 1)).endsWith("(full rebuild took 22.0 s)"), env.tab("All Deals").get(1, 1));
  const reportTabs = ["Admin Lists", "Pipeline Summary", "Closed Won", "Renewals", "Delivery Tracker",
    "Monthly Results", "Monthly Leaderboard", "New Client Ranking", "Sales by Product", "Account Summary",
    "Account View", "Hierarchy", "Weekly Comparison", "Lead Routing", "Start Here"];
  assert.deepStrictEqual(bannerNote(env).split("\n"), ["Time taken by the last update:",
    "Checking the settings: 1.0 s", "Reading the tabs: 1.0 s", "Working out the list: 1.0 s",
    "Writing the master list (900 rows rewritten): 1.0 s", "Writing the issue list (41 rows rewritten): 1.0 s",
    "Reports: reading their lists: 1.0 s"].concat(reportTabs.map(name => `Report ${name}: 1.0 s`), [
    "All reports together (the report lines above, added up): 16.0 s",
    "Writing the check list (27 rows rewritten): 1.0 s"]));
});

/** What the script asks the pretend Sheet for while it builds the reports and checks. */
function watchReportReads(env, work) {
  const proto = Object.getPrototypeOf(env.tab("All Deals").getRange(1, 1));
  const originals = {}, seen = { reads: 0, readsAfterWrite: 0, reportCheckReads: 0 };
  let inside = false, wrote = false;
  const wrap = (name, before) => {
    originals[name] = proto[name];
    proto[name] = function (...args) { before(this); return originals[name].apply(this, args); };
  };
  ["getValues", "getValue", "getFormulas"].forEach(name => wrap(name, range => {
    if (inside) { seen.reads++; if (wrote) seen.readsAfterWrite++; }
    if (range.sheet.getName() === "Checks" && range.r + range.nr - 1 >= 12) seen.reportCheckReads++;
  }));
  ["setValues", "setValue", "setFormula", "setFormulas", "clearContent"].forEach(name =>
    wrap(name, () => { if (inside) wrote = true; }));
  const place = env.context.placeReports_;
  env.context.placeReports_ = (...args) => {
    inside = true;
    try { return place(...args); } finally { inside = false; }
  };
  try { work(); } finally {
    Object.assign(proto, originals);
    env.context.placeReports_ = place;
  }
  return seen;
}

test("the reports read each list once, before writing, and never read their check results", () => {
  const env = board();
  const seen = watchReportReads(env, () => env.api.refreshBoard());
  assert.strictEqual(seen.readsAfterWrite, 0, JSON.stringify(seen));
  assert.strictEqual(seen.reportCheckReads, 0, JSON.stringify(seen));
  // heading rows, lists and the month or firm on each picker, each read once
  assert.strictEqual(seen.reads, 19, JSON.stringify(seen));
});

test("the timing note says 1 row, and 0 rows or more than one say rows", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Invoice number", "INV-X");
  assert.ok(bannerNote(env).includes("Writing the master list (1 row rewritten):"), bannerNote(env));
  assert.ok(bannerNote(env).includes("Writing the issue and check lists (0 rows rewritten):"), bannerNote(env));
  assert.ok(!/\b1 rows\b/.test(bannerNote(env)));
});

test("after a hand edit the timings start with the work done before the rebuild", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  tickingClock(env);
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Invoice number", "INV-X");
  assert.strictEqual(bannerNote(env).split("\n")[1], "Starting and sorting: 1.0 s");
  assert.ok(String(env.tab("All Deals").get(1, 1)).endsWith("(update took 6.0 s)"));
});

const written = env => ["All Deals", "Issues", "Checks"].map(name => env.tab(name).rowsWritten);
const since = (env, before) => written(env).map((n, i) => n - before[i]);

test("an update with no change writes no list rows", () => {
  const env = board();
  const before = written(env);
  env.api.onRowsChanged({ source: env.ss, changeType: "REMOVE_ROW" });
  assert.deepStrictEqual(since(env, before), [0, 0, 0]);
});

test("changing one detail rewrites only that deal's row in the master list", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const before = written(env);
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Invoice number", "INV-X");
  assert.deepStrictEqual(since(env, before), [1, 0, 0]);
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === deal.deal_id)[0]["Invoice number"], "INV-X");
});

/** Everything the three built lists show, without the banner rows. */
const lists = env => JSON.stringify(["All Deals", "Issues", "Checks"].map(name => dataRows(env.tab(name))));

test("writing only changed rows gives the same lists as writing everything again", () => {
  const env = board();
  const picked = deals.filter(d => d.status === "Open" && !planted.some(k => k.deal_id === d.deal_id));
  const first = picked[0], second = picked[picked.length - 1];
  const edit = (deal, header, value) => {
    const region = regionNames[deal.region_id];
    typeInto(env, region, findDeal(env, region, deal.deal_id)._row, header, value);
  };
  const same = step => {
    const quick = lists(env);
    env.api.refreshBoard();
    assert.strictEqual(quick, lists(env), "the lists differ after: " + step);
  };
  const noteRow = master(env).filter(r => r["Deal ID"] === second.deal_id)[0]._row;
  const noteColumn = columnNumber(env.tab("All Deals"), "Note");
  env.tab("All Deals").cells.set(`${noteRow},${noteColumn}`, "=keep me");   // text typed as '=keep me
  env.api.onEdit({ source: env.ss, range: env.tab("All Deals").getRange(noteRow, noteColumn) });
  edit(first, "Other amount", 90000);
  same("an amount that moves the deal up the list");
  edit(second, "Close probability (%)", second.close_probability === "90" ? 10 : 90);
  same("a probability change that re-sorts a region tab");
  edit(first, "Account (as typed)", "Nobody Known");
  same("an unknown name, which adds an issue");
  edit(first, "Account (as typed)", first.account_name_typed);
  same("the name put back, which removes the issue");

  const region = regionNames[first.region_id], sheet = env.tab(region), count = master(env).length;
  const row = findDeal(env, region, first.deal_id)._row, last = sheet.getLastRow();
  for (let r = row; r <= last; r++) for (let c = 1; c <= 21; c++) {      // delete the row: rows below move up
    const next = sheet.cells.get(`${r + 1},${c}`);
    if (next === undefined) sheet.cells.delete(`${r},${c}`); else sheet.cells.set(`${r},${c}`, next);
  }
  env.api.onRowsChanged({ source: env.ss, changeType: "REMOVE_ROW" });
  assert.strictEqual(master(env).length, count - 1, "no old row may be left at the bottom");
  assert.strictEqual(env.tab("All Deals").getLastRow(), 2 + count - 1);
  same("a deleted row, which makes the list shorter");
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === second.deal_id)[0]["Note"], "=keep me");
});

test("Refresh now writes every row again, so it repairs a damaged list", () => {
  const env = board();
  const before = written(env), good = lists(env);
  env.tab("All Deals").set(5, columnNumber(env.tab("All Deals"), "Account"), "scribble");
  env.api.refreshBoard();
  assert.strictEqual(since(env, before)[0], 900);
  assert.strictEqual(lists(env), good);
});

test("saving a note does not change the time of an older note", () => {
  const env = board();
  const rows = master(env);
  typeInto(env, "All Deals", rows[0]._row, "Note", "first");
  const notes = env.tab("Notes");
  const held = new Date("2026-11-29T00:00:00Z");     // a Sheet turns a typed time into a real date
  notes.cells.set("3,3", held);
  typeInto(env, "All Deals", rows[1]._row, "Note", "second");
  assert.strictEqual(notes.cells.get("3,3"), held);
  assert.deepStrictEqual(records(notes).map(r => r["Note"]), ["first", "second"]);

  // clearing the first note moves the second one up, so its row is written again
  const later = new Date("2026-11-30T00:00:00Z");
  notes.cells.set("4,3", later);
  typeInto(env, "All Deals", rows[0]._row, "Note", "");
  assert.deepStrictEqual(records(notes).map(r => r["Note"]), ["second"]);
  assert.strictEqual(notes.cells.get("3,3"), later);
});

test("an add-on or billing entry that does not agree is flagged", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const types = () => issues(env).filter(i => i["Deal ID"] === deal.deal_id).map(i => i["Problem type"]);
  const at = () => findDeal(env, region, deal.deal_id)._row;
  const bought = ["Setup", "Training", "Support"].filter(h => deal[h.toLowerCase() + "_choice"] !== "None")[0];
  typeInto(env, region, at(), bought, "None");
  assert.deepStrictEqual(types(), ["addon_mismatch"]);
  typeInto(env, region, at(), bought, deal[bought.toLowerCase() + "_choice"]);
  assert.deepStrictEqual(types(), []);
  typeInto(env, region, at(), "Billing status", "Paid");
  assert.deepStrictEqual(types(), ["billing_mismatch"]);
});

test("every drop-down reads its choices from an admin tab", () => {
  const env = board();
  const sources = sheet => Object.fromEntries(sheet.validations.map(v => [String(sheet.get(2, v.range.c)),
    v.rule.source.sheet.getName() + " > " + v.rule.source.sheet.get(2, v.rule.source.c)]));
  const lists = name => "Admin Lists > " + name;
  assert.deepStrictEqual(sources(env.tab(Object.values(regionNames)[0])), {
    "Owner": "Salespeople > Salesperson name", "Account (as typed)": "Accounts > Company name",
    "Product": "Products > Product name", "Package tier": lists("Package tier"),
    "Delivery site": lists("Delivery site"), "Status": lists("Status"),
    "Close probability (%)": lists("Close probability (%)"), "Setup": lists("Setup"),
    "Training": lists("Training"), "Support": lists("Support"), "Billing status": lists("Billing status") });
  assert.deepStrictEqual(sources(env.tab("Delivery Tracker")), {
    "Admin owner": lists("Delivery owner"), "Delivery status": lists("Delivery status") });
  assert.deepStrictEqual(sources(env.tab("Accounts")), { "Account type": lists("Account type") });
  ["Delivery Tracker", "Accounts"].forEach(name =>
    assert.ok(Object.values(notOnList(env, env.tab(name))).every(n => n === 0), name + " must have no flags"));
});

test("a choice added on the admin lists tab is inside its drop-down's list", () => {
  const env = board();
  const region = env.tab(Object.values(regionNames)[0]);
  const rule = region.validations.filter(v => region.get(2, v.range.c) === "Package tier")[0].rule;
  const row = 3 + table("admin_lists.csv").filter(r => r.package_tier !== "").length;
  env.tab("Admin Lists").set(row, rule.source.c, "Extra tier");
  assert.ok(rule.source.r <= row && row < rule.source.r + rule.source.nr, "the list must reach the new row");
});

test("each region tab has eleven drop-down lists, and only the planted name variants are flagged", () => {
  const env = board();
  const total = {};
  Object.values(regionNames).forEach(name => {
    const sheet = env.tab(name);
    assert.strictEqual(sheet.validations.length, 11, name);
    assert.ok(sheet.validations.every(v => v.rule.allowInvalid === true), "drop-downs must warn, never block");
    Object.entries(notOnList(env, sheet)).forEach(([heading, n]) => { total[heading] = (total[heading] || 0) + n; });
  });
  const variants = planted.filter(k => k.problem_type === "typed_name_variant").length;
  assert.deepStrictEqual(total, { "Owner": 0, "Account (as typed)": variants, "Product": 0, "Package tier": 0,
    "Delivery site": 0, "Status": 0, "Close probability (%)": 0, "Setup": 0, "Training": 0, "Support": 0,
    "Billing status": 0 });
});

test("highlight rules point at the right columns", () => {
  const env = board();
  const letter = (sheet, heading) => String.fromCharCode(64 + columnNumber(sheet, heading));
  const region = env.tab(Object.values(regionNames)[0]);
  [region, env.tab("All Deals")].forEach(sheet => {
    const status = letter(sheet, "Status"), probability = letter(sheet, "Close probability (%)");
    const formulas = sheet.rules.map(r => r.formula);
    assert.ok(formulas.includes(`=$${status}3="Won"`), sheet.name + " won rule");
    assert.ok(formulas.includes(`=AND(ISNUMBER($${probability}3),$${probability}3>=70)`), sheet.name + " high rule");
    sheet.rules.forEach(rule => {
      const used = /\$([A-Z]+)3/.exec(rule.formula)[1];
      assert.strictEqual(String.fromCharCode(64 + rule.ranges[0].c), used, sheet.name + " " + rule.formula);
    });
  });
  assert.ok(region.rules[0].formula.includes("INDIRECT(\"'Issues'!$A$3:$A\")"), "problem deals are looked up on Issues");
  const checksSheet = env.tab("Checks");
  assert.ok(checksSheet.rules.some(r => r.formula === '=$D3="FAIL"'));
  assert.ok(env.tab("Delivery Tracker").rules.some(r => r.formula.includes('<"2026-11-24"')), "overdue deliveries");
});

test("every tab gets a colour, and applying the look again does not pile up rules", () => {
  const env = board();
  assert.deepStrictEqual(env.ss.getSheets().filter(s => !s.tabColor).map(s => s.name), []);
  const shape = () => JSON.stringify(env.ss.getSheets().map(s => [s.name, s.tabColor, s.rules.length,
    s.bandings.length, s.validations.length, s.hidden]));
  const before = shape();
  env.api.applyLook();
  assert.strictEqual(shape(), before);
  assert.strictEqual(env.tab("All Deals").bandings.length, 1);
  assert.strictEqual(env.ss.timeZone, "Australia/Melbourne");
});

test("the list stays formatted after an edit rebuilds it", () => {
  const env = board();
  const rules = env.tab("All Deals").rules.length;
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Close probability (%)",
    deal.close_probability === "90" ? 10 : 90);
  assert.strictEqual(env.tab("All Deals").rules.length, rules);
  assert.strictEqual(env.tab(region).validations.length, 11);
});

test("a wrong colour or an unknown tab in the Look settings is caught", () => {
  const env = board();
  const copy = () => JSON.parse(JSON.stringify(env.api.readConfig_(env.ss)));
  let cfg = copy(); cfg.look.good_fill = "green";
  assert.ok(/good_fill/.test(env.api.validateConfig_(cfg, env.ss).join(" ")));
  cfg = copy(); cfg.look.tabs_deals = "master,nothing_here";
  assert.ok(/nothing_here/.test(env.api.validateConfig_(cfg, env.ss).join(" ")));
});

test("real calendar days and plain names are judged correctly", () => {
  const { api } = makeEnv();
  assert.strictEqual(api.realDay_("2028-02-29"), "2028-02-29");
  ["2026-02-29", "2026-06-31", "2026-13-01", "31/01/2026", ""].forEach(bad => assert.strictEqual(api.realDay_(bad), null, bad));
  assert.strictEqual(api.normaliseName_("  Alpha   Works PTY. LTD. ", "Pty Ltd"), "alpha works");
});

// ---------------------------------------------------------------------------
// Report tabs. Offline we check what each formula points at. Only a real Google
// Sheet can work the formulas out; tests/expected_reports.py has the answers.
// ---------------------------------------------------------------------------
const REPORT_TABS = ["Pipeline Summary", "Closed Won", "Renewals", "Delivery Tracker", "Monthly Results",
  "Monthly Leaderboard", "New Client Ranking", "Sales by Product", "Account Summary", "Account View", "Hierarchy",
  "Weekly Comparison", "Lead Routing", "Start Here"];

const letterOf = n => (n > 26 ? letterOf(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
/** The master list column with this heading, as a formula writes it. */
function inMaster(env, heading) {
  const column = columnNumber(env.tab("All Deals"), heading);
  assert.ok(column > 0, "no master column " + heading);
  const letter = letterOf(column);
  return `'All Deals'!$${letter}$3:$${letter}`;
}
/** Every master list column a formula reads, turned back into headings, in order. */
const masterHeadingsIn = (env, formula) => [...formula.matchAll(/'All Deals'!\$([A-Z]+)\$3:\$\1(?![A-Z])/g)]
  .map(m => String(env.tab("All Deals").get(2, [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0))));
const rowTexts = (sheet, row, from, count) => [...Array(count).keys()].map(i => String(sheet.get(row, from + i)));

/** The region names the script copied to the admin lists tab. */
function regionList(env) {
  const sheet = env.tab("Admin Lists"), column = columnNumber(sheet, "Region (from Config)");
  assert.ok(column > 0, "the region list is missing");
  const out = [];
  for (let row = 3; sheet.get(row, column) !== ""; row++) out.push(sheet.get(row, column));
  return out;
}

/** One pipeline row per region reading the region list, then the total row, then nothing. */
function assertPipeline(env, count) {
  const sheet = env.tab("Pipeline Summary");
  const listColumn = letterOf(columnNumber(env.tab("Admin Lists"), "Region (from Config)"));
  const region = inMaster(env, "Region"), status = inMaster(env, "Status"), value = inMaster(env, "Deal value");
  const probability = inMaster(env, "Close probability (%)");
  for (let row = 3; row < 3 + count; row++) {
    assert.deepStrictEqual([1, 2, 3, 4].map(c => formulaAt(sheet, row, c)), [
      `='Admin Lists'!${listColumn}${row}`,
      `=COUNTIFS(${region},$A${row},${status},"Open")`,
      `=SUMIFS(${value},${region},$A${row},${status},"Open")`,
      `=SUMPRODUCT((${region}=$A${row})*(${status}="Open"),${value},${probability})/100`], "pipeline row " + row);
  }
  const total = 3 + count, last = total - 1;
  assert.strictEqual(sheet.get(total, 1), "Total");
  assert.deepStrictEqual([2, 3, 4].map(c => formulaAt(sheet, total, c)),
    [`=SUM(B3:B${last})`, `=SUM(C3:C${last})`, `=SUM(D3:D${last})`]);
  assert.strictEqual(sheet.getLastRow(), total, "nothing may be left under the total row");
  const checksSheet = env.tab("Checks"), actual = columnNumber(checksSheet, "Actual");
  assert.strictEqual(formulaAt(checksSheet, 12, actual), `='Pipeline Summary'!B${total}`);
  assert.strictEqual(formulaAt(checksSheet, 13, actual), `='Pipeline Summary'!C${total}`);
}

/** Change one value in a Config section and let the edit trigger run. */
function setConfig(env, name, value, column = 2) {
  const config = env.tab("Config");
  let row = 1;
  while (config.get(row, 1) !== name) {
    row++;
    assert.ok(row <= config.getLastRow(), "no Config row " + name);
  }
  config.set(row, column, value);
  env.api.onEdit({ source: env.ss, range: config.getRange(row, column, 1, 1) });
}

test("setup puts the region list and the pipeline formulas in place", () => {
  const env = board();
  assert.deepStrictEqual(regionList(env), Object.values(regionNames));
  assert.deepStrictEqual(rowTexts(env.tab("Pipeline Summary"), 2, 1, 4),
    ["Region", "Open deals", "Open value", "Open value x probability"]);
  assertPipeline(env, 6);
});

test("the won deal report reads the right master columns, newest close date first", () => {
  const env = board();
  const sheet = env.tab("Closed Won"), formula = formulaAt(sheet, 3, 1);
  const wanted = ["Deal ID", "Region", "Owner", "Account", "Account type (New or Existing)", "Product", "Deal value",
    "Expected close date", "Billing status"];
  assert.deepStrictEqual(masterHeadingsIn(env, formula), wanted.concat("Status"));
  assert.ok(formula.startsWith("=IFNA(SORT(FILTER({"), formula);
  assert.ok(formula.endsWith(`,${inMaster(env, "Status")}="Won"),8,FALSE,1,TRUE),"")`), formula);
  assert.deepStrictEqual(rowTexts(sheet, 2, 1, 9), ["Deal ID", "Region", "Owner", "Account", "Account type",
    "Product", "Deal value", "Close date", "Billing status"]);
  assert.strictEqual(sheet.getLastRow(), 3, "one formula fills the whole report");
});

test("the renewal report matches contracts by deal ID and uses the 90 day window", () => {
  const env = board();
  const sheet = env.tab("Renewals"), formula = formulaAt(sheet, 3, 1);
  const delivery = env.tab("Delivery Tracker");
  const inDelivery = heading => {
    const letter = letterOf(columnNumber(delivery, heading));
    return `'Delivery Tracker'!$${letter}$3:$${letter}`;
  };
  assert.ok(formula.includes(`VLOOKUP(${inMaster(env, "Deal ID")},{${inDelivery("Deal ID")},`
    + `${inDelivery("Contract end date")}},2,FALSE)`), formula);
  assert.ok(formula.includes(`DATEVALUE(end_dates)-DATE(2026,11,24)`), formula);
  assert.ok(formula.includes(`,end_dates>="2026-11-24",end_dates<=TEXT(DATE(2026,11,24)+90,"yyyy-mm-dd")),1,TRUE,3,TRUE)`),
    formula);
  assert.ok(formula.includes(`{end_dates,days_to_end,${inMaster(env, "Deal ID")},${inMaster(env, "Region")},`
    + `${inMaster(env, "Owner")},${inMaster(env, "Account")},${inMaster(env, "Product")},${inMaster(env, "Deal value")}}`),
    formula);
  assert.deepStrictEqual(rowTexts(sheet, 2, 1, 8),
    ["Contract end", "Days left", "Deal ID", "Region", "Owner", "Account", "Product", "Deal value"]);
});

test("the delivery tab keeps its typed columns and gains calculated ones beside them", () => {
  const env = board();
  const sheet = env.tab("Delivery Tracker");
  const csv = readCsv("won_deal_details.csv");
  dataRows(sheet).forEach((row, i) => assert.deepStrictEqual(row.slice(0, 6), csv[i + 1], "typed row " + (i + 1)));
  assert.deepStrictEqual(rowTexts(sheet, 2, 7, 9), ["Region (calculated)", "Account (calculated)",
    "Deal value (calculated)", "Deal status (calculated)", "Overdue (calculated)", "",
    "Won, not on this tab (calculated)", "Missing: region", "Missing: account"]);
  ["Region", "Account", "Deal value", "Status"].forEach((heading, i) => {
    assert.strictEqual(formulaAt(sheet, 3, 7 + i), `=ARRAYFORMULA(IF($A$3:$A="","",IFNA(VLOOKUP($A$3:$A,`
      + `{${inMaster(env, "Deal ID")},${inMaster(env, heading)}},2,FALSE),"")))`, heading);
  });
  assert.strictEqual(formulaAt(sheet, 3, 11),
    `=ARRAYFORMULA(IF(($A$3:$A<>"")*($E$3:$E<>"")*($F$3:$F<>"Done")*($E$3:$E<"2026-11-24"),"Overdue",""))`);
  assert.strictEqual(formulaAt(sheet, 3, 13), `=IFNA(SORT(FILTER({${inMaster(env, "Deal ID")},${inMaster(env, "Region")},`
    + `${inMaster(env, "Account")}},${inMaster(env, "Status")}="Won",COUNTIF($A$3:$A,${inMaster(env, "Deal ID")})=0),1,TRUE),"")`);
  const line = {};
  for (let c = 6; c <= 15; c += 2) line[sheet.get(1, c)] = formulaAt(sheet, 1, c + 1);
  assert.deepStrictEqual(line, {
    "Done": `=COUNTIF($F$3:$F,"Done")`, "In progress": `=COUNTIF($F$3:$F,"In progress")`,
    "Not started": `=COUNTIF($F$3:$F,"Not started")`, "Overdue": `=COUNTIF($K$3:$K,"Overdue")`,
    "Won, not on this tab": `=COUNTIF($M$3:$M,"?*")` });
  assert.ok(String(sheet.get(1, 1)).startsWith("Illustrative data"));
});

test("eighteen report checks sit under the nine list checks, each comparing its own row", () => {
  const env = board();
  const sheet = env.tab("Checks");
  const rows = records(sheet).slice(9);
  const names = ["Pipeline total counts every open deal on the master list",
    "Pipeline total value equals the open value on the master list", "Won deal report lists every won deal",
    "Won deal report value equals the won value on the master list",
    "Renewal report lists every won contract that ends in the window",
    "Every won deal has a delivery row or is listed as missing",
    "Month report: counted and left-out won deals add up to every won deal",
    "Month report: counted and left-out values add up to the won value",
    "Month report: counted and left-out new account wins add up to all of them",
    "The product columns add up to the won value",
    "Both rankings list every salesperson for the chosen month",
    "Account summary: the firms add up to the won value",
    "Account summary: the firms add up to the open value",
    "Account view: the chosen firm agrees with the account summary",
    "Parent groups: the groups and the other firms add up to the won value",
    "Weekly comparison: the region table adds up to the change counts",
    "Weekly comparison: this week's open value agrees with the pipeline",
    "Lead routing: every lead has a result"];
  assert.deepStrictEqual(rows.map(r => r.Check), names);
  for (let row = 12; row < 30; row++) {
    assert.strictEqual(formulaAt(sheet, row, 4), `=IF(B${row}=C${row},"PASS","FAIL")`);
    assert.ok(formulaAt(sheet, row, 2).startsWith("=") && formulaAt(sheet, row, 3).startsWith("="), "row " + row);
  }
  assert.strictEqual(formulaAt(sheet, 14, 3), `=COUNTIF('Closed Won'!$A$3:$A,"?*")`);
  assert.strictEqual(formulaAt(sheet, 15, 3), `=SUM('Closed Won'!$G$3:$G)`);
  assert.strictEqual(formulaAt(sheet, 16, 3), `=COUNTIF(Renewals!$C$3:$C,"?*")`);
});

/** Everything stored on the tabs a deal edit must leave alone, plus the report check rows. */
function reportCells(env) {
  const stored = name => [...env.tab(name).cells.entries()].sort();
  const checkRows = stored("Checks").filter(([key]) => Number(key.split(",")[0]) >= 12);
  return JSON.stringify(REPORT_TABS.concat("Admin Lists").map(stored).concat([checkRows]));
}

test("a normal deal edit touches no report tab and no report check", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const before = reportCells(env);
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Close probability (%)",
    deal.close_probability === "90" ? 10 : 90);
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Other amount", 1234);
  env.api.onRowsChanged({ source: env.ss, changeType: "REMOVE_ROW" });
  typeInto(env, "All Deals", 3, "Note", "hello");
  assert.strictEqual(reportCells(env), before);
  assert.ok(!bannerNote(env).includes("report"), bannerNote(env));
});

test("Refresh now repairs report formulas and headings that were typed over or deleted", () => {
  const env = board();
  const good = reportCells(env);
  env.tab("Closed Won").set(3, 1, "oops");
  env.tab("Closed Won").set(40, 3, "typed in the way");
  env.tab("Pipeline Summary").set(2, 1, "");
  env.tab("Pipeline Summary").set(5, 3, 12);
  env.tab("Renewals").set(3, 1, "");
  env.tab("Delivery Tracker").set(3, 11, "x");
  env.tab("Delivery Tracker").set(1, 7, 99);
  env.tab("Admin Lists").set(4, columnNumber(env.tab("Admin Lists"), "Region (from Config)"), "wrong");
  env.tab("Checks").set(14, 3, 454);
  env.api.refreshBoard();
  assert.strictEqual(reportCells(env), good);
});

test("a changed renewal window or status word in Config reaches the report formulas at Refresh now", () => {
  const env = board();
  setConfig(env, "renewal_window_days", "30");
  setConfig(env, "delivery_done", "Finished");
  env.api.refreshBoard();
  assert.ok(formulaAt(env.tab("Renewals"), 3, 1).includes("DATE(2026,11,24)+30,"));
  assert.ok(formulaAt(env.tab("Checks"), 16, 2).includes("DATE(2026,11,24)+30,"));
  assert.ok(formulaAt(env.tab("Delivery Tracker"), 3, 11).includes('<>"Finished")'));
});

test("switching a region off takes its row out of the pipeline report at Refresh now", () => {
  const env = board();
  setConfig(env, "R06", "No", 3);
  env.api.refreshBoard();
  assert.deepStrictEqual(regionList(env), Object.values(regionNames).slice(0, 5));
  assertPipeline(env, 5);
});

test("moving a master list column in Config moves the report formulas with it", () => {
  const env = board();
  const config = env.tab("Config");
  let row = 1;
  while (config.get(row, 1) !== "region_name") row++;
  const first = [config.get(row, 1), config.get(row, 2)], second = [config.get(row + 1, 1), config.get(row + 1, 2)];
  [second, first].forEach((pair, i) => pair.forEach((v, c) => config.set(row + i, c + 1, v)));
  env.api.onEdit({ source: env.ss, range: config.getRange(row, 1, 2, 2) });
  assert.strictEqual(env.tab("All Deals").get(2, 2), "Owner");
  env.api.refreshBoard();
  assertPipeline(env, 6);
  assert.deepStrictEqual(masterHeadingsIn(env, formulaAt(env.tab("Closed Won"), 3, 1)).slice(0, 3),
    ["Deal ID", "Region", "Owner"]);
});

test("a problem on a report tab does not stop the master list from updating", () => {
  const env = board();
  env.tab("Delivery Tracker").set(2, 3, "Ends");
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  env.tab(region).set(findDeal(env, region, deal.deal_id)._row,
    columnNumber(env.tab(region), "Invoice number"), "INV-Y");
  env.clock.now = "2026-12-02 08:00";
  const message = env.api.refreshBoard();
  assert.ok(String(env.tab("All Deals").get(1, 1)).includes("Last updated 2026-12-02 08:00"));
  assert.strictEqual(master(env).filter(r => r["Deal ID"] === deal.deal_id)[0]["Invoice number"], "INV-Y");
  assert.ok(env.ss.toasts.some(t => /report tabs were not: .*contract_end_date/.test(t)), env.ss.toasts.join(" | "));
  const failed = records(env.tab("Checks")).slice(9);
  assert.deepStrictEqual(failed.map(r => [r.Check, r.Result]), [["The report tabs could be built", "FAIL"]]);
  assert.ok(bannerNote(env).includes("Reports: stopped by a problem: "), bannerNote(env));
});

// ---------------------------------------------------------------------------
// Sales result reports. Offline we check rows, references and what formulas read.
// ---------------------------------------------------------------------------
const targets = readCsv("targets.csv").slice(1);
const targetMonths = [...new Set(targets.map(r => r[1]))].sort();
const salespeople = table("salespeople.csv");
const products = table("products.csv");
const wholeColumn = letter => `$${letter}$3:$${letter}`;
const formulasAt = (sheet, row, columns) => columns.map(c => formulaAt(sheet, row, c));

/** One row per month and salesperson, each pointing at its own person. */
function assertMonthRows(env, people, months) {
  const sheet = env.tab("Monthly Results");
  let row = 3;
  months.forEach(month => {
    for (let n = 0; n < people; n++, row++) {
      assert.strictEqual(sheet.get(row, 1), month, "month on row " + row);
      assert.strictEqual(formulaAt(sheet, row, 2), `=Salespeople!$B$${3 + n}`, "name on row " + row);
      assert.strictEqual(formulaAt(sheet, row, 4), `=COUNTIFS($Q$3:$Q,$B${row}&" | "&$A${row})`, "wins on row " + row);
    }
  });
  assert.strictEqual(sheet.get(row, 1), "", "nothing under the last month");
  assert.strictEqual(formulaAt(sheet, row, 4), "");
}

test("the results by month have one row for each salesperson and target month", () => {
  const env = board();
  const sheet = env.tab("Monthly Results");
  assert.strictEqual(targetMonths.length, 12);
  assert.deepStrictEqual(rowTexts(sheet, 2, 1, 9), ["Month", "Salesperson", "Region", "Wins", "Won value", "Target",
    "% of target", "New account wins", "New account won value"]);
  assertMonthRows(env, salespeople.length, targetMonths);
  const list = letterOf(columnNumber(env.tab("Admin Lists"), "Region ID (from Config)"));
  const name = letterOf(columnNumber(env.tab("Admin Lists"), "Region (from Config)"));
  const key = `$B4&" | "&$A4`;
  assert.deepStrictEqual(formulasAt(sheet, 4, [3, 5, 6, 7, 8, 9]), [
    `=IFNA(VLOOKUP(Salespeople!$C$4,'Admin Lists'!$${list}$3:$${name},2,FALSE),"")`,
    `=SUMIFS($U$3:$U,$Q$3:$Q,${key})`,
    `=SUMPRODUCT((Targets!$A$3:$A=Salespeople!$A$4)*(Targets!$B$3:$B=$A4),Targets!$C$3:$C)`,
    `=IFERROR($E4/$F4,"")`,
    `=COUNTIFS($Q$3:$Q,${key},$T$3:$T,"New")`,
    `=SUMIFS($U$3:$U,$Q$3:$Q,${key},$T$3:$T,"New")`]);
});

test("one formula lists the won deals that have a real close date, from the right master columns", () => {
  const env = board();
  const sheet = env.tab("Monthly Results"), formula = formulaAt(sheet, 3, 17);
  assert.deepStrictEqual(masterHeadingsIn(env, formula), ["Expected close date", "Owner", "Owner",
    "Account type (New or Existing)", "Deal value", "Status"]);
  assert.ok(formula.includes(`TEXT(DATE(VALUE(MID(close_date,1,4)),VALUE(MID(close_date,6,2)),`
    + `VALUE(MID(close_date,9,2))),"yyyy-mm-dd")=close_date,FALSE)`), formula);
  assert.ok(formula.endsWith(`,${inMaster(env, "Status")}="Won",real_date),""))`), formula);
  assert.deepStrictEqual(rowTexts(sheet, 2, 17, 5), ["Salesperson and month (calculated)", "Salesperson (calculated)",
    "Month (calculated)", "Account type (calculated)", "Deal value (calculated)"]);
});

test("a block beside the months shows what is counted and what is left out", () => {
  const env = board();
  const sheet = env.tab("Monthly Results");
  assert.deepStrictEqual([3, 4, 5, 6, 7].map(row => sheet.get(row, 11)), ["Counted in the monthly table",
    "Left out: no real close date", "Left out: owner not on the salesperson list",
    "Left out: month with no target", "All won deals on the master list"]);
  assert.deepStrictEqual(formulasAt(sheet, 3, [12, 13, 14, 15]),
    ["D", "E", "H", "I"].map(c => `=SUM(${wholeColumn(c)})`));
  assert.strictEqual(formulaAt(sheet, 4, 12), `=COUNTIFS(${inMaster(env, "Status")},"Won")-COUNTIF($Q$3:$Q,"?*")`);
  assert.strictEqual(formulaAt(sheet, 5, 12), `=SUMPRODUCT(($Q$3:$Q<>"")*(COUNTIF(Salespeople!$B$3:$B,$R$3:$R)=0))`);
  assert.strictEqual(formulaAt(sheet, 6, 13), `=SUMPRODUCT(($Q$3:$Q<>"")*(COUNTIF(Salespeople!$B$3:$B,$R$3:$R)>0)`
    + `*ISNA(MATCH($S$3:$S,Targets!$B$3:$B,0)),$U$3:$U)`);
  assert.strictEqual(formulaAt(sheet, 7, 15), `=SUMIFS(${inMaster(env, "Deal value")},${inMaster(env, "Status")},"Won",`
    + `${inMaster(env, "Account type (New or Existing)")},"New")`);
});

test("both rankings open on the month of the demo's today, with a month drop-down", () => {
  const env = board();
  ["Monthly Leaderboard", "New Client Ranking"].forEach(name => {
    const sheet = env.tab(name);
    assert.strictEqual(sheet.get(1, 6), "Month shown:", name);
    assert.strictEqual(sheet.get(1, 7), "2026-11", name);
    assert.strictEqual(sheet.formats.get("1,7"), "@", name + ": the month stays text");
    const dropdown = sheet.validations.filter(v => v.range.r === 1 && v.range.c === 7)[0];
    assert.ok(dropdown, name + " has no drop-down");
    assert.strictEqual(dropdown.rule.source.getSheet().getName(), "Targets");
    assert.strictEqual(dropdown.rule.source.getColumn(), columnNumber(env.tab("Targets"), "Month"));
    assert.strictEqual(dropdown.rule.allowInvalid, false);
    assert.strictEqual(formulaAt(sheet, 3, 1), `=ARRAYFORMULA(IF($B$3:$B="","",ROW($B$3:$B)-2))`, name);
    assert.strictEqual(sheet.getLastRow(), 3, name + ": one formula fills the ranking");
  });
  assert.strictEqual(formulaAt(env.tab("Monthly Leaderboard"), 3, 2),
    `=IFNA(SORT(FILTER('Monthly Results'!$B$3:$G,'Monthly Results'!$A$3:$A=$G$1),4,FALSE,3,FALSE,1,TRUE),"")`);
  assert.strictEqual(formulaAt(env.tab("New Client Ranking"), 3, 2),
    `=IFNA(SORT(FILTER({'Monthly Results'!$B$3:$C,'Monthly Results'!$H$3:$I},'Monthly Results'!$A$3:$A=$G$1),`
    + `4,FALSE,3,FALSE,1,TRUE),"")`);
});

test("picking a month starts no update, and Refresh now keeps the month that was picked", () => {
  const env = board();
  const sheet = env.tab("Monthly Leaderboard");
  sheet.set(1, 7, "2026-03");
  const banner = String(env.tab("All Deals").get(1, 1));
  env.clock.now = "2026-12-05 09:00";
  env.api.onEdit({ source: env.ss, range: sheet.getRange(1, 7, 1, 1) });
  assert.strictEqual(String(env.tab("All Deals").get(1, 1)), banner);
  env.api.refreshBoard();
  assert.strictEqual(sheet.get(1, 7), "2026-03");
  assert.strictEqual(env.tab("New Client Ranking").get(1, 7), "2026-11", "each ranking has its own month");
  sheet.set(1, 7, "1999-01");
  env.api.refreshBoard();
  assert.strictEqual(sheet.get(1, 7), "2026-11", "a month with no targets goes back to the demo month");
});

/** The product report: a row per salesperson, one for other owners, then the total. */
function assertProductReport(env, people) {
  const sheet = env.tab("Sales by Product"), last = 2 + products.length, total = 3 + people + 1;
  assert.deepStrictEqual(products.map((p, i) => formulaAt(sheet, 2, 3 + i)),
    products.map((p, i) => `=Products!$B$${3 + i}`));
  assert.deepStrictEqual([sheet.get(2, 1), sheet.get(2, 2), sheet.get(2, last + 1)],
    ["Salesperson", "Region", "Total won value"]);
  const value = inMaster(env, "Deal value"), owner = inMaster(env, "Owner"), status = inMaster(env, "Status");
  const product = inMaster(env, "Product");
  assert.strictEqual(formulaAt(sheet, 3, 3), `=SUMIFS(${value},${owner},$A3,${product},C$2,${status},"Won")`);
  assert.strictEqual(formulaAt(sheet, 2 + people, last + 1),
    `=SUMIFS(${value},${owner},$A${2 + people},${status},"Won")`);
  assert.strictEqual(sheet.get(total - 1, 1), "Not on the salesperson list");
  assert.strictEqual(formulaAt(sheet, total - 1, 4), `=SUMPRODUCT((${status}="Won")*(COUNTIF(Salespeople!$B$3:$B,`
    + `${owner})=0)*(${product}=D$2),${value})`);
  assert.strictEqual(sheet.get(total, 1), "Total");
  assert.strictEqual(formulaAt(sheet, total, 3), `=SUM(C3:C${total - 1})`);
  assert.strictEqual(sheet.getLastRow(), total);
  assert.strictEqual(formulaAt(env.tab("Checks"), 21, 3),
    `=SUM('Sales by Product'!C${total}:${letterOf(last)}${total})`);
}

test("the product report has every salesperson and product, the other owners and a total", () => {
  const env = board();
  assert.strictEqual(products.length, 6);
  assertProductReport(env, salespeople.length);
});

test("the checks for the month reports and rankings read the right cells", () => {
  const env = board();
  const sheet = env.tab("Checks");
  ["L", "M", "N"].forEach((column, i) => assert.strictEqual(formulaAt(sheet, 18 + i, 3),
    `=SUM('Monthly Results'!$${column}$3:$${column}$6)`));
  assert.strictEqual(formulaAt(sheet, 22, 2), `=COUNTIF(Salespeople!$B$3:$B,"?*")*2`);
  assert.strictEqual(formulaAt(sheet, 22, 3),
    `=COUNTIF('Monthly Leaderboard'!$B$3:$B,"?*")+COUNTIF('New Client Ranking'!$B$3:$B,"?*")`);
});

test("a new salesperson and a new target month reach the reports at Refresh now", () => {
  const env = board();
  const people = env.tab("Salespeople");
  const added = 3 + salespeople.length;
  ["S99", "Test Person", "R01"].forEach((v, i) => people.set(added, i + 1, v));
  const targetTab = env.tab("Targets");
  const row = 3 + targets.length;
  targetTab.formats.set(`${row},2`, "@");
  ["S99", "2027-01", 1000].forEach((v, i) => targetTab.set(row, i + 1, v));
  env.api.refreshBoard();
  assertMonthRows(env, salespeople.length + 1, targetMonths.concat("2027-01"));
  assertProductReport(env, salespeople.length + 1);
});

test("on a Sheet left by step 3A, Refresh now alone builds the four new reports", () => {
  const env = board();
  const good = reportCells(env);
  ["Monthly Results", "Monthly Leaderboard", "New Client Ranking", "Sales by Product"].forEach(name => {
    const sheet = env.tab(name);
    sheet.cells.clear(); sheet.validations = []; sheet.formats.clear();
    sheet.set(1, 1, "Illustrative data - every name and number in this Sheet is made up");
    sheet.set(2, 1, "Built in a later step");
  });
  env.api.refreshBoard();
  assert.strictEqual(reportCells(env), good);
});

/** Count what the script asks the pretend Sheet for while it reads the tabs and the settings. */
function countReadRequests(env, work) {
  const proto = Object.getPrototypeOf(env.tab("All Deals").getRange(1, 1));
  const sheetProto = Object.getPrototypeOf(env.tab("All Deals"));
  const counts = { getValues: 0, getFormulas: 0, getDataRange: 0, settingsReads: 0 };
  const originals = [], restores = [];
  let reading = false;
  const wrap = (owner, name, count) => {
    const original = owner[name];
    owner[name] = function (...args) { if (reading) counts[count]++; return original.apply(this, args); };
    restores.push(() => { owner[name] = original; });
  };
  wrap(proto, "getValues", "getValues");
  wrap(proto, "getFormulas", "getFormulas");
  wrap(sheetProto, "getDataRange", "getDataRange");
  const around = (name, flag) => {
    const original = env.context[name];
    env.context[name] = (...args) => {
      const before = reading;
      if (flag) counts.settingsReads++; else reading = true;
      try { return original(...args); } finally { reading = before; }
    };
    restores.push(() => { env.context[name] = original; });
  };
  around("readBoardInput_", false);
  around("readAnswerKey_", false);
  const settingsReads = { count: 0 };
  const readConfig = env.context.readConfig_;
  env.context.readConfig_ = (...args) => { settingsReads.count++; return readConfig(...args); };
  restores.push(() => { env.context.readConfig_ = readConfig; });
  try { work(); } finally { restores.forEach(restore => restore()); }
  counts.settingsReads = settingsReads.count;
  return counts;
}

test("each tab is read in one request, and a plain edit reads the settings once", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const row = findDeal(env, region, deal.deal_id)._row;
  const plain = countReadRequests(env, () => typeInto(env, region, row, "Invoice number", "INV-R"));
  // 6 regions and 5 supporting tabs: one request for each tab, and one more for the
  // formulas of each region tab
  assert.deepStrictEqual(plain, { getValues: 11, getFormulas: 6, getDataRange: 11, settingsReads: 1 });
  const all = countReadRequests(env, () => env.api.refreshBoard());
  assert.deepStrictEqual(all, { getValues: 11, getFormulas: 6, getDataRange: 11, settingsReads: 1 });
});

const BANNER = "Illustrative data - every name and number in this Sheet is made up";
const PREPARED_TABS = ["Pipeline Summary", "Closed Won", "Renewals", "Monthly Results", "Monthly Leaderboard",
  "New Client Ranking", "Sales by Product", "Account Summary", "Account View", "Hierarchy", "Weekly Comparison",
  "Start Here"];

test("an edit on Config updates the list but builds no report, and the report tabs say so", () => {
  const env = board();
  let built = 0;
  const place = env.context.placeReports_;
  env.context.placeReports_ = (...args) => { built++; return place(...args); };
  const toasts = env.ss.toasts.length;
  setConfig(env, "renewal_window_days", "30");
  env.context.placeReports_ = place;
  assert.strictEqual(built, 0, "a Config edit must not build the reports");
  assert.ok(formulaAt(env.tab("Renewals"), 3, 1).includes("DATE(2026,11,24)+90,"), "the old formula stays");
  PREPARED_TABS.forEach(name => assert.strictEqual(env.tab(name).get(1, 1),
    BANNER + "  |  Settings changed: choose Deal Board > Refresh now to update this tab", name));
  assert.ok(env.ss.toasts.slice(toasts).some(t => /report tabs are not rebuilt yet: choose Deal Board > Refresh now/.test(t)),
    env.ss.toasts.join(" | "));
  assert.ok(!bannerNote(env).includes("Report "), "the timing note has no report lines");
  assert.ok(String(env.tab("All Deals").get(1, 1)).includes("Last updated"), "the list itself was updated");
  // Refresh now builds them and takes the words away
  env.api.refreshBoard();
  PREPARED_TABS.forEach(name => assert.strictEqual(env.tab(name).get(1, 1), BANNER, name));
  assert.ok(formulaAt(env.tab("Renewals"), 3, 1).includes("DATE(2026,11,24)+30,"));
});

test("a bad setting does not mark the report tabs as old", () => {
  const env = board();
  setConfig(env, "status_won", "");
  assert.ok(String(env.tab("All Deals").get(1, 1)).includes("NOT UPDATED"));
  PREPARED_TABS.forEach(name => assert.strictEqual(env.tab(name).get(1, 1), BANNER, name));
});

test("a deal edit leaves the report tab banners as they are", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  typeInto(env, region, findDeal(env, region, deal.deal_id)._row, "Invoice number", "INV-Q");
  PREPARED_TABS.forEach(name => assert.strictEqual(env.tab(name).get(1, 1), BANNER, name));
});

// ---------------------------------------------------------------------------
// Customer reports, weekly comparison, lead routing and the start tab
// ---------------------------------------------------------------------------
const firmRows = table("companies.csv");
const leadExpected = table("lead_expected.csv");

/** The firm with the most won value on the master list, then the first name. */
function topFirmOf(env) {
  const total = {};
  master(env).filter(r => r.Status === "Won").forEach(r => { total[r.Account] = (total[r.Account] || 0) + r["Deal value"]; });
  return Object.keys(total).sort((a, b) => total[b] - total[a] || (a < b ? -1 : 1))[0];
}

test("the account summary has one row for every firm, then a total", () => {
  const env = board();
  const sheet = env.tab("Account Summary");
  assert.deepStrictEqual(rowTexts(sheet, 2, 1, 14), ["Company ID", "Company name", "Parent firm", "Parent ID", "Account type",
    "Won deals", "Won value", "Open deals", "Open value", "Spend 2023", "Spend 2024", "Spend 2025", "Total spend",
    "White space"]);
  firmRows.forEach((firm, i) => {
    assert.strictEqual(formulaAt(sheet, 3 + i, 1), `=Accounts!$A$${3 + i}`);
    assert.strictEqual(formulaAt(sheet, 3 + i, 2), `=Accounts!$B$${3 + i}`);
  });
  const id = inMaster(env, "Account ID"), status = inMaster(env, "Status"), value = inMaster(env, "Deal value");
  assert.strictEqual(formulaAt(sheet, 4, 3),
    `=IFNA(VLOOKUP(Accounts!$C$4,{Accounts!$A$3:$A,Accounts!$B$3:$B},2,FALSE),"")`);
  assert.strictEqual(formulaAt(sheet, 4, 6), `=COUNTIFS(${id},$A4,${status},"Won")`);
  assert.strictEqual(formulaAt(sheet, 4, 7), `=SUMIFS(${value},${id},$A4,${status},"Won")`);
  assert.strictEqual(formulaAt(sheet, 4, 9), `=SUMIFS(${value},${id},$A4,${status},"Open")`);
  assert.strictEqual(formulaAt(sheet, 4, 11),
    `=SUMIFS('Spend History'!$C$3:$C,'Spend History'!$A$3:$A,$A4,'Spend History'!$B$3:$B,2024)`);
  assert.strictEqual(formulaAt(sheet, 4, 13), `=SUM(J4:L4)`);
  assert.strictEqual(formulaAt(sheet, 4, 14), `=IF(AND(M4>0,F4=0,H4=0),"Yes","")`);
  const total = 3 + firmRows.length;
  assert.strictEqual(sheet.get(total, 1), "Total");
  assert.deepStrictEqual([6, 7, 13, 14].map(c => formulaAt(sheet, total, c)),
    [`=SUM(F3:F${total - 1})`, `=SUM(G3:G${total - 1})`, `=SUM(M3:M${total - 1})`, `=COUNTIF(N3:N${total - 1},"Yes")`]);
  assert.strictEqual(sheet.getLastRow(), total);
});

test("the account view opens on the firm with the most won value and keeps the firm that was picked", () => {
  const env = board();
  const sheet = env.tab("Account View");
  assert.strictEqual(sheet.get(3, 2), topFirmOf(env));
  assert.strictEqual(sheet.formats.get("3,2"), "@");
  const dropdown = sheet.validations.filter(v => v.range.r === 3 && v.range.c === 2)[0];
  assert.ok(dropdown, "the firm has a drop-down");
  assert.strictEqual(dropdown.rule.source.getSheet().getName(), "Accounts");
  assert.strictEqual(dropdown.rule.source.getColumn(), columnNumber(env.tab("Accounts"), "Company name"));
  assert.strictEqual(dropdown.rule.allowInvalid, false);
  assert.deepStrictEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(r => sheet.get(r, 1)), ["Firm shown (pick one)",
    "Company ID", "Parent firm", "Account type", "Won deals", "Won value", "Open deals", "Open value", "Spend 2023",
    "Spend 2024", "Spend 2025", "Total spend", "White space"]);
  const name = inMaster(env, "Account"), status = inMaster(env, "Status"), value = inMaster(env, "Deal value");
  assert.strictEqual(formulaAt(sheet, 8, 2), `=SUMIFS(${value},${name},$B$3,${status},"Won")`);
  assert.strictEqual(formulaAt(sheet, 11, 2),
    `=SUMIFS('Spend History'!$C$3:$C,'Spend History'!$A$3:$A,$B$4,'Spend History'!$B$3:$B,2023)`);
  assert.deepStrictEqual(rowTexts(sheet, 2, 4, 5), ["Won deal ID", "Owner", "Product", "Deal value", "Close date"]);
  assert.ok(formulaAt(sheet, 3, 4).startsWith("=IFNA(SORT(FILTER({"), "the won list is one formula");
  assert.ok(formulaAt(sheet, 3, 10).endsWith(`"Open"),5,FALSE,1,TRUE),"")`), "the open list is one formula");
  assert.ok(formulaAt(sheet, 3, 17).includes("Contacts!$B$3:$B=$B$4"), "the contacts follow the company ID");
  sheet.set(3, 2, "Dorvik Freight Pty Ltd");
  env.api.refreshBoard();
  assert.strictEqual(sheet.get(3, 2), "Dorvik Freight Pty Ltd", "Refresh now keeps the picked firm");
  sheet.set(3, 2, "No such firm");
  env.api.refreshBoard();
  assert.strictEqual(sheet.get(3, 2), topFirmOf(env), "an unknown firm goes back to the top firm");
});

test("the parent groups list each parent once, then the firms with no group and a total", () => {
  const env = board();
  const sheet = env.tab("Hierarchy");
  const parents = [...new Set(firmRows.map(f => f.parent_company_id).filter(Boolean))].sort();
  assert.strictEqual(parents.length, 12);
  parents.forEach((id, i) => {
    const accountsRow = 3 + firmRows.findIndex(f => f.company_id === id);
    assert.strictEqual(formulaAt(sheet, 3 + i, 1), `=Accounts!$A$${accountsRow}`);
    assert.strictEqual(formulaAt(sheet, 3 + i, 4),
      `=SUMIFS('Account Summary'!$G$3:$G$63,'Account Summary'!$A$3:$A$63,$A${3 + i})`);
  });
  assert.strictEqual(sheet.get(15, 2), "Firms with no parent and no subsidiaries");
  // the account summary's own total row must not be counted as a firm
  assert.ok(formulaAt(sheet, 15, 4).includes("'Account Summary'!$A$3:$A$63<>\"\""), formulaAt(sheet, 15, 4));
  assert.ok(!/Account Summary'!\$[A-Z]\$3:\$[A-Z][,)*=<]/.test(formulaAt(sheet, 15, 4)), "no open-ended summary range");
  assert.strictEqual(sheet.get(16, 2), "Total");
  assert.deepStrictEqual([3, 4, 5, 6, 7].map(c => formulaAt(sheet, 16, c + 0)),
    ["=SUM(C3:C14)", "=SUM(D3:D15)", "=SUM(E3:E15)", "=SUM(F3:F15)", "=SUM(G3:G15)"]);
  assert.strictEqual(sheet.getLastRow(), 16);
});

test("the weekly comparison counts five kinds of change and lists the deals", () => {
  const env = board();
  const sheet = env.tab("Weekly Comparison");
  assert.deepStrictEqual([3, 4, 5, 6, 7].map(r => sheet.get(r, 1)),
    ["Added", "Removed", "Closed", "Value changed", "Probability changed"]);
  assert.strictEqual(formulaAt(sheet, 3, 2), `=COUNTIF($I$12:$I,"Yes")`);
  assert.strictEqual(formulaAt(sheet, 7, 2), `=COUNTIF($M$12:$M,"Yes")`);
  assert.strictEqual(formulaAt(sheet, 5, 4), `=SUMIFS($H$12:$H,$K$12:$K,"Yes")`);
  assert.deepStrictEqual(rowTexts(sheet, 2, 6, 9), ["Region", "Added", "Removed", "Closed", "Value changed",
    "Probability changed", "Open value last week", "Open value this week", "Open value change"].slice(0, 9));
  assert.strictEqual(sheet.get(9, 6), "Total");
  assert.deepStrictEqual(rowTexts(sheet, 11, 1, 13), ["Deal ID", "Region", "Status last week", "Status this week",
    "Probability last week", "Probability this week", "Value last week", "Value this week", "Added", "Removed",
    "Closed", "Value changed", "Probability changed"]);
  const formula = formulaAt(sheet, 12, 1);
  assert.ok(formula.startsWith("=LET(ids,SORT(UNIQUE(FILTER({'All Deals'!$A$3:$A;'Last Week'!$A$3:$A},"), formula.slice(0, 120));
  assert.ok(formula.includes(`isClosed,ARRAYFORMULA((lastStatus="Open")*((thisStatus="Won")+(thisStatus="Lost")))`));
  assert.ok(formula.includes(`probMoved,ARRAYFORMULA((lastStatus="Open")*(thisStatus="Open")*(thisProb<>lastProb))`),
    "a probability change counts only for deals open in both weeks");
  assert.ok(formula.includes("{'Admin Lists'!$L$3:$L,'Admin Lists'!$M$3:$M}"), "removed deals find their region by ID");
  assert.strictEqual(sheet.getLastRow(), 12, "one formula fills the list");
});

test("saving this week as last week copies the master list, and asks first", () => {
  const answers = [];
  const env = makeEnv(["Sheet1"], answers);
  env.api.setupDemo();
  env.tab = name => env.ss.getSheetByName(name);
  const last = env.tab("Last Week");
  const before = JSON.stringify(dataRows(last));
  answers.push("NO");
  env.api.saveWeekAsLastWeek();
  assert.strictEqual(JSON.stringify(dataRows(last)), before, "no answer, no change");
  assert.ok(env.ss.toasts.some(t => /Nothing was changed/.test(t)));
  assert.strictEqual(env.alerts[env.alerts.length - 1].title, "Save this week as last week?");

  env.api.saveWeekAsLastWeek();
  const rows = records(last), now = master(env);
  assert.strictEqual(rows.length, now.length);
  const regionIds = Object.fromEntries(Object.entries(regionNames).map(([id, name]) => [name, id]));
  now.forEach((deal, i) => {
    const row = rows[i];
    assert.strictEqual(row["Deal ID"], deal["Deal ID"]);
    assert.strictEqual(row["Region ID"], regionIds[deal.Region]);
    assert.strictEqual(row.Status, deal.Status);
    assert.strictEqual(row["Close probability (%)"], deal["Close probability (%)"]);
    assert.strictEqual(row["Deal value (calculated)"], deal["Deal value"]);
    assert.strictEqual(row["Expected close date"], deal["Expected close date"]);
  });
  assert.ok(String(last.get(1, 1)).includes("Saved from the master list on "), last.get(1, 1));
  assert.ok(env.ss.toasts.some(t => /Saved 900 deals as last week/.test(t)), env.ss.toasts.join(" | "));
});

test("lead routing gives the expected market, owner and result for the six test leads", () => {
  const env = board();
  const people = Object.fromEntries(table("salespeople.csv").map(p => [p.salesperson_id, p.salesperson_name]));
  const rows = records(env.tab("Lead Routing"));
  assert.strictEqual(rows.length, 6);
  rows.forEach((row, i) => {
    const want = leadExpected[i];
    assert.strictEqual(row["Lead ID"], want.lead_id);
    assert.strictEqual(row.Market, want.expected_market, want.lead_id);
    assert.strictEqual(row.Owner, want.expected_owner ? people[want.expected_owner] : "", want.lead_id);
    assert.strictEqual(row.Result, want.expected_result, want.lead_id);
    assert.ok(row.Reason.length > 0, want.lead_id);
  });
  assert.strictEqual(rows.filter(r => r.Result === "Routed").length, 4);
  // the result columns are wide enough to read (setup sized them while they were empty)
  assert.deepStrictEqual([3, 4, 5, 6].map(c => env.tab("Lead Routing").widths[c]), [150, 150, 110, 400]);
  assert.strictEqual(rows[4].Reason, "Calling code 99999 is not on the calling codes tab");
  assert.strictEqual(rows[5].Reason, "The lead has no phone number");
});

test("a lead that cannot be read, or has a short number, goes to review with a reason", () => {
  const env = board();
  const sheet = env.tab("Lead Routing");
  const edit = (row, text) => { sheet.set(row, 2, text); env.api.onEdit({ source: env.ss, range: sheet.getRange(row, 2, 1, 1) }); };
  edit(3, "not json at all");
  assert.deepStrictEqual([sheet.get(3, 3), sheet.get(3, 4), sheet.get(3, 5), sheet.get(3, 6)],
    ["", "", "Needs review", "The lead is not valid JSON"]);
  edit(3, "[1, 2]");
  assert.strictEqual(sheet.get(3, 6), "The lead is not valid JSON", "a list is not a lead");
  edit(3, '{"lead_id":"L01","phone":"+999"}');
  assert.strictEqual(sheet.get(3, 6), "The phone number has fewer than 5 digits");
  edit(3, '{"lead_id":"L01","phone":"(99,903) 12 34"}');
  assert.deepStrictEqual([sheet.get(3, 3), sheet.get(3, 5)], ["Brightvale South", "Routed"].map((v, i) => i === 0
    ? env.tab("Calling Codes").get(5, 2) : v), "brackets and commas are ignored");
  edit(3, '{"lead_id":"L01","mobile":"99903 1234"}');
  assert.strictEqual(sheet.get(3, 6), "The lead has no phone number", "the phone field comes from Config");
});

test("a new calling code, or a changed number of digits, changes where leads go", () => {
  const env = board();
  const codes = env.tab("Calling Codes"), leads = env.tab("Lead Routing");
  assert.strictEqual(leads.get(7, 5), "Needs review");
  const row = 3 + table("calling_codes.csv").length;
  ["99999", "Test Market", "R01", "S01"].forEach((v, i) => codes.set(row, i + 1, v));
  env.api.onEdit({ source: env.ss, range: codes.getRange(row, 1, 1, 4) });
  assert.deepStrictEqual([leads.get(7, 3), leads.get(7, 4), leads.get(7, 5)], ["Test Market", "Lena Brenmarsh", "Routed"]);
  const config = env.tab("Config");
  let at = 1;
  while (config.get(at, 1) !== "lead_code_digits") at++;
  config.set(at, 2, "6");
  env.api.onEdit({ source: env.ss, range: config.getRange(at, 2, 1, 1) });
  env.api.refreshBoard();
  assert.strictEqual(leads.get(3, 6), "Calling code 999040 is not on the calling codes tab");
});

test("editing a lead updates the lead tab only: the board and the reports are untouched", () => {
  const env = board();
  const banner = String(env.tab("All Deals").get(1, 1)), before = reportCells(env);
  const sheet = env.tab("Lead Routing");
  sheet.set(4, 2, '{"phone":"99901 5"}');
  env.clock.now = "2026-12-09 09:00";
  env.api.onEdit({ source: env.ss, range: sheet.getRange(4, 2, 1, 1) });
  assert.strictEqual(String(env.tab("All Deals").get(1, 1)), banner);
  assert.strictEqual(sheet.get(4, 5), "Routed");
  const after = JSON.parse(reportCells(env)), was = JSON.parse(before);
  assert.deepStrictEqual(after.filter((t, i) => i < after.length - 1 && JSON.stringify(t) !== JSON.stringify(was[i])).length,
    REPORT_TABS.indexOf("Lead Routing") === -1 ? 0 : 1, "only the lead tab changed");
});

test("the start tab holds the key figures and a guide to every tab", () => {
  const env = board();
  const sheet = env.tab("Start Here");
  assert.deepStrictEqual(rowTexts(sheet, 2, 1, 3), ["Key figure", "Value", "What it shows"]);
  const labels = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(r => sheet.get(r, 1));
  assert.deepStrictEqual(labels, ["Deals on the board", "Open pipeline value", "Open pipeline, weighted by close probability",
    "Won value", "Share of won value from new accounts", "Contracts ending in the next 90 days", "Delivery jobs overdue",
    "White-space firms", "Deals that changed since last week", "Checks passing"]);
  assert.strictEqual(formulaAt(sheet, 4, 2), "='Pipeline Summary'!C9");
  assert.strictEqual(formulaAt(sheet, 10, 2), "='Account Summary'!N64");
  assert.strictEqual(formulaAt(sheet, 11, 2), `=COUNTIF('Weekly Comparison'!$A$12:$A,"?*")`);
  assert.strictEqual(formulaAt(sheet, 12, 2), `=COUNTIF(Checks!$D$3:$D,"PASS")&" of "&COUNTIF(Checks!$D$3:$D,"?*")`);
  // two bar charts made with formulas
  const bars = [...sheet.cells.entries()].filter(([, v]) => v && v.formula && v.formula.startsWith("=SPARKLINE(")).length;
  assert.strictEqual(bars, 6 + 6, "one bar for each region and each product");
  // the guide: one line for every tab in the order of the Sheet, each with a link
  const guide = [...sheet.cells.entries()].filter(([, v]) => v && v.formula && v.formula.startsWith("=HYPERLINK(\"#gid="));
  assert.strictEqual(guide.length, 36);
  const names = env.ss.getSheets().map(s => s.name);
  guide.sort((a, b) => Number(a[0].split(",")[0]) - Number(b[0].split(",")[0])).forEach(([, v], i) =>
    assert.ok(v.formula.endsWith(`,"${names[i]}")`), names[i]));
  const row = Number(guide[names.indexOf("Pipeline Summary")][0].split(",")[0]);
  assert.strictEqual(sheet.get(row, 2), "Deal lists");
  assert.strictEqual(sheet.get(row, 3), "Open deals by region: how many, their value, and value times close probability");
  assert.strictEqual(sheet.get(row + names.indexOf("Aldermoor") - names.indexOf("Pipeline Summary"), 3), "Where the deals of one region are typed in");
});

test("the settings for lead routing and the tab meanings are on the Config tab, not in the code", () => {
  const env = board();
  const rules = env.config.rules;
  assert.strictEqual(rules.lead_phone_field, "phone");
  assert.strictEqual(rules.lead_reason_bad_json, "The lead is not valid JSON");
  assert.strictEqual(env.config.tabMeanings.start_here, "This page: key figures and a guide to every tab");
  ["Leads.js", "StartHere.js", "Weekly.js", "AccountReports.js"].forEach(file => {
    const code = fs.readFileSync(path.join(__dirname, "..", "apps_script", file), "utf8");
    ["is not valid JSON", "has no phone number", "Needs review", "Routed"].forEach(words =>
      assert.ok(!code.includes(words), `${file} must not hold the words '${words}'`));
  });
});

// ---------------------------------------------------------------------------
let failed = 0;
tests.forEach(([name, fn]) => {
  try { fn(); console.log("PASS  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + String(e.message).split("\n").slice(0, 4).join("\n      ")); }
});
console.log(`\n${tests.length - failed} of ${tests.length} tests passed`);
process.exit(failed ? 1 : 0);
