/**
 * SALES RESULT REPORTS
 *
 * What this file does: puts the formulas on four report tabs: results by month, the
 * ranking for a chosen month, the same ranking for new accounts only, and won value by
 * salesperson and product.
 * Why: these are the reports a sales leader reads. Like the other reports, the script
 * only writes the formulas, and Google does the calculating (see Reports.js).
 *
 * Which won deals count in a month: the deals with a real close date. That test is made
 * in one formula only, which lists those deals at the right of the results by month.
 * Every month figure reads that list. A block beside the table shows what was left out,
 * so the totals still add up to all won deals.
 *
 * The script writes one row for each salesperson and each month on the targets tab. After
 * adding a salesperson, a product or a target month, use Deal Board > Refresh now.
 */

// results by month: [heading, column width]
const MONTH_COLUMNS = [["Month", 90], ["Salesperson", 180], ["Region", 120], ["Wins", 80], ["Won value", 120],
  ["Target", 110], ["% of target", 100], ["New account wins", 150], ["New account won value", 190]];
// after one empty column: what is counted and what is left out
const COUNTED_COLUMNS = [["What the month reports count", 290], ["Won deals", 100], ["Won value", 120],
  ["New account wins", 150], ["New account won value", 190]];
const COUNTED_ROWS = ["Counted in the monthly table", "Left out: no real close date",
  "Left out: owner not on the salesperson list", "Left out: month with no target", "All won deals on the master list"];
// after one more empty column: the won deals that have a real close date
const MONTH_LIST_COLUMNS = [["Salesperson and month (calculated)", 250], ["Salesperson (calculated)", 180],
  ["Month (calculated)", 130], ["Account type (calculated)", 160], ["Deal value (calculated)", 140]];
const GAP_COLUMN = ["", 30];

const LEADERBOARD_COLUMNS = [["Rank", 70], ["Salesperson", 180], ["Region", 120], ["Wins", 80], ["Won value", 120],
  ["Target", 110], ["% of target", 100]];
const NEW_RANKING_COLUMNS = [["Rank", 70], ["Salesperson", 180], ["Region", 120], ["New account wins", 150],
  ["New account won value", 190]];
const PICKER_LABEL = "Month shown:";
const NOT_ON_LIST_LABEL = "Not on the salesperson list";

/** The number of a column in a list such as MONTH_COLUMNS, found by its heading (1 = first). */
function placeOf_(columns, heading) {
  return columns.map(c => c[0]).indexOf(heading) + 1;
}

/** The first column of the counted block and of the month list, on the results-by-month tab. */
function monthBlockStarts_() {
  const counted = MONTH_COLUMNS.length + 2;
  return { counted: counted, list: counted + COUNTED_COLUMNS.length + 1 };
}

/** The salespeople: where their columns are, and the sheet row of each one who has a name. */
function salesPeople_(ss, cfg) {
  const sheet = roleSheet_(ss, cfg, "salespeople"), headings = headings_(sheet, cfg);
  const first = Number(cfg.layout.first_data_row);
  const columns = {
    id: headings.need("salesperson_id"),
    name: headings.need("salesperson_name"),
    region: headings.need("region_id")
  };
  const rows = columnTexts_(sheet, cfg, columns.name).map((name, i) => (name === "" ? 0 : first + i)).filter(Boolean);
  if (rows.length === 0) throw new Error("The tab '" + cfg.tabs.salespeople + "' has no salespeople.");
  const cell = (key, row) => tabRef_(cfg.tabs.salespeople) + "$" + columnLetter_(columns[key]) + "$" + row;
  return { rows: rows, cell: cell, names: rangeText_(cfg, columns.name, cfg.tabs.salespeople) };
}

/**
 * The targets: the months that have one, oldest first, as text such as "2026-03", the
 * columns as formulas write them, and the cells a month drop-down reads.
 */
function readTargets_(ss, cfg) {
  const sheet = roleSheet_(ss, cfg, "targets"), headings = headings_(sheet, cfg);
  const monthColumn = headings.need("month");
  const range = heading => rangeText_(cfg, headings.need(heading), cfg.tabs.targets);
  const ids = range("salesperson_id"), monthTexts = range("month"), values = range("target_value");
  const months = columnTexts_(sheet, cfg, monthColumn).filter(text => /^\d{4}-\d{2}$/.test(text));
  const different = months.filter((m, i) => months.indexOf(m) === i).sort();
  if (different.length === 0) {
    throw new Error("The tab '" + cfg.tabs.targets + "' has no month written like 2026-03.");
  }
  return { months: different, ids: ids, monthTexts: monthTexts, values: values,
    monthCells: dataColumn_(sheet, cfg, monthColumn) };
}

