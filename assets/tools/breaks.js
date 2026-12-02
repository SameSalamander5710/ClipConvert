// One column of items -> table, with a break every N items or at blank lines.
import { normalize, toText, shape, resolveOutDelim, OUT_CHOICES } from "../core.js";

const EXAMPLE = Array.from({ length: 9 }, (_, i) => String(i + 1)).join("\n");

export default {
  id: "column-table",
  name: "Column to table",
  short: "Cut one column into a grid",
  blurb: "Cut a pasted column into a table: 9 rows with a break of 3 gives a 3 x 3 table.",
  options: [
    { id: "mode", label: "Break", type: "select", default: "every",
      choices: [["every", "Every N items"], ["blank", "At blank lines"]] },
    { id: "size", label: "N", type: "number", default: 3, min: 1, showIf: (o) => o.mode !== "blank" },
    { id: "target", label: "Each group becomes a", type: "select", default: "row",
      choices: [["row", "Row"], ["col", "Column"]] },
    { id: "skipBlank", label: "Ignore blank lines", type: "checkbox", default: true, showIf: (o) => o.mode !== "blank" },
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    { id: "outDelim", label: "Output delimiter", type: "select", choices: OUT_CHOICES, default: "tab" },
    { id: "outCustom", label: "Custom output", type: "text", default: "", showIf: (o) => o.outDelim === "custom" },
  ],
  example: () => EXAMPLE,
  run(text, o) {
    let lines = normalize(text).split("\n");
    if (o.trim !== false) lines = lines.map((l) => l.trim());
    while (lines.length && lines[lines.length - 1] === "") lines.pop();

    const groups = [];
    let warn = "";
    if (o.mode === "blank") {
      let cur = [];
      for (const l of lines) {
        if (l === "") { if (cur.length) groups.push(cur); cur = []; } else cur.push(l);
      }
      if (cur.length) groups.push(cur);
    } else {
      const size = Math.max(1, Math.floor(Number(o.size)) || 1);
      const items = o.skipBlank === false ? lines : lines.filter((l) => l !== "");
      for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
      const last = groups[groups.length - 1];
      if (last && last.length < size) warn = `Last group has ${last.length} of ${size} items, padded with empty cells.`;
    }

    const h = groups.reduce((m, g) => Math.max(m, g.length), 0);
    const rows = o.target === "col"
      ? Array.from({ length: h }, (_, r) => groups.map((g) => g[r] ?? ""))
      : groups.map((g) => Array.from({ length: h }, (_, c) => g[c] ?? ""));
    return { text: toText(rows, resolveOutDelim(o)), info: shape(rows) + ` from ${groups.reduce((n, g) => n + g.length, 0)} items`, warn };
  },
};
