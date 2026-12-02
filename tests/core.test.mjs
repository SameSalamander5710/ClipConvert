import test from "node:test";
import assert from "node:assert/strict";
import { parse, toText, detectDelimiter, WS, pickCol } from "../assets/core.js";

test("parse handles quotes, embedded delimiters and newlines", () => {
  assert.deepEqual(parse('a,"b,c","d ""x"" e"\n1,2,3', ","), [["a", "b,c", 'd "x" e'], ["1", "2", "3"]]);
  assert.deepEqual(parse('"a\nb"\tc', "\t"), [["a\nb", "c"]]);
});
test("a mid-cell quote is literal", () => {
  assert.deepEqual(parse('5" pipe\tx', "\t"), [['5" pipe', "x"]]);
});
test("parse trims trailing empty rows and handles CRLF", () => {
  assert.deepEqual(parse("a\tb\r\n1\t2\r\n\r\n", "\t"), [["a", "b"], ["1", "2"]]);
});
test("whitespace delimiter", () => {
  assert.deepEqual(parse("a   b  c\n1 2 3", WS), [["a", "b", "c"], ["1", "2", "3"]]);
});
test("toText quotes only when needed", () => {
  assert.equal(toText([["a", "b,c", 'x"y']], ","), 'a,"b,c","x""y"');
  assert.equal(toText([["a", "b,c"]], "\t"), "a\tb,c");
});
test("detectDelimiter", () => {
  assert.equal(detectDelimiter("a\tb\n1\t2"), "\t");
  assert.equal(detectDelimiter("a;b\n1,5;2"), ";");
  assert.equal(detectDelimiter("a, b, c, d"), ",");
  assert.equal(detectDelimiter("a b c\n1 2 3"), WS);
  assert.equal(detectDelimiter("single"), "\t");
});
test("pickCol", () => {
  assert.equal(pickCol("last", 4), 3);
  assert.equal(pickCol("none", 4), -1);
  assert.equal(pickCol("9", 4, "first"), 0);
  assert.equal(pickCol("2", 4), 2);
});
