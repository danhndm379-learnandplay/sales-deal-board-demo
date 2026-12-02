/**
 * CONFIG READER AND CHECKER
 *
 * What this file does: reads the Config tab into one JavaScript object, and checks
 * that the settings make sense (no missing tab, no repeated name, no unknown action).
 * Why: the engine must take every setting from the Config tab, never from the code.
 * A clear error message here is better than a wrong number later.
 *
 * Layout of the Config tab: sections stacked down column A. A section starts with a
 * title like [Regions] in column A, then a header row, then data rows, then a blank row.
 */

const CONFIG_TAB_NAME = "Config";   // the one tab name the code must know

// The fixed names the engine relies on. These are the "contract" between the code
// and the Config tab: you can change the TEXT next to them, not the names themselves.
const REQUIRED_LAYOUT = ["banner_row", "header_row", "first_data_row", "banner_text", "demo_today", "time_zone",
  "formula_spare_rows", "totals_column"];
const REQUIRED_LOOK_COLOURS = ["heading_text_colour", "banner_colour", "stripe_one", "stripe_two", "good_fill",
  "good_text", "warn_fill", "warn_text", "bad_fill", "bad_text", "info_fill", "info_text", "new_fill", "new_text",
  "muted_fill", "muted_text", "input_fill"];
const REQUIRED_TAB_ROLES = ["master", "accounts", "name_map", "salespeople", "notes", "issues", "answer_key", "checks", "admin_lists",
  "start_here", "products", "targets", "delivery_tracker", "pipeline_summary", "closed_won", "renewals",
  "monthly_results", "monthly_leaderboard", "new_client_ranking", "sales_by_product", "contacts",
  "spend_history", "account_summary", "account_view", "hierarchy", "last_week", "weekly_comparison", "calling_codes",
  "lead_routing"];
// the master list columns that the report formulas read
const REPORT_MASTER_FIELDS = ["deal_id", "region_name", "owner_name", "account_name", "account_id", "account_type", "product",
  "deal_value", "close_probability", "status", "expected_close_date", "billing_status"];
const REQUIRED_DEAL_FIELDS = ["deal_id", "region_id", "salesperson_id", "account_name_typed", "product",
  "package_tier", "delivery_site", "status", "close_probability", "created_date", "expected_close_date",
  "setup_choice", "setup_amount", "training_choice", "training_amount", "support_choice", "support_amount",
  "other_amount", "deal_value", "billing_status", "invoice_number"];
const REQUIRED_RULES = ["status_won", "status_lost", "status_open", "probability_won", "probability_lost",
  "open_probability_min", "open_probability_max", "tag_new", "tag_existing", "unassigned_label", "duplicate_fields",
  "name_ending_to_ignore", "amount_fields", "addon_pairs", "addon_none", "billing_none", "billing_invoiced",
  "billing_paid", "billing_overdue", "likely_probability", "amount_error_text", "renewal_window_days", "delivery_done",
  "delivery_overdue_text", "lead_code_digits", "lead_routed_text", "lead_review_text", "lead_phone_field",
  "lead_reason_found", "lead_reason_unknown", "lead_reason_short", "lead_reason_no_number", "lead_reason_bad_json"];
const REQUIRED_PROBLEM_TYPES = ["repeated_deal", "typed_name_variant", "missing_owner", "close_before_created",
  "impossible_date", "won_but_probability_not_100", "open_past_expected_close",
  "unknown_name", "unknown_owner", "unknown_status", "probability_out_of_range", "bad_value", "duplicate_deal_id",
  "addon_mismatch", "billing_mismatch"];
const ALLOWED_ACTIONS = ["remove", "fix", "flag"];
const ALLOWED_DIRECTIONS = ["asc", "desc"];

/**
 * Find one section of the Config tab and return its header row and data rows.
 * Why: every section is read the same way, so there is only one reading routine.
 */
function readSection_(values, title) {
  const marker = "[" + title + "]";
  const start = values.findIndex(row => String(row[0]).trim() === marker);
  if (start === -1) throw new Error("Config tab: the section " + marker + " is missing.");

  const header = values[start + 1].map(v => String(v).trim());
  while (header.length > 0 && header[header.length - 1] === "") header.pop();

  const rows = [];
  for (let i = start + 2; i < values.length && String(values[i][0]).trim() !== ""; i++) {
    const row = [];
    for (let c = 0; c < header.length; c++) row.push(String(values[i][c] === undefined ? "" : values[i][c]).trim());
    rows.push(row);
  }
  return { header: header, rows: rows };
}

/**
 * Turn a section into a list of objects, one per row, keyed by the header names.
 * Why: code like row.header reads better than row[1].
 */
function sectionObjects_(section) {
  return section.rows.map(row => {
    const obj = {};
    section.header.forEach((name, c) => { obj[name] = row[c]; });
    return obj;
  });
}

/**
 * Turn a two-column section (name and value) into one lookup object.
 * Why: settings are looked up by name, for example layout.header_row.
 */
function sectionMap_(section, keyName, valueName) {
  const map = {};
  sectionObjects_(section).forEach(o => { map[o[keyName]] = o[valueName]; });
  return map;
}

