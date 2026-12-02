/**
 * OFFLINE TESTS FOR THE SETUP SCRIPT (steps 2 and 4a)
 *
 * What this does: runs the real files in apps_script/ against a small pretend Google
 * Sheet (a "mock") inside plain Node, and checks the result against the CSV files.
 * Why: we cannot run Apps Script from this computer, so this proves the logic before
 * you try it in Google Sheets. It is NOT a replacement for running it in a real Sheet.
 * The pretend Sheet copies two real Google habits on purpose: it turns text that looks
 * like a date or a number into a real date or number (unless the cell is plain text),
 * and it refuses setValues with the wrong size. It also copies range sorting, formula
 * links, the leading apostrophe that keeps text as text, locks and triggers, for
 * tests/test_engine.js, which reuses this pretend Sheet. The demo's cell formulas are
 * worked out by tests/mock_formulas.js.
 *
 * Run:  node tests/test_setup.js      (uses only Node's built-in modules)
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const assert = require("assert");
const { evaluate } = require("./mock_formulas.js");

const ROOT = path.resolve(__dirname, "..");
const SCRIPT_FILES = ["ConfigStarter.js", "Config.js", "SetupData.js", "Setup.js", "Menu.js",
  "Engine.js", "Refresh.js", "Triggers.js", "Format.js", "Formulas.js", "Reports.js", "Performance.js", "AccountReports.js", "Weekly.js", "Leads.js",
  "StartHere.js"];
// the starts of the formulas the script writes together with other values (the report checks)
const SCRIPT_FORMULA = /^=(COUNTIFS?\(|SUMIFS\(|SUM\(|SUMPRODUCT\(|INDEX\(|IF\(B\d+=C\d+,|'[^']+'!|[A-Za-z_]+!)/;

// ---------------------------------------------------------------------------
// The pretend Google Sheet
// ---------------------------------------------------------------------------
class MockRange {
  constructor(sheet, r, c, nr, nc) { this.sheet = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sheet.get(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  getValue() { return this.sheet.get(this.r, this.c); }
  setValues(values) {
    if (values.length !== this.nr || values.some(row => row.length !== this.nc)) {
      throw new Error("The number of rows or columns in the data does not match the range.");
    }
    values.forEach((row, i) => row.forEach((v, j) => this.sheet.set(this.r + i, this.c + j, v)));
    this.sheet.rowsWritten += this.nr;
    return this;
  }
  setNumberFormat(format) {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.formats.set(`${this.r + i},${this.c + j}`, format);
    return this;
  }
  getRow() { return this.r; }
  getColumn() { return this.c; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  getSheet() { return this.sheet; }
  setValue(v) { this.sheet.set(this.r, this.c, v); return this; }
  setFormula(formula) { this.sheet.setFormulaAt(this.r, this.c, formula); return this; }
  setFormulas(formulas) {
    if (formulas.length !== this.nr || formulas.some(row => row.length !== this.nc)) {
      throw new Error("The number of rows or columns in the formulas does not match the range.");
    }
    formulas.forEach((row, i) => row.forEach((f, j) => this.sheet.setFormulaAt(this.r + i, this.c + j, f)));
    this.sheet.formulaWrites += 1;
    return this;
  }
  getFormulas() {
    return [...Array(this.nr).keys()].map(i => [...Array(this.nc).keys()].map(j => {
      const v = this.sheet.cells.get(`${this.r + i},${this.c + j}`);
      if (v && v.formula !== undefined) return v.formula;
      // the script's own links are formulas too (this pretend Sheet stores them as text)
      return typeof v === "string" && v.startsWith('=HYPERLINK("#gid=') ? v : "";
    }));
  }
  clearContent() {
    for (const key of [...this.sheet.cells.keys()]) {
      const [r, c] = key.split(",").map(Number);
      if (r >= this.r && r < this.r + this.nr && c >= this.c && c < this.c + this.nc) this.sheet.cells.delete(key);
    }
    return this;
  }
  // like Google: rows move together with their values and formats, and blanks go last
  sort(specs) {
    const rows = [];
    for (let i = 0; i < this.nr; i++) {
      const cells = [];
      for (let j = 0; j < this.nc; j++) {
        const key = `${this.r + i},${this.c + j}`;
        cells.push([this.sheet.cells.get(key), this.sheet.formats.get(key)]);
      }
      rows.push(cells);
    }
    // work the results out before anything moves
    const results = new Map(rows.map((cells, i) => [cells, cells.map(([v], j) => {
      if (!v || v.formula === undefined) return v;
      const out = this.sheet.get(this.r + i, this.c + j);
      return out === "" ? undefined : out;
    })]));
    const startRow = new Map(rows.map((cells, i) => [cells, this.r + i]));
    rows.sort((a, b) => {
      for (const s of specs) {
        const x = results.get(a)[s.column - this.c], y = results.get(b)[s.column - this.c];
        if (x === y) continue;
        if (x === undefined) return 1;
        if (y === undefined) return -1;
        return (x < y ? -1 : 1) * (s.ascending ? 1 : -1);
      }
      return 0;
    });
    rows.forEach((cells, i) => cells.forEach(([stored, format], j) => {
      const key = `${this.r + i},${this.c + j}`;
      let value = stored;
      if (value && value.formula !== undefined) {
        const from = String(startRow.get(cells));
        value = { formula: value.formula.replace(/(?<![$A-Z])([A-Z]{1,2})(\d+)(?![\d(])/g,
          (all, letters, row) => (row === from ? letters + (this.r + i) : all)) };
      }
      if (value === undefined) this.sheet.cells.delete(key); else this.sheet.cells.set(key, value);
      if (format === undefined) this.sheet.formats.delete(key); else this.sheet.formats.set(key, format);
    }));
    return this;
  }
  clearDataValidations() {
    this.sheet.validations = this.sheet.validations.filter(v => !(v.range.c >= this.c && v.range.c < this.c + this.nc));
    return this;
  }
  setDataValidation(rule) {
    this.sheet.validations = this.sheet.validations.filter(v => !(v.range.r === this.r && v.range.c === this.c));
    this.sheet.validations.push({ range: this, rule });
    return this;
  }
  setHorizontalAlignment() { return this; }
  setVerticalAlignment() { return this; }
  setNote(note) { this.sheet.notes[`${this.r},${this.c}`] = note; return this; }
  applyRowBanding() {
    const sheet = this.sheet, range = this;
    if (sheet.bandings.length) throw new Error("This range already has alternating colours.");
    const band = { range, setFirstRowColor() { return this; }, setSecondRowColor() { return this; },
      remove() { sheet.bandings.splice(sheet.bandings.indexOf(this), 1); } };
    sheet.bandings.push(band);
    return band;
  }
  setFontWeight() { return this; }
  setFontColor() { return this; }
  setFontStyle() { return this; }
  setBackground() { return this; }
  setWrap() { return this; }
}

let nextSheetId = 1000;
class MockSheet {
  constructor(name) {
    this.name = name; this.cells = new Map(); this.formats = new Map();
    this.sheetId = nextSheetId++; this.maxRows = 1000;
    this.validations = []; this.bandings = []; this.rules = []; this.notes = {}; this.hidden = []; this.tabColor = null;
    this.frozenRows = 0; this.widths = {}; this.formulaWrites = 0; this.rowsWritten = 0;
  }
  getName() { return this.name; }
  getSheetId() { return this.sheetId; }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(after, n) { this.maxRows += n; }
  getMaxColumns() { return this.maxColumns || 26; }
  insertColumnsAfter(after, n) { this.maxColumns = this.getMaxColumns() + n; }
  get(r, c) {
    const v = this.cells.get(`${r},${c}`);
    if (v === undefined) return "";
    return v.formula !== undefined ? evaluate(this, v.formula) : v;
  }
  setFormulaAt(r, c, formula) {
    if (typeof formula !== "string" || !formula.startsWith("=")) throw new Error("not a formula: " + formula);
    if (this.formats.get(`${r},${c}`) === "@") throw new Error("a plain text cell would not work out a formula");
    if (r > this.maxRows) throw new Error("row " + r + " is outside the tab");
    this.cells.set(`${r},${c}`, { formula });
  }
  getParent() { return this.parent; }
  // copies what Google does when a value is written
  set(r, c, value) {
    let v = value;
    const isText = this.formats.get(`${r},${c}`) === "@";
    // Google reads text that starts with = or + as a formula. Only the script's own links
    // and report formulas may do that.
    if (typeof v === "string" && SCRIPT_FORMULA.test(v) && !isText) {
      this.setFormulaAt(r, c, v);
      return;
    }
    if (typeof v === "string" && /^[=+]/.test(v) && !v.startsWith('=HYPERLINK("#gid=') && !isText) {
      throw new Error("text would be read as a formula: " + v.slice(0, 30));
    }
    if (r > this.maxRows) throw new Error("row " + r + " is outside the tab");
    // a leading apostrophe means "keep this as text", and Google does not show it
    if (typeof v === "string" && v.startsWith("'")) {
      this.cells.set(`${r},${c}`, v.slice(1));
      return;
    }
    if (isText) {
      v = v === "" ? "" : String(v);
    } else if (typeof v === "string") {
      if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
      else if (/^\d{4}-\d{2}$/.test(v)) v = new Date(v + "-01T00:00:00Z");
      else if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + "T00:00:00Z").getTime())
               && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v) v = new Date(v + "T00:00:00Z");
    }
    if (v === "") this.cells.delete(`${r},${c}`); else this.cells.set(`${r},${c}`, v);
  }
  getRange(r, c, nr = 1, nc = 1) { return new MockRange(this, r, c, nr, nc); }
  getLastRow() { let m = 0; for (const k of this.cells.keys()) m = Math.max(m, Number(k.split(",")[0])); return m; }
  getLastColumn() { let m = 0; for (const k of this.cells.keys()) m = Math.max(m, Number(k.split(",")[1])); return m; }
  getDataRange() { return new MockRange(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  clear() { this.cells.clear(); this.formats.clear(); }
  setFrozenRows(n) { this.frozenRows = n; }
  setColumnWidth(c, w) { this.widths[c] = w; }
  setTabColor(colour) { this.tabColor = colour; }
  getBandings() { return this.bandings.slice(); }
  setConditionalFormatRules(rules) { this.rules = rules; }
  hideColumns(column) { if (!this.hidden.includes(column)) this.hidden.push(column); }
}

class MockSpreadsheet {
  constructor(sheetNames) {
    this.sheets = sheetNames.map(n => Object.assign(new MockSheet(n), { parent: this }));
    this.active = this.sheets[0];
    this.toasts = [];
  }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(name) { return this.sheets.filter(s => s.name === name)[0] || null; }
  insertSheet(name) {
    if (this.getSheetByName(name)) throw new Error("A sheet with that name already exists.");
    const s = Object.assign(new MockSheet(name), { parent: this }); this.sheets.push(s); this.active = s; return s;
  }
  setActiveSheet(sheet) { this.active = sheet; }
  moveActiveSheet(pos) { this.sheets.splice(this.sheets.indexOf(this.active), 1); this.sheets.splice(pos - 1, 0, this.active); }
  deleteSheet(sheet) { this.sheets.splice(this.sheets.indexOf(sheet), 1); }
  toast(message) { this.toasts.push(message); }
  getSpreadsheetTimeZone() { return this.timeZone || "Etc/UTC"; }
  setSpreadsheetTimeZone(zone) { this.timeZone = zone; }
  snapshot() {
    return JSON.stringify(this.sheets.map(s => [s.name, [...s.cells.entries()].sort(), [...s.formats.entries()].sort()]));
  }
}

function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"') quoted = false; else field += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  row.push(field); rows.push(row);
  return rows;
}

/** A fresh pretend Sheet plus the real script files loaded into it. */
function makeEnv(startSheets = ["Sheet1"], answers = []) {
  const ss = new MockSpreadsheet(startSheets);
  const alerts = [];
  const menus = [];
  const ui = {
    ButtonSet: { YES_NO: "YES_NO" }, Button: { YES: "YES", NO: "NO" },
    alert: (title, text) => { alerts.push({ title, text }); return answers.length ? answers.shift() : "YES"; },
    createMenu: name => { const m = { name, items: [] }; menus.push(m);
      return { addItem(label, fn) { m.items.push([label, fn]); return this; }, addSeparator() { return this; },
        addToUi() { m.added = true; } }; }
  };
  const logs = [];
  const lockState = { busy: false, held: false, taken: 0 };
  const triggers = [];
  const clock = { now: "2026-11-29 10:00" };
  const context = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ui,
      BandingTheme: { LIGHT_GREY: "LIGHT_GREY" },
      flush: () => {},
      newDataValidation: () => { const rule = {}; return {
        requireValueInList(list) { rule.list = list.map(String); return this; },
        requireValueInRange(range) { rule.source = range; return this; },
        setAllowInvalid(allow) { rule.allowInvalid = allow; return this; },
        build() { return rule; } }; },
      newConditionalFormatRule: () => { const rule = {}; return {
        whenFormulaSatisfied(formula) { rule.formula = formula; return this; },
        setBackground(colour) { rule.fill = colour; return this; },
        setFontColor(colour) { rule.text = colour; return this; },
        setBold() { rule.bold = true; return this; },
        setRanges(ranges) { rule.ranges = ranges; return this; },
        build() { return rule; } }; } },
    Utilities: { parseCsv, formatDate: () => clock.now },
    LockService: { getDocumentLock: () => ({
      tryLock: () => { if (lockState.busy || lockState.held) return false; lockState.held = true; lockState.taken++; return true; },
      releaseLock: () => { lockState.held = false; } }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: trigger => { triggers.splice(triggers.indexOf(trigger), 1); },
      newTrigger: handler => ({ forSpreadsheet: () => ({ onChange: () => ({
        create: () => { triggers.push({ getHandlerFunction: () => handler }); } }) }) })
    },
    console: { log: msg => logs.push(String(msg)) }
  });
  const code = SCRIPT_FILES.map(f => fs.readFileSync(path.join(ROOT, "apps_script", f), "utf8")).join("\n") +
    "\n;globalThis.API = { setupDemo, readConfig_, validateConfig_, assertConfigOk_, onOpen, STARTER, SETUP_DATA, SETUP_DATA_META, SAMPLE_LEADS, " +
    "refreshBoard, onEdit, onRowsChanged, turnOnRowUpdates, turnOffRowUpdates, buildBoard_, realDay_, normaliseName_, " +
    "applyLook, headerKey_, saveWeekAsLastWeek, saveWeek_, routeLeads_ };";
  vm.runInContext(code, context);
  // a stopped stopwatch, so two runs give the same banner; one test sets its own times
  vm.runInContext("Date.now = () => 1000;", context);
  return { ss, api: context.API, alerts, menus, logs, context, lockState, triggers, clock };
}

