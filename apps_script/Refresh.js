/**
 * REFRESH: read the Sheet, run the engine, write the results
 *
 * What this file does: reads every active region tab and the supporting tabs, asks
 * Engine.js to build the board, then rewrites the master list, Issues and Checks tabs.
 * It also keeps the region tab formulas in place (see Formulas.js).
 * Why: it rebuilds from the source tabs every time, so nothing can be counted twice
 * and a mistake fixes itself on the next update.
 */

const LOCK_WAIT_MS = 25000;   // how long to wait if another update is still running

/**
 * Run one piece of work at a time.
 * Why: two quick edits must not rewrite the master list at the same moment.
 */
function withLock_(ss, work) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    ss.toast("Another update is still running. Use Deal Board > Refresh now in a moment.", "Deal Board", 8);
    return null;
  }
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

/** Menu button: update the board now. */
function refreshBoard() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  withLock_(ss, () => ss.toast(refreshBoard_(ss), "Deal Board", 6));
}

/**
 * Update the master list, Issues and Checks. Returns a short message.
 * If anything goes wrong, the last good list stays and the banner says it was not updated.
 * Why: a reader must never mistake an out-of-date list for a current one.
 * startedAt = when the work began, so the banner can say how long the update took.
 */
function refreshBoard_(ss, startedAt) {
  const started = startedAt || Date.now();
  try {
    const cfg = assertConfigOk_(ss);
    const input = readBoardInput_(ss, cfg);
    const board = buildBoard_(input);
    const checks = runBoardChecks_(board, cfg.sort, readAnswerKey_(ss, cfg));

    writeMaster_(ss, cfg, board);
    writeBody_(ss.getSheetByName(cfg.tabs.issues), cfg, 6, board.issues.map(i =>
      [safeText_(i.deal_id), i.region_name, i.type, safeText_(i.found), i.action, i.message]));
    writeBody_(ss.getSheetByName(cfg.tabs.checks), cfg, 4, checks);

    SpreadsheetApp.flush();   // send the waiting changes first, so the time includes them
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    setMasterBanner_(ss, cfg, "Last updated " + timeStamp_(ss) + " (update took " + seconds + " s)");
    return "Updated: " + board.rows.length + " deals, " + board.removedCount + " repeats left out, " +
      checks.filter(c => c[3] === "PASS").length + " of " + checks.length + " checks passed.";
  } catch (error) {
    markNotUpdated_(ss, String(error.message || error).split("\n")[0]);
    throw error;
  }
}

/** The current date and time in the Sheet's time zone. */
function timeStamp_(ss) {
  return Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), "yyyy-MM-dd HH:mm");
}

/** Put a status after the banner text on the master list tab. */
function setMasterBanner_(ss, cfg, status) {
  ss.getSheetByName(cfg.tabs.master).getRange(Number(cfg.layout.banner_row), 1)
    .setValue(cfg.layout.banner_text + "  |  " + status);
}

/** Say on the master list that the update failed. If even that is impossible, only the message shows. */
function markNotUpdated_(ss, reason) {
  try {
    const cfg = readConfig_(ss);
    setMasterBanner_(ss, cfg, "NOT UPDATED: " + reason);
  } catch (ignored) {
    // the Config tab itself cannot be read; the error message below still reaches the user
  }
  ss.toast("The board was not updated: " + reason, "Deal Board", 15);
}

/**
 * Read one tab: its header texts and its data rows, each with its row number.
 * Cells are not trimmed. Why: extra spaces in a typed name are something to detect.
 */
function readTab_(ss, tabName, cfg) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error("The tab '" + tabName + "' is missing.");
  const headerRow = Number(cfg.layout.header_row), firstRow = Number(cfg.layout.first_data_row);
  const lastRow = sheet.getLastRow(), lastColumn = Math.max(sheet.getLastColumn(), 1);
  const header = sheet.getRange(headerRow, 1, 1, lastColumn).getValues()[0].map(v => String(v).trim());
  const rows = [];
  if (lastRow >= firstRow) {
    sheet.getRange(firstRow, 1, lastRow - firstRow + 1, lastColumn).getValues().forEach((values, i) => {
      if (values.some(v => v !== "")) rows.push({ values: values, row: firstRow + i });
    });
  }
  return { sheet: sheet, header: header, rows: rows };
}

/** Where a column is, found by its header text. Why: columns may be moved without breaking anything. */
function columnAt_(table, headerText, tabName) {
  const i = table.header.indexOf(headerText);
  if (i === -1) throw new Error("The tab '" + tabName + "' has no column headed '" + headerText + "'.");
  return i;
}

/** Read a supporting tab as objects with the named columns. */
function readRecords_(ss, tabName, cfg, names) {
  const table = readTab_(ss, tabName, cfg);
  const keys = table.header.map(headerKey_);
  const at = names.map(name => {
    const i = keys.indexOf(name);
    if (i === -1) throw new Error("The tab '" + tabName + "' has no column for '" + name + "'.");
    return i;
  });
  return table.rows.map(r => {
    const record = {};
    names.forEach((name, n) => { record[name] = String(r.values[at[n]]); });
    return record;
  });
}

