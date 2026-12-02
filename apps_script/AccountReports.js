/**
 * CUSTOMER REPORTS
 *
 * What this file does: puts the formulas on three report tabs about customers: every firm
 * on one tab, one chosen firm in detail, and parent firms with their subsidiaries.
 * Why: a sales leader asks "who are our big customers, and who spent before but has
 * nothing with us now?" These tabs answer that. Like the other reports, the script only
 * writes the formulas, and Google does the calculating (see Reports.js).
 *
 * White space means a firm that spent money in the years on the spend history tab, and has
 * no won deal and no open deal now.
 * The script writes one row for each firm on the accounts tab. After adding a firm or a
 * parent, use Deal Board > Refresh now.
 */

const SUMMARY_HEAD = [["Company ID", 90], ["Company name", 240], ["Parent firm", 240], ["Parent ID", 90],
  ["Account type", 110], ["Won deals", 90], ["Won value", 120], ["Open deals", 90], ["Open value", 120]];
const SUMMARY_TAIL = [["Total spend", 120], ["White space", 110]];
const WHITE_SPACE_WORD = "Yes";
const SPEND_LABEL = "Spend ";

// the account view: the measures, then three lists side by side
const VIEW_MEASURES = ["Firm shown (pick one)", "Company ID", "Parent firm", "Account type", "Won deals", "Won value",
  "Open deals", "Open value"];
const VIEW_AFTER_SPEND = ["Total spend", "White space"];
const VIEW_WON = [["Won deal ID", 90], ["Owner", 150], ["Product", 150], ["Deal value", 110], ["Close date", 110]];
const VIEW_OPEN = [["Open deal ID", 90], ["Owner", 150], ["Product", 150], ["Deal value", 110],
  ["Probability (%)", 110], ["Close date", 110]];
const VIEW_CONTACTS = [["Contact", 170], ["Role", 170], ["Email", 260], ["Phone", 120], ["Main contact", 110]];

const GROUP_COLUMNS = [["Group ID", 90], ["Group (parent firm)", 240], ["Subsidiaries (firms)", 130],
  ["Parent's own won value", 160], ["Subsidiaries' won value", 170], ["Group won value", 140],
  ["Group open value", 140], ["Share of all won value", 150]];
const NO_GROUP_LABEL = "Firms with no parent and no subsidiaries";

// ---------------------------------------------------------------------------
// Reading the tabs these reports use (all before anything is written)
// ---------------------------------------------------------------------------

/**
 * Read a supporting tab once. names = the headings the formulas need.
 * Returns the rows (each with its sheet row number and values), and helpers that give a
 * column number, the text of a column, a cell and a whole column as a formula writes them.
 */
function readList_(ss, cfg, role, names, idName) {
  const table = readTab_(ss, cfg.tabs[role], cfg);
  const keys = table.header.map(headerKey_);
  const col = {};
  names.forEach(name => {
    const at = keys.indexOf(headerKey_(name));
    if (at === -1) throw new Error("The tab '" + cfg.tabs[role] + "' has no column headed '" + name + "'.");
    col[name] = at + 1;
  });
  const rows = table.rows.filter(r => String(r.values[col[idName] - 1]).trim() !== "");
  const tab = cfg.tabs[role];
  return {
    role: role, rows: rows, col: col, sheet: table.sheet,
    text: (name, row) => String(row.values[col[name] - 1]).trim(),
    cell: (name, row) => tabRef_(tab) + "$" + columnLetter_(col[name]) + "$" + row.row,
    range: name => rangeText_(cfg, col[name], tab),
    cells: name => dataColumn_(table.sheet, cfg, col[name])
  };
}

/** The firms, the spend history, the contacts and the groups. */
function readCustomerLists_(ss, cfg) {
  const accounts = readList_(ss, cfg, "accounts",
    ["company_id", "company_name", "parent_company_id", "account_type"], "company_id");
  const spend = readList_(ss, cfg, "spend_history", ["company_id", "year", "spend"], "company_id");
  spend.years = spend.rows.map(r => Number(spend.text("year", r))).filter(y => y > 0)
    .filter((y, i, all) => all.indexOf(y) === i).sort((a, b) => a - b);
  if (spend.years.length === 0) throw new Error("The tab '" + cfg.tabs.spend_history + "' has no years.");
  const contacts = readList_(ss, cfg, "contacts",
    ["company_id", "contact_name", "job_role", "email", "phone", "is_main_contact"], "company_id");

  // each parent firm named on the accounts tab, with the row of that firm
  const byId = {};
  accounts.rows.forEach(r => { byId[accounts.text("company_id", r)] = r; });
  const parents = accounts.rows.map(r => accounts.text("parent_company_id", r)).filter(Boolean)
    .filter((id, i, all) => all.indexOf(id) === i).sort();
  parents.forEach(id => {
    if (!byId[id]) throw new Error("The firm '" + id + "' is named as a parent but is not on the accounts tab.");
  });
  return { accounts: accounts, spend: spend, contacts: contacts,
    groups: parents.map(id => ({ id: id, row: byId[id] })) };
}

