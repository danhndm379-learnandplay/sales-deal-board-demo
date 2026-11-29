/**
 * THE LOOK: tab colours, highlights and drop-down lists
 *
 * What this file does: makes the Sheet easy to read and to type in. Every colour and
 * limit comes from the Look section of the Config tab.
 * Why: people spot a won deal, a weak deal or a data problem faster by colour than by
 * reading, and a drop-down list stops most typing mistakes before they happen.
 *
 * The drop-downs only WARN (a small red corner) when a value is not on the list; they
 * never block it. The engine then lists the problem on the Issues tab.
 */

const TAB_GROUPS = ["front", "regions", "deals", "performance", "admin", "customers", "history", "routing", "support"];

/** Menu button: apply the colours and drop-downs again, for example after changing the Look settings. */
function applyLook() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  withLock_(ss, () => {
    applyLook_(ss, assertConfigOk_(ss));
    ss.toast("Colours and drop-down lists applied.", "Deal Board", 6);
  });
}

/** Apply the whole look. Safe to run many times: old rules are replaced, not added to. */
function applyLook_(ss, cfg) {
  colourTabs_(ss, cfg);
  const regions = cfg.regions.filter(r => r.active === "Yes");
  regions.forEach(r => styleRegionTab_(ss, cfg, ss.getSheetByName(r.tab_name)));
  styleMasterTab_(ss, cfg);
  styleSupportingTabs_(ss, cfg);
}

/** A header text as a plain key: "Close probability (%)" stays, "Company ID" becomes "company_id". */
function headerKey_(text) {
  return String(text).trim().toLowerCase().replace(/\s+/g, "_");
}

/** The column number of a heading on a tab, or 0 when the tab has no such heading. */
function headingColumn_(sheet, cfg, heading) {
  const header = sheet.getRange(Number(cfg.layout.header_row), 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0];
  return header.map(headerKey_).indexOf(headerKey_(heading)) + 1;
}

/** The letter of a column, such as 1 = A and 28 = AB. Why: highlight rules are written with letters. */
function columnLetter_(n) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** All data cells of one column, from the first data row to the bottom of the tab. */
function dataColumn_(sheet, cfg, column) {
  const first = Number(cfg.layout.first_data_row);
  return sheet.getRange(first, column, sheet.getMaxRows() - first + 1, 1);
}

/** Give each group of tabs its own colour, on the tab itself and on its heading row. */
function colourTabs_(ss, cfg) {
  const headerRow = Number(cfg.layout.header_row);
  TAB_GROUPS.forEach(group => {
    const colour = cfg.look["colour_" + group];
    String(cfg.look["tabs_" + group] || "").split(",").map(s => s.trim()).filter(Boolean).forEach(role => {
      let names;
      if (role === "regions") names = cfg.regions.filter(r => r.active === "Yes").map(r => r.tab_name);
      else if (role === "config") names = [CONFIG_TAB_NAME];
      else names = [cfg.tabs[role]];

      names.forEach(name => {
        const sheet = ss.getSheetByName(name);
        if (!sheet) return;
        sheet.setTabColor(colour);
        sheet.getRange(Number(cfg.layout.banner_row), 1).setFontStyle("italic").setFontColor(cfg.look.banner_colour);
        if (name === CONFIG_TAB_NAME) {
          styleConfigTitles_(sheet, cfg, colour);
          return;
        }
        sheet.getRange(headerRow, 1, 1, Math.max(sheet.getLastColumn(), 1))
          .setBackground(colour).setFontColor(cfg.look.heading_text_colour).setFontWeight("bold")
          .setVerticalAlignment("middle");
      });
    });
  });
}

/** Make each section title on the Config tab stand out. */
function styleConfigTitles_(sheet, cfg, colour) {
  sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues().forEach((row, i) => {
    if (String(row[0]).charAt(0) === "[") {
      sheet.getRange(i + 1, 1, 1, 3).setBackground(colour).setFontColor(cfg.look.heading_text_colour).setFontWeight("bold");
    }
  });
}

/** Light stripes on every other row, so the eye can follow one deal across the screen. */
function stripeRows_(sheet, cfg, columns) {
  sheet.getBandings().forEach(band => band.remove());
  const first = Number(cfg.layout.first_data_row);
  const rows = Math.min(sheet.getMaxRows(), sheet.getLastRow() + 25) - first + 1;
  if (rows < 1) return;
  sheet.getRange(first, 1, rows, columns)
    .applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false)
    .setFirstRowColor(cfg.look.stripe_one)
    .setSecondRowColor(cfg.look.stripe_two);
}

/** One highlight rule: when the formula is true, colour the cells. */
function highlight_(formula, ranges, fill, text, bold) {
  const rule = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula)
    .setBackground(fill).setFontColor(text);
  if (bold) rule.setBold(true);
  return rule.setRanges(ranges).build();
}

