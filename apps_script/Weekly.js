/**
 * WEEKLY COMPARISON AND THE WEEKLY COPY
 *
 * What this file does: puts the formulas that compare this week's deals with a saved copy
 * of last week, and adds the menu command that saves a new copy.
 * Why: a sales leader wants to see what moved since last week: new deals, deals that
 * disappeared, deals that closed, and open deals whose value or close probability changed.
 *
 * The deals are matched by deal ID. A change of date, owner or firm name is not listed.
 *   Added                a deal this week that was not there last week
 *   Removed              a deal last week that is not there this week
 *   Closed               open last week, won or lost this week
 *   Value changed        the deal value is different
 *   Probability changed  open in both weeks, with a different close probability
 * The comparison is one formula that fills the list. The tables above it count that list.
 */

const WEEK_CHANGES = ["Added", "Removed", "Closed", "Value changed", "Probability changed"];
const WEEK_SUMMARY = [["Change", 190], ["Deals", 90], ["Value last week", 140], ["Value this week", 140]];
const WEEK_REGIONS = [["Region", 130], ["Added", 90], ["Removed", 90], ["Closed", 90], ["Value changed", 120],
  ["Probability changed", 150], ["Open value last week", 160], ["Open value this week", 160],
  ["Open value change", 150]];
const WEEK_LIST = ["Deal ID", "Region", "Status last week", "Status this week", "Probability last week",
  "Probability this week", "Value last week", "Value this week"].concat(WEEK_CHANGES);
const WEEK_YES = "Yes";

/** The heading of a deal column, as set in Config. */
function dealHeading_(cfg, field) {
  return cfg.columns.filter(c => c.field === field)[0].header;
}

/** The columns of the last week tab that the comparison reads, as formulas write them. */
function readWeekLists_(ss, cfg) {
  const sheet = roleSheet_(ss, cfg, "last_week"), headings = headings_(sheet, cfg);
  const range = {};
  ["deal_id", "region_id", "status", "close_probability", "deal_value"].forEach(field => {
    range[field] = rangeText_(cfg, headings.need(dealHeading_(cfg, field)), cfg.tabs.last_week);
  });
  return { range: range };
}

/** Where things are on the weekly comparison: the list under the two tables, and the region total row. */
function weeklyPlaces_(cfg) {
  const first = Number(cfg.layout.first_data_row), regions = activeRegions_(cfg).length;
  const headingRow = first + Math.max(WEEK_CHANGES.length, regions + 1) + 1;
  const flag = {};
  WEEK_CHANGES.forEach((name, i) => { flag[name] = 9 + i; });   // the list's columns I to M
  return { headingRow: headingRow, listFirst: headingRow + 1, regionTotal: first + regions, flag: flag };
}

/** One formula that lists every deal that changed. */
function weeklyListFormula_(cfg, lists) {
  const week = lists.week.range, regionList = lists.regionColumn;
  const adminRange = column => rangeText_(cfg, column, cfg.tabs.admin_lists);
  const master = field => masterRange_(cfg, field);
  const thisIds = master("deal_id"), lastIds = week.deal_id;
  const both = "{" + thisIds + ";" + lastIds + "}";
  const lookup = (ids, column) => "ARRAYFORMULA(IFNA(VLOOKUP(ids,{" + ids + "," + column + "},2,FALSE),\"\"))";
  const open = formulaText_(cfg.rules.status_open), wonWord = formulaText_(cfg.rules.status_won);
  const lostWord = formulaText_(cfg.rules.status_lost);
  const parts = [
    ["ids", "SORT(UNIQUE(FILTER(" + both + "," + both + "<>\"\")))"],
    ["thisStatus", lookup(thisIds, master("status"))],
    ["lastStatus", lookup(lastIds, week.status)],
    ["thisProb", lookup(thisIds, master("close_probability"))],
    ["lastProb", lookup(lastIds, week.close_probability)],
    ["thisValue", lookup(thisIds, master("deal_value"))],
    ["lastValue", lookup(lastIds, week.deal_value)],
    ["thisRegion", lookup(thisIds, master("region_name"))],
    ["lastRegion", "ARRAYFORMULA(IFNA(VLOOKUP(ARRAYFORMULA(IFNA(VLOOKUP(ids,{" + lastIds + "," + week.region_id
      + "},2,FALSE),\"\")),{" + adminRange(regionList) + "," + adminRange(regionList + 1) + "},2,FALSE),\"\"))"],
    ["region", "ARRAYFORMULA(IF(thisRegion<>\"\",thisRegion,lastRegion))"],
    ["isAdded", "ARRAYFORMULA((thisStatus<>\"\")*(lastStatus=\"\"))"],
    ["isRemoved", "ARRAYFORMULA((thisStatus=\"\")*(lastStatus<>\"\"))"],
    ["isClosed", "ARRAYFORMULA((lastStatus=" + open + ")*((thisStatus=" + wonWord + ")+(thisStatus=" + lostWord + ")))"],
    ["valueMoved", "ARRAYFORMULA((thisStatus<>\"\")*(lastStatus<>\"\")*(thisValue<>lastValue))"],
    ["probMoved", "ARRAYFORMULA((lastStatus=" + open + ")*(thisStatus=" + open + ")*(thisProb<>lastProb))"],
    ["anyChange", "ARRAYFORMULA((isAdded+isRemoved+isClosed+valueMoved+probMoved)>0)"]
  ];
  const yes = name => "ARRAYFORMULA(IF(" + name + ",\"" + WEEK_YES + "\",\"\"))";
  const block = "{ids,region,lastStatus,thisStatus,lastProb,thisProb,lastValue,thisValue," + ["isAdded", "isRemoved",
    "isClosed", "valueMoved", "probMoved"].map(yes).join(",") + "}";
  return "=LET(" + parts.map(p => p[0] + "," + p[1]).join(",") + ",IFNA(FILTER(" + block + ",anyChange),\"\"))";
}

