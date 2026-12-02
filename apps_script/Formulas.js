/**
 * CELL FORMULAS ON THE REGION TABS
 *
 * A formula is a calculation typed in a cell. Google works it out as soon as someone
 * types, without waiting for a script.
 * Why: the person entering a deal sees its value and the region totals straight away.
 *
 * The script's only jobs here are to put the formulas in place, and to put them back
 * when a formula is typed over or a new row has none. The words and numbers inside the
 * formulas come from the Config tab.
 */

/** A text written inside a formula. A quote mark inside it must be doubled. */
function formulaText_(text) {
  return '"' + String(text).replace(/"/g, '""') + '"';
}

/**
 * The formula for one deal's value: its amount cells added up.
 * It stays blank while no amount is typed. It shows a warning, not a wrong total, when
 * an amount is not a number or is below zero.
 */
function dealValueFormula_(amountLetters, row, errorText) {
  const cells = amountLetters.map(letter => letter + row).join(",");
  return "=IF(COUNTA(" + cells + ')=0,"",IF(OR(COUNT(' + cells + ")<COUNTA(" + cells + "),MIN(" + cells + ")<0),"
    + formulaText_(errorText) + ",SUM(" + cells + ")))";
}

/** The column letter of a deal field on one region tab, found by its header text. */
function dealLetter_(table, cfg, field, tabName) {
  const heading = cfg.columns.filter(c => c.field === field)[0].header;
  return columnLetter_(columnAt_(table, heading, tabName) + 1);
}

/** The last row that holds a deal (it has a deal ID or an account name). */
function lastDealRow_(table, cfg, tabName) {
  const at = ["deal_id", "account_name_typed"].map(field =>
    columnAt_(table, cfg.columns.filter(c => c.field === field)[0].header, tabName));
  return table.rows.filter(r => at.some(i => String(r.values[i]).trim() !== ""))
    .reduce((last, r) => Math.max(last, r.row), Number(cfg.layout.first_data_row) - 1);
}

/**
 * Make sure every deal row, and some empty rows below them, hold the value formula.
 * Returns true when something had to be written.
 * Why: a new deal typed in an empty row gets its value at once.
 */
function ensureDealValueFormulas_(table, cfg, tabName) {
  const sheet = table.sheet;
  const first = Number(cfg.layout.first_data_row);
  const last = lastDealRow_(table, cfg, tabName) + Number(cfg.layout.formula_spare_rows);
  if (last < first) return false;
  if (last > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), last - sheet.getMaxRows());

  const letters = ruleList_(cfg.rules.amount_fields).map(field => dealLetter_(table, cfg, field, tabName));
  const heading = cfg.columns.filter(c => c.field === "deal_value")[0].header;
  const range = sheet.getRange(first, columnAt_(table, heading, tabName) + 1, last - first + 1, 1);
  const wanted = [];
  for (let row = first; row <= last; row++) {
    wanted.push([dealValueFormula_(letters, row, cfg.rules.amount_error_text)]);
  }
  const column = columnAt_(table, heading, tabName) + 1;
  // the formulas came with the tab; only a table read without them needs another request
  const have = table.formulas
    ? wanted.map((w, i) => [gridCell_(table.formulas, first + i, column)])
    : range.getFormulas();
  if (wanted.every((w, i) => w[0] === have[i][0])) return false;
  range.setFormulas(wanted);
  return true;
}

/**
 * The totals line: three labels and three formulas.
 * Returns [{label, formula, help}].
 */
function regionTotals_(table, cfg, tabName) {
  const first = Number(cfg.layout.first_data_row);
  const column = field => {
    const letter = dealLetter_(table, cfg, field, tabName);
    return "$" + letter + "$" + first + ":$" + letter;
  };
  const value = column("deal_value"), status = column("status"), probability = column("close_probability");
  const split = Number(cfg.rules.likely_probability);
  const sum = conditions => "=SUMIFS(" + value + "," + conditions + ")";
  const open = test => sum(status + "," + formulaText_(cfg.rules.status_open) + "," + probability + "," + formulaText_(test));
  const note = " It adds every row on this tab, including any repeated deal that the master list leaves out.";
  return [
    { label: cfg.rules.status_won, formula: sum(status + "," + formulaText_(cfg.rules.status_won)),
      help: "Value of won deals." + note },
    { label: cfg.rules.status_open + " " + split + "%+", formula: open(">=" + split),
      help: "Value of open deals with a close probability of " + split + "% or more." + note },
    { label: cfg.rules.status_open + " <" + split + "%", formula: open("<" + split),
      help: "Value of open deals with a close probability below " + split + "%." + note }
  ];
}

/** Make sure the totals line on the banner row is there. Returns true when something had to be written. */
function ensureRegionTotals_(table, cfg, tabName) {
  const sheet = table.sheet;
  const row = Number(cfg.layout.banner_row), start = Number(cfg.layout.totals_column);
  const totals = regionTotals_(table, cfg, tabName);
  const count = totals.length * 2;
  let values, formulas;
  if (table.formulas) {
    const cells = grid => [...Array(count).keys()].map(i => gridCell_(grid, row, start + i));
    values = cells(table.grid);
    formulas = cells(table.formulas);
  } else {
    const range = sheet.getRange(row, start, 1, count);
    values = range.getValues()[0];
    formulas = range.getFormulas()[0];
  }
  let changed = false;
  totals.forEach((total, i) => {
    if (String(values[i * 2]) !== total.label) {
      sheet.getRange(row, start + i * 2).setValue(total.label);
      changed = true;
    }
    if (formulas[i * 2 + 1] !== total.formula) {
      sheet.getRange(row, start + i * 2 + 1).setNumberFormat("#,##0").setFormula(total.formula);
      changed = true;
    }
  });
  return changed;
}

/** Make the totals line easy to read. */
function styleRegionTotals_(sheet, cfg) {
  const row = Number(cfg.layout.banner_row), start = Number(cfg.layout.totals_column);
  const table = readTab_(sheet.getParent(), sheet.getName(), cfg);
  regionTotals_(table, cfg, sheet.getName()).forEach((total, i) => {
    sheet.getRange(row, start + i * 2).setFontWeight("bold").setHorizontalAlignment("right").setNote(total.help);
    sheet.getRange(row, start + i * 2 + 1).setNumberFormat("#,##0").setFontWeight("bold")
      .setBackground(cfg.look.muted_fill);
  });
}
