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
  "Problem handling": "What to do with each problem: remove, fix or flag",
  "Look": "Colours, highlight limits, drop-down choices, and which tabs share a colour. After a change use Deal Board > Apply colours and drop-downs"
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

  // build the combined list straight away, so the Sheet is complete after one run.
  // This also puts the formulas on the region tabs (Formulas.js) and the report tabs (Reports.js).
  const cfg = readConfig_(ss);
  ss.setSpreadsheetTimeZone(cfg.layout.time_zone);
  const boardMessage = refreshBoard_(ss, null, true, true);
  applyLook_(ss, cfg);

  ss.setActiveSheet(ss.getSheetByName(CONFIG_TAB_NAME));
  const message = "Setup complete: " + plan.length + " tabs, " + regionTotal + " deals in " +
    plan.filter(p => p.isRegion).length + " region tabs.";
  console.log(message + "\n" + boardMessage + "\n" + summary.join("\n"));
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

  // deal tabs (the regions and the saved copy of last week) share columns and types
  const dealOptions = { textColumns: textCols.map(i => i + 1), numberColumns: numberCols.map(i => i + 1) };
  // people read names, not codes: "person" columns show the salesperson's name
  const personCols = STARTER.columns.map((c, i) => c[2] === "person" ? i : -1).filter(i => i >= 0);
  const nameOf = {};
  tables.salespeople.rows.forEach(r => { nameOf[r[0]] = r[1]; });
  const dealTab = (name, deals) => {
    const rows = toNumbers_(deals, numberCols)
      .map(r => r.map((v, i) => personCols.indexOf(i) !== -1 && nameOf[v] ? nameOf[v] : v));
    return {
      name: name, rowCount: rows.length,
      write: sheet => writeDataTab_(sheet, L, dealHeaders, rows, dealOptions)
    };
  };

  // one tab per region, holding that region's deals as typed
  tables.regions.rows.forEach(region => {
    const regionId = region[0], regionName = region[1];
    const tab = dealTab(regionName, tables.deals.rows.filter(r => r[idCol] === regionId));
    tab.isRegion = true;
    plan.push(tab);
  });

  // the saved copy of last week's deals, used later for the weekly comparison
  if (tables.deals_last_week.header.join(",") !== dealFields.join(",")) {
    throw new Error("Last week's data columns do not match the Deal columns in ConfigStarter.js.");
  }
  plan.push(dealTab(tabName("last_week"), tables.deals_last_week.rows));

  // the master list: only headers for now, the combine step fills it later
  const masterHeaders = STARTER.masterColumns.map(c => c[1]);
  plan.push({ name: tabName("master"), rowCount: 0, write: sheet => writeDataTab_(sheet, L, masterHeaders, [], {}) });

  // tabs loaded straight from a data file (they keep the file's own header text)
  STARTER.dataTabs.forEach(spec => {
    const role = spec[0], table = tables[spec[1]];
    const positions = names => names.map(n => {
      const i = table.header.indexOf(n);
      if (i === -1) throw new Error("The data for '" + spec[1] + "' has no column '" + n + "'.");
      return i;
    });
    const textAt = positions(spec[2]), numberAt = positions(spec[3]);
    const rows = toNumbers_(table.rows, numberAt);
    plan.push({
      name: tabName(role), rowCount: rows.length,
      write: sheet => writeDataTab_(sheet, L, table.header.map(niceHeading_), rows,
        { textColumns: textAt.map(i => i + 1), numberColumns: numberAt.map(i => i + 1) })
    });
  });

  // the lists behind the drop-downs: one column per list
  const listRows = adminListRows_(tables);
  plan.push({
    name: tabName("admin_lists"), rowCount: listRows.length,
    write: sheet => writeDataTab_(sheet, L, STARTER.adminListHeadings.map(h => h[1]), listRows, {})
  });

  // the test leads: one row per lead, the whole lead kept as JSON text
  const leadRows = loadSampleLeads_().map(lead => [lead.lead_id, JSON.stringify(lead), "", "", "", ""]);
  plan.push({
    name: tabName("lead_routing"), rowCount: leadRows.length,
    write: sheet => writeDataTab_(sheet, L, STARTER.leadHeaders, leadRows, { textColumns: [1, 2] })
  });

  // empty tabs that later steps fill, with headers only
  ["notes", "issues", "checks"].forEach(role => {
    plan.push({
      name: tabName(role), rowCount: 0,
      write: sheet => writeDataTab_(sheet, L, STARTER.placeholderHeaders[role], [], {})
    });
  });

  // report tabs: only the banner here. Reports.js writes their headings and formulas.
  STARTER.reportTabs.forEach(role => {
    plan.push({
      name: tabName(role), rowCount: 0, skipRowCheck: true,
      write: sheet => {
        sheet.getRange(L.bannerRow, 1).setValue(L.bannerText);
        sheet.getRange(L.bannerRow, 1).setFontWeight("bold").setFontColor("#5f6368");
      }
    });
  });

  // tabs that a later step builds: banner and one line of text
  STARTER.laterTabs.forEach(role => {
    plan.push({
      name: tabName(role), rowCount: 0,
      write: sheet => writeDataTab_(sheet, L, [STARTER.laterTabText], [], {})
    });
  });

  return orderPlan_(plan, tables.regions.rows.map(r => r[1]), tabName);
}

