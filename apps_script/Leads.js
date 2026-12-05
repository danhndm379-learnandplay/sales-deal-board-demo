/**
 * LEAD ROUTING
 *
 * What this file does: for each lead typed on the lead routing tab as JSON (a structured
 * text format), finds the market and the owner from the calling code, and says whether
 * the lead is routed or needs a person to look at it.
 * Why: a new lead should reach the right salesperson at once, and a lead the table cannot
 * place must be seen by a person, not lost.
 *
 * How it works:
 *   1. The lead's phone number is cut down to its digits, so spaces, dashes and a plus sign
 *      do not matter.
 *   2. The first digits of the number (how many comes from Config) are the calling code.
 *   3. The calling codes tab gives the market and the owner for that code.
 * A lead that cannot be read, carries no phone number, carries a number that is too short, or
 * carries a code that is missing from the list gets the review word and the reason.
 * The words, the number of digits and the name of the phone field all come from Config.
 * This runs after an edit on the lead routing or calling codes tab, and at Refresh now.
 */

const LEAD_RESULT_HEADINGS = ["Market", "Owner", "Result", "Reason"];
const LEAD_RESULT_WIDTHS = [150, 150, 110, 400];   // wide enough to read: setup sized these columns while they were empty

/** Read the leads, the calling codes and the salespeople, all before anything is written. */
function readLeadInput_(ss, cfg) {
  const leads = readList_(ss, cfg, "lead_routing", ["lead_id", "Lead (JSON)"].concat(LEAD_RESULT_HEADINGS), "lead_id");
  const codes = readList_(ss, cfg, "calling_codes", ["calling_code", "market", "owner_salesperson_id"], "calling_code");
  const people = readList_(ss, cfg, "salespeople", ["salesperson_id", "salesperson_name"], "salesperson_id");
  const table = {};
  codes.rows.forEach(row => {
    const code = codes.text("calling_code", row);
    if (!(code in table)) table[code] = { market: codes.text("market", row), owner: codes.text("owner_salesperson_id", row) };
  });
  const nameOf = {};
  people.rows.forEach(row => { nameOf[people.text("salesperson_id", row)] = people.text("salesperson_name", row); });
  return { leads: leads, table: table, nameOf: nameOf };
}

/** A reason from Config, with {code} and {digits} filled in. */
function leadReason_(text, code, digits) {
  return String(text).replace(/\{code\}/g, code).replace(/\{digits\}/g, digits);
}

/** The result for one lead: { market, owner, result, reason }. */
function routeLead_(cfg, json, input) {
  const rules = cfg.rules, digitsNeeded = Number(rules.lead_code_digits);
  const review = reason => ({ market: "", owner: "", result: rules.lead_review_text, reason: reason });
  let lead;
  try {
    lead = JSON.parse(json);
  } catch (error) {
    return review(rules.lead_reason_bad_json);
  }
  if (lead === null || typeof lead !== "object" || Array.isArray(lead)) return review(rules.lead_reason_bad_json);
  const raw = lead[rules.lead_phone_field];
  const digits = String(raw === undefined || raw === null ? "" : raw).replace(/\D/g, "");
  if (digits === "") return review(rules.lead_reason_no_number);
  if (digits.length < digitsNeeded) return review(leadReason_(rules.lead_reason_short, "", digitsNeeded));
  const code = digits.slice(0, digitsNeeded);
  const hit = input.table[code];
  if (!hit) return review(leadReason_(rules.lead_reason_unknown, code, digitsNeeded));
  return { market: hit.market, owner: input.nameOf[hit.owner] || hit.owner, result: rules.lead_routed_text,
    reason: leadReason_(rules.lead_reason_found, code, digitsNeeded) };
}

/** Work out and write the result columns for every lead. Returns how many leads were routed. */
function writeLeadResults_(cfg, input) {
  const leads = input.leads;
  if (leads.rows.length === 0) return 0;
  const first = leads.rows[0].row, last = leads.rows[leads.rows.length - 1].row;
  const byRow = {};
  leads.rows.forEach(row => {
    byRow[row.row] = routeLead_(cfg, leads.text("Lead (JSON)", row), input);
  });
  const lines = [];
  for (let r = first; r <= last; r++) {
    const result = byRow[r];
    lines.push(result ? [safeText_(result.market), safeText_(result.owner), result.result, safeText_(result.reason)]
      : ["", "", "", ""]);
  }
  const start = leads.col[LEAD_RESULT_HEADINGS[0]];
  LEAD_RESULT_HEADINGS.forEach((name, i) => {
    if (leads.col[name] !== start + i) throw new Error("The result columns of the lead routing tab must be side by side.");
  });
  leads.sheet.getRange(first, start, lines.length, LEAD_RESULT_HEADINGS.length).setValues(lines);
  LEAD_RESULT_WIDTHS.forEach((width, i) => leads.sheet.setColumnWidth(start + i, width));
  return Object.keys(byRow).filter(r => byRow[r].result === cfg.rules.lead_routed_text).length;
}

/** [check, expected, actual] for lead routing. reportChecks_ adds the PASS or FAIL. */
function leadChecks_(cfg, lists) {
  const leads = lists.leads.leads;
  return [["Lead routing: every lead has a result",
    "=COUNTIF(" + leads.range("lead_id") + ",\"?*\")", "=COUNTIF(" + leads.range("Result") + ",\"?*\")"]];
}

/** After an edit on the lead routing or calling codes tab: route every lead again. */
function routeLeads_(ss, cfg) {
  const routed = writeLeadResults_(cfg, readLeadInput_(ss, cfg));
  ss.toast(routed + " leads routed. Check the ones marked \"" + cfg.rules.lead_review_text + "\".", "Deal Board", 5);
}
