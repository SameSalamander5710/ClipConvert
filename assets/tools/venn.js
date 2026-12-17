// Venn diagram: compare 2 or 3 lists. List 1 is the shared input box, lists 2 and 3 are extra boxes.
// Regions are named by the lists they cover: "1" is only list 1, "13" is lists 1 and 3 only, "123" is all.
import { readRows, resolveOutDelim, toText, delimOptions, COLUMN_CHOICE } from "../core.js";

export const WIDTH = 400;   // the diagram is drawn in a box this wide

const EXAMPLE = [
  "apple\nbanana\ncherry\ndate\nelderberry\nfig\ngrape",
  "banana\ncherry\nfig\nhoneydew\nkiwi\nlemon",
  "cherry\nfig\ngrape\nkiwi\nmango\nnectarine",
];

export const listName = (o, i) => (o["name" + (i + 1)] || "").trim() || `List ${i + 1}`;

// Items of one list: trimmed, no empty ones, no repeats. Keeps the first spelling of an item.
function readItems(text, o) {
  const { rows, delim } = readRows(text, o);
  const items = new Map();
  let repeats = 0;
  for (let c of rows.flat()) {
    if (o.trim !== false) c = c.trim();
    if (c === "") continue;
    const key = o.ignoreCase ? c.toLowerCase() : c;
    if (items.has(key)) repeats++; else items.set(key, c);
  }
  return { items, repeats, delim };
}

// The lists to draw: the ones with items, and at least two, so one list or none still shows two circles.
function activeLists(sizes) {
  const used = sizes.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
  for (let i = 0; used.length < 2; i++) if (!used.includes(i)) used.push(i);
  return used.sort();
}

// Circles and the place of each count. Regions have an id (see top) and the circle positions they cover.
// Three circles: centers are one radius apart, so every region has room for a number.
export function layout(active) {
  const n = active.length;
  const r = n === 3 ? 110 : 120;
  const mid = WIDTH / 2;
  const pts = n === 3
    ? [[mid - r / 2, 142], [mid + r / 2, 142], [mid, 142 + r * Math.sqrt(3) / 2]]
    : [[mid - r / 2, 155], [mid + r / 2, 155]];
  const mean = (list) => [0, 1].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
  const g = mean(pts);
  const regions = [];
  for (let bits = 1; bits < 1 << n; bits++) {
    const pos = [...Array(n).keys()].filter((p) => bits & (1 << p));
    const m = mean(pos.map((p) => pts[p]));
    let [x, y] = g;
    // Push the number away from the middle, into the part of the region that is not shared more widely.
    if (pos.length < n) {
      const len = Math.hypot(m[0] - g[0], m[1] - g[1]);
      x = m[0] + (m[0] - g[0]) / len * r / 2;
      y = m[1] + (m[1] - g[1]) / len * r / 2;
    }
    regions.push({ id: pos.map((p) => active[p] + 1).join(""), pos, x, y });
  }
  return {
    r,
    circles: pts.map(([x, y], p) => ({ x, y, idx: active[p] })),
    regions,
    height: n === 3 ? 380 : 290,
    // Names go above the top circles and, for the third one, below it.
    names: [[8, 18, "start"], [WIDTH - 8, 18, "end"], [mid, 366, "middle"]].slice(0, n),
  };
}

export const shortName = (s, n = 22) => (s.length > n ? s.slice(0, n - 3) + "..." : s);