/** The firm with the most won value (then the first name in order), for the account view to open on. */
function topWonFirm_(cfg, rows) {
  const total = {};
  rows.forEach(r => {
    if (r.status === cfg.rules.status_won && r.account_name) {
      total[r.account_name] = (total[r.account_name] || 0) + (Number(r.deal_value) || 0);
    }
  });
  return Object.keys(total).sort((a, b) => total[b] - total[a] || (a < b ? -1 : 1))[0] || "";
}

/** Where each column of the account summary is. */
function summaryPlaces_(lists) {
  const years = lists.customers.spend.years, first = SUMMARY_HEAD.length + 1;
  const place = { id: 1, name: 2, parent: 3, parentId: 4, type: 5, wonDeals: 6, wonValue: 7, openDeals: 8, openValue: 9,
    firstYear: first, lastYear: first + years.length - 1, total: first + years.length, white: first + years.length + 1 };
  place.rows = lists.customers.accounts.rows.length;
  return place;
}

// ---------------------------------------------------------------------------
// Account summary
// ---------------------------------------------------------------------------

/** Every firm on one tab: won, open, spend by year, and white space. */
function buildAccountSummary_(ss, cfg, lists) {
  const customers = lists.customers, accounts = customers.accounts, spend = customers.spend;
  const place = summaryPlaces_(lists);
  const columns = SUMMARY_HEAD.concat(spend.years.map(y => [SPEND_LABEL + y, 110]), SUMMARY_TAIL);
  const sheet = prepareReport_(ss, cfg, lists, "account_summary", columns);
  const first = Number(cfg.layout.first_data_row), count = accounts.rows.length;
  ensureSize_(sheet, first + count, columns.length);
  const accountId = masterRange_(cfg, "account_id"), status = masterRange_(cfg, "status");
  const value = masterRange_(cfg, "deal_value");
  const won = formulaText_(cfg.rules.status_won), open = formulaText_(cfg.rules.status_open);
  const letter = n => columnLetter_(n);

  const rows = accounts.rows.map((account, i) => {
    const r = first + i, parentCell = accounts.cell("parent_company_id", account);
    const line = [
      "=" + accounts.cell("company_id", account),
      "=" + accounts.cell("company_name", account),
      "=IFNA(VLOOKUP(" + parentCell + ",{" + accounts.range("company_id") + "," + accounts.range("company_name")
        + "},2,FALSE),\"\")",
      "=IF(" + parentCell + "=\"\",\"\"," + parentCell + ")",
      "=" + accounts.cell("account_type", account),
      "=COUNTIFS(" + accountId + ",$A" + r + "," + status + "," + won + ")",
      "=SUMIFS(" + value + "," + accountId + ",$A" + r + "," + status + "," + won + ")",
      "=COUNTIFS(" + accountId + ",$A" + r + "," + status + "," + open + ")",
      "=SUMIFS(" + value + "," + accountId + ",$A" + r + "," + status + "," + open + ")"
    ];
    spend.years.forEach(year => line.push("=SUMIFS(" + spend.range("spend") + "," + spend.range("company_id") + ",$A" + r
      + "," + spend.range("year") + "," + year + ")"));
    line.push("=SUM(" + letter(place.firstYear) + r + ":" + letter(place.lastYear) + r + ")");
    line.push("=IF(AND(" + letter(place.total) + r + ">0," + letter(place.wonDeals) + r + "=0,"
      + letter(place.openDeals) + r + "=0),\"" + WHITE_SPACE_WORD + "\",\"\")");
    return line;
  });
  sheet.getRange(first, 1, count, columns.length).setFormulas(rows);

  const totalRow = first + count;
  sheet.getRange(totalRow, 1).setValue("Total");
  const sums = [];
  for (let c = place.wonDeals; c <= place.total; c++) sums.push("=SUM(" + letter(c) + first + ":" + letter(c) + (totalRow - 1) + ")");
  sums.push("=COUNTIF(" + letter(place.white) + first + ":" + letter(place.white) + (totalRow - 1) + ",\""
    + WHITE_SPACE_WORD + "\")");
  sheet.getRange(totalRow, place.wonDeals, 1, sums.length).setFormulas([sums]);
  sheet.getRange(first, 1, sheet.getMaxRows() - first + 1, columns.length).setFontWeight("normal");
  sheet.getRange(totalRow, 1, 1, columns.length).setFontWeight("bold");
  sheet.getRange(first, place.wonDeals, count + 1, place.total - place.wonDeals + 1).setNumberFormat("#,##0");

  const highlight = (column, word, fill, text) => highlight_("=$" + letter(column) + first + "=\"" + word + "\"",
    [dataColumn_(sheet, cfg, column)], fill, text, true);
  sheet.setConditionalFormatRules([
    highlight(place.white, WHITE_SPACE_WORD, cfg.look.warn_fill, cfg.look.warn_text),
    highlight(place.type, cfg.rules.tag_new, cfg.look.new_fill, cfg.look.new_text)]);
}

