/**
 * ONE-TIME SETUP FOR THE DEMO SHEET
 *
 * What this file does: when you run setupDemo(), it builds every tab of the demo Sheet
 * from the made-up data that travels inside SetupData.js: the Config tab, one tab per
 * region (with that region's deals), the supporting tabs, and empty tabs for later steps.
 * Why: this is the simplest way to get the data and the structure into a Google Sheet
 * with no manual importing, and it can be re-run to rebuild the same Sheet.
 *
 * It only touches the Sheet it is pasted into.
 * @OnlyCurrentDoc
 */

// What each Config section is for (shown under the section title in the Config tab).
const SECTION_NOTES = {
  "Layout": "Where the banner, headers and data sit on every tab",
  "Tabs": "The name of each non-region tab",
  "Regions": "One row per region. To add a region, add a row and a tab. active = Yes or No",
  "Deal columns": "The columns of every region tab, in order. The script finds columns by header text",
  "Master columns": "The columns of the master list tab, in order",
  "Rules": "The words and numbers used to judge a deal",
  "Sorting": "How the master list is ordered (1 = first)",
  "Problem handling": "What to do with each problem: remove, fix or flag"
};

/**
 * Build the whole demo Sheet. Run this once from the editor.
 * Why: one click gives a complete, repeatable starting Sheet.
 */
function setupDemo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const L = starterLayout_();
  const tables = loadEmbeddedTables_();
  const plan = buildTabPlan_(tables, L);

  // if some tabs already exist, ask before clearing them
  const existing = plan.filter(p => ss.getSheetByName(p.name)).map(p => p.name);
  if (existing.length > 0 && !confirmReplace_(existing)) {
    ss.toast("Setup cancelled. Nothing was changed.", "Deal Board", 8);
    return "cancelled";
  }

  const summary = [];
  plan.forEach(p => {
    const sheet = clearedSheet_(ss, p.name);
    p.write(sheet);
    const wantedLastRow = Math.max(p.rowCount > 0 ? L.firstDataRow - 1 + p.rowCount : L.headerRow, 1);
    if (!p.skipRowCheck && sheet.getLastRow() !== wantedLastRow) {
      throw new Error("Tab '" + p.name + "' has " + sheet.getLastRow() + " rows, expected " + wantedLastRow + ".");
    }
    summary.push(p.name + ": " + p.rowCount + " data rows");
  });

  // all deals must be split across the region tabs without loss
  const regionTotal = plan.filter(p => p.isRegion).reduce((sum, p) => sum + p.rowCount, 0);
  if (regionTotal !== tables.deals.rows.length) {
    throw new Error("Region tabs hold " + regionTotal + " deals, but the data has " + tables.deals.rows.length + ".");
  }

  orderTabs_(ss, plan.map(p => p.name));
  removeBlankDefaultTab_(ss, plan.map(p => p.name));

  // the Config tab we just wrote must read back cleanly
  const problems = validateConfig_(readConfig_(ss), ss);
  if (problems.length > 0) throw new Error("The new Config tab has problems:\n- " + problems.join("\n- "));

  ss.setActiveSheet(ss.getSheetByName(CONFIG_TAB_NAME));
  const message = "Setup complete: " + plan.length + " tabs, " + regionTotal + " deals in " +
    plan.filter(p => p.isRegion).length + " region tabs.";
  console.log(message + "\n" + summary.join("\n"));
  ss.toast(message + " See the execution log for row counts.", "Deal Board", 10);
  return message;
}

/**
 * The banner, header and data rows from the starter settings, as numbers.
 * Why: the first build uses the starter values, which are the same values written to Config.
 */
function starterLayout_() {
  const get = key => STARTER.layout.filter(row => row[0] === key)[0][1];
  return {
    bannerRow: Number(get("banner_row")),
    headerRow: Number(get("header_row")),
    firstDataRow: Number(get("first_data_row")),
    bannerText: get("banner_text")
  };
}

/**
 * Read the embedded CSV text into tables: { header: [...], rows: [[...], ...] }.
 * Why: it also checks the row counts against the numbers recorded when the data was
 * embedded, so a half-pasted data file is caught before anything is built.
 */
function loadEmbeddedTables_() {
  if (typeof SETUP_DATA === "undefined" || typeof SETUP_DATA_META === "undefined") {
    throw new Error("SetupData.js is missing. Paste it into the project first.");
  }
  const tables = {};
  Object.keys(SETUP_DATA).forEach(name => {
    const lines = SETUP_DATA[name];
    const parsed = Utilities.parseCsv(lines.join("\n"));
    tables[name] = { header: parsed[0], rows: parsed.slice(1) };
    if (tables[name].rows.length !== SETUP_DATA_META[name].rows) {
      throw new Error("Embedded data '" + name + "' has " + tables[name].rows.length +
        " rows, expected " + SETUP_DATA_META[name].rows + ". The SetupData file may be cut short.");
    }
  });
  return tables;
}

