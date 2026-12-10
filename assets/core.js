// Shared helpers: parse and write delimited text, detect delimiters.

export class UserError extends Error {}
export const WS = Symbol("whitespace");
export const WS2 = Symbol("2+ spaces");

export const IN_CHOICES = [
  ["auto", "Auto-detect"], ["tab", "Tab"], ["comma", "Comma"], ["semicolon", "Semicolon"],
  ["space", "Space(s)"], ["spaces2", "2+ spaces (aligned columns)"], ["pipe", "Pipe |"], ["custom", "Custom..."],
];
export const OUT_CHOICES = [
  ["tab", "Tab (Excel, GraphPad)"], ["comma", "Comma"], ["semicolon", "Semicolon"],
  ["space", "Space"], ["pipe", "Pipe |"], ["custom", "Custom..."],
];
const CHARS = { tab: "\t", comma: ",", semicolon: ";", pipe: "|" };
const unescape = (s) => s.replace(/\\t/g, "\t");
export { unescape as unescapeText };

export const COLUMN_CHOICE = ["newline", "Column (one value per line)"];

// Delimiter options shared by the tools. Extra choices go before "Custom...".
// sameOut adds "Same as input" and makes it the default output delimiter.
export function delimOptions({ extraIn = [], extraOut = [], sameOut = false } = {}) {
  const withExtras = (list, extra) => [...list.slice(0, -1), ...extra, list.at(-1)];
  const outChoices = withExtras(OUT_CHOICES, extraOut);
  return [
    { id: "inDelim", label: "Input delimiter", type: "select", choices: withExtras(IN_CHOICES, extraIn), default: "auto" },
    { id: "inCustom", label: "Custom input", type: "text", default: "", showIf: (o) => o.inDelim === "custom" },
    { id: "outDelim", label: "Output delimiter", type: "select", default: sameOut ? "same" : "tab",
      choices: sameOut ? [["same", "Same as input"], ...outChoices] : outChoices },
    { id: "outCustom", label: "Custom output", type: "text", default: "", showIf: (o) => o.outDelim === "custom" },
  ];
}

// Decode file bytes: UTF-8 first (a BOM is dropped), else Windows-1252 (German Excel CSV).
export function decodeBytes(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { return new TextDecoder("windows-1252").decode(buf); }
}

// Read the version from the text of pyproject.toml.
export const parseVersion = (toml) => toml.match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? "";

// Also drops a leading BOM, which some editors add to copied text and which would break header names.
export const normalize = (t) => t.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

// The top of a long text, up to the end of a line. It is enough to find the delimiter and the column
// names, and it saves a second parse of the whole text.
export function peek(text, size = 50000) {
  if (text.length <= size) return text;
  const end = text.indexOf("\n", size);
  return end < 0 ? text : text.slice(0, end);
}

export function detectDelimiter(text) {
  // Swap quoted text for a placeholder first: delimiters inside quotes do not count, and a quoted
  // cell may run over several lines. A quote only opens a cell at a line start or after a delimiter
  // or a space, so a quote inside a cell, as in 5", is left alone.
  const lines = normalize(peek(text)).replace(/(^|[\t ;,|])"(?:[^"]|"")*"/gm, "$1x")
    .split("\n").filter((l) => l.trim() !== "").slice(0, 10);
  let best = null, bestTotal = 0;
  for (const c of ["\t", ";", "|", ","]) {
    const counts = lines.map((l) => l.split(c).length - 1);
    if (lines.length && counts.every((n) => n > 0 && n === counts[0])) return c;
    const total = counts.reduce((a, b) => a + b, 0);
    if (total > bestTotal) { best = c; bestTotal = total; }
  }
  if (best) return best;
  // Spaces only count when every line has some, so a list like "apple pie" / "banana" stays one column.
  // When every line also has a gap of 2 or more spaces, the text is aligned columns.
  if (!lines.length || !lines.every((l) => /\s/.test(l.trim()))) return "\t";
  return lines.every((l) => /\S\s{2,}\S/.test(l)) ? WS2 : WS;
}

export function delimLabel(d) {
  if (d === WS) return "Space(s)";
  if (d === WS2) return "2+ spaces";
  return { "\t": "Tab", ",": "Comma", ";": "Semicolon", "|": "Pipe" }[d] ?? d;
}