// ---------------------------------------------------------------------------
// The expected answers, read straight from the CSV files (not from the script)
// ---------------------------------------------------------------------------
function readCsv(name) {
  const text = fs.readFileSync(path.join(ROOT, "data", name), "utf8").replace(/\r\n/g, "\n");
  return parseCsv(text.replace(/\n$/, ""));
}
const regions = readCsv("regions.csv").slice(1);
const dealsCsv = readCsv("deals.csv");
const PERSON_NAMES = Object.fromEntries(readCsv("salespeople.csv").slice(1).map(r => [r[0], r[1]]));
const NUMBER_FIELDS = ["deal_value", "close_probability", "setup_amount", "training_amount", "support_amount",
  "other_amount"];
const asHeadingKey = text => String(text).trim().toLowerCase().replace(/\s+/g, "_");
const dealHeader = dealsCsv[0], dealRows = dealsCsv.slice(1);
// typed out here on purpose, so the test does not trust the script's own list
const EXPECTED_ORDER = ["Start Here", "Config", "Admin Lists", "Products", "Sales by Product", "Weekly Comparison",
  "Monthly Results"].concat(regions.map(r => r[1]), [
  "All Deals", "Closed Won", "Pipeline Summary", "Renewals",
  "Monthly Leaderboard", "New Client Ranking", "Targets", "Delivery Tracker",
  "Accounts", "Contacts", "Spend History", "Account Summary", "Account View", "Hierarchy",
  "Last Week", "Calling Codes", "Lead Routing",
  "Salespeople", "Name Map", "Notes", "Issues", "Checks", "Answer Key"]);