/** Gather everything the engine needs. */
function readBoardInput_(ss, cfg) {
  const salespeople = readRecords_(ss, cfg.tabs.salespeople, cfg, ["salesperson_id", "salesperson_name"]);
  // region tabs show owner names; the engine works with their IDs (an ID typed directly also works)
  const idOfName = {};
  salespeople.forEach(s => { idOfName["#" + s.salesperson_name] = s.salesperson_id; });
  const deals = [];
  const amountFields = ruleList_(cfg.rules.amount_fields);
  cfg.regions.filter(r => r.active === "Yes").forEach(region => {
    let table = readTab_(ss, region.tab_name, cfg);
    // if a formula was missing or typed over, put it back and read the tab again
    const restored = [ensureDealValueFormulas_(table, cfg, region.tab_name),
      ensureRegionTotals_(table, cfg, region.tab_name)];
    if (restored.indexOf(true) !== -1) {
      SpreadsheetApp.flush();
      table = readTab_(ss, region.tab_name, cfg);
    }
    const at = cfg.columns.map(c => columnAt_(table, c.header, region.tab_name));
    const sheetId = table.sheet.getSheetId();
    const valueAt = at[cfg.columns.map(c => c.field).indexOf("deal_value")];
    table.rows.forEach(r => {
      const deal = { region_name: region.tab_name, sheet_id: sheetId, row: r.row, shown_value: r.values[valueAt] };
      cfg.columns.forEach((c, n) => {
        const v = r.values[at[n]];
        // an empty amount means nothing was charged; any other empty number is missing
        if (c.type === "number") {
          deal[c.field] = String(v).trim() === "" ? (amountFields.indexOf(c.field) === -1 ? NaN : 0) : Number(v);
        }
        else if (c.field === "account_name_typed" || c.type === "date_text") deal[c.field] = v;
        else if (c.type === "person") deal[c.field] = idOfName["#" + String(v).trim()] || String(v).trim();
        else deal[c.field] = String(v).trim();
      });
      deal.account_name_typed = String(deal.account_name_typed);
      if (deal.deal_id !== "" || deal.account_name_typed.trim() !== "") {
        deals.push(deal);
      }
    });
  });

  return {
    rules: cfg.rules,
    sort: cfg.sort,
    problems: cfg.problems,
    today: cfg.layout.demo_today,
    deals: deals,
    accounts: readRecords_(ss, cfg.tabs.accounts, cfg, ["company_id", "company_name", "account_type"]),
    nameMap: readRecords_(ss, cfg.tabs.name_map, cfg, ["typed_name", "company_id"]),
    salespeople: salespeople,
    notes: readNotes_(ss, cfg)
  };
}

/** The saved notes: { "#D0001": "text" }. The Notes tab columns are Deal ID, Note, Last updated. */
function readNotes_(ss, cfg) {
  const notes = {};
  readTab_(ss, cfg.tabs.notes, cfg).rows.forEach(r => {
    const id = String(r.values[0]).trim();
    if (id !== "") notes["#" + id] = String(r.values[1] === undefined ? "" : r.values[1]);
  });
  return notes;
}

/** The planted problems, used only by the checks. */
function readAnswerKey_(ss, cfg) {
  return readRecords_(ss, cfg.tabs.answer_key, cfg, ["deal_id", "problem_type"]);
}

/**
 * Stop typed text from being read as a formula.
 * Why: a name or note that starts with "=" must stay plain text.
 */
function safeText_(value) {
  const text = String(value);
  return /^[=+\-@']/.test(text) ? "'" + text : text;
}

/** Replace the data rows of an output tab, keeping its banner, headers and formats. */
function writeBody_(sheet, cfg, nCols, rows) {
  const firstRow = Number(cfg.layout.first_data_row);
  const needed = firstRow - 1 + rows.length;
  if (needed > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
  sheet.getRange(firstRow, 1, sheet.getMaxRows() - firstRow + 1, nCols).clearContent();
  if (rows.length > 0) sheet.getRange(firstRow, 1, rows.length, nCols).setValues(rows);
}

/**
 * Write the master list in the column order given in Config, with a link on each row
 * back to the exact row on its region tab.
 */
function writeMaster_(ss, cfg, board) {
  const sheet = ss.getSheetByName(cfg.tabs.master);
  const columns = cfg.masterColumns;
  const firstRow = Number(cfg.layout.first_data_row);
  const typedByPerson = ["deal_id", "owner_name", "account_name", "product", "package_tier", "delivery_site",
    "status", "created_date", "expected_close_date", "setup_choice", "training_choice", "support_choice",
    "billing_status", "invoice_number", "note"];
  const money = ruleList_(cfg.rules.amount_fields).concat("deal_value");

  const rows = board.rows.map(deal => columns.map(column => {
    if (column.field === "source_link") {
      return '=HYPERLINK("#gid=' + deal.sheet_id + '&range=A' + deal.row + '","Open row")';
    }
    const v = deal[column.field];
    if (v === undefined || (typeof v === "number" && !isFinite(v))) return "";
    return typedByPerson.indexOf(column.field) !== -1 ? safeText_(v) : v;
  }));

  const headerRange = sheet.getRange(Number(cfg.layout.header_row), 1, 1, columns.length);
  headerRange.setValues([columns.map(c => c.header)]);
  // dates stay as typed text; values get thousands separators
  columns.forEach((column, i) => {
    const body = sheet.getRange(firstRow, i + 1, Math.max(rows.length, 1), 1);
    if (column.field === "created_date" || column.field === "expected_close_date") body.setNumberFormat("@");
    if (money.indexOf(column.field) !== -1) body.setNumberFormat("#,##0");
  });
  writeBody_(sheet, cfg, columns.length, rows);
}
