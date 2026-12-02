// Change delimiters, split one long row to columns, swap decimal marks.
import { parse, toText, width, shape, resolveInDelim, resolveOutDelim, delimOptions } from "../core.js";

const EXAMPLE = "apple, banana, cherry, dragon fruit, elderberry, fig";

export default {
  id: "delimiters",
  name: "Delimiters",
  short: "Comma, tab, semicolon, space",
  blurb: "Convert between comma, tab, semicolon, space and more. Also splits one long comma row into columns.",
  options: [
    ...delimOptions([["newline", "One value per line"]]),
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    { id: "transpose", label: "Swap rows and columns", type: "checkbox", default: false },
    { id: "decimal", label: "Decimal mark", type: "select", default: "keep",
      choices: [["keep", "Keep"], ["c2p", "Comma to point"], ["p2c", "Point to comma"]] },
  ],
  example: () => EXAMPLE,
  run(text, o) {
    const inDelim = resolveInDelim(o, text), outDelim = resolveOutDelim(o);
    let rows = parse(text, inDelim);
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
