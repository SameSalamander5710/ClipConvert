import test from "node:test";
import assert from "node:assert/strict";
import { createHistory, tabSize, numberValue, downloadName, downloadFile, imageName } from "../assets/state.js";

// A clock we move by hand, to test typing merges.
const clock = () => { let t = 1000; return { now: () => t, tick: (ms) => { t += ms; } }; };

test("history: undo and redo walk through the steps", () => {
  const h = createHistory();
  assert.equal(h.canUndo, false);
  h.record("a", ""); h.record("b", "f.csv");
  assert.deepEqual([h.canUndo, h.canRedo], [true, false]);
  assert.deepEqual(h.undo(), { t: "a", s: "" });
  assert.deepEqual(h.undo(), { t: "", s: "" });
  assert.equal(h.undo(), null);
  assert.deepEqual(h.redo(), { t: "a", s: "" });
  assert.deepEqual(h.redo(), { t: "b", s: "f.csv" });
  assert.equal(h.redo(), null);
});
test("history: a new step after undo cuts the redo steps", () => {
  const h = createHistory();
  h.record("a", ""); h.record("b", ""); h.undo(); h.record("c", "");
  assert.equal(h.canRedo, false);
  assert.equal(h.undo().t, "a");
});
test("history: the same text is not a new step", () => {
  const h = createHistory();
  h.record("a", ""); h.record("a", "x");
  h.undo();
  assert.equal(h.canUndo, false);
});
test("history: fast typing merges, slow typing does not", () => {
  const c = clock(), h = createHistory({ now: c.now });
  h.record("start", "");
  h.record("s", "", true); c.tick(200); h.record("st", "", true); c.tick(200); h.record("sta", "", true);
  assert.equal(h.undo().t, "start");
  const d = createHistory({ now: c.now });
  d.record("a", "", true); c.tick(1500); d.record("ab", "", true);
  assert.equal(d.undo().t, "a");
});
test("history: typing does not merge into a step made by a button", () => {
  const c = clock(), h = createHistory({ now: c.now });
  h.record("loaded", "f.csv"); h.record("loaded!", "f.csv", true);
  assert.equal(h.undo().t, "loaded");
});
test("history: oldest steps go when over the step limit or the size limit", () => {
  const h = createHistory({ limit: 3 });
  for (const t of ["a", "b", "c", "d", "e"]) h.record(t, "");
  assert.equal(h.undo().t, "d");
  assert.equal(h.undo().t, "c");
  assert.equal(h.undo(), null);
  const big = createHistory({ maxChars: 10 });
  big.record("aaaaaa", ""); big.record("bbbbbb", ""); big.record("cccccc", "");
  assert.equal(big.undo().t, "bbbbbb");
  assert.equal(big.undo(), null);
});
test("tabSize follows the widest cell except the last, between 4 and 40", () => {
  assert.equal(tabSize("no tabs here"), "");
  assert.equal(tabSize("abcdef\tx\nab\ty"), 8);
  assert.equal(tabSize("a\tb"), 4);
  assert.equal(tabSize("x".repeat(100) + "\ty"), 40);
  assert.equal(tabSize("a\tVERY LONG LAST CELL HERE"), 4);
});
test("download name: extension from the delimiter, base name from the loaded file", () => {
  assert.equal(downloadName("", "tab"), "clipconvert-converted.tsv");
  assert.equal(downloadName("", "comma"), "clipconvert-converted.csv");
  assert.equal(downloadName("", "semicolon"), "clipconvert-converted.csv");
  assert.equal(downloadName("", "pipe"), "clipconvert-converted.txt");
  assert.equal(downloadName("My data.csv", "tab"), "My data-converted.tsv");
  assert.equal(downloadName("archive.tar.gz", "tab"), "archive.tar-converted.tsv");
});
test("download file: adds a final newline once", () => {
  assert.equal(downloadFile("a\tb", "", "tab").body, "a\tb\n");
  assert.equal(downloadFile("a\tb\n", "", "tab").body, "a\tb\n");
});
test("numberValue: 0 is a value, an empty field gives the default", () => {
  assert.equal(numberValue(0, 3), 0);
  assert.equal(numberValue(7, 3), 7);
  assert.equal(numberValue(NaN, 3), 3);
});

test("diagram file name keeps the loaded name", () => {
  assert.equal(imageName("data.csv", "svg"), "data-venn.svg");
  assert.equal(imageName("", "png"), "clipconvert-venn.png");
});