/** A formula that shows the name of a salesperson's region, from the region list. */
function regionNameFormula_(cfg, regionCell, listColumn) {
  const list = columnLetter_(listColumn), name = columnLetter_(listColumn + 1);
  const first = Number(cfg.layout.first_data_row);
  return "=IFNA(VLOOKUP(" + regionCell + "," + tabRef_(cfg.tabs.admin_lists) + "$" + list + "$" + first + ":$" + name
    + ",2,FALSE),\"\")";
}

// ---------------------------------------------------------------------------
// Results by month
// ---------------------------------------------------------------------------

/**
 * The list every month figure reads: the won deals with a real close date.
 * A date is real when building it again from its year, month and day gives the same
 * text, so 30 February is not real.
 */
function monthListFormula_(cfg) {
  const part = (from, length) => "VALUE(MID(close_date," + from + "," + length + "))";
  const owner = masterRange_(cfg, "owner_name");
  const month = "ARRAYFORMULA(LEFT(close_date,7))";
  const block = "{ARRAYFORMULA(" + owner + "&\" | \"&LEFT(close_date,7))," + owner + "," + month + ","
    + masterRange_(cfg, "account_type") + "," + masterRange_(cfg, "deal_value") + "}";
  return "=LET(close_date," + masterRange_(cfg, "expected_close_date") + ","
    + "real_date,ARRAYFORMULA(IFERROR(TEXT(DATE(" + part(1, 4) + "," + part(6, 2) + "," + part(9, 2)
    + "),\"yyyy-mm-dd\")=close_date,FALSE)),"
    + "IFNA(FILTER(" + block + "," + masterRange_(cfg, "status") + "=" + formulaText_(cfg.rules.status_won)
    + ",real_date),\"\"))";
}