/** The two tables and the list of changed deals. */
function buildWeeklyComparison_(ss, cfg, lists) {
  const columns = WEEK_SUMMARY.concat([["", 30]], WEEK_REGIONS);
  const sheet = prepareReport_(ss, cfg, lists, "weekly_comparison", columns);
  const first = Number(cfg.layout.first_data_row), places = weeklyPlaces_(cfg), week = lists.week.range;
  const regions = activeRegions_(cfg), letter = columnLetter_;
  ensureSize_(sheet, places.listFirst + 1, WEEK_LIST.length);

  // the list: headings, then the formula
  sheet.getRange(places.headingRow, 1, 1, WEEK_LIST.length).setValues([WEEK_LIST]);
  colourHeadings_(sheet, cfg, "weekly_comparison", WEEK_LIST.length, places.headingRow);
  sheet.getRange(places.listFirst, 1).setFormula(weeklyListFormula_(cfg, lists));
  const listRange = column => "$" + letter(column) + "$" + places.listFirst + ":$" + letter(column);

  // the first table: each kind of change
  const summary = WEEK_CHANGES.map(name => {
    const flag = listRange(places.flag[name]);
    return [name, "=COUNTIF(" + flag + ",\"" + WEEK_YES + "\")",
      "=SUMIFS(" + listRange(7) + "," + flag + ",\"" + WEEK_YES + "\")",
      "=SUMIFS(" + listRange(8) + "," + flag + ",\"" + WEEK_YES + "\")"];
  });
  sheet.getRange(first, 1, summary.length, 1).setValues(summary.map(r => [r[0]]));
  sheet.getRange(first, 2, summary.length, 3).setFormulas(summary.map(r => r.slice(1)));

  // the second table: the same counts for each region, then the open value
  const open = formulaText_(cfg.rules.status_open);
  const list = column => tabRef_(cfg.tabs.admin_lists) + "$" + letter(column) + "$";
  const rows = regions.map((region, i) => {
    const r = first + i, name = "$F" + r;
    const counts = WEEK_CHANGES.map(change => "=COUNTIFS(" + listRange(2) + "," + name + "," + listRange(places.flag[change])
      + ",\"" + WEEK_YES + "\")");
    return ["=" + list(lists.regionColumn + 1) + r].concat(counts, [
      "=SUMIFS(" + week.deal_value + "," + week.region_id + "," + list(lists.regionColumn) + r + "," + week.status + ","
        + open + ")",
      "=SUMIFS(" + masterRange_(cfg, "deal_value") + "," + masterRange_(cfg, "region_name") + "," + name + ","
        + masterRange_(cfg, "status") + "," + open + ")",
      "=M" + r + "-L" + r]);
  });
  sheet.getRange(first, 6, rows.length, 9).setFormulas(rows);
  const total = places.regionTotal;
  sheet.getRange(total, 6).setValue("Total");
  sheet.getRange(total, 7, 1, 8).setFormulas([["G", "H", "I", "J", "K", "L", "M", "N"].map(c =>
    "=SUM(" + c + first + ":" + c + (total - 1) + ")")]);

  sheet.getRange(first, 3, WEEK_CHANGES.length, 2).setNumberFormat("#,##0");
  sheet.getRange(first, 12, regions.length + 1, 3).setNumberFormat("#,##0");
  dataColumn_(sheet, cfg, 7).setNumberFormat("#,##0");
  dataColumn_(sheet, cfg, 8).setNumberFormat("#,##0");
  sheet.getRange(total, 6, 1, 9).setFontWeight("bold");
}

