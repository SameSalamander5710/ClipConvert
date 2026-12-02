// Long format <-> wide format.
import { parse, toText, width, resolveInDelim, resolveOutDelim, pickCol, delimOptions, UserError } from "../core.js";

const LONG = "group\tvalue\nControl\t4.2\nControl\t5.1\nDrug A\t6.3\nDrug A\t7.0\nDrug A\t6.8\nDrug B\t8.4\nDrug B\t9.1";
const WIDE = "Control\tDrug A\tDrug B\n4.2\t6.3\t8.4\n5.1\t7.0\t9.1\n\t6.8\t";

const names = (rows, header) =>
  Array.from({ length: width(rows) }, (_, i) => (header && rows[0] && rows[0][i]) || `Column ${i + 1}`);
const isLong = (o) => o.direction !== "wide2long";

function longToWide(rows, o) {
  const header = o.header !== false;
  const nm = names(rows, header), n = nm.length;
  if (n < 2) throw new UserError("Need at least 2 columns: a group column and a value column.");
  const g = pickCol(o.groupCol, n, "first"), v = pickCol(o.valueCol, n, "last"), id = pickCol(o.idCol, n, "none");
  if (g === v || g === id || v === id) throw new UserError("Pick different columns for group, value and ID.");
  const data = header ? rows.slice(1) : rows;

  if (id < 0) {
    const groups = new Map();
    for (const r of data) {
      const val = r[v] ?? "";
      if (val === "") continue;
      const k = r[g] ?? "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(val);
    }
    const keys = [...groups.keys()];
    const h = keys.reduce((m, k) => Math.max(m, groups.get(k).length), 0);
    const out = [keys];
    for (let i = 0; i < h; i++) out.push(keys.map((k) => groups.get(k)[i] ?? ""));
    return { rows: out, info: `${keys.length} groups, up to ${h} values each` };
  }

  const ids = new Map(), keys = new Set();
  let dup = 0;
  for (const r of data) {
    const k = r[g] ?? "", key = r[id] ?? "";
    keys.add(k);
    if (!ids.has(key)) ids.set(key, new Map());
    const rec = ids.get(key), val = r[v] ?? "";
    if (rec.has(k)) {
      dup++;
      if (o.dups === "join") rec.set(k, [rec.get(k), val].filter((x) => x !== "").join("; "));
      else if (o.dups !== "first") rec.set(k, val);
    } else rec.set(k, val);
  }
  const gk = [...keys];
  const out = [[nm[id], ...gk], ...[...ids].map(([key, rec]) => [key, ...gk.map((k) => rec.get(k) ?? "")])];
  const joined = o.dups === "join";
  const warn = dup && !joined ? `${dup} repeated ID + group pairs: kept the ${o.dups === "first" ? "first" : "last"} value. Pick "Join" to keep all.` : "";
  return { rows: out, info: `${ids.size} IDs x ${gk.length} groups` + (dup && joined ? `, ${dup} repeats joined` : ""), warn };
}

function wideToLong(rows, o) {
  const header = o.header !== false, idFirst = !!o.idFirst;
  const nm = names(rows, header), n = nm.length;
  const data = header ? rows.slice(1) : rows;
  const out = o.outHeader === false ? [] : [[...(idFirst ? [nm[0]] : []), "group", "value"]];
  // Column by column, like pandas melt.
  for (let c = idFirst ? 1 : 0; c < n; c++)
    for (const r of data) {
      const cell = r[c] ?? "";
      if (cell !== "") out.push(idFirst ? [r[0] ?? "", nm[c], cell] : [nm[c], cell]);
    }
  return { rows: out, info: `${out.length - (o.outHeader === false ? 0 : 1)} values from ${n - (idFirst ? 1 : 0)} columns` };
}

export default {
  id: "long-wide",
  name: "Long / wide",
  short: "Tidy data to one column per group",
  blurb: "Reshape tidy long data (python, R) to one column per group (GraphPad, Excel), or back.",
  options: [
    { id: "direction", label: "Direction", type: "select", default: "long2wide",
      choices: [["long2wide", "Long to wide"], ["wide2long", "Wide to long"]] },
    { id: "header", label: "First row is a header", type: "checkbox", default: true },
    { id: "groupCol", label: "Group column", type: "column", default: "first", showIf: isLong },
    { id: "valueCol", label: "Value column", type: "column", default: "last", showIf: isLong },
    { id: "idCol", label: "ID column (optional)", type: "column", allowNone: true, default: "none", showIf: isLong },
    { id: "dups", label: "Repeated ID + group", type: "select", default: "last",
      choices: [["last", "Keep last"], ["first", "Keep first"], ["join", "Join with ;"]],
      showIf: (o) => isLong(o) && !["", "none", undefined].includes(o.idCol) },
    { id: "idFirst", label: "First column is an ID", type: "checkbox", default: false, showIf: (o) => !isLong(o) },
    { id: "outHeader", label: "Add header row", type: "checkbox", default: true, showIf: (o) => !isLong(o) },
    ...delimOptions(),
  ],
  example: (o) => (isLong(o) ? LONG : WIDE),
  columns: (text, o) => names(parse(text, resolveInDelim(o, text)), o.header !== false),
  run(text, o) {
    const rows = parse(text, resolveInDelim(o, text));
    const res = isLong(o) ? longToWide(rows, o) : wideToLong(rows, o);
    return { text: toText(res.rows, resolveOutDelim(o)), info: res.info, warn: res.warn };
  },
};
