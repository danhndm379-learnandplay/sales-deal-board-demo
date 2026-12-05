/**
 * REFRESH: read the Sheet, run the engine, write the results
 *
 * What this file does: reads every active region tab and the supporting tabs, asks
 * Engine.js to build the board, then rewrites the master list, Issues and Checks tabs.
 * It also keeps the region tab formulas in place (see Formulas.js). The report tabs get their
 * formulas only at setup and at Refresh now, never on an edit (see Reports.js).
 * Why: it rebuilds from the source tabs every time, so nothing can be counted twice
 * and a mistake fixes itself on the next update. It works the whole list out again,
 * but writes only the rows that differ, because writing to a Sheet is slow.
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
  // the button rewrites everything, so it also repairs a damaged list
  withLock_(ss, () => ss.toast(refreshBoard_(ss, null, true, true), "Deal Board", 6));
}

/**
 * Update the master list, Issues and Checks. Returns a short message.
 * If anything goes wrong, the last good list stays and the banner says it was not updated.
 * Why: a reader must never mistake an out-of-date list for a current one.
 * watch = a stopwatch already running, when work was done before this (see newStopwatch_).
 * rewriteAll = true rewrites every output row, even those that look unchanged.
 * rebuildReports = true also puts the report formulas and report checks in place again.
 * A deal edit and a Config edit leave them alone: they calculate by themselves, and
 * building them takes too long for an edit.
 * settings = the Config tab, when the caller has just read it (it is checked, not read again).
 */
function refreshBoard_(ss, watch, rewriteAll, rebuildReports, settings) {
  const timer = watch || newStopwatch_();
  try {
    const cfg = settings ? checkedConfig_(settings, ss) : assertConfigOk_(ss);
    timer.lap("Checking the settings");
    const input = readBoardInput_(ss, cfg);
    const answerKey = readAnswerKey_(ss, cfg);
    timer.lap("Reading the tabs");
    const board = buildBoard_(input);
    const checks = runBoardChecks_(board, cfg.sort, answerKey);
    timer.lap("Working out the list");

    const listRows = writeMaster_(ss, cfg, board, rewriteAll);
    timer.lap("Writing the master list (" + rowsRewritten_(listRows) + ")");

    // the issues are written before any report: reading them afterwards could make the
    // script wait for the report formulas to be calculated
    const issueRows = writeBody_(ss.getSheetByName(cfg.tabs.issues), cfg, 6, board.issues.map(i =>
      [safeText_(i.deal_id), i.region_name, i.type, safeText_(i.found), i.action, i.message]), rewriteAll);

    let reports = null;
    if (rebuildReports) {
      timer.lap("Writing the issue list (" + rowsRewritten_(issueRows) + ")");
      reports = placeReports_(ss, cfg, Number(cfg.layout.first_data_row) + checks.length, timer,
        { defaultFirm: topWonFirm_(cfg, board.rows) });
    }
    // the report checks sit under the script's own checks. A normal update does not read
    // or write their rows. When the reports are rebuilt, all check rows are written
    // without being read first. Either way the script does not wait for their results.
    const checkRows = writeBody_(ss.getSheetByName(cfg.tabs.checks), cfg, 4,
      reports ? checks.concat(reports.checks) : checks, rewriteAll || Boolean(reports),
      { keepRowsBelow: !reports });
    timer.lap(rebuildReports ? "Writing the check list (" + rowsRewritten_(checkRows) + ")"
      : "Writing the issue and check lists (" + rowsRewritten_(issueRows + checkRows) + ")");

    // a full rebuild (setup, Refresh now) builds every report too, so it is not the time of a normal edit
    setMasterBanner_(ss, cfg, "Last updated " + timeStamp_(ss) + " (" + (rebuildReports ? "full rebuild" : "update")
      + " took " + timer.total() + " s)");
    ss.getSheetByName(cfg.tabs.master).getRange(Number(cfg.layout.banner_row), 1)
      .setNote("Time taken by the last update:\n" + timer.report());
    if (reports && reports.error) {
      ss.toast("The list was updated, but the report tabs were not: " + reports.error, "Deal Board", 15);
    }
    return "Updated: " + board.rows.length + " deals, " + board.removedCount + " repeats left out, " +
      checks.filter(c => c[3] === "PASS").length + " of " + checks.length + " list checks passed.";
  } catch (error) {
    markNotUpdated_(ss, String(error.message || error).split("\n")[0]);
    throw error;
  }
}

/** "1 row rewritten" or "4 rows rewritten", for the timing note. */
function rowsRewritten_(count) {
  return count + (count === 1 ? " row" : " rows") + " rewritten";
}

/**
 * A stopwatch for one update: each lap records how long one part took.
 * Why: to make updates faster, we must first see which part is slow.
 */
