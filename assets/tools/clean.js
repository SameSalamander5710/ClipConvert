// Tidy rows: trim spaces, drop empty rows, fill down, remove duplicates, sort, reverse.
import { parse, peek, toText, shape, columnNames, width, resolveInDelim, resolveOutDelim, pickCol, delimOptions } from "../core.js";

const EXAMPLE = "name\tscore\n  Zoe \t10\nanna\t 2\n\nBob\t33\nZoe\t10\nanna\t2";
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
  short: "Tidy, dedupe, sort or reverse",
  blurb: "Trim spaces, drop empty rows, fill down merged cells, remove duplicates, sort, or reverse the row or column order. Numbers sort by value, empty cells go last.",
  options: [
    { id: "header", label: "First row is a header", type: "checkbox", default: true },
    { id: "space", label: "Spaces", type: "select", default: "trim",
      choices: [["keep", "Keep as is"], ["trim", "Trim ends"], ["collapse", "Trim and collapse repeats"]] },
    { id: "dropEmpty", label: "Remove empty rows", type: "checkbox", default: true },
    { id: "fillDown", label: "Fill down first N columns", type: "number", default: 0, min: 0,
      title: "Fill empty cells from the cell above, in the first N columns. For merged cells and pivot tables, where only the first row of a group has the label. Empty rows are removed first." },
    { id: "dedupe", label: "Remove duplicates", type: "checkbox", default: false },
    { id: "keyCol", label: "Compare by", type: "column", allowNone: true, noneLabel: "(whole row)", default: "none",
      showIf: (o) => !!o.dedupe },
    { id: "sortCol", label: "Sort by", type: "column", allowNone: true, noneLabel: "(no sorting)", default: "none",
      title: "Numbers sort by value, and a comma is read as a decimal mark: 1,5 is 1.5. Other text sorts naturally (item2 before item10), ignoring case. Empty cells go last." },
    { id: "order", label: "Order", type: "select", default: "asc",
      choices: [["asc", "Ascending"], ["desc", "Descending"]], showIf: (o) => !noSort(o) },
    { id: "reverse", label: "Reverse", type: "select", default: "none",
      choices: [["none", "No"], ["rows", "Row order"], ["cols", "Column order"], ["both", "Rows and columns"]] },
    ...delimOptions(),
  ],
  example: () => EXAMPLE,
  columns: (text, o) => columnNames(parse(peek(text), resolveInDelim(o, text)), o.header !== false),
  run(text, o) {
    const clean = o.space === "keep" ? (c) => c : o.space === "collapse" ? (c) => c.trim().replace(/\s+/g, " ") : (c) => c.trim();
    let rows = parse(text, resolveInDelim(o, text)).map((r) => r.map(clean));
    const n = width(rows);
    let head = o.header !== false ? rows.shift() : null;
    const removed = [], parts = [];

    if (o.dropEmpty !== false) {
      const before = rows.length;
      rows = rows.filter((r) => r.some((c) => c !== ""));
      if (rows.length < before) removed.push(plural(before - rows.length, "empty row"));
    }
    const fill = Math.min(n, Math.max(0, Math.floor(Number(o.fillDown) || 0)));
    if (fill) {
      const above = Array(fill).fill("");
      let filled = 0;
      for (const r of rows) {
        for (let c = 0; c < fill; c++) {
          if ((r[c] ?? "") !== "") above[c] = r[c];
          else if (above[c] !== "") { while (r.length < c) r.push(""); r[c] = above[c]; filled++; }
        }
      }
      if (filled) parts.push(`${plural(filled, "cell")} filled`);
    }
    if (o.dedupe) {
      const k = pickCol(o.keyCol, n, "none"), seen = new Set(), before = rows.length;
      rows = rows.filter((r) => {
        // Rows are padded to the full width, so a short row equals the same row with empty cells at the end.
        const key = k < 0 ? Array.from({ length: n }, (_, i) => r[i] ?? "").join("\u0001") : r[k] ?? "";
        return seen.has(key) ? false : (seen.add(key), true);
      });
      if (rows.length < before) removed.push(plural(before - rows.length, "duplicate"));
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
    // Reverse last, so the sort and duplicate columns still mean the columns as pasted.
    // Rows are padded to the full width, so short rows stay in line when columns flip.
    if (o.reverse === "rows" || o.reverse === "both") { rows.reverse(); parts.push("reversed rows"); }
    if (o.reverse === "cols" || o.reverse === "both") {
      const flip = (r) => Array.from({ length: n }, (_, i) => r[n - 1 - i] ?? "");
      rows = rows.map(flip);
      if (head) head = flip(head);
      parts.push("reversed columns");
    }
    if (head) rows.unshift(head);
    if (removed.length) parts.unshift(`removed ${removed.join(", ")}`);
    return { text: toText(rows, resolveOutDelim(o)), info: shape(rows) + (parts.length ? ` - ${parts.join(", ")}` : ""), warn: "" };
  },
};