/** [check, expected, actual] for the weekly comparison. reportChecks_ adds the PASS or FAIL. */
function weeklyChecks_(cfg, lists) {
  const first = Number(cfg.layout.first_data_row), places = weeklyPlaces_(cfg);
  const tab = tabRef_(cfg.tabs.weekly_comparison);
  const pipelineTotal = tabRef_(cfg.tabs.pipeline_summary) + "C" + (first + activeRegions_(cfg).length);
  return [
    ["Weekly comparison: the region table adds up to the change counts",
      "=SUM(" + tab + "$B$" + first + ":$B$" + (first + WEEK_CHANGES.length - 1) + ")",
      "=SUM(" + tab + "$G$" + places.regionTotal + ":$K$" + places.regionTotal + ")"],
    ["Weekly comparison: this week's open value agrees with the pipeline",
      "=" + pipelineTotal, "=" + tab + "$M$" + places.regionTotal]
  ];
}

// ---------------------------------------------------------------------------
// The weekly copy
// ---------------------------------------------------------------------------

/** Menu command: replace the last week tab with a copy of the master list, after asking. */
function saveWeekAsLastWeek() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert("Save this week as last week?",
    "The last week tab will be replaced by a copy of the master list as it is now. The weekly comparison "
    + "then shows no changes until deals change again.", ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) {
    ss.toast("Nothing was changed.", "Deal Board", 6);
    return;
  }
  withLock_(ss, () => ss.toast(saveWeek_(ss), "Deal Board", 8));
}

/** Copy the master list into the last week tab, in the layout of the region tabs. Returns a message. */
function saveWeek_(ss) {
  const cfg = assertConfigOk_(ss);
  const first = Number(cfg.layout.first_data_row);
  const master = roleSheet_(ss, cfg, "master"), target = roleSheet_(ss, cfg, "last_week");
  const masterAt = {};
  cfg.masterColumns.forEach((c, i) => { masterAt[c.field] = i; });
  const regionIdOf = {};
  cfg.regions.forEach(r => { regionIdOf[r.tab_name] = r.region_id; });
  // the region tabs show a name and a firm as typed; the master list holds the region name, owner and firm
  const source = { region_id: row => regionIdOf[row[masterAt.region_name]] || "", salesperson_id: row => row[masterAt.owner_name],
    account_name_typed: row => row[masterAt.account_name] };

  const headings = headings_(target, cfg);
  const places = cfg.columns.map(c => ({ column: headings.need(c.header),
    read: source[c.field] || (row => row[masterAt[c.field]]) }));
  const width = Math.max.apply(null, places.map(p => p.column)), start = Math.min.apply(null, places.map(p => p.column));
  const deals = master.getDataRange().getValues().slice(first - 1).filter(row => String(row[masterAt.deal_id]).trim() !== "");
  const rows = deals.map(row => {
    const line = new Array(width - start + 1).fill("");
    places.forEach(p => { const v = p.read(row); line[p.column - start] = v === undefined ? "" : v; });
    return line;
  });

  ensureSize_(target, first - 1 + rows.length, width);
  target.getRange(first, 1, target.getMaxRows() - first + 1, target.getMaxColumns()).clearContent();
  if (rows.length > 0) target.getRange(first, start, rows.length, width - start + 1).setValues(rows);
  target.getRange(Number(cfg.layout.banner_row), 1).setValue(cfg.layout.banner_text + "  |  Saved from the master list on "
    + timeStamp_(ss));
  return "Saved " + rows.length + " deals as last week. The weekly comparison now shows no changes.";
}
