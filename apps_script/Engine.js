/**
 * THE ENGINE: the calculation only
 *
 * What this file does: takes the deals from every region tab and works out the combined
 * master list, the list of problems, and the pass or fail checks. It never reads or
 * writes the Sheet itself (Refresh.js does that).
 * Why: calculation kept apart from the Sheet is easy to test and easy to explain.
 * Every word and number it judges by comes from the Config tab.
 */

/**
 * A company name in a plain form: lower case, single spaces, no dots, and without the
 * legal ending (for example "Pty Ltd").
 * Why: names typed in different styles then look the same.
 */
function normaliseName_(name, ending) {
  const tidy = text => String(text).toLowerCase().replace(/\./g, " ").split(/\s+/).filter(Boolean).join(" ");
  let text = tidy(name);
  const tail = " " + tidy(ending);
  if (tail.length > 1 && text.slice(-tail.length) === tail) text = text.slice(0, -tail.length);
  return text;
}

/**
 * The date as "2026-03-09" if it is a real calendar day, otherwise null.
 * Why: a day such as 31 June must be caught, not silently moved to 1 July.
 */
function realDay_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    if (isNaN(value.getTime())) return null;
    const two = n => (n < 10 ? "0" : "") + n;
    return value.getFullYear() + "-" + two(value.getMonth() + 1) + "-" + two(value.getDate());
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const same = d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1
    && d.getUTCDate() === Number(m[3]);
  return same ? m[0] : null;
}

/**
 * Make a function that finds the firm behind a typed company name.
 * It tries, in order: the official name, the list of typed names, then the plain form of
 * the name (only when exactly one firm has that plain form).
 * Why: one firm's deals must add up under one name.
 */
function makeNameFinder_(accounts, nameMap, ending) {
  const byName = {}, byId = {}, byTyped = {}, byPlain = {};
  accounts.forEach(a => {
    byName["#" + a.company_name] = a;
    byId["#" + a.company_id] = a;
    const plain = "#" + normaliseName_(a.company_name, ending);
    byPlain[plain] = plain in byPlain ? null : a;     // two firms alike: do not guess
  });
  nameMap.forEach(r => { byTyped["#" + r.typed_name] = r.company_id; });
  return typed => byName["#" + typed] || byId["#" + byTyped["#" + typed]]
    || byPlain["#" + normaliseName_(typed, ending)] || null;
}

/**
 * The text that two copies of the same deal share (the fields listed in the Rules).
 * Why: a deal typed twice gets a new ID, so the ID cannot be used to spot it.
 */
function dealFingerprint_(deal, account, rules) {
  return rules.duplicate_fields.split(",").map(s => s.trim()).filter(Boolean).map(field => {
    if (field !== "account_name_typed") return String(deal[field]);
    return account ? account.company_id : normaliseName_(deal.account_name_typed, rules.name_ending_to_ignore);
  }).join("|");
}

/** The names listed in a rule, such as "a,b,c". */
function ruleList_(text) {
  return String(text).split(",").map(s => s.trim()).filter(Boolean);
}

/**
 * The deal value: the amount columns named in the Rules, added up.
 * Returns NaN when an amount is not a number of zero or more.
 * Why: nobody types a total, so it can never disagree with its parts.
 */
function dealTotal_(deal, rules) {
  let total = 0;
  const amounts = ruleList_(rules.amount_fields).map(field => deal[field]);
  if (amounts.some(a => !isFinite(a) || a < 0)) return NaN;
  amounts.forEach(a => { total += a; });
  return total;
}

/**
 * True when the value a region tab shows agrees with the script's own sum.
 * A blank cell means no amounts, and a bad amount must show the warning text.
 */
function sameValue_(shown, total, errorText) {
  if (!isFinite(total)) return shown === errorText;
  return shown === "" ? total === 0 : Number(shown) === total;
}

/** What is wrong between each add-on's choice and its amount, if anything. */
function addonMismatches_(deal, rules) {
  return ruleList_(rules.addon_pairs).map(pair => {
    const fields = pair.split(":");
    const choice = deal[fields[0]], amount = deal[fields[1]];
    if (!isFinite(amount)) return "";          // already reported as a bad value
    const nothing = !choice || choice === rules.addon_none;
    if (nothing && amount > 0) return "an amount of " + amount + " with no choice";
    if (!nothing && !(amount > 0)) return "'" + choice + "' with no amount";
    return "";
  }).filter(Boolean);
}

/** What is wrong with the billing of a deal, or "" when it is fine. */
function billingMismatch_(deal, rules) {
  if (!deal.billing_status || deal.billing_status === rules.billing_none) return "";
  if (deal.status !== rules.status_won) return "'" + deal.billing_status + "' on a deal that is not won";
  return deal.invoice_number ? "" : "'" + deal.billing_status + "' with no invoice number";
}