/**
 * Read the whole Config tab into one object.
 * Why: every other function asks this one for its settings.
 */
function readConfig_(ss) {
  const sheet = ss.getSheetByName(CONFIG_TAB_NAME);
  if (!sheet) throw new Error("The Config tab is missing. Run setupDemo first.");
  const values = sheet.getDataRange().getValues();

  return {
    layout: sectionMap_(readSection_(values, "Layout"), "setting", "value"),
    tabs: sectionMap_(readSection_(values, "Tabs"), "role", "tab_name"),
    tabMeanings: sectionMap_(readSection_(values, "Tabs"), "role", "meaning"),
    regions: sectionObjects_(readSection_(values, "Regions")),
    columns: sectionObjects_(readSection_(values, "Deal columns")),
    masterColumns: sectionObjects_(readSection_(values, "Master columns")),
    rules: sectionMap_(readSection_(values, "Rules"), "setting", "value"),
    sort: sectionObjects_(readSection_(values, "Sorting")),
    look: sectionMap_(readSection_(values, "Look"), "setting", "value"),
    problems: sectionObjects_(readSection_(values, "Problem handling"))
  };
}

/**
 * True when the text is a whole number such as 12.
 * Why: Config values are stored as plain text, so numbers must be checked.
 */
function isWholeNumber_(text) {
  return /^\d+$/.test(String(text).trim());
}

/**
 * Check the settings. Returns a list of plain-language problems (empty list = all good).
 * Why: so a mistyped setting stops the engine with a clear message, instead of
 * quietly producing wrong numbers. Pass the spreadsheet to also check that tabs exist.
 */