export function resolveInDelim(o, text) {
  const k = o.inDelim || "auto";
  if (k === "auto") return detectDelimiter(text);
  if (k === "space") return WS;
  if (k === "spaces2") return WS2;
  if (k === "newline") return "\n";
  if (k === "custom") {
    if (!o.inCustom) throw new UserError("Type a custom input delimiter.");
    return unescape(o.inCustom);
  }
  return CHARS[k];
}

// inDelim is only needed for "Same as input".
export function resolveOutDelim(o, inDelim) {
  const k = o.outDelim || "tab";
  if (k === "same") return inDelim === WS ? " " : inDelim === WS2 ? "  " : inDelim ?? "\t";
  if (k === "space") return " ";
  if (k === "newline") return "\n";
  if (k === "custom") {
    if (!o.outCustom) throw new UserError("Type a custom output delimiter.");
    return unescape(o.outCustom);
  }
  return CHARS[k];
}

// Split text to rows of cells. A quote only counts at the start of a cell, after any spaces: "a", "b".
// quotes = false reads every cell as it is: a quote is then just a character.
export function parse(text, delim, quotes = true) {
  text = normalize(text);
  let rows;
  if (delim === WS2) {
    // Aligned columns: 2 or more spaces (or a tab) split, so "Drug A  4.2" is two cells.
    rows = text.split("\n").map((l) => (l.trim() === "" ? [""] : l.trim().split(/\s{2,}|\t/)));
  } else if (delim === WS) {
    // Quoted cells may hold spaces (R write.table style).
    const tok = quotes ? /"((?:[^"]|"")*)"|(\S+)/g : /()(\S+)/g;
    rows = text.split("\n").map((l) => {
      if (l.trim() === "") return [""];
      return [...l.matchAll(tok)].map((m) => (m[2] ?? m[1].replaceAll('""', '"')));
    });
  } else {
    rows = [];
    const n = text.length;
    let row = [], i = 0;
    for (;;) {
      let field = "";
      let k = i;
      while (quotes && text[k] === " " && !text.startsWith(delim, k)) k++;
      if (quotes && text[k] === '"') {
        i = k + 1;
        for (;;) {
          const q = text.indexOf('"', i);
          if (q < 0) { field += text.slice(i); i = n; break; }
          field += text.slice(i, q);
          if (text[q + 1] === '"') { field += '"'; i = q + 2; } else { i = q + 1; break; }
        }
      }
      let j = i;
      while (j < n && text[j] !== "\n" && !text.startsWith(delim, j)) j++;
      row.push(field + text.slice(i, j));
      i = j;
      if (i >= n) { rows.push(row); break; }
      if (text[i] === "\n") { rows.push(row); row = []; i++; } else i += delim.length;
    }
  }
  return trimEmptyRows(rows);
}

// Read the input as rows. A column (one value per line) is one list of values, so it becomes one row.
export function readRows(text, o, quotes = true) {
  const delim = resolveInDelim(o, text);
  let rows = parse(text, delim, quotes);
  if (o.inDelim === "newline") rows = [rows.map((r) => r[0] ?? "")];
  return { rows, delim };
}

export function trimEmptyRows(rows) {
  while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  return rows;
}

// Join rows to text. Quote a cell if it holds the delimiter, a quote or a line break.
// quote = false writes cells as they are, for text the user wraps on purpose.
export function toText(rows, delim, quote = true) {
  const q = (c) => (quote && (c.includes(delim) || /["\n\r]/.test(c)) ? '"' + c.replaceAll('"', '""') + '"' : c);
  return rows.map((r) => r.map(q).join(delim)).join("\n");
}

export const width = (rows) => rows.reduce((m, r) => Math.max(m, r.length), 0);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// Column names from the header row, or "Column 1", "Column 2" ... when there is none.
export const columnNames = (rows, header) =>
  Array.from({ length: width(rows) }, (_, i) => (header && rows[0] && rows[0][i]) || `Column ${i + 1}`);

export const shape = (rows) => `${plural(rows.length, "row")} x ${plural(width(rows), "column")}`;

// Resolve a column setting to an index. Returns -1 for "none".
export function pickCol(v, n, fallback = "first") {
  if (v === undefined) v = fallback;
  if (v === "" || v === "none") return -1;
  if (v === "first") return 0;
  if (v === "second") return n > 1 ? 1 : 0;
  if (v === "last") return n - 1;
  const i = Number(v);
  return Number.isInteger(i) && i >= 0 && i < n ? i : pickCol(fallback, n);
}
