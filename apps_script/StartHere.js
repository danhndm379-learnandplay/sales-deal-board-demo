/**
 * THE START HERE TAB
 *
 * What this file does: fills the first tab with a one-screen summary (key figures and two
 * small bar charts) and a guide to every tab, with a link to each.
 * Why: a visitor should see what the board knows, and where to look, within a few seconds.
 *
 * Every figure is a formula that reads another report, so it follows the data. The line
 * that says what each tab shows is the "meaning" text on the Tabs section of the Config tab.
 */

const START_COLUMNS = [["Key figure", 330], ["Value", 150], ["What it shows", 460]];
const TAB_GUIDE_HEAD = ["Tab", "Kind", "What it shows"];
const GROUP_LABELS = { front: "Start", regions: "Deal entry", deals: "Deal lists", performance: "Performance",
  admin: "Admin lists", customers: "Customers", history: "History", routing: "Lead routing", support: "Support" };
const CONFIG_MEANING = "The settings that drive the board: regions, columns, words, limits and colours";
const REGION_MEANING = "Where the deals of one region are typed in";

/** The tabs in the order of the Sheet, each with its name and its id (for the links). */
function readTabList_(ss) {
  return ss.getSheets().map(sheet => ({ name: sheet.getName(), id: sheet.getSheetId() }));
}

/** The group a tab role belongs to, from the Look settings. */
function groupOf_(cfg, role) {
  return TAB_GROUPS.filter(g => ruleList_(cfg.look["tabs_" + g]).indexOf(role) !== -1)[0] || "";
}

/** A heading line inside the tab: the same colours as the heading row. */
function sectionHeading_(sheet, cfg, row, texts) {
  sheet.getRange(row, 1, 1, texts.length).setValues([texts]).setBackground(cfg.look.colour_front)
    .setFontColor(cfg.look.heading_text_colour).setFontWeight("bold");
}

function buildStartHere_(ss, cfg, lists) {
  const sheet = prepareReport_(ss, cfg, lists, "start_here", START_COLUMNS);
  const first = Number(cfg.layout.first_data_row), regions = activeRegions_(cfg).length;
  const master = field => masterRange_(cfg, field);
  const status = master("status"), value = master("deal_value");
  const won = formulaText_(cfg.rules.status_won);
  const pipeline = tabRef_(cfg.tabs.pipeline_summary), pipelineTotal = first + regions;
  const customers = lists.customers, place = summaryPlaces_(lists), weekly = weeklyPlaces_(cfg);
  const overdue = rangeText_(cfg, lists.delivery.start + DELIVERY_HEADINGS.length - 1, cfg.tabs.delivery_tracker);

  const figures = [
    ["Deals on the board", "=COUNTIF(" + master("deal_id") + ",\"?*\")", "#,##0", "Every deal on the master list, one row each"],
    ["Open pipeline value", "=" + pipeline + "C" + pipelineTotal, "#,##0", "The value of all open deals"],
    ["Open pipeline, weighted by close probability", "=" + pipeline + "D" + pipelineTotal, "#,##0",
      "Each open deal's value times its close probability"],
    ["Won value", "=SUMIFS(" + value + "," + status + "," + won + ")", "#,##0", "The value of all won deals"],
    ["Share of won value from new accounts", "=IFERROR(SUMIFS(" + value + "," + status + "," + won + "," + master("account_type")
      + "," + formulaText_(cfg.rules.tag_new) + ")/SUMIFS(" + value + "," + status + "," + won + "),\"\")", "0%",
      "Won value from firms we had not sold to before"],
    ["Contracts ending in the next " + cfg.rules.renewal_window_days + " days",
      "=COUNTIF(" + rangeText_(cfg, RENEWAL_FIRST_COLUMNS.length + 1, cfg.tabs.renewals) + ",\"?*\")", "#,##0",
      "Won contracts that may need renewing soon"],
    ["Delivery jobs overdue", "=COUNTIF(" + overdue + "," + formulaText_(cfg.rules.delivery_overdue_text) + ")", "#,##0",
      "Past the due date and not finished"],
    ["White-space firms", "=" + tabRef_(cfg.tabs.account_summary) + columnLetter_(place.white) + (first + place.rows), "#,##0",
      "Firms that spent before and have nothing won or open now"],
    ["Deals that changed since last week", "=COUNTIF(" + tabRef_(cfg.tabs.weekly_comparison) + "$A$" + weekly.listFirst
      + ":$A,\"?*\")", "#,##0", "Added, removed, closed, or a new value or probability"],
    ["Checks passing", "=COUNTIF(" + rangeText_(cfg, 4, cfg.tabs.checks) + ",\"PASS\")&\" of \"&COUNTIF("
      + rangeText_(cfg, 4, cfg.tabs.checks) + ",\"?*\")", "General", "The Checks tab compares every report with the master list"]
  ];
  figures.forEach((f, i) => {
    sheet.getRange(first + i, 1).setValue(f[0]);
    sheet.getRange(first + i, 2).setFormula(f[1]).setNumberFormat(f[2]).setFontWeight("bold")
      .setHorizontalAlignment("right");
    sheet.getRange(first + i, 3).setValue(f[3]);
  });

  // two small bar charts made with formulas
  const bars = (title, labelCell, valueCell, count, start) => {
    const heading = start;
    sectionHeading_(sheet, cfg, heading, [title, "Value", ""]);
    for (let i = 0; i < count; i++) {
      const r = heading + 1 + i;
      sheet.getRange(r, 1).setFormula("=" + labelCell(i));
      sheet.getRange(r, 2).setFormula("=" + valueCell(i)).setNumberFormat("#,##0");
      sheet.getRange(r, 3).setFormula("=SPARKLINE(B" + r + ",{\"charttype\",\"bar\";\"max\",MAX(B$" + (heading + 1) + ":B$"
        + (heading + count) + ")})");
    }
    return heading + count + 2;
  };
  let row = first + figures.length + 1;
  row = bars("Open value by region", i => pipeline + "A" + (first + i), i => pipeline + "C" + (first + i), regions, row);
  const products = lists.products.length, productsTab = tabRef_(cfg.tabs.sales_by_product);
  const productsTotal = first + lists.people.rows.length + 1;
  row = bars("Won value by product", i => productsTab + columnLetter_(3 + i) + "$" + Number(cfg.layout.header_row),
    i => productsTab + columnLetter_(3 + i) + "$" + productsTotal, products, row);

  // the guide to every tab
  sectionHeading_(sheet, cfg, row, TAB_GUIDE_HEAD);
  const roleOf = {};
  Object.keys(cfg.tabs).forEach(role => { roleOf[cfg.tabs[role]] = role; });
  const regionNames = cfg.regions.map(r => r.tab_name);
  const guide = lists.tabs.map(tab => {
    const role = roleOf[tab.name];
    const meaning = tab.name === CONFIG_TAB_NAME ? CONFIG_MEANING : regionNames.indexOf(tab.name) !== -1 ? REGION_MEANING
      : (cfg.tabMeanings[role] || "");
    const group = tab.name === CONFIG_TAB_NAME ? "front" : regionNames.indexOf(tab.name) !== -1 ? "regions" : groupOf_(cfg, role);
    return ["=HYPERLINK(\"#gid=" + tab.id + "\"," + formulaText_(tab.name) + ")", GROUP_LABELS[group] || "", meaning];
  });
  const guideFirst = row + 1;
  sheet.getRange(guideFirst, 1, guide.length, 1).setFormulas(guide.map(g => [g[0]]));
  sheet.getRange(guideFirst, 2, guide.length, 2).setValues(guide.map(g => [g[1], safeText_(g[2])]));
}
