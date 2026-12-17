// UI shell: tabs (all tools share one input box), auto-built option controls, live conversion, copy and paste.
// The Venn tab (tool.lists) adds two more input boxes and a clickable diagram.
import tools from "./tools/index.js";
import { UserError, pickCol, detectDelimiter, delimLabel, decodeBytes, parseVersion } from "./core.js";
import { layout, listName, shortName, vennSvg, WIDTH } from "./tools/venn.js";
import { createHistory, tabSize, numberValue, downloadName, downloadFile, imageName } from "./state.js";

const $ = (id) => document.getElementById(id);
const KEY = "clipconvert.v1";
const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } },
};

const saved = store.get();
const opts = saved.opts || {};
let tool = tools[0];
let controls = {};
let fieldsBox = null, checksBox = null;
let pending = false, justPasted = false;
let selected = [], vennView = null;   // Venn tab: the regions whose items show in the output, and the last diagram
let themeMode = saved.theme || "auto";

const inp = $("in"), out = $("out"), status = $("status");
// The input boxes. List 1 is the shared input box, lists 2 and 3 only show on the Venn tab.
const lists = [1, 2, 3].map((n) => {
  const sfx = n === 1 ? "" : String(n);
  return { box: $("in" + sfx), label: $("inLabel" + sfx), info: $("inInfo" + sfx) };
});
$("auto").checked = !!saved.auto;

const persist = () => {
  const clean = {};
  for (const t of tools) {
    clean[t.id] = {};
    for (const d of t.options) if (d.type !== "column" && opts[t.id]?.[d.id] !== undefined) clean[t.id][d.id] = opts[t.id][d.id];
  }
  store.set({ tool: tool.id, opts: clean, auto: $("auto").checked, theme: themeMode });
};

// Theme: auto follows the system, light and dark are fixed by data-theme on <html>.
function applyTheme(mode) {
  themeMode = mode;
  if (mode === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
  for (const b of $("theme").children) b.setAttribute("aria-pressed", String(b.dataset.theme === mode));
}
$("theme").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) { applyTheme(b.dataset.theme); persist(); }
});
applyTheme(themeMode);

// Tabs
const tabs = $("tabs");
for (const t of tools) {
  const b = document.createElement("button");
  b.className = "tab"; b.type = "button"; b.id = "tab-" + t.id;
  b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "panel");
  b.innerHTML = `${t.name}<small></small>`;
  b.querySelector("small").textContent = t.short;
  b.addEventListener("click", () => select(t.id));
  tabs.append(b);
}