/**
 * List every tab to build, in order, with a function that writes it.
 * Why: one list drives the build, the order and the row checks.
 */
function buildTabPlan_(tables, L) {
  const tabName = role => STARTER.tabs.filter(row => row[0] === role)[0][1];
  const dealHeaders = STARTER.columns.map(c => c[1]);
  const dealFields = STARTER.columns.map(c => c[0]);

  // the embedded deals must have exactly the columns the starter settings list
  if (tables.deals.header.join(",") !== dealFields.join(",")) {
    throw new Error("The deals data columns do not match the Deal columns in ConfigStarter.js.");
  }
  const idCol = dealFields.indexOf("region_id");
  const numberCols = STARTER.columns.map((c, i) => c[2] === "number" ? i : -1).filter(i => i >= 0);
  const textCols = STARTER.columns.map((c, i) => c[2] === "date_text" ? i : -1).filter(i => i >= 0);

  const plan = [];
  const configRows = configTabRows_(tables);
  plan.push({
    name: CONFIG_TAB_NAME, rowCount: configRows.length, skipRowCheck: true,
    write: sheet => writeConfigTab_(sheet, L, configRows)
  });

  // one tab per region, holding that region's deals as typed
  tables.regions.rows.forEach(region => {
    const regionId = region[0], regionName = region[1];
    const rows = tables.deals.rows
      .filter(r => r[idCol] === regionId)
      .map(r => r.map((v, i) => numberCols.indexOf(i) !== -1 ? Number(v) : v));
    plan.push({
      name: regionName, rowCount: rows.length, isRegion: true,
      write: sheet => writeDataTab_(sheet, L, dealHeaders, rows,
        { textColumns: textCols.map(i => i + 1), numberColumns: numberCols.map(i => i + 1) })
    });
  });

  // the master list: only headers for now, the combine step fills it later
  const masterHeaders = STARTER.masterColumns.map(c => c[1]);
  plan.push({ name: tabName("master"), rowCount: 0, write: sheet => writeDataTab_(sheet, L, masterHeaders, [], {}) });

  // supporting tabs loaded straight from the CSV files (their own header text)
  [["accounts", "companies"], ["name_map", "name_map"], ["salespeople", "salespeople"], ["answer_key", "planted_problems"]]
    .forEach(pair => {
      const table = tables[pair[1]];
      plan.push({
        name: tabName(pair[0]), rowCount: table.rows.length,
        write: sheet => writeDataTab_(sheet, L, table.header, table.rows, {})
      });
    });

  // empty tabs that later steps fill, with headers only
  ["notes", "issues", "checks"].forEach(role => {
    plan.push({
      name: tabName(role), rowCount: 0,
      write: sheet => writeDataTab_(sheet, L, STARTER.placeholderHeaders[role], [], {})
    });
  });

  // keep the order: Config, regions, master, accounts, name map, salespeople, notes, issues, answer key, checks
  const order = [CONFIG_TAB_NAME].concat(tables.regions.rows.map(r => r[1]),
    ["master", "accounts", "name_map", "salespeople", "notes", "issues", "answer_key", "checks"].map(tabName));
  return order.map(name => plan.filter(p => p.name === name)[0]);
}

/**
 * Ask whether to clear tabs that already exist.
 * Why: running setup again rebuilds the tabs, so it must not do that without a yes.
 */
function confirmReplace_(names) {
  try {
    const ui = SpreadsheetApp.getUi();
    const answer = ui.alert("Rebuild the demo tabs?",
      "These tabs already exist and will be cleared and rebuilt:\n\n" + names.join(", ") +
      "\n\nNotes, issues and checks on them will be lost.", ui.ButtonSet.YES_NO);
    return answer === ui.Button.YES;
  } catch (e) {
    throw new Error("Some tabs already exist. Open this Sheet in a browser tab and run setupDemo again, so it can ask you.");
  }
}

/**
 * Get a tab with this name, empty. Create it if it does not exist.
 * Why: a re-run reuses the same tab, so no tab is ever deleted.
 */
function clearedSheet_(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) return ss.insertSheet(name);
  sheet.clear();
  sheet.setFrozenRows(0);
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).clearDataValidations();
  return sheet;
}

/**
 * Write one data tab: banner row, header row, then the data rows.
 * Why: every tab looks the same, with the Illustrative data banner at the top.
 * options.textColumns = columns kept as plain text (so dates stay exactly as typed)
 * options.numberColumns = columns shown with thousands separators
 */
