/**
 * REPORT TABS
 *
 * What this file does: puts the formulas on the report tabs. Google then does the
 * calculating, and the reports follow the master list by themselves.
 * Why: a person can click a cell and see how its number is worked out.
 *
 * The script writes these formulas only at setup and at Deal Board > Refresh now. A deal
 * edit leaves them alone. So does an edit on the Config tab: building them takes about
 * 10 s, and an edit must finish well inside Google's 30 s limit. After a Config edit the
 * report tabs say that Refresh now is needed (see tellReportsAreOld_).
 * Tab names, status words and limits inside the formulas come from the Config tab.
 *
 * Everything the formulas need from other tabs is read once, before the first report is
 * written. Why: a read that comes after new formulas can make the script wait while
 * Google calculates them. So the functions that build the reports only write.
 *
 * A formula that fills many cells at once is written in the first data row only. FILTER
 * keeps the rows that pass a test, SORT puts them in order, and ARRAYFORMULA repeats one
 * calculation down a column. If anything is typed in the cells it needs, Google shows
 * #REF! until that is removed.
 */

// the two columns the script adds to the admin lists tab: the active regions from Config
const REGION_LIST_HEADINGS = ["Region ID (from Config)", "Region (from Config)"];

// Pipeline: [heading, column width]
const PIPELINE_COLUMNS = [["Region", 180], ["Open deals", 120], ["Open value", 140],
  ["Open value x probability", 200]];

// Won deals: [master list field, heading, column width]
const WON_COLUMNS = [["deal_id", "Deal ID", 90], ["region_name", "Region", 120], ["owner_name", "Owner", 150],
  ["account_name", "Account", 240], ["account_type", "Account type", 110], ["product", "Product", 150],
  ["deal_value", "Deal value", 110], ["expected_close_date", "Close date", 110],
  ["billing_status", "Billing status", 120]];

// Renewals: two worked-out columns, then these [master list field, heading, column width]
const RENEWAL_FIRST_COLUMNS = [["Contract end", 120], ["Days left", 90]];
const RENEWAL_DEAL_COLUMNS = [["deal_id", "Deal ID", 90], ["region_name", "Region", 120], ["owner_name", "Owner", 150],
  ["account_name", "Account", 240], ["product", "Product", 150], ["deal_value", "Deal value", 110]];

// the calculated columns beside the typed columns of the delivery tab
const DELIVERY_HEADINGS = ["Region (calculated)", "Account (calculated)", "Deal value (calculated)",
  "Deal status (calculated)", "Overdue (calculated)"];
const DELIVERY_FIELDS = ["region_name", "account_name", "deal_value", "status"];   // the first four, in order
// after one empty column: the won deals that have no row on the delivery tab yet
const MISSING_HEADINGS = ["Won, not on this tab (calculated)", "Missing: region", "Missing: account"];
const DELIVERY_WIDTH = DELIVERY_HEADINGS.length + 1 + MISSING_HEADINGS.length;

// the reports in the order they are built: [tab role, function that builds it, true when the
// tab is emptied and given its banner again each time (prepareReport_)]
function reportSteps_() {
  return [["admin_lists", writeRegionList_, false], ["pipeline_summary", buildPipelineSummary_, true],
    ["closed_won", buildWonList_, true], ["renewals", buildRenewals_, true],
    ["delivery_tracker", buildDeliveryViews_, false],
    ["monthly_results", buildMonthlyResults_, true], ["monthly_leaderboard", buildLeaderboard_, true],
    ["new_client_ranking", buildNewClientRanking_, true], ["sales_by_product", buildSalesByProduct_, true],
    ["account_summary", buildAccountSummary_, true], ["account_view", buildAccountView_, true],
    ["hierarchy", buildGroupReport_, true], ["weekly_comparison", buildWeeklyComparison_, true],
    ["lead_routing", (ss, cfg, lists) => { writeLeadResults_(cfg, lists.leads); }, false],
    ["start_here", buildStartHere_, true]];
}

const REPORTS_OLD_NOTE = "Settings changed: choose Deal Board > Refresh now to update this tab";

/**
 * After an edit on Config: say on each report tab, and in a message, that the report
 * formulas were not rebuilt. Refresh now rebuilds them and puts the plain banner back.
 * Why: a report that still has its old formulas must not look current.
 */