/**
 * The rows of the admin lists tab. The lists have different lengths, so shorter
 * columns end in blank cells.
 * Why: every choice in a drop-down comes from a tab that a person can edit.
 */
function adminListRows_(tables) {
  const rule = key => STARTER.rules.filter(r => r[0] === key)[0][1];
  const column = (table, name) => {
    const at = table.header.indexOf(name);
    if (at === -1) throw new Error("A data file has no column '" + name + "'.");
    return table.rows.map(r => r[at]).filter(v => v !== "");
  };
  const different = values => values.filter((v, i) => values.indexOf(v) === i).sort();
  const lists = {
    status: [rule("status_won"), rule("status_lost"), rule("status_open")],
    close_probability: STARTER.probabilityChoices,
    delivery_owner: different(column(tables.won_deal_details, "admin_owner")),
    delivery_status: different(column(tables.won_deal_details, "delivery_status")),
    account_type: [rule("tag_new"), rule("tag_existing")]
  };
  tables.admin_lists.header.forEach(name => { lists[name] = column(tables.admin_lists, name); });
  const columns = STARTER.adminListHeadings.map(h => {
    if (!lists[h[0]]) throw new Error("There is no list called '" + h[0] + "' for the admin lists tab.");
    return lists[h[0]];
  });
  const longest = Math.max.apply(null, columns.map(c => c.length));
  const rows = [];
  for (let i = 0; i < longest; i++) rows.push(columns.map(c => (i < c.length ? c[i] : "")));
  return rows;
}

/**
 * A data file's column name as a heading people can read: "company_id" becomes "Company ID".
 * Why: the engine can still find the column, because it ignores capitals and spaces.
 */
function niceHeading_(name) {
  const words = String(name).replace(/_/g, " ").replace(/\bid\b/g, "ID");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Copy the rows, turning the text in the chosen columns into real numbers.
 * Why: the Sheet must be able to add these columns up.
 */
function toNumbers_(rows, numberAt) {
  return rows.map(r => r.map((v, i) => numberAt.indexOf(i) !== -1 ? Number(v) : v));
}

/**
 * The test leads that travel inside SetupData.js, with their count checked.
 * Why: a half-pasted data file must be caught before anything is built.
 */
function loadSampleLeads_() {
  if (typeof SAMPLE_LEADS === "undefined") {
    throw new Error("SetupData.js is old or cut short: the test leads are missing. Paste the new file.");
  }
  if (SAMPLE_LEADS.length !== SETUP_DATA_META.sample_leads.rows) {
    throw new Error("The test leads in SetupData.js look cut short.");
  }
  return SAMPLE_LEADS;
}

/**
 * Put the tab plan in the order listed in tabOrder.
 * Why: it also stops setup if a tab was left out of the order, or listed twice.
 */
function orderPlan_(plan, regionNames, tabName) {
  let names = [];
  STARTER.tabOrder.forEach(role => {
    if (role === "regions") names = names.concat(regionNames);
    else if (role === "config") names.push(CONFIG_TAB_NAME);
    else names.push(tabName(role));
  });
  const ordered = names.map(name => plan.filter(p => p.name === name)[0]);
  if (names.length !== plan.length || new Set(names).size !== names.length || ordered.some(p => !p)) {
    throw new Error("The tab order in ConfigStarter.js does not match the tabs to build.");
  }
  return ordered;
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
      "\n\nAnything typed on them, including notes, will be lost.", ui.ButtonSet.YES_NO);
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
  if (sheet.getMaxColumns() < nCols) sheet.insertColumnsAfter(sheet.getMaxColumns(), nCols - sheet.getMaxColumns());

  // data rows only: a plain text cell above them would show a total's formula as text
  (options.textColumns || []).forEach(c =>
    sheet.getRange(L.firstDataRow, c, sheet.getMaxRows() - L.firstDataRow + 1, 1).setNumberFormat("@"));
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
    ["Problem handling", ["problem_type", "action", "message"], STARTER.problems],
    ["Look", ["setting", "value", "meaning"], STARTER.look]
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
