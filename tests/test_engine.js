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
const { makeEnv, readCsv, dataRows } = require("./test_setup.js");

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
  assert.strictEqual(all.length, 9);
  all.forEach(c => assert.strictEqual(c.Result, "PASS", `${c.Check}: expected ${c.Expected}, got ${c.Actual}`));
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
  assert.ok(String(env.tab("All Deals").get(1, 1)).endsWith("(update took 5.0 s)"), env.tab("All Deals").get(1, 1));
  assert.deepStrictEqual(bannerNote(env).split("\n"), ["Time taken by the last update:",
    "Checking the settings: 1.0 s", "Reading the tabs: 1.0 s", "Working out the list: 1.0 s",
    "Writing the master list (900 rows rewritten): 1.0 s",
    "Writing the issue and check lists (50 rows rewritten): 1.0 s"]);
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
let failed = 0;
tests.forEach(([name, fn]) => {
  try { fn(); console.log("PASS  " + name); }
  catch (e) { failed++; console.log("FAIL  " + name + "\n      " + String(e.message).split("\n").slice(0, 4).join("\n      ")); }
});
console.log(`\n${tests.length - failed} of ${tests.length} tests passed`);
process.exit(failed ? 1 : 0);