/** The colours for status and close probability, shared by the region tabs and the master list. */
function dealHighlights_(sheet, cfg, statusColumn, probabilityColumn) {
  const first = Number(cfg.layout.first_data_row), look = cfg.look;
  const rules = [];
  if (statusColumn > 0) {
    const cell = "$" + columnLetter_(statusColumn) + first;
    const range = [dataColumn_(sheet, cfg, statusColumn)];
    rules.push(highlight_('=' + cell + '="' + cfg.rules.status_won + '"', range, look.good_fill, look.good_text, true));
    rules.push(highlight_('=' + cell + '="' + cfg.rules.status_lost + '"', range, look.muted_fill, look.muted_text, false));
    rules.push(highlight_('=' + cell + '="' + cfg.rules.status_open + '"', range, look.info_fill, look.info_text, true));
  }
  if (probabilityColumn > 0) {
    const cell = "$" + columnLetter_(probabilityColumn) + first;
    const range = [dataColumn_(sheet, cfg, probabilityColumn)];
    const high = Number(look.probability_high), medium = Number(look.probability_medium);
    rules.push(highlight_("=AND(ISNUMBER(" + cell + ")," + cell + ">=" + high + ")", range, look.good_fill, look.good_text, true));
    rules.push(highlight_("=AND(ISNUMBER(" + cell + ")," + cell + ">=" + medium + "," + cell + "<" + high + ")",
      range, look.warn_fill, look.warn_text, false));
    rules.push(highlight_("=AND(ISNUMBER(" + cell + ")," + cell + "<" + medium + ")", range, look.muted_fill, look.muted_text, false));
  }
  return rules;
}

/** Put a drop-down list on one column. 'source' is either a list of words or a range of cells. */
function addDropdown_(sheet, cfg, column, source) {
  if (column < 1) return;
  const builder = SpreadsheetApp.newDataValidation();
  if (Array.isArray(source)) builder.requireValueInList(source, true);
  else builder.requireValueInRange(source, true);
  dataColumn_(sheet, cfg, column).setDataValidation(builder.setAllowInvalid(true).build());
}

/** The cells of one column on a supporting tab, used as a drop-down's list. */
function listSource_(ss, cfg, role, heading) {
  const sheet = ss.getSheetByName(cfg.tabs[role]);
  const column = headingColumn_(sheet, cfg, heading);
  if (column < 1) throw new Error("The tab '" + cfg.tabs[role] + "' has no column headed '" + heading + "'.");
  return dataColumn_(sheet, cfg, column);
}

/** A region tab: drop-downs for typing, colours for reading, problem deals marked in red. */
function styleRegionTab_(ss, cfg, sheet) {
  const columnOf = field => headingColumn_(sheet, cfg, cfg.columns.filter(c => c.field === field)[0].header);
  const first = Number(cfg.layout.first_data_row);

  stripeRows_(sheet, cfg, cfg.columns.length);
  addDropdown_(sheet, cfg, columnOf("salesperson_id"), listSource_(ss, cfg, "salespeople", "salesperson_name"));
  addDropdown_(sheet, cfg, columnOf("account_name_typed"), listSource_(ss, cfg, "accounts", "company_name"));
  addDropdown_(sheet, cfg, columnOf("product"), listSource_(ss, cfg, "products", "product_name"));
  addDropdown_(sheet, cfg, columnOf("status"), [cfg.rules.status_won, cfg.rules.status_lost, cfg.rules.status_open]);
  addDropdown_(sheet, cfg, columnOf("close_probability"),
    cfg.look.probability_choices.split(",").map(s => s.trim()));

  // the deal ID turns red when this deal is listed on the Issues tab
  const idColumn = columnOf("deal_id");
  const issuesList = "INDIRECT(\"'" + cfg.tabs.issues + "'!$A$" + first + ":$A\")";
  const rules = [highlight_("=AND($" + columnLetter_(idColumn) + first + "<>\"\",COUNTIF(" + issuesList + ",$"
    + columnLetter_(idColumn) + first + ")>0)", [dataColumn_(sheet, cfg, idColumn)],
    cfg.look.bad_fill, cfg.look.bad_text, true)];
  sheet.setConditionalFormatRules(rules.concat(
    dealHighlights_(sheet, cfg, columnOf("status"), columnOf("close_probability"))));

  ["close_probability", "status", "created_date", "expected_close_date"].forEach(field => {
    dataColumn_(sheet, cfg, columnOf(field)).setHorizontalAlignment("center");
  });
  // the region ID repeats the tab's own name, so it is tucked away
  sheet.hideColumns(columnOf("region_id"));
}