function tellReportsAreOld_(ss, cfg) {
  try {
    reportSteps_().filter(step => step[2]).forEach(step => {
      roleSheet_(ss, cfg, step[0]).getRange(Number(cfg.layout.banner_row), 1)
        .setValue(cfg.layout.banner_text + "  |  " + REPORTS_OLD_NOTE);
    });
    ss.toast("Settings saved and the list updated. The report tabs are not rebuilt yet: choose "
      + "Deal Board > Refresh now.", "Deal Board", 10);
  } catch (error) {
    console.log(String(error.message || error));
  }
}

/**
 * Put every report in place and return the report checks: { checks: rows, error: text }.
 * timer = the update's stopwatch; each report gets its own line in the timing note.
 * Why: a problem on a report tab must not stop the master list from updating.
 */
function placeReports_(ss, cfg, firstCheckRow, timer, extras) {
  const before = timer.mark();
  try {
    const lists = readReportLists_(ss, cfg, extras || {});
    timer.lap("Reports: reading their lists");
    reportSteps_().forEach(step => {
      step[1](ss, cfg, lists);
      timer.lap("Report " + cfg.tabs[step[0]]);
    });
    return { checks: reportChecks_(cfg, lists, firstCheckRow), error: "" };
  } catch (error) {
    const reason = String(error.message || error).split("\n")[0];
    timer.lap("Reports: stopped by a problem");
    return { checks: [["The report tabs could be built", "Yes", safeText_(reason), "FAIL"]], error: reason };
  } finally {
    timer.sum("All reports together (the report lines above, added up)", before);
  }
}

/** Everything the report formulas need from other tabs, read once. */
function readReportLists_(ss, cfg, extras) {
  const admin = roleSheet_(ss, cfg, "admin_lists"), adminHeadings = headings_(admin, cfg);
  return {
    masterRows: roleSheet_(ss, cfg, "master").getMaxRows(),
    // the two region columns: where they are, or the first free column
    regionColumn: adminHeadings.find(REGION_LIST_HEADINGS[0]) || admin.getLastColumn() + 1,
    deliveryStatuses: columnTexts_(admin, cfg, adminHeadings.need("Delivery status")).filter(Boolean),
    delivery: readDeliveryColumns_(ss, cfg),
    people: salesPeople_(ss, cfg),
    targets: readTargets_(ss, cfg),
    products: productList_(ss, cfg),
    pickedMonths: {
      monthly_leaderboard: pickedMonth_(ss, cfg, "monthly_leaderboard"),
      new_client_ranking: pickedMonth_(ss, cfg, "new_client_ranking")
    },
    customers: readCustomerLists_(ss, cfg),
    pickedFirm: pickedFirm_(ss, cfg),
    defaultFirm: extras.defaultFirm || "",
    week: readWeekLists_(ss, cfg),
    leads: readLeadInput_(ss, cfg),
    tabs: readTabList_(ss)
  };
}

/** The regions switched on in Config. */
function activeRegions_(cfg) {
  return cfg.regions.filter(r => r.active === "Yes");
}

// ---------------------------------------------------------------------------
// Pieces that formulas are made from
// ---------------------------------------------------------------------------

/**
 * A tab name as a formula writes it. Google drops the quote marks when a name does not
 * need them, so we do the same and the stored formula matches ours.
 */
