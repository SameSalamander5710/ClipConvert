// Tidy rows: trim spaces, drop empty rows, remove duplicates, sort.
import { parse, toText, shape, columnNames, width, resolveInDelim, resolveOutDelim, pickCol, delimOptions } from "../core.js";

const EXAMPLE = "name\tscore\n  Zoe \t10\nanna\t 2\n\nBob\t33\nanna\t2\nZoe\t10";
const noSort = (o) => ["", "none", undefined].includes(o.sortCol);

// Numbers (also with a decimal comma) sort by value, other text sorts naturally (item2 before item10).
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const num = (c) => {
  const t = c.replace(",", ".");
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? parseFloat(t) : NaN;
};
function compare(a, b) {
  const x = num(a), y = num(b);
  if (!Number.isNaN(x) && !Number.isNaN(y)) return x - y;
  if (!Number.isNaN(x) || !Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
  return coll.compare(a, b);
}

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default {
  id: "clean-sort",
  name: "Clean & sort",
  short: "Tidy, dedupe and sort rows",
  blurb: "Trim spaces, drop empty rows, remove duplicates and sort. Numbers sort by value, empty cells go last.",
  options: [
    { id: "header", label: "First row is a header", type: "checkbox", default: true },
    { id: "space", label: "Spaces", type: "select", default: "trim",
      choices: [["keep", "Keep as is"], ["trim", "Trim ends"], ["collapse", "Trim and collapse repeats"]] },
    { id: "dropEmpty", label: "Remove empty rows", type: "checkbox", default: true },
    { id: "dedupe", label: "Remove duplicates", type: "checkbox", default: false },
    { id: "keyCol", label: "Compare by", type: "column", allowNone: true, noneLabel: "(whole row)", default: "none",
      showIf: (o) => !!o.dedupe },
    { id: "sortCol", label: "Sort by", type: "column", allowNone: true, noneLabel: "(no sorting)", default: "none" },
    { id: "order", label: "Order", type: "select", default: "asc",
      choices: [["asc", "Ascending"], ["desc", "Descending"]], showIf: (o) => !noSort(o) },
    ...delimOptions(),
  ],
  example: () => EXAMPLE,
  columns: (text, o) => columnNames(parse(text, resolveInDelim(o, text)), o.header !== false),
  run(text, o) {
    const clean = o.space === "keep" ? (c) => c : o.space === "collapse" ? (c) => c.trim().replace(/\s+/g, " ") : (c) => c.trim();
    let rows = parse(text, resolveInDelim(o, text)).map((r) => r.map(clean));
    const n = width(rows);
    const head = o.header !== false ? rows.shift() : null;
    const notes = [];

    if (o.dropEmpty !== false) {
      const before = rows.length;
      rows = rows.filter((r) => r.some((c) => c !== ""));
      if (rows.length < before) notes.push(plural(before - rows.length, "empty row"));
    }
    if (o.dedupe) {
      const k = pickCol(o.keyCol, n, "none"), seen = new Set(), before = rows.length;
      rows = rows.filter((r) => {
        const key = k < 0 ? r.join("\u0001") : r[k] ?? "";
        return seen.has(key) ? false : (seen.add(key), true);
      });
      if (rows.length < before) notes.push(plural(before - rows.length, "duplicate"));
    }
    const s = pickCol(o.sortCol, n, "none");
    if (s >= 0) {
      const sign = o.order === "desc" ? -1 : 1;
      rows.sort((r1, r2) => {
        const a = r1[s] ?? "", b = r2[s] ?? "";
        if (a === "" || b === "") return a === b ? 0 : a === "" ? 1 : -1;
        return sign * compare(a, b);
      });
    }
    if (head) rows.unshift(head);
    return { text: toText(rows, resolveOutDelim(o)), info: shape(rows) + (notes.length ? ` - removed ${notes.join(", ")}` : ""), warn: "" };
  },
};