function newStopwatch_() {
  const start = Date.now();
  let last = start;
  const laps = [];
  const seconds = milliseconds => (milliseconds / 1000).toFixed(1);
  return {
    lap: name => {
      SpreadsheetApp.flush();   // send the waiting changes first, so this part includes them
      const now = Date.now();
      laps.push(name + ": " + seconds(now - last) + " s");
      last = now;
    },
    // mark() remembers where we are; sum() adds a line for all the time since that mark
    mark: () => last,
    sum: (name, from) => { laps.push(name + ": " + seconds(last - from) + " s"); },
    total: () => seconds(last - start),
    report: () => laps.join("\n")
  };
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
 * The whole tab is read in one request, so the banner row comes too (grid). With
 * withFormulas, the formulas are read in one more request (formulas, same shape as grid).
 * Why: every request to the Sheet costs time, however little it returns.
 */
function readTab_(ss, tabName, cfg, withFormulas) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error("The tab '" + tabName + "' is missing.");
  const headerRow = Number(cfg.layout.header_row), firstRow = Number(cfg.layout.first_data_row);
  const range = sheet.getDataRange();
  const grid = range.getValues();
  const header = (grid[headerRow - 1] || new Array((grid[0] || [""]).length).fill("")).map(v => String(v).trim());
  const rows = [];
  grid.forEach((values, i) => {
    if (i + 1 >= firstRow && values.some(v => v !== "")) rows.push({ values: values, row: i + 1 });
  });
  return { sheet: sheet, header: header, rows: rows, grid: grid, formulas: withFormulas ? range.getFormulas() : null };
}

/** One cell of a grid read from a tab, counting from 1. A cell outside the grid is empty. */
function gridCell_(grid, row, column) {
  const cells = grid[row - 1];
  return cells && cells[column - 1] !== undefined ? cells[column - 1] : "";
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
    let table = readTab_(ss, region.tab_name, cfg, true);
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

/** True when a cell already holds what we want to write there. */
function sameCell_(value, formula, wanted) {
  if (typeof wanted === "string" && wanted.charAt(0) === "=") return formula === wanted;
  if (formula !== "") return false;
  if (typeof wanted === "number") return value === wanted;
  // a leading apostrophe only means "keep as text"; the cell does not show it
  const text = typeof wanted === "string" && wanted.charAt(0) === "'" ? wanted.slice(1) : wanted;
  return String(value) === String(text);
}

/**
 * Join row numbers (in order) into blocks [first, last], so rows that are close are
 * written together. When there would be many blocks, one big block is quicker.
 */
function rowBlocks_(rows) {
  const blocks = [];
  rows.forEach(row => {
    const current = blocks[blocks.length - 1];
    if (current && row - current[1] <= 3) current[1] = row;
    else blocks.push([row, row]);
  });
  return blocks.length > 20 ? [[rows[0], rows[rows.length - 1]]] : blocks;
}

/**
 * Make the data rows of an output tab match the wanted rows, keeping its banner,
 * headers and formats. Only rows that differ are written, unless rewriteAll is true.
 * Returns how many rows differed (or all of them).
 * options.startColumn = the first column of the block (1 when left out).
 * options.keepRowsBelow = true leaves any rows under the wanted ones as they are.
 */
function writeBody_(sheet, cfg, nCols, rows, rewriteAll, options) {
  const startColumn = (options && options.startColumn) || 1;
  const firstRow = Number(cfg.layout.first_data_row);
  const needed = firstRow - 1 + rows.length;
  if (needed > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
  // old rows below the new end must be emptied too
  const height = options && options.keepRowsBelow ? rows.length
    : Math.max(sheet.getLastRow() - firstRow + 1, rows.length);
  if (height <= 0) return 0;
  const range = sheet.getRange(firstRow, startColumn, height, nCols);
  // when every row is written anyway, there is no need to read the old ones
  const values = rewriteAll ? null : range.getValues(), formulas = rewriteAll ? null : range.getFormulas();
  const blank = new Array(nCols).fill("");
  const wantedRow = i => rows[i] || blank;
  const changed = [];
  for (let i = 0; i < height; i++) {
    if (rewriteAll || !wantedRow(i).every((w, c) => sameCell_(values[i][c], formulas[i][c], w))) changed.push(i);
  }
  rowBlocks_(changed).forEach(block => {
    const part = [];
    for (let i = block[0]; i <= block[1]; i++) part.push(wantedRow(i));
    sheet.getRange(firstRow + block[0], startColumn, part.length, nCols).setValues(part);
  });
  return changed.length;
}

/**
 * Write the master list in the column order given in Config, with a link on each row
 * back to the exact row on its region tab. Returns how many rows were rewritten.
 */
function writeMaster_(ss, cfg, board, rewriteAll) {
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

  const headers = columns.map(c => c.header);
  const headerRange = sheet.getRange(Number(cfg.layout.header_row), 1, 1, columns.length);
  const newHeaders = headerRange.getValues()[0].join("\n") !== headers.join("\n");
  if (newHeaders) headerRange.setValues([headers]);
  // the number formats are needed only when the columns change or the list gets longer
  const longer = rows.length > sheet.getLastRow() - firstRow + 1;
  if (rewriteAll || newHeaders || longer) {
    // dates stay as typed text; values get thousands separators
    columns.forEach((column, i) => {
      const body = sheet.getRange(firstRow, i + 1, Math.max(rows.length, 1), 1);
      if (column.field === "created_date" || column.field === "expected_close_date") body.setNumberFormat("@");
      if (money.indexOf(column.field) !== -1) body.setNumberFormat("#,##0");
    });
  }
  // if the columns changed, every cell may have moved
  return writeBody_(sheet, cfg, columns.length, rows, rewriteAll || newHeaders);
}