const LATER_TABS = [];

/** Rows of a tab below the header row, as arrays. */
function dataRows(sheet, headerRow = 2) {
  const out = [];
  const lastRow = sheet.getLastRow(), lastColumn = sheet.getLastColumn();   // counted once: it is slow here
  for (let r = headerRow + 1; r <= lastRow; r++) {
    const row = []; for (let c = 1; c <= lastColumn; c++) row.push(sheet.get(r, c));
    if (row.some(v => v !== "")) out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("first run builds 36 tabs in the right order and removes the blank Sheet1", () => {
  const { ss, api, alerts } = makeEnv();
  api.setupDemo();
  assert.deepStrictEqual(ss.getSheets().map(s => s.name), EXPECTED_ORDER);
  assert.strictEqual(EXPECTED_ORDER.length, 36);
  assert.strictEqual(new Set(EXPECTED_ORDER).size, 36);
  assert.strictEqual(alerts.length, 0, "a first run must not ask anything");
});

test("a Sheet1 that holds something is never deleted", () => {
  const { ss, api } = makeEnv(["Sheet1"]);
  ss.getSheetByName("Sheet1").set(1, 1, "my own note");
  api.setupDemo();
  assert.ok(ss.getSheetByName("Sheet1"), "Sheet1 with content must stay");
});

test("every tab has the Illustrative data banner in row 1", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  ss.getSheets().forEach(s => assert.ok(String(s.get(1, 1)).startsWith("Illustrative data"), s.name));
});

test("region tabs hold every deal exactly once, with the right types", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  let total = 0;
  const seenIds = new Set();
  regions.forEach(([regionId, regionName]) => {
    const sheet = ss.getSheetByName(regionName);
    const expected = dealRows.filter(r => r[dealHeader.indexOf("region_id")] === regionId);
    const rows = dataRows(sheet);
    assert.strictEqual(rows.length, expected.length, regionName + " row count");
    assert.deepStrictEqual(rows.map(r => r[0]), expected.map(r => r[0]), regionName + " deal order");
    rows.forEach((row, i) => {
      seenIds.add(row[0]);
      dealHeader.forEach((field, c) => {
        const want = field === "salesperson_id" ? (PERSON_NAMES[expected[i][c]] || "") : expected[i][c], got = row[c];
        if (NUMBER_FIELDS.includes(field)) {
          assert.strictEqual(typeof got, "number", `${row[0]} ${field} must be a number`);
          assert.strictEqual(got, Number(want));
        } else {
          assert.strictEqual(typeof got, "string", `${row[0]} ${field} must stay text (got ${got})`);
          assert.strictEqual(got, want, `${row[0]} ${field}`);
        }
      });
    });
    total += rows.length;
  });
  assert.strictEqual(total, dealRows.length);
  assert.strictEqual(seenIds.size, dealRows.length, "no deal id twice across the region tabs");
  assert.ok(dealRows.length >= 900, "the demo needs at least 900 deals");
});

