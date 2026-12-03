// Change delimiters, split one long row to columns, swap decimal marks.
import { parse, toText, width, shape, resolveInDelim, resolveOutDelim, delimOptions, COLUMN_CHOICE } from "../core.js";

const EXAMPLE = "apple, banana, cherry, dragon fruit, elderberry, fig";

export default {
  id: "delimiters",
  name: "Delimiters",
  short: "Comma, tab, semicolon, space",
  blurb: "Convert between comma, tab, semicolon, space and more. Also turns one long row into a column, and a column into one row.",
  options: [
    ...delimOptions({ extraIn: [COLUMN_CHOICE], extraOut: [COLUMN_CHOICE] }),
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    { id: "transpose", label: "Swap rows and columns", type: "checkbox", default: false },
    { id: "decimal", label: "Decimal mark", type: "select", default: "keep",
      choices: [["keep", "Keep"], ["c2p", "Comma to point"], ["p2c", "Point to comma"]] },
  ],
  example: () => EXAMPLE,
  run(text, o) {
    const inDelim = resolveInDelim(o, text), outDelim = resolveOutDelim(o);
    let rows = parse(text, inDelim);
    // A column is one list of values, so it becomes a single row.
    if (o.inDelim === "newline") rows = [rows.map((r) => r[0] ?? "")];
    const num = /^[+-]?\d*[.,]\d+(?:[eE][+-]?\d+)?$/;
    const fix = (c) => {
      if (o.trim !== false) c = c.trim();
      if (o.decimal === "c2p" && num.test(c)) return c.replace(",", ".");
      if (o.decimal === "p2c" && num.test(c)) return c.replace(".", ",");
      return c;
    };
    rows = rows.map((r) => r.map(fix));
    if (o.transpose) {
      const w = width(rows);
      rows = Array.from({ length: w }, (_, c) => rows.map((r) => r[c] ?? ""));
    }
    if (o.outDelim === "newline") rows = rows.flat().map((c) => [c]);
    return { text: toText(rows, outDelim), info: shape(rows), warn: "" };
  },
};