function validateConfig_(cfg, ss) {
  const problems = [];
  const bad = message => problems.push(message);

  // [Layout]
  REQUIRED_LAYOUT.forEach(key => {
    if (!cfg.layout[key]) bad("Layout: '" + key + "' is missing or blank.");
  });
  ["banner_row", "header_row", "first_data_row", "formula_spare_rows", "totals_column"].forEach(key => {
    if (cfg.layout[key] && !isWholeNumber_(cfg.layout[key])) bad("Layout: '" + key + "' must be a whole number.");
  });
  if (isWholeNumber_(cfg.layout.banner_row) && isWholeNumber_(cfg.layout.header_row)
      && isWholeNumber_(cfg.layout.first_data_row)) {
    const b = Number(cfg.layout.banner_row), h = Number(cfg.layout.header_row), f = Number(cfg.layout.first_data_row);
    if (!(b >= 1 && b < h && h < f)) bad("Layout: banner_row must be above header_row, and header_row above first_data_row.");
  }
  if (isWholeNumber_(cfg.layout.totals_column) && Number(cfg.layout.totals_column) < 2) {
    bad("Layout: totals_column must be 2 or more, so the totals line does not cover the banner.");
  }
  if (cfg.layout.demo_today && !/^\d{4}-\d{2}-\d{2}$/.test(cfg.layout.demo_today)) {
    bad("Layout: demo_today must look like 2026-11-24.");
  }

  // [Tabs]
  REQUIRED_TAB_ROLES.forEach(role => {
    if (!cfg.tabs[role]) bad("Tabs: the tab for '" + role + "' is missing or blank.");
  });

  // [Regions]
  if (cfg.regions.length === 0) bad("Regions: at least one region is needed.");
  const regionIds = cfg.regions.map(r => r.region_id);
  if (new Set(regionIds).size !== regionIds.length) bad("Regions: a region_id appears twice.");
  cfg.regions.forEach(r => {
    if (!r.region_id || !r.tab_name) bad("Regions: every row needs a region_id and a tab_name.");
    if (r.active !== "Yes" && r.active !== "No") bad("Regions: 'active' must be Yes or No (region " + r.region_id + ").");
  });
  if (cfg.regions.length > 0 && cfg.regions.every(r => r.active === "No")) bad("Regions: at least one region must be active.");

  // every tab name must be used once
  const allTabNames = [CONFIG_TAB_NAME]
    .concat(REQUIRED_TAB_ROLES.map(role => cfg.tabs[role]).filter(Boolean))
    .concat(cfg.regions.map(r => r.tab_name).filter(Boolean));
  if (new Set(allTabNames).size !== allTabNames.length) bad("Tabs and Regions: a tab name is used twice.");

  // [Deal columns]
  const fields = cfg.columns.map(c => c.field);
  REQUIRED_DEAL_FIELDS.forEach(field => {
    if (fields.indexOf(field) === -1) bad("Deal columns: the field '" + field + "' is missing.");
  });
  if (new Set(fields).size !== fields.length) bad("Deal columns: a field appears twice.");
  const headers = cfg.columns.map(c => c.header);
  if (headers.some(h => !h)) bad("Deal columns: every field needs header text.");
  if (new Set(headers).size !== headers.length) bad("Deal columns: two columns have the same header text.");
  cfg.columns.forEach(c => {
    if (["text", "number", "date_text", "person"].indexOf(c.type) === -1) bad("Deal columns: type of '" + c.field + "' must be text, number, date_text or person.");
  });

  // [Master columns]
  const masterHeaders = cfg.masterColumns.map(c => c.header);
  if (cfg.masterColumns.length === 0) bad("Master columns: the list is empty.");
  ["deal_id", "note"].forEach(field => {
    if (!cfg.masterColumns.some(c => c.field === field)) bad("Master columns: the field '" + field + "' is needed (notes depend on it).");
  });
  REPORT_MASTER_FIELDS.forEach(field => {
    if (!cfg.masterColumns.some(c => c.field === field)) bad("Master columns: the field '" + field + "' is needed (the report tabs read it).");
  });
  if (new Set(masterHeaders).size !== masterHeaders.length) bad("Master columns: two columns have the same header text.");

  // [Rules]
  REQUIRED_RULES.forEach(key => {
    if (cfg.rules[key] === undefined || cfg.rules[key] === "") bad("Rules: '" + key + "' is missing or blank.");
  });
  ["probability_won", "probability_lost", "open_probability_min", "open_probability_max",
    "likely_probability", "renewal_window_days", "lead_code_digits"].forEach(key => {
    if (cfg.rules[key] && !isWholeNumber_(cfg.rules[key])) bad("Rules: '" + key + "' must be a whole number.");
  });
  if (Number(cfg.rules.open_probability_min) > Number(cfg.rules.open_probability_max)) {
    bad("Rules: open_probability_min is higher than open_probability_max.");
  }
  (cfg.rules.duplicate_fields || "").split(",").map(s => s.trim()).filter(Boolean).forEach(field => {
    if (fields.indexOf(field) === -1) bad("Rules: duplicate_fields names '" + field + "', which is not a deal column.");
  });

  // the amount and add-on rules must name real deal columns
  (cfg.rules.amount_fields || "").split(",").concat((cfg.rules.addon_pairs || "").split(/[,:]/))
    .map(s => s.trim()).filter(Boolean).forEach(field => {
      if (fields.indexOf(field) === -1) bad("Rules: amount_fields or addon_pairs names '" + field + "', which is not a deal column.");
    });

  // [Sorting]
  if (cfg.sort.length === 0) bad("Sorting: at least one sort field is needed.");
  cfg.sort.forEach(s => {
    if (fields.indexOf(s.field) === -1) bad("Sorting: '" + s.field + "' is not a deal column.");
    if (ALLOWED_DIRECTIONS.indexOf(s.direction) === -1) bad("Sorting: direction for '" + s.field + "' must be asc or desc.");
  });

  // [Problem handling]
  const types = cfg.problems.map(p => p.problem_type);
  REQUIRED_PROBLEM_TYPES.forEach(type => {
    if (types.indexOf(type) === -1) bad("Problem handling: the problem type '" + type + "' is missing.");
  });
  cfg.problems.forEach(p => {
    if (ALLOWED_ACTIONS.indexOf(p.action) === -1) bad("Problem handling: action for '" + p.problem_type + "' must be remove, fix or flag.");
  });

  // [Look]
  const look = cfg.look || {};
  TAB_GROUPS.map(g => "colour_" + g).concat(REQUIRED_LOOK_COLOURS).forEach(key => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(look[key] || "")) bad("Look: '" + key + "' must be a colour written like #1A4E8A.");
  });
  TAB_GROUPS.forEach(group => {
    String(look["tabs_" + group] || "").split(",").map(s => s.trim()).filter(Boolean).forEach(role => {
      if (role !== "regions" && role !== "config" && !cfg.tabs[role]) bad("Look: tabs_" + group + " names '" + role + "', which is not a tab role.");
    });
  });
  if (!isWholeNumber_(look.probability_high || "") || !isWholeNumber_(look.probability_medium || "")
      || Number(look.probability_medium) > Number(look.probability_high)) {
    bad("Look: probability_medium and probability_high must be whole numbers, medium not above high.");
  }

  // tabs that must exist in the Sheet
  if (ss) {
    const existing = ss.getSheets().map(s => s.getName());
    cfg.regions.filter(r => r.active === "Yes").forEach(r => {
      if (existing.indexOf(r.tab_name) === -1) bad("Regions: the tab '" + r.tab_name + "' does not exist in this Sheet.");
    });
    REQUIRED_TAB_ROLES.forEach(role => {
      if (cfg.tabs[role] && existing.indexOf(cfg.tabs[role]) === -1) bad("Tabs: the tab '" + cfg.tabs[role] + "' does not exist in this Sheet.");
    });
  }
  return problems;
}

/**
 * Stop with one clear message if the Config tab has any problem.
 * Why: the engine calls this first, so nothing runs on bad settings.
 */
function assertConfigOk_(ss) {
  return checkedConfig_(readConfig_(ss), ss);
}

/**
 * The same check for settings that were read a moment ago.
 * Why: an edit reads the settings to decide what to do, so the update need not read them again.
 */
function checkedConfig_(cfg, ss) {
  const problems = validateConfig_(cfg, ss);
  if (problems.length > 0) throw new Error("Config tab problems:\n- " + problems.join("\n- "));
  return cfg;
}