test("planted odd values survive: 3 impossible dates and every odd-spaced name", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  const all = [];
  regions.forEach(r => dataRows(ss.getSheetByName(r[1])).forEach(row => all.push(row)));
  const dateCols = [dealHeader.indexOf("created_date"), dealHeader.indexOf("expected_close_date")];
  const nameCol = dealHeader.indexOf("account_name_typed");
  const notRealDate = v => !(/^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v);
  const badDates = all.filter(row => dateCols.some(c => notRealDate(row[c])));
  assert.strictEqual(badDates.length, 3);
  const odd = v => v !== v.trim() || /\s{2}/.test(v);
  assert.strictEqual(all.filter(r => odd(r[nameCol])).length, dealRows.filter(r => odd(r[nameCol])).length);
  assert.strictEqual(all.filter(r => r[2] === "").length, 5, "5 missing owners must stay blank");
});

test("supporting tabs match their CSV files cell by cell", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  [["Accounts", "companies.csv"], ["Name Map", "name_map.csv"], ["Salespeople", "salespeople.csv"], ["Answer Key", "planted_problems.csv"]]
    .forEach(([tab, file]) => {
      const csv = readCsv(file);
      const sheet = ss.getSheetByName(tab);
      assert.deepStrictEqual([...Array(csv[0].length).keys()].map(c => asHeadingKey(sheet.get(2, c + 1))), csv[0], tab + " header");
      const rows = dataRows(sheet);
      assert.strictEqual(rows.length, csv.length - 1, tab + " rows");
      rows.forEach((row, i) => assert.deepStrictEqual(row.map(String), csv[i + 1], tab + " row " + (i + 1)));
    });
  assert.strictEqual(dataRows(ss.getSheetByName("Salespeople")).length, 18);
});