// ---------------------------------------------------------------------------
// Account view
// ---------------------------------------------------------------------------

/** Where the account view's measures are: the sheet row of each, from the first data row. */
function viewPlaces_(lists) {
  const years = lists.customers.spend.years;
  const labels = VIEW_MEASURES.concat(years.map(y => SPEND_LABEL + y), VIEW_AFTER_SPEND);
  const place = {};
  labels.forEach((label, i) => { place[label] = i; });
  return { labels: labels, row: label => place[label] };
}

/** The firm the view shows now, or "" when it has none yet. */
function pickedFirm_(ss, cfg) {
  const sheet = roleSheet_(ss, cfg, "account_view");
  return String(sheet.getRange(Number(cfg.layout.first_data_row), 2).getValue()).trim();
}

/** The firm the view shows: the one picked before if it is still on the list, else the top firm. */
function placeFirmPicker_(cfg, sheet, lists, row) {
  const names = lists.customers.accounts.rows.map(r => lists.customers.accounts.text("company_name", r));
  const before = lists.pickedFirm;
  const firm = names.indexOf(before) !== -1 ? before : names.indexOf(lists.defaultFirm) !== -1 ? lists.defaultFirm : names[0];
  const cell = sheet.getRange(row, 2);
  cell.setNumberFormat("@").setValue(firm);
  cell.setFontWeight("bold").setBackground(cfg.look.input_fill)
    .setNote("Pick a firm from the list. Everything else on this tab follows.");
  cell.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(lists.customers.accounts.cells("company_name"), true).setAllowInvalid(false).build());
  return "$B$" + row;
}

