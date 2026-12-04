// UI shell: tabs (all tools share one input box), auto-built option controls, live conversion, copy and paste.
import tools from "./tools/index.js";
import { UserError, pickCol, detectDelimiter, delimLabel, decodeBytes, parseVersion } from "./core.js";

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
let pending = false, justPasted = false;
let themeMode = saved.theme || "auto";

const inp = $("in"), out = $("out"), status = $("status");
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

// Option controls are built from the tool definition.
function buildOptions() {
  const box = $("options");
  box.replaceChildren();
  controls = {};
  const o = opts[tool.id];
  for (const d of tool.options) {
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
      o[d.id] = d.type === "checkbox" ? el.checked : d.type === "number" ? (el.valueAsNumber || d.default) : el.value;
      persist(); schedule();
    });
    controls[d.id] = { d, wrap, el, key: null };
    box.append(wrap);
  }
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
}

// Set tab stops to the widest cell, so tab-separated columns line up in the boxes.
// Only the first 2000 lines count, and cells over 40 characters stay unaligned.
function fitTabs(el) {
  let max = -1;
  for (const line of el.value.split("\n", 2000)) {
    if (!line.includes("\t")) continue;
    const cells = line.split("\t");
    for (let i = 0; i < cells.length - 1; i++) if (cells[i].length > max) max = cells[i].length;
  }
  el.style.tabSize = max < 0 ? "" : Math.min(Math.max(max + 2, 4), 40);
}

function convert() {
  refreshOptions();
  const lines = inp.value === "" ? 0 : inp.value.replace(/\n$/, "").split("\n").length;
  const o = opts[tool.id], info = source ? [source] : [];
  if (lines) info.push(`${lines} line${lines === 1 ? "" : "s"}`);
  if (lines && o.inDelim === "auto") info.push(`detected: ${delimLabel(detectDelimiter(inp.value))}`);
  $("inInfo").textContent = info.join(" - ");
  let res;
  if (inp.value.trim() === "") res = { text: "", info: "Paste data on the left to convert it.", warn: "" };
  else {
    try { res = tool.run(inp.value, opts[tool.id]); }
    catch (e) {
      if (!(e instanceof UserError)) console.error(e);
      res = { text: "", warn: e instanceof UserError ? e.message : "Unexpected error: " + e.message };
    }
  }
  out.value = res.text;
  fitTabs(inp); fitTabs(out); updateDownload();
  status.textContent = res.warn || res.info || "";
  status.classList.toggle("warn", !!res.warn);
  if (justPasted && $("auto").checked && res.text) copy();
  justPasted = false;
}

function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; convert(); });
}

// Input history: snapshots of the text, so the buttons and Ctrl+Z work the same on every device.
// Fast typing merges into one step. Only the last 100 steps (about 20 MB of text) are kept.
const hist = { stack: [{ t: "", s: "" }], at: 0, typedAt: 0 };
let source = "";

function record(typing) {
  const top = hist.stack[hist.at];
  if (inp.value === top.t) return;
  const step = { t: inp.value, s: source }, now = Date.now();
  if (typing && hist.at > 0 && now - hist.typedAt < 1000) hist.stack[hist.at] = step;
  else { hist.stack.splice(hist.at + 1, Infinity, step); hist.at++; }
  hist.typedAt = typing ? now : 0;
  const size = () => hist.stack.reduce((n, x) => n + x.t.length, 0);
  while (hist.stack.length > 2 && (hist.stack.length > 100 || size() > 2e7)) { hist.stack.shift(); hist.at--; }
  updateHistory();
}

function updateHistory() {
  $("undo").disabled = hist.at === 0;
  $("redo").disabled = hist.at === hist.stack.length - 1;
}

function step(delta) {
  const at = hist.at + delta;
  if (at < 0 || at >= hist.stack.length) return;
  hist.at = at; hist.typedAt = 0;
  ({ t: inp.value, s: source } = hist.stack[at]);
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

// Download the output. The extension follows the output delimiter: tab .tsv, comma or semicolon .csv, else .txt.
function downloadName() {
  const ext = { tab: "tsv", comma: "csv", semicolon: "csv" }[opts[tool.id].outDelim] ?? "txt";
  return `${(source || "clipconvert").replace(/\.[^.]*$/, "")}-converted.${ext}`;
}
function updateDownload() {
  const btn = $("download");
  btn.disabled = out.value === "";
  btn.title = btn.disabled ? "Download the output" : `Download ${downloadName()}`;
}
function download() {
  const text = out.value.endsWith("\n") ? out.value : out.value + "\n";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = downloadName();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function copy() {
  const btn = $("copy");
  try { await navigator.clipboard.writeText(out.value); }
  catch { out.select(); document.execCommand("copy"); }
  btn.textContent = "Copied";
  setTimeout(() => { btn.textContent = "Copy"; }, 1200);
}

// Wire up
const TYPING = ["insertText", "deleteContentBackward", "deleteContentForward"];
inp.addEventListener("input", (e) => { record(TYPING.includes(e.inputType)); schedule(); });
inp.addEventListener("beforeinput", (e) => {
  if (e.inputType === "historyUndo" || e.inputType === "historyRedo") { e.preventDefault(); step(e.inputType === "historyUndo" ? -1 : 1); }
});
// Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y work anywhere, except when editing the output or an option field.
addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target === out || e.target.matches?.("input[type=text], input[type=number]")) return;
  const k = e.key.toLowerCase();
  if (k === "z" || (k === "y" && !e.metaKey)) { e.preventDefault(); step(k === "z" && !e.shiftKey ? -1 : 1); }
});
$("undo").addEventListener("click", () => step(-1));
$("redo").addEventListener("click", () => step(1));
out.addEventListener("input", () => { fitTabs(out); updateDownload(); });
inp.addEventListener("paste", () => { justPasted = true; });
$("copy").addEventListener("click", copy);
$("download").addEventListener("click", download);
$("auto").addEventListener("change", persist);
$("useAsInput").addEventListener("click", () => setInput(out.value));
$("clear").addEventListener("click", () => setInput(""));
$("example").addEventListener("click", () => {
  const ex = tool.example;
  setInput(typeof ex === "function" ? ex(opts[tool.id]) : ex);
});
$("paste").addEventListener("click", async () => {
  try { const text = await navigator.clipboard.readText(); justPasted = true; setInput(text); }
  catch { status.textContent = "Clipboard access was blocked. Click in the input box and press Ctrl+V."; status.classList.add("warn"); }
});
addEventListener("hashchange", () => select(location.hash.slice(1)));

select(location.hash.slice(1) || saved.tool || tools[0].id);

// Show the project version. It is read from pyproject.toml, so it is set in one place.
fetch("pyproject.toml")
  .then((r) => (r.ok ? r.text() : ""))
  .then((t) => { const v = parseVersion(t); if (v) $("version").textContent = "v" + v; })
  .catch(() => { /* no version line, for example on file:// */ });