test("new data tabs match their files cell by cell, with the right types", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  // [tab, file, columns that must be real numbers]
  [["Products", "products.csv", ["list_price"]],
   ["Targets", "targets.csv", ["target_value"]],
   ["Contacts", "contacts.csv", []],
   ["Spend History", "spend_history.csv", ["year", "spend"]],
   ["Delivery Tracker", "won_deal_details.csv", []],
   ["Calling Codes", "calling_codes.csv", []]]
    .forEach(([tab, file, numberNames]) => {
      const csv = readCsv(file);
      const sheet = ss.getSheetByName(tab);
      assert.deepStrictEqual(csv[0].map((_, c) => asHeadingKey(sheet.get(2, c + 1))), csv[0], tab + " header");
      const rows = dataRows(sheet);
      assert.ok(csv.length > 1, file + " must not be empty");
      assert.strictEqual(rows.length, csv.length - 1, tab + " row count");
      rows.forEach((row, i) => csv[0].forEach((field, c) => {
        const want = numberNames.includes(field) ? Number(csv[i + 1][c]) : csv[i + 1][c];
        assert.strictEqual(row[c], want, `${tab} row ${i + 1} ${field}`);
      }));
    });
});

test("Last Week holds every one of last week's deals, with the region tab headers", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  const csv = readCsv("deals_last_week.csv");
  const sheet = ss.getSheetByName("Last Week");
  const regionSheet = ss.getSheetByName(regions[0][1]);
  assert.deepStrictEqual(csv[0].map((_, c) => sheet.get(2, c + 1)), csv[0].map((_, c) => regionSheet.get(2, c + 1)));
  const rows = dataRows(sheet);
  assert.strictEqual(rows.length, csv.length - 1);
  rows.forEach((row, i) => csv[0].forEach((field, c) => {
    const isNumber = NUMBER_FIELDS.includes(field);
    const text = field === "salesperson_id" ? (PERSON_NAMES[csv[i + 1][c]] || "") : csv[i + 1][c];
    assert.strictEqual(row[c], isNumber ? Number(csv[i + 1][c]) : text, `row ${i + 1} ${field}`);
  }));
});