/** One chosen firm: its totals, spend, deals and contacts. */
function buildAccountView_(ss, cfg, lists) {
  const customers = lists.customers, accounts = customers.accounts, spend = customers.spend;
  const columns = [["Measure", 190], ["Value", 260], ["", 30]].concat(VIEW_WON, [["", 30]], VIEW_OPEN, [["", 30]],
    VIEW_CONTACTS);
  const sheet = prepareReport_(ss, cfg, lists, "account_view", columns);
  const first = Number(cfg.layout.first_data_row), places = viewPlaces_(lists);
  const at = label => first + places.row(label);
  const firm = placeFirmPicker_(cfg, sheet, lists, at(VIEW_MEASURES[0]));
  sheet.getRange(first, 1, places.labels.length, 1).setValues(places.labels.map(label => [label]));

  const accountName = masterRange_(cfg, "account_name"), status = masterRange_(cfg, "status");
  const value = masterRange_(cfg, "deal_value");
  const won = formulaText_(cfg.rules.status_won), open = formulaText_(cfg.rules.status_open);
  const idCell = "$B$" + at("Company ID");
  const lookup = name => "INDEX(" + accounts.range(name) + ",MATCH(" + firm + "," + accounts.range("company_name") + ",0))";
  const spendLabels = spend.years.map(y => SPEND_LABEL + y);
  const totalCell = "$B$" + at("Total spend");
  const formulas = {
    "Company ID": "=IFNA(" + lookup("company_id") + ",\"\")",
    "Parent firm": "=IFNA(VLOOKUP(" + lookup("parent_company_id") + ",{" + accounts.range("company_id") + ","
      + accounts.range("company_name") + "},2,FALSE),\"\")",
    "Account type": "=IFNA(" + lookup("account_type") + ",\"\")",
    "Won deals": "=COUNTIFS(" + accountName + "," + firm + "," + status + "," + won + ")",
    "Won value": "=SUMIFS(" + value + "," + accountName + "," + firm + "," + status + "," + won + ")",
    "Open deals": "=COUNTIFS(" + accountName + "," + firm + "," + status + "," + open + ")",
    "Open value": "=SUMIFS(" + value + "," + accountName + "," + firm + "," + status + "," + open + ")",
    "Total spend": "=SUM(B" + at(spendLabels[0]) + ":B" + at(spendLabels[spendLabels.length - 1]) + ")",
    "White space": "=IF(AND(" + totalCell + ">0,$B$" + at("Won deals") + "=0,$B$" + at("Open deals") + "=0),\""
      + WHITE_SPACE_WORD + "\",\"\")"
  };
  spend.years.forEach((year, i) => {
    formulas[spendLabels[i]] = "=SUMIFS(" + spend.range("spend") + "," + spend.range("company_id") + "," + idCell + ","
      + spend.range("year") + "," + year + ")";
  });
  Object.keys(formulas).forEach(label => sheet.getRange(at(label), 2).setFormula(formulas[label]));
  sheet.getRange(at("Won value"), 2).setNumberFormat("#,##0");
  [VIEW_MEASURES[5], VIEW_MEASURES[7]].concat(spendLabels, "Total spend").forEach(label =>
    sheet.getRange(at(label), 2).setNumberFormat("#,##0"));
  sheet.getRange(first, 2, places.labels.length, 1).setHorizontalAlignment("left");

  // the three lists, side by side. Each is one formula that fills its columns.
  const wonStart = 4, openStart = wonStart + VIEW_WON.length + 1, contactStart = openStart + VIEW_OPEN.length + 1;
  const master = field => masterRange_(cfg, field);
  const mine = master("account_name") + "=" + firm;
  const sorted = (block, test, keyColumn) => "=IFNA(SORT(FILTER(" + block + "," + test + ")," + keyColumn + ",FALSE,1,TRUE),\"\")";
  sheet.getRange(first, wonStart).setFormula(sorted("{" + ["deal_id", "owner_name", "product", "deal_value",
    "expected_close_date"].map(master).join(",") + "}", mine + "," + status + "=" + won, 5));
  sheet.getRange(first, openStart).setFormula(sorted("{" + ["deal_id", "owner_name", "product", "deal_value",
    "close_probability", "expected_close_date"].map(master).join(",") + "}", mine + "," + status + "=" + open, 5));
  sheet.getRange(first, contactStart).setFormula(sorted("{" + ["contact_name", "job_role", "email", "phone",
    "is_main_contact"].map(name => customers.contacts.range(name)).join(",") + "}",
    customers.contacts.range("company_id") + "=" + idCell, 5));
  dataColumn_(sheet, cfg, wonStart + 3).setNumberFormat("#,##0");
  dataColumn_(sheet, cfg, openStart + 3).setNumberFormat("#,##0");
}

// ---------------------------------------------------------------------------
// Parent groups
// ---------------------------------------------------------------------------

