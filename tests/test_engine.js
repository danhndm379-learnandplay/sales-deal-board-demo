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
  assert.strictEqual(all.length, 8);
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
  assert.ok(String(env.tab("All Deals").get(1, 1)).endsWith("Last updated 2026-11-29 11:11"));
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
  typeInto(env, region, at(), "Owner ID", "S99");
  assert.deepStrictEqual(types(), ["unknown_owner"]);
  typeInto(env, region, at(), "Owner ID", deal.salesperson_id);
  typeInto(env, region, at(), "Status", "Maybe");
  assert.deepStrictEqual(types(), ["unknown_status"]);
  typeInto(env, region, at(), "Status", "Open");
  typeInto(env, region, at(), "Close probability (%)", 150);
  assert.deepStrictEqual(types(), ["probability_out_of_range"]);
  typeInto(env, region, at(), "Close probability (%)", Number(deal.close_probability));
  typeInto(env, region, at(), "Deal value", "lots");
  assert.deepStrictEqual(types(), ["bad_value"]);
  typeInto(env, region, at(), "Deal value", Number(deal.deal_value));
  typeInto(env, region, at(), "Expected close date", "2026-02-30");
  assert.deepStrictEqual(types(), ["impossible_date"]);
});

test("entering a deal twice removes the second copy; a new deal is added", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const sheet = env.tab(region);
  const source = findDeal(env, region, deal.deal_id)._row, newRow = sheet.getLastRow() + 1;
  const copyRow = id => {
    for (let c = 1; c <= 10; c++) sheet.set(newRow, c, c === 1 ? id : sheet.get(source, c));
    env.api.onEdit({ source: env.ss, range: sheet.getRange(newRow, 1, 1, 10) });
  };
  const count = master(env).length;
  copyRow("D9001");
  assert.strictEqual(master(env).length, count, "the repeat must not be counted");
  assert.ok(issues(env).some(i => i["Deal ID"] === "D9001" && i["Problem type"] === "repeated_deal"));

  const at = findDeal(env, region, "D9001")._row;
  typeInto(env, region, at, "Deal value", 12345);
  assert.strictEqual(master(env).length, count + 1, "once it differs it is a new deal");
  assert.ok(master(env).some(r => r["Deal ID"] === "D9001"));
});

test("a deleted row updates the board through the rows-changed trigger", () => {
  const env = board();
  const deal = cleanOpenDeal(), region = regionNames[deal.region_id];
  const sheet = env.tab(region), row = findDeal(env, region, deal.deal_id)._row, last = sheet.getLastRow();
  // delete the row the way Google does: the rows below move up
  for (let r = row; r <= last; r++) for (let c = 1; c <= 10; c++) {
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
  for (let c = 1; c <= 10; c++) { added.set(1, c, c === 1 ? "Illustrative data" : ""); added.set(2, c, sample.get(2, c)); }
  const firm = Object.values(firms)[0];
  ["D9100", "R07", "S01", firm.company_name, "Plan Starter", 15000, 40, "Open", "2026-11-01", "2027-01-15"]
    .forEach((v, i) => { added.formats.set(`3,${i + 1}`, i >= 8 ? "@" : "General"); added.set(3, i + 1, v); });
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