test("Lead Routing holds the 6 test leads, and the expected answers stay out of the Sheet", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  const leads = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "sample_leads.json"), "utf8"));
  const rows = dataRows(ss.getSheetByName("Lead Routing"));
  assert.strictEqual(rows.length, 6);
  rows.forEach((row, i) => {
    assert.strictEqual(row[0], leads[i].lead_id);
    assert.deepStrictEqual(JSON.parse(row[1]), leads[i]);
  });
  assert.ok(ss.snapshot().indexOf("expected_result") === -1);
  assert.deepStrictEqual(ss.getSheetByName("Lead Routing").getRange(2, 1, 1, 6).getValues()[0],
    ["Lead ID", "Lead (JSON)", "Market", "Owner", "Result", "Reason"]);
  rows.forEach(row => assert.strictEqual(row.length, 6));
  assert.strictEqual(rows.filter(row => row[4] === "Routed").length, 4, "four leads are routed at setup");
  assert.strictEqual(rows.filter(row => row[4] === "Needs review").length, 2, "two leads need review");
});

test("no tab is left waiting for a later step", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  assert.strictEqual(LATER_TABS.length, 0);
  ss.getSheets().forEach(sheet => assert.ok(![...sheet.cells.values()].includes("Built in a later step"), sheet.name));
});

test("an old 15-tab Sheet is upgraded to 36 tabs after one question", () => {
  const old = ["Config"].concat(regions.map(r => r[1]),
    ["All Deals", "Accounts", "Name Map", "Salespeople", "Notes", "Issues", "Answer Key", "Checks"]);
  const { ss, api, alerts } = makeEnv(old);
  old.forEach(name => ss.getSheetByName(name).set(1, 1, "old content"));
  api.setupDemo();
  assert.strictEqual(alerts.length, 1);
  assert.deepStrictEqual(ss.getSheets().map(s => s.name), EXPECTED_ORDER);
});

test("after setup the notes tab is empty and the built tabs are filled", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  assert.strictEqual(ss.getSheetByName("Notes").getLastRow(), 2, "no notes yet");
  ["All Deals", "Issues", "Checks"].forEach(tab => assert.ok(ss.getSheetByName(tab).getLastRow() > 2, tab + " must be filled"));
  const masterHeader = [...Array(15).keys()].map(c => ss.getSheetByName("All Deals").get(2, c + 1));
  assert.strictEqual(masterHeader[0], "Deal ID");
  assert.strictEqual(masterHeader[14], "Source");
});