function tabRef_(name) {
  const text = String(name);
  return /^[A-Za-z_][A-Za-z_]*$/.test(text) ? text + "!" : "'" + text.replace(/'/g, "''") + "'!";
}

/** All data cells of one column, as a formula writes it, such as $H$3:$H. */
function rangeText_(cfg, column, tabName) {
  const letter = columnLetter_(column), first = Number(cfg.layout.first_data_row);
  return (tabName ? tabRef_(tabName) : "") + "$" + letter + "$" + first + ":$" + letter;
}

/** One column of the master list, found by its field name in Config. */
function masterRange_(cfg, field) {
  const at = cfg.masterColumns.map(c => c.field).indexOf(field);
  if (at === -1) throw new Error("Master columns: the report tabs need the field '" + field + "'.");
  return rangeText_(cfg, at + 1, cfg.tabs.master);
}

/** The demo's fixed today, as a formula writes a date. */
function demoDate_(cfg) {
  return "DATE(" + cfg.layout.demo_today.split("-").map(Number).join(",") + ")";
}

/** The two ends of the renewal window, each as text such as "2026-11-24". */
function renewalWindow_(cfg) {
  return {
    from: formulaText_(cfg.layout.demo_today),
    to: "TEXT(" + demoDate_(cfg) + "+" + Number(cfg.rules.renewal_window_days) + ',"yyyy-mm-dd")'
  };
}

/**
 * Read the heading row of a tab once, then look headings up in it.
 * find gives the column number or 0. need also stops with a message when it is not there.
 */
function headings_(sheet, cfg) {
  const row = sheet.getRange(Number(cfg.layout.header_row), 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0]
    .map(headerKey_);
  const find = heading => row.indexOf(headerKey_(heading)) + 1;
  return {
    find: find,
    need: heading => {
      const column = find(heading);
      if (column < 1) throw new Error("The tab '" + sheet.getName() + "' has no column headed '" + heading + "'.");
      return column;
    }
  };
}

/** The text in each data cell of one column, from the first data row down. */
function columnTexts_(sheet, cfg, column) {
  return dataColumn_(sheet, cfg, column).getValues().map(row => String(row[0]).trim());
}

/** A tab by its role in Config. */
function roleSheet_(ss, cfg, role) {
  const sheet = ss.getSheetByName(cfg.tabs[role]);
  if (!sheet) throw new Error("The tab '" + cfg.tabs[role] + "' is missing.");
  return sheet;
}

/** Add rows or columns when a tab is too small. */
function ensureSize_(sheet, rows, columns) {
  if (rows > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), rows - sheet.getMaxRows());
  if (columns > sheet.getMaxColumns()) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), columns - sheet.getMaxColumns());
  }
}

/**
 * Empty a report tab below its banner row, then give it headings.
 * Why: starting from empty also repairs a formula that was typed over or deleted.
 * columns = [[heading, width], ...]
 */
function prepareReport_(ss, cfg, lists, role, columns) {
  const sheet = roleSheet_(ss, cfg, role);
  const headerRow = Number(cfg.layout.header_row);
  // a report is never longer than the master list, so it gets at least as many rows
  ensureSize_(sheet, lists.masterRows, columns.length);
  sheet.getRange(headerRow, 1, sheet.getMaxRows() - headerRow + 1, sheet.getMaxColumns()).clearContent();
  sheet.getRange(Number(cfg.layout.banner_row), 1).setValue(cfg.layout.banner_text);
  sheet.getRange(headerRow, 1, 1, columns.length).setValues([columns.map(c => c[0])]);
  sheet.setFrozenRows(headerRow);
  columns.forEach((c, i) => sheet.setColumnWidth(i + 1, c[1]));
  colourHeadings_(sheet, cfg, role, columns.length);
  return sheet;
}

/**
 * Give the heading row the colour of its tab group, as set in Config.
 * Why: Refresh now can build a report that was not there when the colours were applied.
 */
function colourHeadings_(sheet, cfg, role, width, row) {
  const group = TAB_GROUPS.filter(g => ruleList_(cfg.look["tabs_" + g]).indexOf(role) !== -1)[0];
  if (!group) return;
  sheet.getRange(row || Number(cfg.layout.header_row), 1, 1, width).setBackground(cfg.look["colour_" + group])
    .setFontColor(cfg.look.heading_text_colour).setFontWeight("bold").setWrap(true).setVerticalAlignment("middle");
}

// ---------------------------------------------------------------------------
// The region list
// ---------------------------------------------------------------------------

/**
 * Copy the active regions from Config to two columns on the admin lists tab.
 * Why: report formulas need one plain list of regions, so a new region reaches the
 * reports through settings only.
 */
function writeRegionList_(ss, cfg, lists) {
  const sheet = roleSheet_(ss, cfg, "admin_lists");
  const column = lists.regionColumn;
  ensureSize_(sheet, 0, column + 1);
  const headerRow = Number(cfg.layout.header_row);
  sheet.getRange(headerRow, column, 1, 2).setValues([REGION_LIST_HEADINGS]);
  sheet.getRange(headerRow, column).setNote("The script copies these two columns from the Config tab. Change regions there.");
  writeBody_(sheet, cfg, 2, activeRegions_(cfg).map(r => [safeText_(r.region_id), safeText_(r.tab_name)]), true,
    { startColumn: column });
  [column, column + 1].forEach(c => {
    dataColumn_(sheet, cfg, c).setBackground(cfg.look.muted_fill);
    sheet.setColumnWidth(c, 180);
  });
}

