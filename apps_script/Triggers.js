/**
 * AUTOMATIC UPDATING
 *
 * A trigger is a script that Google runs by itself when something happens.
 *   onEdit        a "simple trigger": it runs by itself after any hand edit, with no
 *                 set-up and no extra permission.
 *   onRowsChanged an "installable trigger": needed only because Google does not call
 *                 onEdit when whole rows are deleted. You switch it on once from the menu.
 * Edits made by another script or a connected program start no trigger.
 * For those, use Deal Board > Refresh now.
 */

/** Runs after every hand edit and decides what has to happen. */
function onEdit(e) {
  if (!e || !e.range) return;
  const timer = newStopwatch_();
  const ss = e.source || SpreadsheetApp.getActiveSpreadsheet();
  const range = e.range;
  const name = range.getSheet().getName();

  withLock_(ss, () => {
    let cfg;
    try {
      cfg = readConfig_(ss);
    } catch (error) {
      ss.toast("The board was not updated: " + error.message, "Deal Board", 15);
      return;
    }
    if (name === cfg.tabs.master) {
      handleMasterEdit_(ss, cfg, range);
      return;
    }
    if (name === cfg.tabs.lead_routing || name === cfg.tabs.calling_codes) {
      try {
        routeLeads_(ss, cfg);
      } catch (error) {
        ss.toast("The leads were not routed: " + String(error.message || error).split("\n")[0], "Deal Board", 10);
      }
      return;
    }
    const isRegion = cfg.regions.some(r => r.active === "Yes" && r.tab_name === name);
    const feedsTheBoard = [CONFIG_TAB_NAME, cfg.tabs.accounts, cfg.tabs.name_map, cfg.tabs.salespeople,
      cfg.tabs.notes].indexOf(name) !== -1;
    if (!isRegion && !feedsTheBoard) return;

    if (isRegion && editTouchesProbability_(cfg, range)) sortRegionTab_(range.getSheet(), cfg);
    timer.lap("Starting and sorting");
    // The report formulas are not rebuilt here, even after a Config edit: that takes about
    // 10 s and an edit must finish well inside Google's 30 s limit. A Config edit says so
    // on the report tabs instead, and Refresh now rebuilds them.
    const updated = tryRefresh_(ss, timer, false, false, cfg);
    if (updated && name === CONFIG_TAB_NAME) tellReportsAreOld_(ss, cfg);
  });
}

/**
 * Update the board, and do not let a trigger end in an unexplained error.
 * Returns true when the update worked.
 */
function tryRefresh_(ss, watch, rewriteAll, rebuildReports, cfg) {
  try {
    refreshBoard_(ss, watch, rewriteAll, rebuildReports, cfg);
    return true;
  } catch (error) {
    // refreshBoard_ has already marked the master list and shown the reason
    console.log(String(error.message || error));
    return false;
  }
}