test("Config tab reads back, passes the checker and holds plain text only", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  // copy into this test's own objects, because the script runs in a separate "room" (vm context)
  const cfg = JSON.parse(JSON.stringify(api.readConfig_(ss)));
  assert.strictEqual(cfg.regions.length, 6);
  assert.ok(cfg.regions.every(r => r.active === "Yes"));
  assert.deepStrictEqual(cfg.regions.map(r => r.tab_name), regions.map(r => r[1]));
  assert.strictEqual(cfg.columns.length, 21);
  assert.strictEqual(cfg.masterColumns.length, 26);
  assert.strictEqual(cfg.layout.header_row, "2");
  assert.strictEqual(cfg.layout.demo_today, "2026-11-24");
  assert.strictEqual(cfg.sort[0].field, "close_probability");
  assert.strictEqual(cfg.problems.length, 15);
  assert.strictEqual(api.validateConfig_(cfg, ss).length, 0);
  assert.doesNotThrow(() => api.assertConfigOk_(ss));
  const config = ss.getSheetByName("Config");
  for (let r = 1; r <= config.getLastRow(); r++) for (let c = 1; c <= 3; c++) {
    assert.strictEqual(config.formats.get(`${r},${c}`), "@", `Config cell ${r},${c} must be plain text`);
    assert.notStrictEqual(typeof config.get(r, c), "number");
  }
});

test("region tab headers match the Deal columns in Config", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  const cfg = JSON.parse(JSON.stringify(api.readConfig_(ss)));
  const headers = cfg.columns.map(c => c.header);
  regions.forEach(r => {
    const sheet = ss.getSheetByName(r[1]);
    assert.deepStrictEqual(headers.map((_, c) => sheet.get(2, c + 1)), headers);
    assert.strictEqual(sheet.frozenRows, 2);
  });
});

test("running setup again asks first, then gives exactly the same Sheet", () => {
  const { ss, api, alerts } = makeEnv();
  api.setupDemo();
  const first = ss.snapshot();
  api.setupDemo();
  assert.strictEqual(alerts.length, 1);
  assert.ok(alerts[0].text.indexOf("Config") !== -1 && alerts[0].text.indexOf("Fernhaven") !== -1);
  assert.strictEqual(ss.snapshot(), first, "second run must rebuild the same Sheet");
});

test("answering No on a re-run changes nothing", () => {
  const { ss, api } = makeEnv(["Sheet1"], ["NO"]);
  api.setupDemo();
  ss.getSheetByName("Notes").set(3, 1, "D0001");
  // the first run above was auto-answered (no alert), the next asks and gets NO
  const before = ss.snapshot();
  const result = api.setupDemo();
  assert.strictEqual(result, "cancelled");
  assert.strictEqual(ss.snapshot(), before);
});

test("the checker catches broken settings", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  const good = api.readConfig_(ss);
  const bad = fn => { const cfg = JSON.parse(JSON.stringify(good)); fn(cfg); return api.validateConfig_(cfg, ss).join(" | "); };
  assert.ok(/used twice/.test(bad(c => { c.tabs.notes = "Issues"; })));
  assert.ok(/must be remove, fix or flag/.test(bad(c => { c.problems[0].action = "delete"; })));
  assert.ok(/'deal_value' is missing/.test(bad(c => { c.columns = c.columns.filter(x => x.field !== "deal_value"); })));
  assert.ok(/not a deal column/.test(bad(c => { c.sort[0].field = "nope"; })));
  assert.ok(/must be Yes or No/.test(bad(c => { c.regions[0].active = "Maybe"; })));
  assert.ok(/higher than open_probability_max/.test(bad(c => { c.rules.open_probability_min = "95"; })));
  assert.ok(/does not exist in this Sheet/.test(bad(c => { c.regions[0].tab_name = "Nowhere"; })));
  assert.ok(/header_row must|banner_row must/.test(bad(c => { c.layout.header_row = "1"; })));
  assert.ok(/at least one region must be active/.test(bad(c => { c.regions.forEach(r => { r.active = "No"; }); })));
});

test("a missing Config section gives a clear error", () => {
  const { ss, api } = makeEnv();
  api.setupDemo();
  const config = ss.getSheetByName("Config");
  for (let r = 1; r <= config.getLastRow(); r++) if (config.get(r, 1) === "[Sorting]") config.set(r, 1, "[Sortin]");
  assert.throws(() => api.readConfig_(ss), /the section \[Sorting\] is missing/);
});