/** The master list: the same colours, problems and new accounts marked, and the note column shaded. */
function styleMasterTab_(ss, cfg) {
  const sheet = ss.getSheetByName(cfg.tabs.master);
  const first = Number(cfg.layout.first_data_row), look = cfg.look;
  const columnOf = field => cfg.masterColumns.map(c => c.field).indexOf(field) + 1;
  const cellOf = field => "$" + columnLetter_(columnOf(field)) + first;
  const rangeOf = field => [dataColumn_(sheet, cfg, columnOf(field))];

  stripeRows_(sheet, cfg, cfg.masterColumns.length);
  const rules = [];
  if (columnOf("check_result") > 0) {
    const cell = cellOf("check_result");
    // fixed by the engine (blue) is calmer than needs a person (orange)
    rules.push(highlight_('=AND(LEFT(' + cell + ',6)="Fixed:",ISERROR(SEARCH(";",' + cell + ')))',
      rangeOf("check_result"), look.info_fill, look.info_text, false));
    rules.push(highlight_('=AND(' + cell + '<>"",' + cell + '<>"OK")', rangeOf("check_result"), look.warn_fill, look.warn_text, true));
  }
  if (columnOf("owner_name") > 0) {
    rules.push(highlight_('=' + cellOf("owner_name") + '="' + cfg.rules.unassigned_label + '"', rangeOf("owner_name"),
      look.bad_fill, look.bad_text, true));
  }
  if (columnOf("account_type") > 0) {
    rules.push(highlight_('=' + cellOf("account_type") + '="' + cfg.rules.tag_new + '"', rangeOf("account_type"),
      look.new_fill, look.new_text, true));
  }
  sheet.setConditionalFormatRules(rules.concat(dealHighlights_(sheet, cfg, columnOf("status"), columnOf("close_probability"))));

  ["close_probability", "status", "created_date", "expected_close_date", "account_type"].forEach(field => {
    if (columnOf(field) > 0) dataColumn_(sheet, cfg, columnOf(field)).setHorizontalAlignment("center");
  });
  const noteColumn = columnOf("note");
  if (noteColumn > 0) {
    dataColumn_(sheet, cfg, noteColumn).setBackground(look.input_fill);
    sheet.setColumnWidth(noteColumn, 260);
    sheet.getRange(Number(cfg.layout.header_row), noteColumn)
      .setNote("Type a note beside any deal. It is saved by deal ID and stays with the deal.");
  }
  if (columnOf("check_result") > 0) sheet.setColumnWidth(columnOf("check_result"), 280);
}

/** Issues, Checks and the admin lists: a colour for each state. */
function styleSupportingTabs_(ss, cfg) {
  const look = cfg.look, first = Number(cfg.layout.first_data_row);
  // [tab role, column heading, text to match, fill, text colour]
  const states = [
    ["issues", "Action", "remove", look.bad_fill, look.bad_text],
    ["issues", "Action", "flag", look.warn_fill, look.warn_text],
    ["issues", "Action", "fix", look.info_fill, look.info_text],
    ["checks", "Result", "PASS", look.good_fill, look.good_text],
    ["checks", "Result", "FAIL", look.bad_fill, look.bad_text],
    ["delivery_tracker", "delivery_status", "Done", look.good_fill, look.good_text],
    ["delivery_tracker", "delivery_status", "In progress", look.warn_fill, look.warn_text],
    ["delivery_tracker", "delivery_status", "Not started", look.muted_fill, look.muted_text],
    ["accounts", "account_type", cfg.rules.tag_new, look.new_fill, look.new_text],
    ["products", "active", "No", look.muted_fill, look.muted_text]
  ];
  const byRole = {};
  states.forEach(state => {
    const sheet = ss.getSheetByName(cfg.tabs[state[0]]);
    const column = headingColumn_(sheet, cfg, state[1]);
    if (column < 1) return;
    byRole[state[0]] = byRole[state[0]] || { sheet: sheet, rules: [] };
    byRole[state[0]].rules.push(highlight_('=$' + columnLetter_(column) + first + '="' + state[2] + '"',
      [dataColumn_(sheet, cfg, column)], state[3], state[4], true));
  });

  // a delivery that is past its due date and not done is marked red
  const delivery = byRole.delivery_tracker;
  if (delivery) {
    const due = headingColumn_(delivery.sheet, cfg, "delivery_due_date");
    const status = headingColumn_(delivery.sheet, cfg, "delivery_status");
    if (due > 0 && status > 0) {
      const dueCell = "$" + columnLetter_(due) + first, statusCell = "$" + columnLetter_(status) + first;
      delivery.rules.unshift(highlight_('=AND(' + dueCell + '<>"",' + statusCell + '<>"Done",' + dueCell + '<"'
        + cfg.layout.demo_today + '")', [dataColumn_(delivery.sheet, cfg, due)], look.bad_fill, look.bad_text, true));
    }
  }

  Object.keys(byRole).forEach(role => {
    const sheet = byRole[role].sheet;
    stripeRows_(sheet, cfg, Math.max(sheet.getLastColumn(), 1));
    sheet.setConditionalFormatRules(byRole[role].rules);
  });
}
