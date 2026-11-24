/**
 * STARTER VALUES FOR THE CONFIG TAB
 *
 * What this file is: the first values that setupDemo() writes into the Config tab.
 * Why it is a separate file: the code must not hold settings. After the one-time
 * setup, the Config TAB is the only place the engine reads settings from, and
 * you change settings there. This file is only the starting text for that tab.
 *
 * The list of regions is not here. It comes from the made-up data (regions.csv),
 * so there is only one copy of it.
 */

const STARTER = {
  // [Layout]: where the banner, headers and data sit on every tab
  layout: [
    ["banner_row", "1", "Row that holds the Illustrative data banner on every tab"],
    ["header_row", "2", "Row that holds the column headers on every data tab"],
    ["first_data_row", "3", "First row of data on every data tab"],
    ["banner_text", "Illustrative data - every name and number in this Sheet is made up", "Text of the banner"],
    ["demo_today", "2026-11-24", "The fixed 'today' of the demo, so results do not change from day to day"]
  ],

  // [Tabs]: the name of each non-region tab
  tabs: [
    ["master", "All Deals", "The combined list of every deal, built by the script"],
    ["accounts", "Accounts", "Firms with parent firm and New or Existing tag"],
    ["name_map", "Name Map", "Every typed company name and the firm it really is"],
    ["salespeople", "Salespeople", "The salespeople and their regions"],
    ["notes", "Notes", "Deal notes, saved by deal ID"],
    ["issues", "Issues", "Every problem the script finds in the region tabs"],
    ["answer_key", "Answer Key", "The planted problems, used only to check the script"],
    ["checks", "Checks", "Pass or fail results"]
  ],

  // [Deal columns]: the columns of every region tab, in order. The script finds columns by header text.
  // field = the fixed internal name, header = the text shown on the tab, type = how values are stored
  columns: [
    ["deal_id", "Deal ID", "text"],
    ["region_id", "Region ID", "text"],
    ["salesperson_id", "Owner ID", "text"],
    ["account_name_typed", "Account (as typed)", "text"],
    ["product", "Product", "text"],
    ["deal_value", "Deal value", "number"],
    ["close_probability", "Close probability (%)", "number"],
    ["status", "Status", "text"],
    ["created_date", "Created date", "date_text"],
    ["expected_close_date", "Expected close date", "date_text"]
  ],

  // [Master columns]: the columns of the All Deals tab, in order
  masterColumns: [
    ["deal_id", "Deal ID"],
    ["region_name", "Region"],
    ["owner_name", "Owner"],
    ["account_name", "Account"],
    ["account_id", "Account ID"],
    ["product", "Product"],
    ["deal_value", "Deal value"],
    ["close_probability", "Close probability (%)"],
    ["status", "Status"],
    ["created_date", "Created date"],
    ["expected_close_date", "Expected close date"],
    ["account_type", "Account type (New or Existing)"],
    ["check_result", "Check result"],
    ["note", "Note"],
    ["source_link", "Source"]
  ],

  // [Rules]: the words and numbers the engine uses to judge a deal
  rules: [
    ["status_won", "Won", "Status word for a won deal"],
    ["status_lost", "Lost", "Status word for a lost deal"],
    ["status_open", "Open", "Status word for a deal still open"],
    ["probability_won", "100", "A won deal must be this close probability"],
    ["probability_lost", "0", "A lost deal must be this close probability"],
    ["open_probability_min", "10", "Lowest probability allowed for an open deal"],
    ["open_probability_max", "90", "Highest probability allowed for an open deal"],
    ["tag_new", "New", "Tag for a firm we have not sold to before"],
    ["tag_existing", "Existing", "Tag for a firm we have sold to before"],
    ["unassigned_label", "UNASSIGNED", "Owner shown when a deal has no owner"],
    ["duplicate_fields", "region_id,salesperson_id,account_name_typed,product,deal_value,created_date,expected_close_date",
      "Two deals that match on all of these fields are the same deal entered twice"]
  ],

  // [Sorting]: how All Deals is ordered (1 = first)
  sort: [
    ["1", "close_probability", "desc"],
    ["2", "deal_value", "desc"],
    ["3", "deal_id", "asc"]
  ],

  // [Problem handling]: what the engine does with each kind of problem
  // action: remove = leave the deal out of All Deals; fix = correct it and log it; flag = keep it and mark it
  problems: [
    ["repeated_deal", "remove", "Repeat of an earlier deal; left out of All Deals"],
    ["typed_name_variant", "fix", "Company name typed in another style; mapped to the standard firm"],
    ["missing_owner", "flag", "No owner; shown as the unassigned label"],
    ["close_before_created", "flag", "Expected close date is before the created date"],
    ["impossible_date", "flag", "A date that does not exist on a calendar"],
    ["won_but_probability_not_100", "flag", "Won deal whose probability is not the won probability"]
  ],

  // Headers for tabs the script fills later (they only get headers at setup)
  placeholderHeaders: {
    notes: ["Deal ID", "Note", "Last updated"],
    issues: ["Deal ID", "Region", "Problem type", "What was found", "Action", "Message"],
    checks: ["Check", "Expected", "Actual", "Result"]
  }
};