test("cut-short embedded data stops setup before anything is built", () => {
  const { ss, api, context } = makeEnv();
  vm.runInContext("SETUP_DATA.deals.pop();", context);
  assert.throws(() => api.setupDemo(), /cut short/);
  assert.deepStrictEqual(ss.getSheets().map(s => s.name), ["Sheet1"]);
});

test("SetupData.js matches the CSV files (row counts and fingerprints)", () => {
  const { api } = makeEnv();
  const names = { regions: "regions.csv", salespeople: "salespeople.csv", companies: "companies.csv",
    admin_lists: "admin_lists.csv", deals: "deals.csv", name_map: "name_map.csv", planted_problems: "planted_problems.csv",
    deals_last_week: "deals_last_week.csv", products: "products.csv", targets: "targets.csv",
    contacts: "contacts.csv", spend_history: "spend_history.csv", won_deal_details: "won_deal_details.csv",
    calling_codes: "calling_codes.csv" };
  assert.deepStrictEqual(Object.keys(api.SETUP_DATA).sort(), Object.keys(names).sort());
  const leadsText = fs.readFileSync(path.join(ROOT, "data", "sample_leads.json"), "utf8").replace(/\r\n/g, "\n");
  assert.strictEqual(api.SETUP_DATA_META.sample_leads.sha256,
    crypto.createHash("sha256").update(leadsText).digest("hex"), "leads fingerprint");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(api.SAMPLE_LEADS)), JSON.parse(leadsText));
  Object.keys(names).forEach(key => {
    const text = fs.readFileSync(path.join(ROOT, "data", names[key]), "utf8").replace(/\r\n/g, "\n");
    assert.strictEqual(api.SETUP_DATA_META[key].sha256, crypto.createHash("sha256").update(text).digest("hex"), key + " fingerprint");
    assert.strictEqual(api.SETUP_DATA_META[key].rows, text.trimEnd().split("\n").length - 1, key + " rows");
    assert.strictEqual(api.SETUP_DATA[key].join("\n") + "\n", text, key + " text");
  });
});

test("no region or tab name is written inside the engine code", () => {
  ["Setup.js", "Config.js", "Menu.js", "Engine.js", "Refresh.js", "Triggers.js", "Format.js", "Formulas.js",
    "Reports.js", "Performance.js", "AccountReports.js", "Weekly.js", "Leads.js", "StartHere.js"].forEach(file => {
    const code = fs.readFileSync(path.join(ROOT, "apps_script", file), "utf8");
    regions.forEach(r => assert.ok(code.indexOf(r[1]) === -1, `${file} must not contain the region name ${r[1]}`));
    ["All Deals", "Name Map", "Answer Key", "Delivery Tracker", "Lead Routing", "Calling Codes",
      "Spend History", "Last Week", "Start Here", "Pipeline Summary", "Closed Won", "Account Summary",
      "Monthly Results", "Monthly Leaderboard", "New Client Ranking", "Sales by Product", "Account View",
      "Weekly Comparison", "Hierarchy"]
      .forEach(name => assert.ok(code.indexOf(name) === -1, `${file} must not contain '${name}'`));
  });
});

test("the Deal Board menu offers refresh, the row switch and setup", () => {
  const { api, menus } = makeEnv();
  api.onOpen();
  assert.strictEqual(menus.length, 1);
  assert.strictEqual(menus[0].name, "Deal Board");
  assert.strictEqual(JSON.stringify(menus[0].items.map(item => item[1])),
    JSON.stringify(["refreshBoard", "saveWeekAsLastWeek", "applyLook", "turnOnRowUpdates", "turnOffRowUpdates",
      "setupDemo"]));
  assert.ok(menus[0].added);
});

// ---------------------------------------------------------------------------
if (require.main === module) {
  let failed = 0;
  tests.forEach(([name, fn]) => {
    try { fn(); console.log("PASS  " + name); }
    catch (e) { failed++; console.log("FAIL  " + name + "\n      " + String(e.message).split("\n")[0]); }
  });
  console.log(`\n${tests.length - failed} of ${tests.length} tests passed`);
  process.exit(failed ? 1 : 0);
}
module.exports = { makeEnv, readCsv, dataRows, ROOT };