/** One row for each salesperson and month, the counted block, and the month list. */
function buildMonthlyResults_(ss, cfg, lists) {
  const columns = MONTH_COLUMNS.concat([GAP_COLUMN], COUNTED_COLUMNS, [GAP_COLUMN], MONTH_LIST_COLUMNS);
  const sheet = prepareReport_(ss, cfg, lists, "monthly_results", columns);
  const people = lists.people, months = lists.targets.months;
  const first = Number(cfg.layout.first_data_row), count = months.length * people.rows.length;
  ensureSize_(sheet, first + count, columns.length);

  const at = monthBlockStarts_();
  const letter = (start, offset) => columnLetter_(start + offset);
  const listRange = offset => rangeText_(cfg, at.list + offset);
  const keys = listRange(0), owners = listRange(1), monthTexts = listRange(2), types = listRange(3),
    values = listRange(4);
  const isNew = formulaText_(cfg.rules.tag_new);

  const targetIds = lists.targets.ids, targetMonthTexts = lists.targets.monthTexts;
  const targetValues = lists.targets.values;

  const monthValues = [], formulas = [];
  months.forEach(month => {
    people.rows.forEach(personRow => {
      const row = first + monthValues.length;
      const key = "$B" + row + "&\" | \"&$A" + row;
      monthValues.push([month]);
      formulas.push([
        "=" + people.cell("name", personRow),
        regionNameFormula_(cfg, people.cell("region", personRow), lists.regionColumn),
        "=COUNTIFS(" + keys + "," + key + ")",
        "=SUMIFS(" + values + "," + keys + "," + key + ")",
        "=SUMPRODUCT((" + targetIds + "=" + people.cell("id", personRow) + ")*(" + targetMonthTexts + "=$A" + row
          + ")," + targetValues + ")",
        "=IFERROR($E" + row + "/$F" + row + ",\"\")",
        "=COUNTIFS(" + keys + "," + key + "," + types + "," + isNew + ")",
        "=SUMIFS(" + values + "," + keys + "," + key + "," + types + "," + isNew + ")"
      ]);
    });
  });
  // the month stays text: otherwise Google would turn "2026-03" into a date
  sheet.getRange(first, 1, count, 1).setNumberFormat("@").setValues(monthValues);
  sheet.getRange(first, 2, count, MONTH_COLUMNS.length - 1).setFormulas(formulas);
  sheet.getRange(first, at.list).setFormula(monthListFormula_(cfg));

  // what is counted and what is left out
  const status = masterRange_(cfg, "status"), type = masterRange_(cfg, "account_type");
  const value = masterRange_(cfg, "deal_value"), won = formulaText_(cfg.rules.status_won);
  const wonNew = status + "," + won + "," + type + "," + isNew;
  const tableSum = heading => {
    const column = columnLetter_(placeOf_(MONTH_COLUMNS, heading));
    return "=SUM($" + column + "$" + first + ":$" + column + ")";
  };
  const offList = "(" + keys + "<>\"\")*(COUNTIF(" + people.names + "," + owners + ")=0)";
  const noTarget = "(" + keys + "<>\"\")*(COUNTIF(" + people.names + "," + owners + ")>0)*ISNA(MATCH(" + monthTexts
    + "," + targetMonthTexts + ",0))";
  const newOnly = "*(" + types + "=" + isNew + ")";
  const leftOut = test => ["=SUMPRODUCT(" + test + ")", "=SUMPRODUCT(" + test + "," + values + ")",
    "=SUMPRODUCT(" + test + newOnly + ")", "=SUMPRODUCT(" + test + newOnly + "," + values + ")"];
  const block = [
    [tableSum("Wins"), tableSum("Won value"), tableSum("New account wins"), tableSum("New account won value")],
    ["=COUNTIFS(" + status + "," + won + ")-COUNTIF(" + keys + ",\"?*\")",
      "=SUMIFS(" + value + "," + status + "," + won + ")-SUM(" + values + ")",
      "=COUNTIFS(" + wonNew + ")-COUNTIFS(" + types + "," + isNew + ")",
      "=SUMIFS(" + value + "," + wonNew + ")-SUMIFS(" + values + "," + types + "," + isNew + ")"],
    leftOut(offList),
    leftOut(noTarget),
    ["=COUNTIFS(" + status + "," + won + ")", "=SUMIFS(" + value + "," + status + "," + won + ")",
      "=COUNTIFS(" + wonNew + ")", "=SUMIFS(" + value + "," + wonNew + ")"]
  ];
  sheet.getRange(first, at.counted, COUNTED_ROWS.length, 1).setValues(COUNTED_ROWS.map(text => [text]));
  sheet.getRange(first, at.counted + 1, COUNTED_ROWS.length, COUNTED_COLUMNS.length - 1).setFormulas(block);

  const format = (column, pattern) => dataColumn_(sheet, cfg, column).setNumberFormat(pattern);
  ["Wins", "Won value", "Target", "New account wins", "New account won value"].forEach(heading =>
    format(placeOf_(MONTH_COLUMNS, heading), "#,##0"));
  format(placeOf_(MONTH_COLUMNS, "% of target"), "0%");
  sheet.getRange(first, at.counted + 1, COUNTED_ROWS.length, COUNTED_COLUMNS.length - 1).setNumberFormat("#,##0");
  format(at.list + MONTH_LIST_COLUMNS.length - 1, "#,##0");
  sheet.getRange(Number(cfg.layout.header_row), at.list)
    .setNote("The won deals that have a real close date. The month reports count these.");
  MONTH_LIST_COLUMNS.forEach((c, i) => dataColumn_(sheet, cfg, at.list + i).setFontColor(cfg.look.muted_text));
}

// ---------------------------------------------------------------------------
// The two rankings
// ---------------------------------------------------------------------------

/** The month a ranking shows now, or "" when it has none yet. */
function pickedMonth_(ss, cfg, role) {
  const sheet = roleSheet_(ss, cfg, role), column = Number(cfg.layout.totals_column) + 1;
  if (column > sheet.getMaxColumns()) return "";
  return String(sheet.getRange(Number(cfg.layout.banner_row), column).getValue()).trim();
}

/**
 * The month a ranking shows, chosen from a drop-down on the banner row. A month that
 * was chosen earlier stays. Otherwise it is the month of the demo's today.
 */
function placeMonthPicker_(cfg, sheet, lists, role) {
  const row = Number(cfg.layout.banner_row), column = Number(cfg.layout.totals_column);
  const months = lists.targets.months;
  ensureSize_(sheet, 0, column + 1);
  const cell = sheet.getRange(row, column + 1);
  const before = lists.pickedMonths[role];
  const today = cfg.layout.demo_today.slice(0, 7);
  const month = months.indexOf(before) !== -1 ? before
    : months.indexOf(today) !== -1 ? today : months[months.length - 1];

  sheet.getRange(row, column).setValue(PICKER_LABEL).setFontWeight("bold").setHorizontalAlignment("right");
  cell.setNumberFormat("@").setValue(month);
  cell.setFontWeight("bold").setBackground(cfg.look.input_fill).setNote("Pick a month from the list.");
  cell.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(lists.targets.monthCells, true)
    .setAllowInvalid(false).build());
  return "$" + columnLetter_(column + 1) + "$" + row;
}