function select(id) {
  if (!tools.some((t) => t.id === id)) id = tools[0].id;
  tool = tools.find((t) => t.id === id);
  opts[tool.id] ||= {};
  for (const d of tool.options) if (opts[tool.id][d.id] === undefined) opts[tool.id][d.id] = d.default;
  for (const b of tabs.children) {
    const on = b.id === "tab-" + id;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $("panel").setAttribute("aria-labelledby", "tab-" + id);
  $("title").textContent = tool.name;
  $("blurb").textContent = tool.blurb;
  $("panes").classList.toggle("venn", !!tool.lists);
  for (const el of document.querySelectorAll(".venn-only")) el.hidden = !tool.lists;
  if (!tool.lists) lists[0].label.textContent = "Input";
  if (location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
  buildOptions();
  convert();
  persist();
}

// Arrow keys, Home and End move between tabs (ARIA tabs pattern).
tabs.addEventListener("keydown", (e) => {
  const i = tools.indexOf(tool);
  const next = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tools.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  select(tools[(next + tools.length) % tools.length].id);
  $("tab-" + tool.id).focus();
});

// Option controls are built from the tool definition. The delimiters sit in their own column on the
// left; the other fields come first on the right, then the checkboxes in a second row.
function buildOptions() {
  const box = $("options");
  box.replaceChildren();
  controls = {};
  const o = opts[tool.id];

  const delims = document.createElement("div");
  delims.className = "delims";
  fieldsBox = document.createElement("div");
  fieldsBox.className = "fields";
  checksBox = document.createElement("div");
  checksBox.className = "checks";
  const others = document.createElement("div");
  others.className = "others";
  others.append(fieldsBox, checksBox);
  box.append(delims, others);

  const byId = new Map(tool.options.map((d) => [d.id, d]));
  // The left column always shows an input and an output delimiter. A tool with a fixed input,
  // such as a column, shows a disabled "Column" picker.
  const inSel = byId.get("inDelim");
  if (inSel) {
    delims.append(control(inSel, o));
    if (byId.has("inCustom")) delims.append(control(byId.get("inCustom"), o));
  } else delims.append(fixedColumn());
  const outSel = byId.get("outDelim");
  if (outSel) {
    delims.append(control(outSel, o));
    if (byId.has("outCustom")) delims.append(control(byId.get("outCustom"), o));
  }

  const skip = new Set(["inDelim", "inCustom", "outDelim", "outCustom"]);
  const rest = tool.options.filter((d) => !skip.has(d.id));
  for (const d of rest) if (d.type !== "checkbox") fieldsBox.append(control(d, o));
  for (const d of rest) if (d.type === "checkbox") checksBox.append(control(d, o));
}

// A disabled picker for a tool whose input is one column.
function fixedColumn() {
  const wrap = document.createElement("label");
  wrap.className = "opt";
  const cap = document.createElement("span"); cap.textContent = "Input delimiter";
  const el = document.createElement("select"); el.disabled = true;
  el.append(new Option("Column", "newline"));
  wrap.append(cap, el);
  return wrap;
}

// Build one option control and wire it to the stored settings.
function control(d, o) {
  const wrap = document.createElement("label");
  wrap.className = "opt";
  let el;
  if (d.type === "checkbox") {
    el = document.createElement("input"); el.type = "checkbox"; el.checked = !!o[d.id];
    wrap.classList.add("check"); wrap.append(el, d.label);
  } else {
    const cap = document.createElement("span"); cap.textContent = d.label;
    if (d.type === "text" || d.type === "number") {
      el = document.createElement("input"); el.type = d.type; el.value = o[d.id] ?? "";
      if (d.min !== undefined) el.min = d.min;
    } else {
      el = document.createElement("select");
      if (d.type === "select") fill(el, d.choices, o[d.id]);
    }
    wrap.append(cap, el);
  }
  if (d.placeholder) el.placeholder = d.placeholder;
  if (d.title) wrap.title = d.title;
  el.addEventListener("input", () => {
    o[d.id] = d.type === "checkbox" ? el.checked : d.type === "number" ? numberValue(el.valueAsNumber, d.default) : el.value;
    persist(); schedule();
  });
  controls[d.id] = { d, wrap, el, key: null };
  return wrap;
}

function fill(el, choices, value) {
  el.replaceChildren(...choices.map(([v, label]) => new Option(label, v)));
  el.value = value;
}

// Update column pickers from the input header, and hide options that do not apply.
function refreshOptions() {
  const o = opts[tool.id];
  let names = [];
  try { if (tool.columns) names = tool.columns(inp.value, o); } catch { /* bad delimiter setting */ }
  for (const c of Object.values(controls)) {
    if (c.d.type !== "column") continue;
    const key = names.join("\u0001");
    if (c.key !== key) {
      const choices = names.map((n, i) => [String(i), n]);
      if (c.d.allowNone) choices.unshift(["", c.d.noneLabel || "(none)"]);
      c.el.replaceChildren(...choices.map(([v, l]) => new Option(l, v)));
      c.key = key;
    }
    if (!names.length) continue;
    let i = pickCol(o[c.d.id] ?? c.d.default, names.length, c.d.default);
    if (i < 0 && !c.d.allowNone) i = pickCol(c.d.default, names.length);
    c.el.value = i < 0 ? "" : String(i);
    // Not stored: until you pick a column, the picker keeps following its default as the input changes.
  }
  for (const c of Object.values(controls)) c.wrap.hidden = c.d.showIf ? !c.d.showIf(o) : false;
  if (fieldsBox) fieldsBox.hidden = ![...fieldsBox.children].some((c) => !c.hidden);
  if (checksBox) checksBox.hidden = ![...checksBox.children].some((c) => !c.hidden);
}

// Tab stops follow the widest cell, so tab-separated columns line up in the boxes.
function fitTabs(el) { el.style.tabSize = tabSize(el.value); }

function convert() {
  refreshOptions();
  const res = tool.lists ? convertLists() : convertText();
  out.value = res.text;
  for (const l of lists) fitTabs(l.box);
  fitTabs(out); updateDownload();
  status.textContent = res.warn || res.info || "";
  status.classList.toggle("warn", !!res.warn);
  if (justPasted && $("auto").checked && res.text) copy();
  justPasted = false;
}

// Run the tool. A bad setting shows as a warning, not as an error.
function safeRun(...args) {
  try { return tool.run(...args); }
  catch (e) {
    if (!(e instanceof UserError)) console.error(e);
    return { text: "", warn: e instanceof UserError ? e.message : "Unexpected error: " + e.message };
  }
}

function convertText() {
  const lines = inp.value === "" ? 0 : inp.value.replace(/\n$/, "").split("\n").length;
  const o = opts[tool.id], info = source ? [source] : [];
  if (lines) info.push(`${lines} line${lines === 1 ? "" : "s"}`);
  if (lines && o.inDelim === "auto") info.push(`detected: ${delimLabel(detectDelimiter(inp.value))}`);
  $("inInfo").textContent = info.join(" - ");
  if (inp.value.trim() === "") return { text: "", info: "Paste data on the left to convert it.", warn: "" };
  return safeRun(inp.value, o);
}

// Venn tab: the tool reads all the lists and lists the items of the chosen regions.
function convertLists() {
  const o = opts[tool.id];
  const res = safeRun(lists.map((l) => l.box.value), o, selected);
  const view = res.view || null;
  if (view) selected = view.selected;
  vennView = view;
  drawVenn(view);
  const saveable = !!view && view.sets.some((s) => s.total);
  $("saveSvg").disabled = $("savePng").disabled = !saveable;
  lists.forEach((l, i) => {
    l.label.textContent = listName(o, i);
    const n = view?.lists[i];
    const info = i === 0 && source ? [source] : [];
    if (n) {
      info.push(`${n.count} item${n.count === 1 ? "" : "s"}`);
      if (n.repeats) info.push(`${n.repeats} repeated`);
      if (n.count && o.inDelim === "auto") info.push(`detected: ${delimLabel(n.delim)}`);
    }
    l.info.textContent = info.join(" - ");
  });
  return res;
}

// The diagram is built once for each set of circles. After that only the texts and the marks change,
// so a key press on a region does not lose the focus.
let vennKey = "";
function vennMarkup(lay) {
  const { r, circles, regions, names, height } = lay;
  const ring = (c) => `M${c.x - r} ${c.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  let defs = "", fills = "", rings = "", areas = "", counts = "", labels = "";
  circles.forEach((c, p) => {
    defs += `<clipPath id="vin${p}"><path d="${ring(c)}"/></clipPath>`
      + `<clipPath id="vout${p}"><path clip-rule="evenodd" d="M0 0H${WIDTH}V${height}H0z${ring(c)}"/></clipPath>`;
    fills += `<path class="fill s${c.idx + 1}" d="${ring(c)}"/>`;
    rings += `<path class="ring s${c.idx + 1}" d="${ring(c)}"/>`;
    labels += `<text class="name s${c.idx + 1}" x="${names[p][0]}" y="${names[p][1]}" text-anchor="${names[p][2]}"></text>`;
  });
  // A region is the rectangle clipped by every circle it is in, and by the outside of every other circle.
  for (const g of regions) {
    const clips = circles.map((_, p) => `${g.pos.includes(p) ? "vin" : "vout"}${p}`);
    areas += `<g class="area" data-id="${g.id}" role="button" tabindex="0" aria-pressed="false"><title></title>`
      + clips.map((id) => `<g clip-path="url(#${id})">`).join("") + `<rect width="${WIDTH}" height="${height}"/>`
      + "</g>".repeat(clips.length) + "</g>";
    counts += `<text class="n" data-id="${g.id}" x="${g.x.toFixed(1)}" y="${g.y.toFixed(1)}"></text>`;
  }
  return `<defs>${defs}</defs>${fills}${areas}${rings}${counts}${labels}`;
}

// view is null when the tool gave an error: the diagram stays, the numbers go.
function drawVenn(view) {
  const svg = $("venn");
  const lay = layout(view ? view.active : [0, 1, 2]);
  const key = lay.circles.map((c) => c.idx).join();
  if (key !== vennKey) {
    svg.setAttribute("viewBox", `0 0 ${WIDTH} ${lay.height}`);
    svg.innerHTML = vennMarkup(lay);
    vennKey = key;
  }
  const byId = new Map((view?.regions ?? []).map((g) => [g.id, g]));
  for (const a of svg.querySelectorAll(".area")) {
    a.firstChild.textContent = byId.get(a.dataset.id)?.title ?? "";
    a.setAttribute("aria-pressed", String(!!view && view.selected.includes(a.dataset.id)));
  }
  for (const t of svg.querySelectorAll(".n")) {
    const g = byId.get(t.dataset.id);
    t.textContent = g ? g.count : "-";
    t.classList.toggle("zero", !!g && g.count === 0);
    t.classList.toggle("sel", !!view && view.selected.includes(t.dataset.id));
  }
  svg.querySelectorAll(".name").forEach((t, p) => {
    const s = view?.sets[p];
    t.textContent = s ? `${shortName(s.name)} (${s.total})` : "";
  });
}

// A plain click picks one region (a second click clears it). With Shift, Ctrl or Cmd, or with
// "Select several" ticked, a click adds the region to the others or takes it out again.
function pickRegion(id, add) {
  const has = selected.includes(id);
  if (add || $("multi").checked) selected = has ? selected.filter((x) => x !== id) : [...selected, id];
  else selected = has && selected.length === 1 ? [] : [id];
  convert();
}
const adds = (e) => e.shiftKey || e.ctrlKey || e.metaKey;
$("venn").addEventListener("click", (e) => {
  const a = e.target.closest(".area");
  if (a) pickRegion(a.dataset.id, adds(e));
});
$("venn").addEventListener("keydown", (e) => {
  const a = e.target.closest(".area");
  if (a && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickRegion(a.dataset.id, adds(e)); }
});
$("selAll").addEventListener("click", () => { selected = (vennView?.regions ?? []).map((g) => g.id); convert(); });
$("selNone").addEventListener("click", () => { selected = []; convert(); });

// Save the diagram. SVG is the text of vennSvg(), PNG is the same picture drawn on a canvas.
// The background and the width come from the options.
const saveLook = () => ({ background: opts.venn.saveBg, width: Number(opts.venn.saveWidth) });
$("saveSvg").addEventListener("click", () => {
  saveBlob(new Blob([vennSvg(vennView, saveLook())], { type: "image/svg+xml;charset=utf-8" }), imageName(source, "svg"));
});
$("savePng").addEventListener("click", () => {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    canvas.toBlob((b) => b && saveBlob(b, imageName(source, "png")), "image/png");
  };
  img.onerror = () => { status.textContent = "Could not make the PNG. Try a smaller width, or save the SVG."; status.classList.add("warn"); };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(vennSvg(vennView, saveLook()));
});

// Convert on the next frame. A large input (over 200 000 characters, all lists together) converts at most every 150 ms,
// so typing in it stays smooth while a conversion takes a second.
function schedule() {
  if (pending) return;
  pending = true;
  const go = () => { pending = false; convert(); };
  const size = tool.lists ? lists.reduce((n, l) => n + l.box.value.length, 0) : inp.value.length;
  if (size > 200000) setTimeout(go, 150);
  else requestAnimationFrame(go);
}

// Input history (see state.js): the buttons and Ctrl+Z work the same on every device.
const hist = createHistory();
let source = "";

function record(typing) {
  hist.record(inp.value, source, typing);
  updateHistory();
}

function updateHistory() {
  $("undo").disabled = !hist.canUndo;
  $("redo").disabled = !hist.canRedo;
}

function step(delta) {
  const s = delta < 0 ? hist.undo() : hist.redo();
  if (!s) return;
  ({ t: inp.value, s: source } = s);
  convert(); updateHistory();
}

function setInput(text, from = "") {
  inp.value = text; source = from;
  record(false); convert();
}

// Load a file into the input. A drop works anywhere on the page, so a miss never opens the file in the tab.
async function loadFile(file) {
  const warn = (msg) => { status.textContent = msg; status.classList.add("warn"); };
  if (file.size > 50e6) return warn(`${file.name} is larger than 50 MB.`);
  const text = decodeBytes(await file.arrayBuffer());
  if (text.includes("\u0000")) return warn(`${file.name} does not look like a text file.`);
  setInput(text, file.name);
}
$("open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", (e) => {
  if (e.target.files[0]) loadFile(e.target.files[0]);
  e.target.value = "";   // so the same file can be opened again
});
const dropPane = inp.closest(".pane");
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
let dragDepth = 0;
addEventListener("dragenter", (e) => { if (hasFiles(e)) { dragDepth++; dropPane.classList.add("drop"); } });
addEventListener("dragleave", (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; dropPane.classList.remove("drop"); } });
addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; dropPane.classList.remove("drop");
  if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
});

// Download the output. The name and the extension come from state.js.
const currentName = () => downloadName(source, opts[tool.id].outDelim);
function updateDownload() {
  const btn = $("download");
  btn.disabled = out.value === "";
  btn.title = btn.disabled ? "Download the output" : `Download ${currentName()}`;
}
function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function download() {
  const { name, body } = downloadFile(out.value, source, opts[tool.id].outDelim);
  saveBlob(new Blob([body], { type: "text/plain;charset=utf-8" }), name);
}

let copyTimer = 0;
async function copy() {
  const btn = $("copy");
  try { await navigator.clipboard.writeText(out.value); }
  catch { out.select(); document.execCommand("copy"); }
  btn.textContent = "Copied";
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { btn.textContent = "Copy"; }, 1200);
}

// Wire up
const TYPING = ["insertText", "deleteContentBackward", "deleteContentForward"];
inp.addEventListener("input", (e) => { record(TYPING.includes(e.inputType)); schedule(); });
inp.addEventListener("beforeinput", (e) => {
  if (e.inputType === "historyUndo" || e.inputType === "historyRedo") { e.preventDefault(); step(e.inputType === "historyUndo" ? -1 : 1); }
});
// Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y work anywhere, except when editing the output, lists 2 and 3 or an option field.
addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target === out || lists.slice(1).some((l) => l.box === e.target)
    || e.target.matches?.("input[type=text], input[type=number]")) return;
  const k = e.key.toLowerCase();
  if (k === "z" || (k === "y" && !e.metaKey)) { e.preventDefault(); step(k === "z" && !e.shiftKey ? -1 : 1); }
});
$("undo").addEventListener("click", () => step(-1));
$("redo").addEventListener("click", () => step(1));
out.addEventListener("input", () => {
  fitTabs(out); updateDownload();
  status.textContent = "Edited by hand. A change to the input or the options will replace it.";
  status.classList.add("warn");
});
inp.addEventListener("paste", () => { justPasted = true; });
$("copy").addEventListener("click", copy);
$("download").addEventListener("click", download);
$("auto").addEventListener("change", persist);
$("useAsInput").addEventListener("click", () => setInput(out.value, source));
$("clear").addEventListener("click", () => setInput(""));
for (const id of ["example", "example2"]) $(id).addEventListener("click", () => {
  let ex = tool.example;
  if (typeof ex === "function") ex = ex(opts[tool.id]);
  // A tool with more lists gives an array: list 1 goes in the shared input box.
  if (Array.isArray(ex)) { lists.slice(1).forEach((l, i) => { l.box.value = ex[i + 1] ?? ""; }); ex = ex[0]; }
  setInput(ex);
});
async function pasteFrom(set) {
  try { set(await navigator.clipboard.readText()); }
  catch { status.textContent = "Clipboard access was blocked. Click in the input box and press Ctrl+V."; status.classList.add("warn"); }
}
$("paste").addEventListener("click", () => pasteFrom((text) => { justPasted = true; setInput(text); }));
// Lists 2 and 3 (Venn tab) have no history and no file button: just paste, clear and type.
lists.slice(1).forEach(({ box }, i) => {
  $("paste" + (i + 2)).addEventListener("click", () => pasteFrom((text) => { box.value = text; convert(); }));
  $("clear" + (i + 2)).addEventListener("click", () => { box.value = ""; convert(); });
  box.addEventListener("input", schedule);
});
addEventListener("hashchange", () => select(location.hash.slice(1)));

select(location.hash.slice(1) || saved.tool || tools[0].id);

// Show the project version. It is read from pyproject.toml, so it is set in one place.
fetch("pyproject.toml")
  .then((r) => (r.ok ? r.text() : ""))
  .then((t) => { const v = parseVersion(t); if (v) $("version").textContent = "v" + v; })
  .catch(() => { /* no version line, for example on file:// */ });
