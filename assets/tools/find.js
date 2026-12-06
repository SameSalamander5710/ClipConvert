// Find and replace in cells: all columns or one, as plain text or a regular expression.
// It works cell by cell after parsing, so delimiters and quotes are never touched.
import { parse, peek, toText, width, columnNames, resolveInDelim, resolveOutDelim, pickCol, delimOptions, unescapeText, UserError } from "../core.js";

const EXAMPLE = "sample\tvalue\nSample_01\t4.2\nSample_02\tNA\nSample_03\t5.1\nsample_04\t";
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The pattern to search with, or null when there is nothing to find. With Whole cell only,
// nothing to find means empty cells.
function buildPattern(o) {
  const find = o.regex ? o.find ?? "" : unescapeText(o.find ?? "");
  if (find === "" && !o.whole) return null;
  const src = o.regex ? find : escapeRe(find);
  try {
    return new RegExp(o.whole ? `^(?:${src})$` : src, o.matchCase ? "g" : "gi");
  } catch (e) {
    throw new UserError("Not a valid pattern: " + e.message.replace(/^Invalid regular expression: (\/.*\/[a-z]*: )?/, ""));
  }
}

export default {
  id: "find-replace",
  name: "Find & replace",
  short: "Replace text in cells",
  blurb: "Find text in every cell, or in one column, and replace it. It works cell by cell, so delimiters and quotes are never touched. Tick Regular expression for patterns.",
  options: [
    { id: "find", label: "Find", type: "text", default: "", placeholder: "Sample_" },
    { id: "replace", label: "Replace with", type: "text", default: "", placeholder: "(nothing)" },
    { id: "col", label: "In column", type: "column", allowNone: true, noneLabel: "(all columns)", default: "none" },
    { id: "matchCase", label: "Match case", type: "checkbox", default: false },
    { id: "whole", label: "Whole cell only", type: "checkbox", default: false,
      title: "Only cells that are exactly the text to find, so NA changes NA but not NAME. With nothing to find, this replaces empty cells." },
    { id: "regex", label: "Regular expression", type: "checkbox", default: false,
      title: "The text to find is a JavaScript pattern, matched in each cell: ^0+ removes leading zeros. In the replacement, $1 is the first group: (\\d+)-(\\d+) with $2-$1 swaps two numbers." },
    { id: "header", label: "First row is a header", type: "checkbox", default: true,
      title: "The header row names the columns and is left as it is. Untick it to replace in the first row too." },
    ...delimOptions(),
  ],
  example: () => EXAMPLE,
  columns: (text, o) => columnNames(parse(peek(text), resolveInDelim(o, text)), o.header !== false),
  run(text, o) {
    const rows = parse(text, resolveInDelim(o, text));
    const re = buildPattern(o);
    const outDelim = resolveOutDelim(o);
    if (!re) return { text: toText(rows, outDelim), info: "Type the text to find.", warn: "" };
    const col = pickCol(o.col, width(rows), "none");
    const rep = unescapeText(o.replace ?? "");
    const sub = o.regex ? rep : () => rep;   // a plain replacement is never read for $1 and so on
    let changed = 0;
    const out = rows.map((r, i) => (o.header !== false && i === 0 ? r : r.map((c, j) => {
      if (col >= 0 && j !== col) return c;
      const v = c.replace(re, sub);
      if (v !== c) changed++;
      return v;
    })));
    return { text: toText(out, outDelim), info: changed ? `${changed} cell${changed === 1 ? "" : "s"} changed` : "No cell matched.", warn: "" };
  },
};