// ---------------------------------------------------------------------------
// The reports
// ---------------------------------------------------------------------------

/** Open deals by region: how many, their value, and each value x probability added up. */
function buildPipelineSummary_(ss, cfg, lists) {
  const sheet = prepareReport_(ss, cfg, lists, "pipeline_summary", PIPELINE_COLUMNS);
  const first = Number(cfg.layout.first_data_row), count = activeRegions_(cfg).length;
  const region = masterRange_(cfg, "region_name"), status = masterRange_(cfg, "status");
  const value = masterRange_(cfg, "deal_value"), probability = masterRange_(cfg, "close_probability");
  const open = formulaText_(cfg.rules.status_open);
  const listCell = tabRef_(cfg.tabs.admin_lists) + columnLetter_(lists.regionColumn + 1);

  const rows = [];
  for (let row = first; row < first + count; row++) {
    const name = "$A" + row;
    rows.push([
      "=" + listCell + row,
      "=COUNTIFS(" + region + "," + name + "," + status + "," + open + ")",
      "=SUMIFS(" + value + "," + region + "," + name + "," + status + "," + open + ")",
      "=SUMPRODUCT((" + region + "=" + name + ")*(" + status + "=" + open + ")," + value + "," + probability + ")/100"
    ]);
  }
  sheet.getRange(first, 1, count, 4).setFormulas(rows);

  const totalRow = first + count;
  sheet.getRange(totalRow, 1).setValue("Total");
  sheet.getRange(totalRow, 2, 1, 3).setFormulas([["B", "C", "D"].map(letter =>
    "=SUM(" + letter + first + ":" + letter + (totalRow - 1) + ")")]);
  // after a region is added or removed, the bold total line is on a different row
  sheet.getRange(first, 1, sheet.getMaxRows() - first + 1, 4).setFontWeight("normal");
  sheet.getRange(totalRow, 1, 1, 4).setFontWeight("bold");
  sheet.getRange(first, 2, count + 1, 3).setNumberFormat("#,##0");
}

/** Every won deal, newest close date first. */
function buildWonList_(ss, cfg, lists) {
  const sheet = prepareReport_(ss, cfg, lists, "closed_won", WON_COLUMNS.map(c => [c[1], c[2]]));
  const fields = WON_COLUMNS.map(c => c[0]);
  const block = "{" + fields.map(field => masterRange_(cfg, field)).join(",") + "}";
  sheet.getRange(Number(cfg.layout.first_data_row), 1).setFormula(
    "=IFNA(SORT(FILTER(" + block + "," + masterRange_(cfg, "status") + "=" + formulaText_(cfg.rules.status_won) + "),"
    + (fields.indexOf("expected_close_date") + 1) + ",FALSE,1,TRUE),\"\")");
  dataColumn_(sheet, cfg, fields.indexOf("deal_value") + 1).setNumberFormat("#,##0");
}

/**
 * Won deals whose contract ends within the renewal window, soonest first.
 * The contract end date comes from the delivery tab, matched by deal ID.
 */
function buildRenewals_(ss, cfg, lists) {
  const columns = RENEWAL_FIRST_COLUMNS.concat(RENEWAL_DEAL_COLUMNS.map(c => [c[1], c[2]]));
  const sheet = prepareReport_(ss, cfg, lists, "renewals", columns);
  const onDelivery = key => rangeText_(cfg, lists.delivery[key], cfg.tabs.delivery_tracker);
  const id = masterRange_(cfg, "deal_id"), window = renewalWindow_(cfg);
  const block = "{end_dates,days_to_end," + RENEWAL_DEAL_COLUMNS.map(c => masterRange_(cfg, c[0])).join(",") + "}";

  sheet.getRange(Number(cfg.layout.first_data_row), 1).setFormula(
    "=LET(end_dates,ARRAYFORMULA(IFNA(VLOOKUP(" + id + ",{" + onDelivery("id") + "," + onDelivery("end")
    + "},2,FALSE),\"\")),"
    + "days_to_end,ARRAYFORMULA(IFERROR(DATEVALUE(end_dates)-" + demoDate_(cfg) + ",\"\")),"
    + "IFNA(SORT(FILTER(" + block + "," + masterRange_(cfg, "status") + "=" + formulaText_(cfg.rules.status_won)
    + ",end_dates>=" + window.from + ",end_dates<=" + window.to + "),1,TRUE,"
    + (RENEWAL_FIRST_COLUMNS.length + 1) + ",TRUE),\"\"))");
  dataColumn_(sheet, cfg, 2).setNumberFormat("0");
  dataColumn_(sheet, cfg, columns.length).setNumberFormat("#,##0");
}