/**
 * Every problem one deal has (apart from being a repeat). Returns [{type, found}].
 * Why: each rule is a short, separate test that can be explained on its own.
 */
function dealProblems_(deal, account, ownerName, rules, today) {
  const problems = [];
  const add = (type, found) => problems.push({ type: type, found: found });

  if (!account) add("unknown_name", "No firm matches the name '" + deal.account_name_typed + "'");
  else if (deal.account_name_typed !== account.company_name) add("typed_name_variant", "Typed as '" + deal.account_name_typed + "'");

  if (!deal.salesperson_id) add("missing_owner", "The owner is blank");
  else if (!ownerName) add("unknown_owner", "No salesperson is called '" + deal.salesperson_id + "'");

  if (!isFinite(deal.deal_value)) add("bad_value", "An amount is not a number of zero or more");
  const mismatches = addonMismatches_(deal, rules);
  if (mismatches.length > 0) add("addon_mismatch", "Add-ons: " + mismatches.join(", "));
  const billing = billingMismatch_(deal, rules);
  if (billing) add("billing_mismatch", billing);

  const created = realDay_(deal.created_date), close = realDay_(deal.expected_close_date);
  if (!created || !close) add("impossible_date", "Dates: " + deal.created_date + " and " + deal.expected_close_date);
  else if (close < created) add("close_before_created", "Close " + close + " is before created " + created);
  else if (deal.status === rules.status_open && close < today) add("open_past_expected_close", "Still open, expected to close " + close);

  const p = deal.close_probability;
  if (deal.status === rules.status_won) {
    if (p !== Number(rules.probability_won)) add("won_but_probability_not_100", "Won, with probability " + p);
  } else if (deal.status === rules.status_lost) {
    if (p !== Number(rules.probability_lost)) add("probability_out_of_range", "Lost, with probability " + p);
  } else if (deal.status === rules.status_open) {
    if (!(p >= Number(rules.open_probability_min) && p <= Number(rules.open_probability_max))) {
      add("probability_out_of_range", "Open, with probability " + p);
    }
  } else {
    add("unknown_status", "The status '" + deal.status + "' is not one of the three status words");
  }
  return problems;
}

/** Compare two values: numbers by size, everything else as text. */
function compareValues_(a, b) {
  if (typeof a === "number" && typeof b === "number") {
    return (isFinite(a) ? a : -Infinity) === (isFinite(b) ? b : -Infinity) ? 0
      : ((isFinite(a) ? a : -Infinity) < (isFinite(b) ? b : -Infinity) ? -1 : 1);
  }
  const x = String(a), y = String(b);
  return x === y ? 0 : (x < y ? -1 : 1);
}

/**
 * Compare two deals using the Sorting section of Config (first rule first).
 * Why: the master list order is a setting, not code.
 */
function compareBySortRules_(a, b, sortRules) {
  const ordered = sortRules.slice().sort((x, y) => Number(x.order) - Number(y.order));
  for (let i = 0; i < ordered.length; i++) {
    const result = compareValues_(a[ordered[i].field], b[ordered[i].field]);
    if (result !== 0) return ordered[i].direction === "desc" ? -result : result;
  }
  return 0;
}

/**
 * Build the whole board from the inputs.
 * input = { rules, sort, problems, today, deals, accounts, nameMap, salespeople, notes }
 * Returns { rows, issues, readCount, readValue, removedCount, removedValue }.
 * Why: one function turns raw region deals into the combined, checked list.
 */
