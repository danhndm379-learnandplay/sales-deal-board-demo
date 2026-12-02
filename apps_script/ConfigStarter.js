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
    ["demo_today", "2026-11-24", "The fixed 'today' of the demo, so results do not change from day to day"],
    ["time_zone", "Australia/Melbourne", "Time zone used for the 'Last updated' time"],
    ["formula_spare_rows", "25", "Empty rows below the deals on each region tab that already hold the value formula"],
    ["totals_column", "6", "Column number where the totals line starts, on the banner row of each region tab"]
  ],

  // [Tabs]: the name of each non-region tab
  tabs: [
    ["master", "All Deals", "One combined list of every deal, built from the region tabs and sorted by close probability"],
    ["accounts", "Accounts", "The firms, with parent firm and New or Existing tag"],
    ["name_map", "Name Map", "Every way a firm's name was typed, and the firm it really is"],
    ["salespeople", "Salespeople", "The salespeople and their regions"],
    ["notes", "Notes", "Deal notes, saved by deal ID so they stay with the deal"],
    ["issues", "Issues", "Every data problem the script finds in the region tabs"],
    ["answer_key", "Answer Key", "The planted mistakes, used only to test the script"],
    ["checks", "Checks", "Pass or fail: every report is compared with the master list"],
    ["start_here", "Start Here", "This page: key figures and a guide to every tab"],
    ["admin_lists", "Admin Lists", "The choices behind the drop-down lists. Add a choice here and it appears in the drop-down"],
    ["products", "Products", "The product list, with category, list price and active flag"],
    ["targets", "Targets", "The monthly target for each salesperson"],
    ["delivery_tracker", "Delivery Tracker", "Admin follow-up on won deals, with overdue jobs and won deals that have no row yet"],
    ["pipeline_summary", "Pipeline Summary", "Open deals by region: how many, their value, and value times close probability"],
    ["closed_won", "Closed Won", "Every won deal, newest close date first"],
    ["renewals", "Renewals", "Won contracts that end soon"],
    ["monthly_results", "Monthly Results", "Each salesperson by month: wins, won value and share of target"],
    ["monthly_leaderboard", "Monthly Leaderboard", "The ranking of salespeople for a chosen month"],
    ["new_client_ranking", "New Client Ranking", "The same ranking, counting only new accounts"],
    ["sales_by_product", "Sales by Product", "Won value by salesperson and product"],
    ["contacts", "Contacts", "Made-up customer contacts"],
    ["spend_history", "Spend History", "Made-up yearly spend before the board started"],
    ["account_summary", "Account Summary", "Every firm on one tab: won, open, spend by year, and white space"],
    ["account_view", "Account View", "One chosen firm: totals, spend, deals and contacts"],
    ["hierarchy", "Hierarchy", "Parent firms with their subsidiaries, and what each group is worth"],
    ["last_week", "Last Week", "A saved copy of last week's deals"],
    ["weekly_comparison", "Weekly Comparison", "What changed since last week: added, removed, closed, value or probability changed"],
    ["calling_codes", "Calling Codes", "Made-up calling codes, with the market and owner for each"],
    ["lead_routing", "Lead Routing", "Test leads, and where each one goes"]
  ],

  // The order of the tabs at the bottom of the Sheet, by role. "regions" = all region tabs.
  tabOrder: [
    "start_here", "config", "admin_lists", "products", "sales_by_product", "weekly_comparison", "monthly_results",
    "regions",
    "master", "closed_won", "pipeline_summary", "renewals",
    "monthly_leaderboard", "new_client_ranking", "targets", "delivery_tracker",
    "accounts", "contacts", "spend_history", "account_summary", "account_view", "hierarchy",
    "last_week", "calling_codes", "lead_routing",
    "salespeople", "name_map", "notes", "issues", "checks", "answer_key"
  ],

  // Tabs filled straight from a data file:
  // [role, data table, columns kept as plain text, columns shown with thousands separators]
  dataTabs: [
    ["accounts", "companies", [], []],
    ["name_map", "name_map", [], []],
    ["salespeople", "salespeople", [], []],
    ["answer_key", "planted_problems", [], []],
    ["products", "products", [], ["list_price"]],
    ["targets", "targets", ["month"], ["target_value"]],
    ["contacts", "contacts", [], []],
    ["spend_history", "spend_history", [], ["spend"]],
    ["delivery_tracker", "won_deal_details",
      ["contract_start_date", "contract_end_date", "delivery_due_date"], []],
    ["calling_codes", "calling_codes", ["calling_code"], []]
  ],

  // Report tabs. Setup writes only the banner here; Reports.js then adds the headings and formulas.
  reportTabs: ["pipeline_summary", "closed_won", "renewals", "monthly_results", "monthly_leaderboard",
    "new_client_ranking", "sales_by_product", "account_summary", "account_view", "hierarchy", "weekly_comparison",
    "start_here"],

  // Tabs that a later step builds. For now they hold only the banner and one line.
  laterTabs: [],
  laterTabText: "Built in a later step",

  // [Deal columns]: the columns of every region tab, in order. The script finds columns by header text.
  // field = the fixed internal name, header = the text shown on the tab, type = how values are stored
  columns: [
    ["deal_id", "Deal ID", "text"],
    ["region_id", "Region ID", "text"],
    ["salesperson_id", "Owner", "person"],
    ["account_name_typed", "Account (as typed)", "text"],
    ["product", "Product", "text"],
    ["package_tier", "Package tier", "text"],
    ["delivery_site", "Delivery site", "text"],
    ["status", "Status", "text"],
    ["close_probability", "Close probability (%)", "number"],
    ["created_date", "Created date", "date_text"],
    ["expected_close_date", "Expected close date", "date_text"],
    ["setup_choice", "Setup", "text"],
    ["setup_amount", "Setup amount", "number"],
    ["training_choice", "Training", "text"],
    ["training_amount", "Training amount", "number"],
    ["support_choice", "Support", "text"],
    ["support_amount", "Support amount", "number"],
    ["other_amount", "Other amount", "number"],
    ["deal_value", "Deal value (calculated)", "number"],
    ["billing_status", "Billing status", "text"],
    ["invoice_number", "Invoice number", "text"]
  ],

  // [Master columns]: the columns of the All Deals tab, in order. The ones read most come first.
  masterColumns: [
    ["deal_id", "Deal ID"],
    ["region_name", "Region"],
    ["owner_name", "Owner"],
    ["account_name", "Account"],
    ["account_type", "Account type (New or Existing)"],
    ["product", "Product"],
    ["package_tier", "Package tier"],
    ["deal_value", "Deal value"],
    ["close_probability", "Close probability (%)"],
    ["status", "Status"],
    ["expected_close_date", "Expected close date"],
    ["billing_status", "Billing status"],
    ["check_result", "Check result"],
    ["note", "Note"],
    ["source_link", "Source"],
    ["delivery_site", "Delivery site"],
    ["created_date", "Created date"],
    ["setup_choice", "Setup"],
    ["setup_amount", "Setup amount"],
    ["training_choice", "Training"],
    ["training_amount", "Training amount"],
    ["support_choice", "Support"],
    ["support_amount", "Support amount"],
    ["other_amount", "Other amount"],
    ["invoice_number", "Invoice number"],
    ["account_id", "Account ID"]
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
    ["duplicate_fields", "region_id,salesperson_id,account_name_typed,product,package_tier,deal_value,created_date,expected_close_date",
      "Two deals that match on all of these fields are the same deal entered twice"],
    ["name_ending_to_ignore", "Pty Ltd", "Company ending that is ignored when matching typed names"],
    ["amount_fields", "setup_amount,training_amount,support_amount,other_amount", "Deal value is these columns added up"],
    ["addon_pairs", "setup_choice:setup_amount,training_choice:training_amount,support_choice:support_amount",
      "Each add-on: its choice column and its amount column"],
    ["addon_none", "None", "The add-on choice that means nothing was bought"],
    ["billing_none", "Not invoiced", "Billing status of a deal with no invoice"],
    ["billing_invoiced", "Invoiced", "Billing status: invoice sent"],
    ["billing_paid", "Paid", "Billing status: paid"],
    ["billing_overdue", "Overdue", "Billing status: payment is late"],
    ["likely_probability", "50", "The totals line on a region tab splits open deals at this close probability"],
    ["amount_error_text", "Check amounts", "Shown instead of a deal value when an amount is not a number of zero or more"],
    ["renewal_window_days", "90", "A contract that ends within this many days of the demo's today is a renewal"],
    ["delivery_done", "Done", "Delivery status word for a finished job"],
    ["delivery_overdue_text", "Overdue", "Shown when a job is past its due date and not finished"],
    ["lead_code_digits", "5", "Lead routing: how many digits at the start of a phone number make the calling code"],
    ["lead_routed_text", "Routed", "Lead routing: the result when the calling code is found"],
    ["lead_review_text", "Needs review", "Lead routing: the result when a person must check the lead"],
    ["lead_phone_field", "phone", "Lead routing: the field of the lead (JSON) that holds the phone number"],
    ["lead_reason_found", "Calling code {code} is on the calling codes tab", "Lead routing: the reason when a lead is routed ({code} is filled in)"],
    ["lead_reason_unknown", "Calling code {code} is not on the calling codes tab", "Lead routing: the reason when the code is not on the list"],
    ["lead_reason_short", "The phone number has fewer than {digits} digits", "Lead routing: the reason when the number is too short"],
    ["lead_reason_no_number", "The lead has no phone number", "Lead routing: the reason when the lead has no number"],
    ["lead_reason_bad_json", "The lead is not valid JSON", "Lead routing: the reason when the lead cannot be read"]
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
    ["won_but_probability_not_100", "flag", "Won deal whose probability is not the won probability"],
    ["open_past_expected_close", "flag", "Open deal whose expected close date is before the demo's today"],
    // the next ones are not planted in the demo data; they catch mistakes made while editing
    ["unknown_name", "flag", "Company name that matches no firm"],
    ["unknown_owner", "flag", "Owner ID that matches no salesperson"],
    ["unknown_status", "flag", "Status that is not one of the status words"],
    ["probability_out_of_range", "flag", "Probability that does not fit the status"],
    ["bad_value", "flag", "An amount that is not a number of zero or more"],
    ["addon_mismatch", "flag", "An add-on choice and its amount do not agree"],
    ["billing_mismatch", "flag", "Billing status does not fit the deal"],
    ["duplicate_deal_id", "flag", "Two different deals use the same deal ID"]
  ],

  // [Look]: colours (written as #RRGGBB), limits for the highlights, and which tabs share a colour
  look: [
    ["colour_front", "#263238", "Tab and heading colour: front tabs"],
    ["tabs_front", "start_here,config", "The front tabs"],
    ["colour_regions", "#00695C", "Tab and heading colour: region tabs"],
    ["tabs_regions", "regions", "The region tabs"],
    ["colour_deals", "#1A4E8A", "Tab and heading colour: deal lists"],
    ["tabs_deals", "master,closed_won,pipeline_summary,renewals", "The deal lists"],
    ["colour_performance", "#5E3A87", "Tab and heading colour: performance"],
    ["tabs_performance", "sales_by_product,weekly_comparison,monthly_results,monthly_leaderboard,new_client_ranking,targets", "The performance tabs"],
    ["colour_admin", "#8A5A2B", "Tab and heading colour: admin"],
    ["tabs_admin", "admin_lists,products,salespeople,delivery_tracker", "The admin tabs"],
    ["colour_customers", "#3B6E22", "Tab and heading colour: customers"],
    ["tabs_customers", "accounts,contacts,spend_history,account_summary,account_view,hierarchy", "The customer tabs"],
    ["colour_history", "#455A64", "Tab and heading colour: history"],
    ["tabs_history", "last_week", "The history tabs"],
    ["colour_routing", "#8E2457", "Tab and heading colour: lead routing"],
    ["tabs_routing", "calling_codes,lead_routing", "The lead routing tabs"],
    ["colour_support", "#757575", "Tab and heading colour: support"],
    ["tabs_support", "name_map,notes,issues,checks,answer_key", "The support tabs"],
    ["heading_text_colour", "#FFFFFF", "Text on the coloured heading rows"],
    ["banner_colour", "#6B6B6B", "Text of the Illustrative data banner"],
    ["stripe_one", "#FFFFFF", "First row stripe"],
    ["stripe_two", "#F4F6F8", "Second row stripe"],
    ["good_fill", "#D5EDDA", "Background: good (won, high probability, pass)"],
    ["good_text", "#155724", "Text: good"],
    ["warn_fill", "#FFE8B3", "Background: needs a look"],
    ["warn_text", "#6B4A00", "Text: needs a look"],
    ["bad_fill", "#F8D0D0", "Background: problem"],
    ["bad_text", "#8A1C1C", "Text: problem"],
    ["info_fill", "#D6E8FA", "Background: open, or fixed by the engine"],
    ["info_text", "#0D3C6E", "Text: open or fixed"],
    ["new_fill", "#EADCF8", "Background: New account"],
    ["new_text", "#4B1E78", "Text: New account"],
    ["muted_fill", "#ECECEC", "Background: finished or low"],
    ["muted_text", "#5F5F5F", "Text: finished or low"],
    ["input_fill", "#FFF8DC", "Background: a column you type in"],
    ["probability_high", "70", "A close probability of this or more is shown as good"],
    ["probability_medium", "40", "From this up to the high limit is shown as needs a look"]
  ],

  // The admin lists tab: one column per drop-down list. [list name, column heading]
  adminListHeadings: [
    ["package_tier", "Package tier"],
    ["delivery_site", "Delivery site"],
    ["setup_choice", "Setup"],
    ["training_choice", "Training"],
    ["support_choice", "Support"],
    ["status", "Status"],
    ["close_probability", "Close probability (%)"],
    ["billing_status", "Billing status"],
    ["delivery_owner", "Delivery owner"],
    ["delivery_status", "Delivery status"],
    ["account_type", "Account type"]
  ],
  // the starting choices of the probability list
  probabilityChoices: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100],

  // Headers of the test leads tab (one lead per row, kept as JSON text)
  leadHeaders: ["Lead ID", "Lead (JSON)", "Market", "Owner", "Result", "Reason"],

  // Headers for tabs the script fills later (they only get headers at setup)
  placeholderHeaders: {
    notes: ["Deal ID", "Note", "Last updated"],
    issues: ["Deal ID", "Region", "Problem type", "What was found", "Action", "Message"],
    checks: ["Check", "Expected", "Actual", "Result"]
  }
};