// The diagram as a stand-alone SVG text, for saving. It does not use the page style: the colors are
// fixed, so it looks the same in any theme and in any other program. "transparent" has the light
// colors and no background, for a slide or page that has its own.
const THEMES = {
  white: { bg: "#fff", ink: "#18212d", muted: "#566174", set: ["#0072b2", "#d55e00", "#009e73"] },
  dark: { bg: "#181f29", ink: "#e6ebf2", muted: "#9aa6b7", set: ["#5aa9e6", "#f08a4b", "#4fd1a5"] },
};
THEMES.transparent = { ...THEMES.white, bg: "" };
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function vennSvg(view, { background = "white", width = 1600 } = {}) {
  const { r, circles, regions, names, height } = layout(view.active);
  const t = THEMES[background] ?? THEMES.white;
  const w = Math.min(Math.max(Math.round(Number(width)) || 1600, 100), 8000);
  const counts = new Map(view.regions.map((g) => [g.id, g.count]));
  const font = 'font-family="Segoe UI, Helvetica, Arial, sans-serif" dy=".35em"';
  let body = t.bg ? `<rect width="${WIDTH}" height="${height}" fill="${t.bg}"/>` : "";
  for (const c of circles)
    body += `<circle cx="${c.x}" cy="${c.y.toFixed(1)}" r="${r}" fill="${t.set[c.idx]}" fill-opacity=".24" stroke="${t.set[c.idx]}" stroke-width="2"/>`;
  for (const g of regions) {
    const n = counts.get(g.id) ?? 0;
    body += `<text x="${g.x.toFixed(1)}" y="${g.y.toFixed(1)}" text-anchor="middle" ${font} font-size="17" font-weight="${n ? 600 : 400}" fill="${n ? t.ink : t.muted}">${n}</text>`;
  }
  view.sets.forEach((s, p) => {
    const [x, y, anchor] = names[p];
    body += `<text x="${x}" y="${y}" text-anchor="${anchor}" ${font} font-size="15" font-weight="700" fill="${t.set[s.idx]}">${esc(shortName(s.name, 28))} (${s.total})</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${w}" height="${Math.round(w * height / WIDTH)}">${body}</svg>`;
}

const join = (a) => (a.length < 2 ? a[0] : a.slice(0, -1).join(", ") + " and " + a.at(-1));
const items = (n) => `${n} item${n === 1 ? "" : "s"}`;

function describe(id, names, count) {
  const sel = [...id].map((c) => names[c - 1]);
  if (sel.length === 1) return `Only in ${sel[0]}`;
  return `In ${join(sel)}` + (sel.length < count ? " only" : "");
}

export default {
  id: "venn",
  name: "Venn diagram",
  short: "Compare 2 or 3 lists",
  blurb: "Compare up to 3 lists. Click a region of the diagram to list its items. Shift-click, or tick Select several, to combine regions.",
  lists: 3,
  options: [
    ...delimOptions({ extraIn: [COLUMN_CHOICE], extraOut: [COLUMN_CHOICE] })
      .map((d) => (d.id === "outDelim" ? { ...d, default: "newline" } : d)),
    { id: "name1", label: "Name 1", type: "text", default: "", placeholder: "List 1" },
    { id: "name2", label: "Name 2", type: "text", default: "", placeholder: "List 2" },
    { id: "name3", label: "Name 3", type: "text", default: "", placeholder: "List 3" },
    { id: "saveBg", label: "Saved background", type: "select", default: "white",
      choices: [["white", "White"], ["transparent", "Transparent"], ["dark", "Dark"]] },
    { id: "saveWidth", label: "Saved width", type: "select", default: "1600",
      choices: [["800", "800 px"], ["1600", "1600 px"], ["2400", "2400 px"], ["3200", "3200 px"]] },
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    { id: "ignoreCase", label: "Ignore case", type: "checkbox", default: false },
  ],
  example: () => EXAMPLE,
  // texts: the 3 lists. selected: the ids of the regions to list together (none: empty output).
  run(texts, o, selected = []) {
    const lists = texts.map((t) => readItems(t, o));
    // Group every item by the lists that hold it. Order: list 1 first, then new items of list 2, then of 3.
    const found = new Map();
    lists.forEach((l, i) => {
      for (const [key, label] of l.items) {
        const hit = found.get(key);
        if (hit) hit.mask |= 1 << i; else found.set(key, { label, mask: 1 << i });
      }
    });
    const groups = new Map(), ordered = [];
    for (const { label, mask } of found.values()) {
      const id = [1, 2, 3].filter((k) => mask & (1 << (k - 1))).join("");
      groups.set(id, (groups.get(id) ?? 0) + 1);
      ordered.push({ label, id });
    }

    const names = [0, 1, 2].map((i) => listName(o, i));
    const active = activeLists(lists.map((l) => l.items.size));
    const lay = layout(active);
    const shown = lay.regions.map((g) => {
      const n = groups.get(g.id) ?? 0;
      return { id: g.id, count: n, title: `${describe(g.id, names, active.length)}: ${items(n)}` };
    });
    // Only regions that are drawn can stay selected. The regions do not overlap, so no item shows twice.
    const picked = shown.filter((g) => selected.includes(g.id));
    const ids = new Set(picked.map((g) => g.id));
    const listed = ordered.filter((x) => ids.has(x.id)).map((x) => x.label);

    let info = "Click a region of the diagram to list its items.";
    if (!found.size) info = "Paste two or three lists to compare them.";
    else if (picked.length === 1) info = picked[0].title;
    else if (picked.length) info = `${picked.length} regions: ${items(listed.length)}`;

    return {
      text: picked.length ? toText([listed], resolveOutDelim(o)) : "",
      info,
      warn: "",
      view: {
        active,
        selected: picked.map((g) => g.id),
        regions: shown,
        sets: active.map((i) => ({ idx: i, name: names[i], total: lists[i].items.size })),
        lists: lists.map((l) => ({ count: l.items.size, repeats: l.repeats, delim: l.delim })),
      },
    };
  },
};