/**
 * A ranking for the chosen month: most won value first, then most wins, then name.
 * source = the columns of the results by month to show: name, region, wins, value, and
 * any more that follow.
 */
function buildRanking_(ss, cfg, lists, role, columns, source) {
  const sheet = prepareReport_(ss, cfg, lists, role, columns);
  const month = placeMonthPicker_(cfg, sheet, lists, role);
  const first = Number(cfg.layout.first_data_row);
  sheet.getRange(first, 2).setFormula("=IFNA(SORT(FILTER(" + source + "," + rangeText_(cfg, 1, cfg.tabs.monthly_results)
    + "=" + month + "),4,FALSE,3,FALSE,1,TRUE),\"\")");
  const names = "$B$" + first + ":$B";
  sheet.getRange(first, 1).setFormula("=ARRAYFORMULA(IF(" + names + "=\"\",\"\",ROW(" + names + ")-" + (first - 1)
    + "))");
  return sheet;
}

/** Some neighbouring columns of the results by month, as a formula writes them. */
function monthBlock_(cfg, fromHeading, toHeading) {
  const letter = heading => columnLetter_(placeOf_(MONTH_COLUMNS, heading));
  return tabRef_(cfg.tabs.monthly_results) + "$" + letter(fromHeading) + "$" + cfg.layout.first_data_row + ":$"
    + letter(toHeading);
}

function buildLeaderboard_(ss, cfg, lists) {
  const sheet = buildRanking_(ss, cfg, lists, "monthly_leaderboard", LEADERBOARD_COLUMNS,
    monthBlock_(cfg, "Salesperson", "% of target"));
  ["Wins", "Won value", "Target"].forEach(heading =>
    dataColumn_(sheet, cfg, placeOf_(LEADERBOARD_COLUMNS, heading)).setNumberFormat("#,##0"));
  dataColumn_(sheet, cfg, placeOf_(LEADERBOARD_COLUMNS, "% of target")).setNumberFormat("0%");
}

function buildNewClientRanking_(ss, cfg, lists) {
  const sheet = buildRanking_(ss, cfg, lists, "new_client_ranking", NEW_RANKING_COLUMNS, "{"
    + monthBlock_(cfg, "Salesperson", "Region") + "," + monthBlock_(cfg, "New account wins", "New account won value")
    + "}");
  ["New account wins", "New account won value"].forEach(heading =>
    dataColumn_(sheet, cfg, placeOf_(NEW_RANKING_COLUMNS, heading)).setNumberFormat("#,##0"));
}

// ---------------------------------------------------------------------------
// Won value by salesperson and product
// ---------------------------------------------------------------------------

/** The sheet row of each product that has a name, and the cell that holds the name. */
function productList_(ss, cfg) {
  const sheet = roleSheet_(ss, cfg, "products");
  const column = headings_(sheet, cfg).need("product_name");
  const first = Number(cfg.layout.first_data_row);
  const rows = columnTexts_(sheet, cfg, column).map((name, i) => (name === "" ? 0 : first + i)).filter(Boolean);
  if (rows.length === 0) throw new Error("The tab '" + cfg.tabs.products + "' has no products.");
  return rows.map(row => "=" + tabRef_(cfg.tabs.products) + "$" + columnLetter_(column) + "$" + row);
}

/** Where the total line and the product columns of the product report are. */
function productReportPlaces_(cfg, lists) {
  const first = Number(cfg.layout.first_data_row);
  // one row per salesperson, then the row for other owners, then the total
  return { totalRow: first + lists.people.rows.length + 1, firstProduct: 3, lastProduct: 2 + lists.products.length };
}