function writeDataTab_(sheet, L, header, rows, options) {
  const nCols = header.length;
  const above = [];
  for (let r = 1; r < L.firstDataRow; r++) above.push(new Array(nCols).fill(""));
  above[L.bannerRow - 1][0] = L.bannerText;
  above[L.headerRow - 1] = header.slice();
  const all = above.concat(rows.map(r => r.slice()));

  (options.textColumns || []).forEach(c => sheet.getRange(1, c, sheet.getMaxRows(), 1).setNumberFormat("@"));
  sheet.getRange(1, 1, all.length, nCols).setValues(all);
  if (rows.length > 0) {
    (options.numberColumns || []).forEach(c => sheet.getRange(L.firstDataRow, c, rows.length, 1).setNumberFormat("#,##0"));
  }

  sheet.getRange(L.bannerRow, 1).setFontWeight("bold").setFontColor("#5f6368");
  sheet.getRange(L.headerRow, 1, 1, nCols).setFontWeight("bold").setBackground("#e8eaed").setWrap(true);
  sheet.setFrozenRows(L.headerRow);
  setColumnWidths_(sheet, header, rows);
}

/**
 * Set each column's width from the longest text in it.
 * Why: the banner text is long and would stretch column A if Google sized the columns itself.
 */
function setColumnWidths_(sheet, header, rows) {
  header.forEach((name, c) => {
    let longest = String(name).length;
    rows.forEach(r => { longest = Math.max(longest, String(r[c]).length); });
    sheet.setColumnWidth(c + 1, Math.min(280, Math.max(80, longest * 8 + 24)));
  });
}

/**
 * The rows of the Config tab: banner, then each section (title, header row, data, blank row).
 * Why: the Config tab is the single place for settings; this is its first content.
 */
function configTabRows_(tables) {
  const regionRows = tables.regions.rows.map(r => [r[0], r[1], "Yes"]);
  const sections = [
    ["Layout", ["setting", "value", "meaning"], STARTER.layout],
    ["Tabs", ["role", "tab_name", "meaning"], STARTER.tabs],
    ["Regions", ["region_id", "tab_name", "active"], regionRows],
    ["Deal columns", ["field", "header", "type"], STARTER.columns],
    ["Master columns", ["field", "header"], STARTER.masterColumns],
    ["Rules", ["setting", "value", "meaning"], STARTER.rules],
    ["Sorting", ["order", "field", "direction"], STARTER.sort],
    ["Problem handling", ["problem_type", "action", "message"], STARTER.problems]
  ];
  const pad = row => row.concat(new Array(3 - row.length).fill(""));
  const rows = [];
  sections.forEach(s => {
    rows.push(pad(["[" + s[0] + "]", SECTION_NOTES[s[0]]]));
    rows.push(pad(s[1]));
    s[2].forEach(r => rows.push(pad(r)));
    rows.push(["", "", ""]);
  });
  return rows;
}

/**
 * Write the Config tab. All values are stored as plain text, and the engine converts numbers.
 * Why: plain text stops Google turning "2026-11-24" into a date or "1" into a number
 * differently on different computers.
 */
function writeConfigTab_(sheet, L, configRows) {
  const above = [];
  for (let r = 1; r < L.bannerRow + 2; r++) above.push(["", "", ""]);
  above[L.bannerRow - 1][0] = L.bannerText;
  const all = above.concat(configRows);

  sheet.getRange(1, 1, all.length, 3).setNumberFormat("@");
  sheet.getRange(1, 1, all.length, 3).setValues(all);

  sheet.getRange(L.bannerRow, 1).setFontWeight("bold").setFontColor("#5f6368");
  const firstRow = above.length + 1;
  configRows.forEach((row, i) => {
    const text = String(row[0]);
    if (text.charAt(0) === "[") {
      sheet.getRange(firstRow + i, 1, 1, 3).setFontWeight("bold").setBackground("#e8eaed");
      sheet.getRange(firstRow + i + 1, 1, 1, 3).setFontStyle("italic");
    }
  });
  sheet.setColumnWidth(1, 240);
  sheet.setColumnWidth(2, 300);
  sheet.setColumnWidth(3, 520);
}

/**
 * Put the tabs in the wanted order.
 * Why: the demo should open on Config, then the regions, then the master list.
 */
function orderTabs_(ss, names) {
  names.forEach((name, i) => {
    ss.setActiveSheet(ss.getSheetByName(name));
    ss.moveActiveSheet(i + 1);
  });
}

/**
 * Delete the blank "Sheet1" that a new Google Sheet starts with.
 * Why: it is empty and would only confuse a reader. A tab with anything in it is never deleted.
 */
function removeBlankDefaultTab_(ss, keepNames) {
  ss.getSheets().forEach(sheet => {
    const name = sheet.getName();
    if ((name === "Sheet1" || name === "Sheet 1") && keepNames.indexOf(name) === -1
        && sheet.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sheet);
    }
  });
}