/** True when a data cell in the close probability column was edited. */
function editTouchesProbability_(cfg, range) {
  const sheet = range.getSheet();
  const header = sheet.getRange(Number(cfg.layout.header_row), 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(v => String(v).trim());
  const wanted = cfg.columns.filter(c => c.field === "close_probability")[0].header;
  const column = header.indexOf(wanted) + 1;
  const lastEditedRow = range.getRow() + range.getNumRows() - 1;
  return column > 0 && lastEditedRow >= Number(cfg.layout.first_data_row)
    && column >= range.getColumn() && column < range.getColumn() + range.getNumColumns();
}

/**
 * Re-sort one region tab by the Sorting rules in Config.
 * Why: the deals most likely to close stay at the top where the team looks first.
 */
function sortRegionTab_(sheet, cfg) {
  const firstRow = Number(cfg.layout.first_data_row);
  // only the rows that hold deals: the empty rows below them hold waiting formulas
  const table = readTab_(sheet.getParent(), sheet.getName(), cfg);
  const lastRow = lastDealRow_(table, cfg, sheet.getName());
  if (lastRow <= firstRow) return;
  const header = table.header;
  const specs = cfg.sort.slice().sort((a, b) => Number(a.order) - Number(b.order)).map(rule => {
    const column = cfg.columns.filter(c => c.field === rule.field)[0];
    return { column: header.indexOf(column.header) + 1, ascending: rule.direction === "asc" };
  }).filter(spec => spec.column > 0);
  if (specs.length > 0) sheet.getRange(firstRow, 1, lastRow - firstRow + 1, sheet.getLastColumn()).sort(specs);
}

/**
 * An edit on the master list. Notes typed there are saved by deal ID. Any other change
 * is replaced by a fresh rebuild, because the list is built from the region tabs.
 */
function handleMasterEdit_(ss, cfg, range) {
  const columnOf = field => cfg.masterColumns.map(c => c.field).indexOf(field) + 1;
  const noteColumn = columnOf("note"), idColumn = columnOf("deal_id");
  const firstRow = Math.max(range.getRow(), Number(cfg.layout.first_data_row));
  const lastRow = range.getRow() + range.getNumRows() - 1;
  if (lastRow < firstRow) return;
  const lastColumn = range.getColumn() + range.getNumColumns() - 1;
  const touchesNotes = noteColumn >= range.getColumn() && noteColumn <= lastColumn;

  if (touchesNotes && idColumn > 0) {
    const sheet = range.getSheet();
    const ids = sheet.getRange(firstRow, idColumn, lastRow - firstRow + 1, 1).getValues();
    const texts = sheet.getRange(firstRow, noteColumn, lastRow - firstRow + 1, 1).getValues();
    const changes = [];
    ids.forEach((row, i) => {
      const id = String(row[0]).trim();
      if (id !== "") changes.push({ id: id, note: String(texts[i][0]) });
    });
    saveNotes_(ss, cfg, changes);
    ss.toast(changes.length === 1 ? "Note saved for " + changes[0].id : changes.length + " notes saved", "Deal Board", 4);
  }

  const onlyNotes = touchesNotes && range.getNumColumns() === 1;
  if (!onlyNotes) {
    ss.toast("This list is built from the region tabs. Change deals there; only notes are typed here.", "Deal Board", 8);
    // someone changed the list itself, so write all of it again, formats included
    tryRefresh_(ss, null, true);
  }
}

/**
 * Add, change or remove notes on the Notes tab, matched by deal ID.
 * Why: the master list is rebuilt and re-sorted, so a note must be tied to the deal, not to a row.
 */
function saveNotes_(ss, cfg, changes) {
  const table = readTab_(ss, cfg.tabs.notes, cfg);
  // the time is kept as the Sheet holds it; turning it into text would change how it looks
  let rows = table.rows.map(r => [String(r.values[0]), String(r.values[1]), r.values[2]]);
  const stamp = timeStamp_(ss);
  changes.forEach(change => {
    const at = rows.map(r => r[0]).indexOf(change.id);
    if (change.note.trim() === "") {
      if (at !== -1) rows.splice(at, 1);
    } else if (at === -1) {
      rows.push([change.id, change.note, stamp]);
    } else if (rows[at][1] !== change.note) {
      rows[at] = [change.id, change.note, stamp];
    }
  });
  writeBody_(table.sheet, cfg, 3, rows.map(r => [safeText_(r[0]), safeText_(r[1]), r[2]]));
}

/** Runs after rows or columns are removed, once switched on from the menu. */
function onRowsChanged(e) {
  if (!e || ["REMOVE_ROW", "REMOVE_COLUMN"].indexOf(e.changeType) === -1) return;
  const ss = e.source || SpreadsheetApp.getActiveSpreadsheet();
  withLock_(ss, () => tryRefresh_(ss));
}

/** Menu: switch on updating after rows are deleted. Google asks for permission the first time. */
function turnOnRowUpdates() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  removeRowTriggers_();
  ScriptApp.newTrigger("onRowsChanged").forSpreadsheet(ss).onChange().create();
  ss.toast("The board now also updates after rows are deleted.", "Deal Board", 8);
}

/** Menu: switch it off again. */
function turnOffRowUpdates() {
  removeRowTriggers_();
  SpreadsheetApp.getActiveSpreadsheet().toast("Updating after deleted rows is off.", "Deal Board", 8);
}

/** Remove this script's own row triggers, so there is never more than one. */
function removeRowTriggers_() {
  ScriptApp.getProjectTriggers().forEach(trigger => {
    if (trigger.getHandlerFunction() === "onRowsChanged") ScriptApp.deleteTrigger(trigger);
  });
}