/**
 * The columns of the delivery tab that formulas need. start = the first calculated
 * column: where it is, or the first free column when the reports are new.
 */
function readDeliveryColumns_(ss, cfg) {
  const sheet = roleSheet_(ss, cfg, "delivery_tracker"), headings = headings_(sheet, cfg);
  return {
    id: headings.need("deal_id"),
    due: headings.need("delivery_due_date"),
    end: headings.need("contract_end_date"),
    status: headings.need("delivery_status"),
    start: headings.find(DELIVERY_HEADINGS[0]) || sheet.getLastColumn() + 1
  };
}

/**
 * The delivery follow-up views: deal details and an overdue mark beside each typed row,
 * the won deals with no row yet, and a count line on the banner row.
 * Why: the typed columns stay exactly as the admin team typed them. The script writes
 * only to the calculated columns and the count line.
 */
function buildDeliveryViews_(ss, cfg, lists) {
  const sheet = roleSheet_(ss, cfg, "delivery_tracker");
  const at = lists.delivery, start = at.start;
  const first = Number(cfg.layout.first_data_row), headerRow = Number(cfg.layout.header_row);
  ensureSize_(sheet, lists.masterRows, start + DELIVERY_WIDTH - 1);
  sheet.getRange(headerRow, start, sheet.getMaxRows() - headerRow + 1, DELIVERY_WIDTH).clearContent();

  const missingStart = start + DELIVERY_HEADINGS.length + 1;
  sheet.getRange(headerRow, start, 1, DELIVERY_HEADINGS.length).setValues([DELIVERY_HEADINGS]);
  sheet.getRange(headerRow, missingStart, 1, MISSING_HEADINGS.length).setValues([MISSING_HEADINGS]);

  const ids = rangeText_(cfg, at.id), due = rangeText_(cfg, at.due), status = rangeText_(cfg, at.status);
  const masterId = masterRange_(cfg, "deal_id");
  const lookups = DELIVERY_FIELDS.map(field => "=ARRAYFORMULA(IF(" + ids + "=\"\",\"\",IFNA(VLOOKUP(" + ids + ",{"
    + masterId + "," + masterRange_(cfg, field) + "},2,FALSE),\"\")))");
  const overdue = "=ARRAYFORMULA(IF((" + ids + "<>\"\")*(" + due + "<>\"\")*(" + status + "<>"
    + formulaText_(cfg.rules.delivery_done) + ")*(" + due + "<" + formulaText_(cfg.layout.demo_today) + "),"
    + formulaText_(cfg.rules.delivery_overdue_text) + ",\"\"))";
  sheet.getRange(first, start, 1, DELIVERY_HEADINGS.length).setFormulas([lookups.concat(overdue)]);

  const missing = "{" + ["deal_id", "region_name", "account_name"].map(field => masterRange_(cfg, field)).join(",") + "}";
  sheet.getRange(first, missingStart).setFormula("=IFNA(SORT(FILTER(" + missing + "," + masterRange_(cfg, "status") + "="
    + formulaText_(cfg.rules.status_won) + ",COUNTIF(" + ids + "," + masterId + ")=0),1,TRUE),\"\")");

  dataColumn_(sheet, cfg, start + DELIVERY_FIELDS.indexOf("deal_value")).setNumberFormat("#,##0");
  [130, 240, 150, 160, 150, 30, 230, 130, 240].forEach((width, i) => sheet.setColumnWidth(start + i, width));
  [start, missingStart].forEach((from, i) => {
    const width = i === 0 ? DELIVERY_HEADINGS.length : MISSING_HEADINGS.length;
    sheet.getRange(headerRow, from, 1, width).setFontWeight("bold").setWrap(true);
  });
  writeDeliveryCounts_(cfg, sheet, lists, missingStart);
}

