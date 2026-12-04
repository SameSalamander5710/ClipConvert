import test from "node:test";
import assert from "node:assert/strict";
import { cutItem, cutRules } from "../assets/cut.js";

const cut = (s, o, byText = true) => cutItem(s, cutRules(o, byText));
const ITEM = "Fruit-Apple_32";

test("cut by characters: first N and last M", () => {
  assert.deepEqual(cut(ITEM, { first: 5, last: 3 }, false), { head: "Fruit", mid: "-Apple", tail: "_32" });
  assert.deepEqual(cut(ITEM, { first: 5 }, false), { head: "Fruit", mid: "-Apple_32", tail: "" });
  assert.deepEqual(cut(ITEM, { last: 2 }, false), { head: "", mid: "Fruit-Apple_", tail: "32" });
});
test("cut by characters: zero, empty or odd numbers mean no rule", () => {
  assert.deepEqual(cutRules({ first: 0, last: "" }, false), { start: null, end: null });
  assert.deepEqual(cutRules({ first: -2, last: NaN }, false), { start: null, end: null });
  assert.equal(cut(ITEM, {}, false).mid, ITEM);
});
test("cut by characters: head and tail never overlap, emoji stay whole", () => {
  assert.deepEqual(cut("abc", { first: 2, last: 2 }, false), { head: "ab", mid: "", tail: "c" });
  assert.deepEqual(cut("ab", { first: 5 }, false), { head: "ab", mid: "", tail: "" });
  const e = cut("\u{1F600}ab\u{1F600}", { first: 1, last: 1 }, false);
  assert.deepEqual([e.head, e.mid, e.tail], ["\u{1F600}", "ab", "\u{1F600}"]);
});
test("cut by text: removes the text only where the item starts or ends with it", () => {
  assert.deepEqual(cut(ITEM, { startPat: "Frui" }), { head: "Frui", mid: "t-Apple_32", tail: "" });
  assert.deepEqual(cut(ITEM, { endPat: "_32" }), { head: "", mid: "Fruit-Apple", tail: "_32" });
  assert.equal(cut(ITEM, { startPat: "Apple" }).head, "");
  assert.equal(cut(ITEM, { endPat: "Fruit" }).tail, "");
});
test("cut by pattern: *- is the text before the first -, the - stays", () => {
  assert.deepEqual(cut(ITEM, { startPat: "*-" }), { head: "Fruit", mid: "-Apple_32", tail: "" });
  assert.deepEqual(cut(ITEM, { startPat: "*-", include: true }), { head: "Fruit-", mid: "Apple_32", tail: "" });
});
test("cut by pattern: _* is the text after the last _, the _ stays", () => {
  assert.deepEqual(cut(ITEM, { endPat: "_*" }), { head: "", mid: "Fruit-Apple_", tail: "32" });
  assert.deepEqual(cut(ITEM, { endPat: "_*", include: true }), { head: "", mid: "Fruit-Apple", tail: "_32" });
});
test("cut by pattern: the first marker counts at the start, the last at the end", () => {
  assert.equal(cut("a-it-b-it-c", { startPat: "*it-" }).head, "a-");
  assert.equal(cut("Fruit-Apple", { startPat: "*it-" }).head, "Fru");
  assert.equal(cut("a-it-b-it-c", { endPat: "it-*" }).tail, "c");
});
test("cut by pattern: no marker means no match", () => {
  assert.deepEqual(cut(ITEM, { startPat: "*#", endPat: "#*" }), { head: "", mid: ITEM, tail: "" });
});
test("cut by pattern: marker at the very edge selects nothing, and ends cannot overlap", () => {
  assert.equal(cut("-Apple", { startPat: "*-" }).head, "");
  const o = cut("a-b", { startPat: "*-", endPat: "-*", include: true });
  assert.deepEqual([o.head, o.mid, o.tail], ["a-", "", "b"]);
});
test("cut: \\t in a pattern means a tab", () => {
  assert.equal(cut("a\tb", { startPat: "*\\t" }).head, "a");
});
test("cut: a misplaced * gives a clear error", () => {
  assert.throws(() => cutRules({ startPat: "a*b" }, true), /first character/);
  assert.throws(() => cutRules({ startPat: "x*" }, true), /first character/);
  assert.throws(() => cutRules({ endPat: "*x" }, true), /last character/);
  assert.throws(() => cutRules({ startPat: "*" }, true), /marker text/);
});