function buildBoard_(input) {
  const rules = input.rules;
  const findFirm = makeNameFinder_(input.accounts, input.nameMap, rules.name_ending_to_ignore);
  const ownerNames = {};
  input.salespeople.forEach(s => { ownerNames["#" + s.salesperson_id] = s.salesperson_name; });
  const handling = {};
  input.problems.forEach(p => { handling[p.problem_type] = p; });
  const value = deal => (isFinite(deal.deal_value) ? deal.deal_value : 0);

  // oldest ID first, so that the first copy of a repeated deal is the one kept
  const deals = input.deals.map(d => Object.assign({}, d, { deal_value: dealTotal_(d, rules) }))
    .sort((a, b) => compareValues_(a.deal_id, b.deal_id)
    || compareValues_(a.region_id, b.region_id) || a.row - b.row);

  const board = { rows: [], issues: [], readCount: deals.length, readValue: 0, removedCount: 0, removedValue: 0,
    wrongValues: input.deals.filter(d => d.shown_value !== undefined
      && !sameValue_(d.shown_value, dealTotal_(d, rules), rules.amount_error_text)).length };
  const seenContent = {}, seenIds = {};

  deals.forEach(deal => {
    board.readValue += value(deal);
    const firm = findFirm(deal.account_name_typed);
    const owner = ownerNames["#" + deal.salesperson_id] || "";
    const fingerprint = "#" + dealFingerprint_(deal, firm, rules);

    let found;
    if (fingerprint in seenContent) {
      found = [{ type: "repeated_deal", found: "Same details as deal " + seenContent[fingerprint] }];
    } else {
      seenContent[fingerprint] = deal.deal_id;
      found = dealProblems_(deal, firm, owner, rules, input.today);
      if (("#" + deal.deal_id) in seenIds) {
        found.push({ type: "duplicate_deal_id", found: "Another deal already uses this ID" });
      }
    }
    seenIds["#" + deal.deal_id] = true;

    found.forEach(problem => {
      board.issues.push({ deal_id: deal.deal_id, region_name: deal.region_name, type: problem.type,
        found: problem.found, action: handling[problem.type].action, message: handling[problem.type].message });
    });

    if (found.some(problem => handling[problem.type].action === "remove")) {
      board.removedCount += 1;
      board.removedValue += value(deal);
      return;
    }

    // every deal column goes to the master list; the ones below are worked out here
    board.rows.push(Object.assign({}, deal, {
      owner_name: deal.salesperson_id ? (owner || deal.salesperson_id) : rules.unassigned_label,
      account_name: firm ? firm.company_name : deal.account_name_typed,
      account_id: firm ? firm.company_id : "",
      created_date: realDay_(deal.created_date) || String(deal.created_date),
      expected_close_date: realDay_(deal.expected_close_date) || String(deal.expected_close_date),
      account_type: firm ? firm.account_type : "",
      check_result: found.length === 0 ? "OK" : found.map(problem =>
        (handling[problem.type].action === "fix" ? "Fixed: " : "") + handling[problem.type].message).join("; "),
      note: input.notes["#" + deal.deal_id] || ""
    }));
  });

  board.rows.sort((a, b) => compareBySortRules_(a, b, input.sort));
  board.issues.sort((a, b) => compareValues_(a.type, b.type) || compareValues_(a.deal_id, b.deal_id));
  return board;
}

/**
 * The pass or fail checks. Returns rows of [check, expected, actual, result].
 * answerKey = [{deal_id, problem_type}], the list of planted problems.
 * Why: the board must prove itself, with numbers a person can verify.
 */
function runBoardChecks_(board, sortRules, answerKey) {
  const checks = [];
  const add = (name, expected, actual) => checks.push([name, expected, actual, expected === actual ? "PASS" : "FAIL"]);
  const countRepeats = keys => keys.length - Object.keys(keys.reduce((seen, k) => { seen["#" + k] = true; return seen; }, {})).length;

  add("Every region deal is in the master list or logged as removed", board.readCount, board.rows.length + board.removedCount);
  add("Master total value = region total minus removed repeats", board.readValue - board.removedValue,
    board.rows.reduce((sum, r) => sum + (isFinite(r.deal_value) ? r.deal_value : 0), 0));
  add("Deal values on the region tabs agree with the script's own sums", board.readCount,
    board.readCount - board.wrongValues);
  add("Repeated deals left in the master list", 0, countRepeats(board.rows.map(r =>
    [r.region_id, r.salesperson_id, r.account_id || r.account_name, r.product, r.package_tier, r.deal_value,
      r.created_date, r.expected_close_date].join("|"))));
  add("Deal IDs used twice in the master list", 0, countRepeats(board.rows.map(r => r.deal_id)));
  add("Company names not matched to a firm", 0, board.issues.filter(i => i.type === "unknown_name").length);

  const found = {};
  board.issues.forEach(i => { found[i.deal_id + "|" + i.type] = true; });
  const planted = {};
  answerKey.forEach(k => { planted[k.deal_id + "|" + k.problem_type] = true; });
  add("Planted problems found (demo data as first loaded)", Object.keys(planted).length,
    Object.keys(planted).filter(k => found[k]).length);
  add("Problems found that were not planted (demo data as first loaded)", 0,
    Object.keys(found).filter(k => !planted[k]).length);

  let outOfOrder = 0;
  for (let i = 1; i < board.rows.length; i++) {
    if (compareBySortRules_(board.rows[i - 1], board.rows[i], sortRules) > 0) outOfOrder++;
  }
  add("Master list rows out of sort order", 0, outOfOrder);
  return checks;
}