/** The count line on the delivery tab: each status, then overdue and won deals with no row. */
function writeDeliveryCounts_(cfg, sheet, lists, missingStart) {
  const at = lists.delivery, start = at.start;
  const bannerRow = Number(cfg.layout.banner_row), from = Number(cfg.layout.totals_column);
  const first = Number(cfg.layout.first_data_row);
  const count = (column, text) => "=COUNTIF(" + rangeText_(cfg, column) + "," + formulaText_(text) + ")";

  const pairs = lists.deliveryStatuses.map(choice => [choice, count(at.status, choice)]).concat([
    [cfg.rules.delivery_overdue_text, count(start + DELIVERY_HEADINGS.length - 1, cfg.rules.delivery_overdue_text)],
    // "?*" counts the cells that hold some text
    ["Won, not on this tab", "=COUNTIF(" + rangeText_(cfg, missingStart) + ",\"?*\")"]
  ]);
  ensureSize_(sheet, first, from + pairs.length * 2 - 1);
  sheet.getRange(bannerRow, from, 1, sheet.getMaxColumns() - from + 1).clearContent();
  pairs.forEach((pair, i) => {
    sheet.getRange(bannerRow, from + i * 2).setValue(safeText_(pair[0])).setFontWeight("bold")
      .setHorizontalAlignment("right");
    sheet.getRange(bannerRow, from + i * 2 + 1).setNumberFormat("#,##0").setFormula(pair[1]).setFontWeight("bold")
      .setBackground(cfg.look.muted_fill);
  });
}

// ---------------------------------------------------------------------------
// The report checks
// ---------------------------------------------------------------------------

/**
 * Rows for the checks tab: [check, expected, actual, result], where the last three are
 * formulas. "Expected" is worked out from the master list and "Actual" is read from the
 * report tab, so a report that loses a deal shows FAIL by itself.
 */
function reportChecks_(cfg, lists, firstCheckRow) {
  const first = Number(cfg.layout.first_data_row);
  const at = lists.delivery;
  const onDelivery = column => rangeText_(cfg, column, cfg.tabs.delivery_tracker);
  const missingIds = onDelivery(at.start + DELIVERY_HEADINGS.length + 1);

  const id = masterRange_(cfg, "deal_id"), status = masterRange_(cfg, "status");
  const value = masterRange_(cfg, "deal_value");
  const won = formulaText_(cfg.rules.status_won), open = formulaText_(cfg.rules.status_open);
  const totalRow = first + activeRegions_(cfg).length;
  const pipelineCell = letter => "=" + tabRef_(cfg.tabs.pipeline_summary) + letter + totalRow;
  const wonRange = field => rangeText_(cfg, WON_COLUMNS.map(c => c[0]).indexOf(field) + 1, cfg.tabs.closed_won);
  const renewalIds = rangeText_(cfg, RENEWAL_FIRST_COLUMNS.length + 1, cfg.tabs.renewals);
  const window = renewalWindow_(cfg), ends = onDelivery(at.end);
  const wonOnDelivery = "COUNTIFS(" + id + "," + onDelivery(at.id) + "," + status + "," + won + ")";

  const checks = [
    ["Pipeline total counts every open deal on the master list",
      "=COUNTIFS(" + status + "," + open + ")", pipelineCell("B")],
    ["Pipeline total value equals the open value on the master list",
      "=SUMIFS(" + value + "," + status + "," + open + ")", pipelineCell("C")],
    ["Won deal report lists every won deal",
      "=COUNTIFS(" + status + "," + won + ")", "=COUNTIF(" + wonRange("deal_id") + ",\"?*\")"],
    ["Won deal report value equals the won value on the master list",
      "=SUMIFS(" + value + "," + status + "," + won + ")", "=SUM(" + wonRange("deal_value") + ")"],
    ["Renewal report lists every won contract that ends in the window",
      "=SUMPRODUCT((" + ends + ">=" + window.from + ")*(" + ends + "<=" + window.to + ")*" + wonOnDelivery + ")",
      "=COUNTIF(" + renewalIds + ",\"?*\")"],
    ["Every won deal has a delivery row or is listed as missing",
      "=COUNTIFS(" + status + "," + won + ")",
      "=SUMPRODUCT(" + wonOnDelivery + ")+COUNTIF(" + missingIds + ",\"?*\")"]
  ].concat(performanceChecks_(cfg, lists), customerChecks_(cfg, lists), weeklyChecks_(cfg, lists),
    leadChecks_(cfg, lists));
  return checks.map((check, i) => {
    const row = firstCheckRow + i;
    return [check[0], check[1], check[2], "=IF(B" + row + "=C" + row + ",\"PASS\",\"FAIL\")"];
  });
}