/** Won value for each salesperson and product, over all won deals. */
function buildSalesByProduct_(ss, cfg, lists) {
  const products = lists.products, people = lists.people;
  const columns = [["Salesperson", 220], ["Region", 120]].concat(products.map(() => ["", 150]),
    [["Total won value", 150]]);
  const sheet = prepareReport_(ss, cfg, lists, "sales_by_product", columns);
  const headerRow = Number(cfg.layout.header_row), first = Number(cfg.layout.first_data_row);
  // the product names follow the products tab by themselves
  sheet.getRange(headerRow, 3, 1, products.length).setFormulas([products]);

  const status = masterRange_(cfg, "status"), owner = masterRange_(cfg, "owner_name");
  const product = masterRange_(cfg, "product"), value = masterRange_(cfg, "deal_value");
  const won = formulaText_(cfg.rules.status_won);
  const productCell = i => columnLetter_(3 + i) + "$" + headerRow;
  const totalColumn = columns.length;

  const rows = people.rows.map((personRow, n) => {
    const name = "$A" + (first + n);
    return ["=" + people.cell("name", personRow),
      regionNameFormula_(cfg, people.cell("region", personRow), lists.regionColumn)]
      .concat(products.map((p, i) => "=SUMIFS(" + value + "," + owner + "," + name + "," + product + ","
        + productCell(i) + "," + status + "," + won + ")"),
      ["=SUMIFS(" + value + "," + owner + "," + name + "," + status + "," + won + ")"]);
  });
  sheet.getRange(first, 1, rows.length, totalColumn).setFormulas(rows);

  const otherRow = first + rows.length;
  const otherOwner = "(" + status + "=" + won + ")*(COUNTIF(" + people.names + "," + owner + ")=0)";
  sheet.getRange(otherRow, 1).setValue(NOT_ON_LIST_LABEL);
  sheet.getRange(otherRow, 3, 1, products.length + 1).setFormulas([products.map((p, i) =>
    "=SUMPRODUCT(" + otherOwner + "*(" + product + "=" + productCell(i) + ")," + value + ")")
    .concat("=SUMPRODUCT(" + otherOwner + "," + value + ")")]);

  const totalRow = otherRow + 1;
  sheet.getRange(totalRow, 1).setValue("Total");
  sheet.getRange(totalRow, 3, 1, products.length + 1).setFormulas([products.concat("total").map((p, i) => {
    const column = columnLetter_(3 + i);
    return "=SUM(" + column + first + ":" + column + otherRow + ")";
  })]);
  // after a salesperson is added or removed, the bold total line is on a different row
  sheet.getRange(first, 1, sheet.getMaxRows() - first + 1, totalColumn).setFontWeight("normal");
  sheet.getRange(totalRow, 1, 1, totalColumn).setFontWeight("bold");
  sheet.getRange(first, 3, totalRow - first + 1, products.length + 1).setNumberFormat("#,##0");
}

// ---------------------------------------------------------------------------
// The checks for these reports
// ---------------------------------------------------------------------------

/** [check, expected, actual] for these reports. reportChecks_ adds the PASS or FAIL. */
function performanceChecks_(cfg, lists) {
  const first = Number(cfg.layout.first_data_row);
  const status = masterRange_(cfg, "status"), type = masterRange_(cfg, "account_type");
  const value = masterRange_(cfg, "deal_value"), won = formulaText_(cfg.rules.status_won);
  const at = monthBlockStarts_();
  // the counted row and the three left-out rows, in one column of the counted block
  const countedSum = offset => {
    const column = columnLetter_(at.counted + offset);
    return "=SUM(" + tabRef_(cfg.tabs.monthly_results) + "$" + column + "$" + first + ":$" + column + "$"
      + (first + COUNTED_ROWS.length - 2) + ")";
  };
  const places = productReportPlaces_(cfg, lists);
  const productTotals = tabRef_(cfg.tabs.sales_by_product) + columnLetter_(places.firstProduct) + places.totalRow + ":"
    + columnLetter_(places.lastProduct) + places.totalRow;
  const people = lists.people;
  const listed = tab => "COUNTIF(" + rangeText_(cfg, 2, tab) + ",\"?*\")";

  return [
    ["Month report: counted and left-out won deals add up to every won deal",
      "=COUNTIFS(" + status + "," + won + ")", countedSum(1)],
    ["Month report: counted and left-out values add up to the won value",
      "=SUMIFS(" + value + "," + status + "," + won + ")", countedSum(2)],
    ["Month report: counted and left-out new account wins add up to all of them",
      "=COUNTIFS(" + status + "," + won + "," + type + "," + formulaText_(cfg.rules.tag_new) + ")", countedSum(3)],
    ["The product columns add up to the won value",
      "=SUMIFS(" + value + "," + status + "," + won + ")", "=SUM(" + productTotals + ")"],
    ["Both rankings list every salesperson for the chosen month",
      "=COUNTIF(" + people.names + ",\"?*\")*2",
      "=" + listed(cfg.tabs.monthly_leaderboard) + "+" + listed(cfg.tabs.new_client_ranking)]
  ];
}