/** Parent firms with their subsidiaries, one level only, then the firms with no group, then the total. */
function buildGroupReport_(ss, cfg, lists) {
  const sheet = prepareReport_(ss, cfg, lists, "hierarchy", GROUP_COLUMNS);
  const first = Number(cfg.layout.first_data_row), groups = lists.customers.groups, accounts = lists.customers.accounts;
  const place = summaryPlaces_(lists);
  // only the firm rows of the account summary: its total row must not be counted as a firm
  const summary = column => tabRef_(cfg.tabs.account_summary) + "$" + columnLetter_(column) + "$" + first + ":$"
    + columnLetter_(column) + "$" + (first + place.rows - 1);
  const parentColumn = accounts.range("parent_company_id"), idColumn = accounts.range("company_id");

  const rows = groups.map((group, i) => {
    const r = first + i, id = "$A" + r;
    const own = "SUMIFS(" + summary(place.wonValue) + "," + summary(place.id) + "," + id + ")";
    const subs = "SUMIFS(" + summary(place.wonValue) + "," + summary(place.parentId) + "," + id + ")";
    return ["=" + accounts.cell("company_id", group.row), "=" + accounts.cell("company_name", group.row),
      "=COUNTIF(" + parentColumn + "," + id + ")", "=" + own, "=" + subs, "=D" + r + "+E" + r,
      "=SUMIFS(" + summary(place.openValue) + "," + summary(place.id) + "," + id + ")+SUMIFS("
        + summary(place.openValue) + "," + summary(place.parentId) + "," + id + ")",
      "=IFERROR(F" + r + "/F$" + (first + groups.length + 1) + ",\"\")"];
  });
  sheet.getRange(first, 1, groups.length, GROUP_COLUMNS.length).setFormulas(rows);

  // firms that are no one's parent and have no parent
  const alone = "(" + summary(place.parentId) + "=\"\")*(" + summary(place.id) + "<>\"\")*(COUNTIF(" + parentColumn + ","
    + summary(place.id) + ")=0)";
  const aloneRow = first + groups.length, totalRow = aloneRow + 1;
  sheet.getRange(aloneRow, 1, 1, 1).setValue("");
  sheet.getRange(aloneRow, 2).setValue(NO_GROUP_LABEL);
  sheet.getRange(aloneRow, 3, 1, 6).setFormulas([[
    "=SUMPRODUCT(" + alone + ")", "=SUMPRODUCT(" + alone + "," + summary(place.wonValue) + ")", "=0",
    "=D" + aloneRow + "+E" + aloneRow, "=SUMPRODUCT(" + alone + "," + summary(place.openValue) + ")",
    "=IFERROR(F" + aloneRow + "/F$" + totalRow + ",\"\")"]]);
  sheet.getRange(totalRow, 2).setValue("Total");
  // the subsidiaries are counted for the groups only; the other columns include the firms with no group
  sheet.getRange(totalRow, 3, 1, 6).setFormulas([["C", "D", "E", "F", "G", "H"].map(c =>
    "=SUM(" + c + first + ":" + c + (c === "C" ? aloneRow - 1 : aloneRow) + ")")]);
  sheet.getRange(first, 1, sheet.getMaxRows() - first + 1, GROUP_COLUMNS.length).setFontWeight("normal");
  sheet.getRange(totalRow, 1, 1, GROUP_COLUMNS.length).setFontWeight("bold");
  sheet.getRange(first, 4, groups.length + 2, 4).setNumberFormat("#,##0");
  sheet.getRange(first, 8, groups.length + 2, 1).setNumberFormat("0.0%");
}

// ---------------------------------------------------------------------------
// The checks for these reports
// ---------------------------------------------------------------------------

/** [check, expected, actual] for the customer reports. reportChecks_ adds the PASS or FAIL. */
function customerChecks_(cfg, lists) {
  const first = Number(cfg.layout.first_data_row);
  const status = masterRange_(cfg, "status"), value = masterRange_(cfg, "deal_value");
  const won = formulaText_(cfg.rules.status_won), open = formulaText_(cfg.rules.status_open);
  const place = summaryPlaces_(lists), views = viewPlaces_(lists);
  const summaryTotal = column => "=" + tabRef_(cfg.tabs.account_summary) + columnLetter_(column) + (first + place.rows);
  const summaryColumn = column => rangeText_(cfg, column, cfg.tabs.account_summary);
  const viewCell = label => tabRef_(cfg.tabs.account_view) + "$B$" + (first + views.row(label));
  const firm = viewCell(VIEW_MEASURES[0]);
  const inSummary = column => "INDEX(" + summaryColumn(column) + ",MATCH(" + firm + "," + summaryColumn(place.name) + ",0))";
  const hierarchyTotal = tabRef_(cfg.tabs.hierarchy) + "$F$" + (first + lists.customers.groups.length + 1);
  return [
    ["Account summary: the firms add up to the won value",
      "=SUMIFS(" + value + "," + status + "," + won + ")", summaryTotal(place.wonValue)],
    ["Account summary: the firms add up to the open value",
      "=SUMIFS(" + value + "," + status + "," + open + ")", summaryTotal(place.openValue)],
    ["Account view: the chosen firm agrees with the account summary",
      "=" + inSummary(place.wonValue) + "+" + inSummary(place.openValue),
      "=" + viewCell("Won value") + "+" + viewCell("Open value")],
    ["Parent groups: the groups and the other firms add up to the won value",
      "=SUMIFS(" + value + "," + status + "," + won + ")", "=" + hierarchyTotal]
  ];
}
