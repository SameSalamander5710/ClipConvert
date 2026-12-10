// UI shell: tabs (all tools share one input box), auto-built option controls, live conversion, copy and paste.
import tools from "./tools/index.js";
import { UserError, pickCol, detectDelimiter, delimLabel, decodeBytes, parseVersion } from "./core.js";
import { createHistory, tabSize, numberValue, downloadName, downloadFile } from "./state.js";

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

// Convert on the next frame. A large input (over 200 000 characters) converts at most every 150 ms,
// so typing in it stays smooth while a conversion takes a second.
function schedule() {
  if (pending) return;
  pending = true;
  const go = () => { pending = false; convert(); };
  if (inp.value.length > 200000) setTimeout(go, 150);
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
function download() {
  const { name, body } = downloadFile(out.value, source, opts[tool.id].outDelim);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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
// Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y work anywhere, except when editing the output or an option field.
addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target === out || e.target.matches?.("input[type=text], input[type=number]")) return;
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
