/**
 * A very small formula calculator for the pretend Sheet.
 *
 * What it does: works out only the few Google Sheets functions the demo's own formulas
 * use: IF, OR, COUNT, COUNTA, SUM, MIN and SUMIFS, with cell references, ranges, text,
 * numbers and comparisons. Anything else is an error, so a new kind of formula cannot
 * slip through untested.
 * It is this test's own reading of how Google behaves. Only a real Google Sheet can
 * confirm it.
 *
 * The report formulas read other tabs or use functions such as FILTER. This calculator
 * does not try to work those out: it answers NOT_CALCULATED, and so does any formula
 * that reads such a cell. So an offline test can never show a false PASS for a report.
 */

const NOT_CALCULATED = "(calculated by Google)";
const NEEDS_GOOGLE = /!|[*\/&+]|[A-Za-z0-9)]-[A-Za-z0-9(]|\b(ARRAYFORMULA|LET|FILTER|SORT|UNIQUE|COUNTIF|COUNTIFS|SUMPRODUCT|VLOOKUP|INDEX|MATCH|IFNA|IFERROR|AND|MAX|SPARKLINE|HYPERLINK)\(/;

function columnNumber(letters) {
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
}

function tokenise(text) {
  const pattern = /\s*(?:("(?:[^"]|"")*")|(\$?[A-Z]+\$?\d*(?::\$?[A-Z]+\$?\d*)?(?![A-Z(]))|([A-Z]+(?=\())|(\d+(?:\.\d+)?)|(<>|>=|<=|[=<>(),]))/y;
  const tokens = [];
  let at = 0;
  while (at < text.length) {
    pattern.lastIndex = at;
    const m = pattern.exec(text);
    if (!m) throw new Error("the pretend Sheet cannot read this formula: " + text.slice(at, at + 30));
    if (m[1] !== undefined) tokens.push({ type: "text", value: m[1].slice(1, -1).replace(/""/g, '"') });
    else if (m[2] !== undefined) tokens.push({ type: "ref", value: m[2] });
    else if (m[3] !== undefined) tokens.push({ type: "name", value: m[3] });
    else if (m[4] !== undefined) tokens.push({ type: "number", value: Number(m[4]) });
    else tokens.push({ type: "sign", value: m[5] });
    at = pattern.lastIndex;
  }
  return tokens;
}

/** Turn the tokens into a tree. */
function parse(tokens) {
  let i = 0;
  const peek = () => tokens[i];
  const isSign = value => peek() && peek().type === "sign" && peek().value === value;
  const take = value => {
    if (!isSign(value)) throw new Error("the formula is missing '" + value + "'");
    i++;
  };
  function comparison() {
    const left = primary();
    if (peek() && peek().type === "sign" && ["=", "<>", "<", ">", "<=", ">="].includes(peek().value)) {
      const sign = tokens[i++].value;
      return { compare: sign, left, right: primary() };
    }
    return left;
  }
  function primary() {
    const token = tokens[i++];
    if (!token) throw new Error("the formula ends too early");
    if (token.type === "text" || token.type === "number") return { value: token.value };
    if (token.type === "ref") return { ref: token.value };
    if (token.type === "name") {
      take("(");
      const args = [comparison()];
      while (isSign(",")) { i++; args.push(comparison()); }
      take(")");
      return { call: token.value, args };
    }
    throw new Error("unexpected '" + token.value + "' in a formula");
  }
  const tree = comparison();
  if (i !== tokens.length) throw new Error("the formula has extra text at the end");
  return tree;
}

/** The raw values of a reference such as M3 or $S$3:$S. */
function cellsOf(sheet, ref) {
  const ends = ref.replace(/\$/g, "").split(":").map(part => {
    const m = /^([A-Z]+)(\d*)$/.exec(part);
    return { column: columnNumber(m[1]), row: m[2] ? Number(m[2]) : null };
  });
  const from = ends[0], to = ends[1] || ends[0];
  const lastRow = to.row === null ? Math.max(sheet.getLastRow(), from.row) : to.row;
  const values = [];
  for (let r = from.row; r <= lastRow; r++) {
    for (let c = from.column; c <= to.column; c++) values.push(sheet.get(r, c));
  }
  if (values.includes(NOT_CALCULATED)) throw Object.assign(new Error(NOT_CALCULATED), { notCalculated: true });
  return values;
}

function matches(value, criterion) {
  const m = /^(<>|>=|<=|<|>|=)?(.*)$/.exec(String(criterion));
  const sign = m[1] || "=", target = m[2];
  if (sign === "=") return String(value).toLowerCase() === target.toLowerCase();
  if (sign === "<>") return String(value).toLowerCase() !== target.toLowerCase();
  if (typeof value !== "number") return false;     // blank and text cells never match a size test
  const n = Number(target);
  return sign === ">=" ? value >= n : sign === "<=" ? value <= n : sign === ">" ? value > n : value < n;
}

function work(sheet, node) {
  if ("value" in node) return node.value;
  if (node.ref) {
    const values = cellsOf(sheet, node.ref);
    return node.ref.includes(":") ? values : values[0];
  }
  if (node.compare) {
    const a = work(sheet, node.left), b = work(sheet, node.right);
    return { "=": a === b, "<>": a !== b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b }[node.compare];
  }
  if (node.call === "IF") return work(sheet, node.args[0]) ? work(sheet, node.args[1]) : work(sheet, node.args[2]);
  const args = node.args.map(a => work(sheet, a));
  const flat = [].concat(...args);
  const numbers = flat.filter(v => typeof v === "number");
  if (node.call === "OR") return flat.some(Boolean);
  if (node.call === "COUNT") return numbers.length;
  if (node.call === "COUNTA") return flat.filter(v => v !== "").length;
  if (node.call === "SUM") return numbers.reduce((a, b) => a + b, 0);
  if (node.call === "MIN") return numbers.length ? Math.min(...numbers) : 0;
  if (node.call === "SUMIFS") {
    const [target, ...tests] = args;
    let total = 0;
    target.forEach((v, row) => {
      for (let t = 0; t < tests.length; t += 2) if (!matches(tests[t][row] === undefined ? "" : tests[t][row], tests[t + 1])) return;
      if (typeof v === "number") total += v;
    });
    return total;
  }
  throw new Error("the pretend Sheet does not know the function " + node.call);
}

const cache = new Map();

/** The result of a formula typed on a pretend tab. */
function evaluate(sheet, formula) {
  if (NEEDS_GOOGLE.test(formula)) return NOT_CALCULATED;
  if (!cache.has(formula)) cache.set(formula, parse(tokenise(formula.slice(1))));
  try {
    return work(sheet, cache.get(formula));
  } catch (error) {
    if (error.notCalculated) return NOT_CALCULATED;
    throw error;
  }
}

module.exports = { evaluate, NOT_CALCULATED };
