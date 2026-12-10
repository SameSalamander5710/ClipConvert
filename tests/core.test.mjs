import test from "node:test";
import assert from "node:assert/strict";
import { parse, toText, detectDelimiter, delimLabel, decodeBytes, parseVersion, peek, WS, WS2, pickCol } from "../assets/core.js";

test("parse handles quotes, embedded delimiters and newlines", () => {
  assert.deepEqual(parse('a,"b,c","d ""x"" e"\n1,2,3', ","), [["a", "b,c", 'd "x" e'], ["1", "2", "3"]]);
  assert.deepEqual(parse('"a\nb"\tc', "\t"), [["a\nb", "c"]]);
});
test("spaces before an opening quote are skipped", () => {
  assert.deepEqual(parse('"a", "b",  "c, d"', ","), [["a", "b", "c, d"]]);
  assert.deepEqual(parse('"a" ; "b"', ";"), [["a ", "b"]]);
  assert.deepEqual(parse('"a", "b"', ", "), [["a", "b"]]);
  assert.deepEqual(parse('a,  "b', ","), [["a", "b"]]);
});
test("a space delimiter is not skipped as a space before a quote", () => {
  assert.deepEqual(parse('a  "b"', " "), [["a", "", "b"]]);
});
test("spaces before a quote stay when quotes are off", () => {
  assert.deepEqual(parse('"a", "b"', ",", false), [['"a"', ' "b"']]);
});
test("a mid-cell quote is literal", () => {
  assert.deepEqual(parse('5" pipe\tx', "\t"), [['5" pipe', "x"]]);
});
test("a leading BOM is dropped, so header names match", () => {
  assert.deepEqual(parse("\uFEFFgroup\tvalue\nA\t1", "\t")[0], ["group", "value"]);
  assert.deepEqual(parse("\uFEFFa b", WS), [["a", "b"]]);
  assert.equal(detectDelimiter("\uFEFFa;b\n1;2"), ";");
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
test("parse without quotes keeps quotes as characters", () => {
  assert.deepEqual(parse('"apple",\n"banana",', "\n", false), [['"apple",'], ['"banana",']]);
  assert.deepEqual(parse('"a\n"b', "\n", false), [['"a'], ['"b']]);
  assert.deepEqual(parse('"a,b",c', ",", false), [['"a', 'b"', "c"]]);
  assert.deepEqual(parse('"a b" c', WS, false), [['"a', 'b"', "c"]]);
});
test("2+ spaces splits aligned columns and keeps single spaces in a cell", () => {
  assert.deepEqual(parse("group  value\nDrug A  4.2\n  Control   5.1", WS2), [["group", "value"], ["Drug A", "4.2"], ["Control", "5.1"]]);
  assert.deepEqual(parse("a b  c\td", WS2), [["a b", "c", "d"]]);
  assert.deepEqual(parse("one cell only", WS2), [["one cell only"]]);
  assert.equal(delimLabel(WS2), "2+ spaces");
});
test("whitespace delimiter keeps quoted cells together", () => {
  assert.deepEqual(parse('"a b" c "d ""x"""\n1 2 3', WS), [["a b", "c", 'd "x"'], ["1", "2", "3"]]);
  assert.deepEqual(parse('5" pipe x', WS), [['5"', "pipe", "x"]]);
});
test("detectDelimiter ignores delimiters inside quotes", () => {
  assert.equal(detectDelimiter('a,"b;c"\nd,"e;f"'), ",");
  assert.equal(detectDelimiter('"x\ty"\t1\n"z\tw"\t2'), "\t");
});
test("detectDelimiter sees through quoted cells that run over several lines", () => {
  assert.equal(detectDelimiter('"Hello, big, world\nfoo"\tx\n"a, b, c\nd"\ty'), "\t");
  assert.equal(detectDelimiter('"a;b\nc;d";1,5\n"e;f\ng";2,5'), ";");
});
test("detectDelimiter leaves a quote inside a cell alone", () => {
  assert.equal(detectDelimiter('5" pipe;7" tube;a\nplain;b;c'), ";");
  assert.equal(detectDelimiter('5" a,b,c\t7" d,e,f\n1\t2'), "\t");
});
test("detectDelimiter finds spaces when cells are quoted", () => {
  assert.equal(detectDelimiter('"a b" c\n"d e" f'), WS);
  assert.equal(detectDelimiter('"1" "x y" 3'), WS);
});
test("detectDelimiter finds aligned columns when every line has a gap of 2+ spaces", () => {
  assert.equal(detectDelimiter("   group  value\n1  Drug A  4.2\n2  Drug B  5.1"), WS2);
  assert.equal(detectDelimiter("group  value\nDrug A 4.2"), WS);
  assert.equal(detectDelimiter("a b\nc d"), WS);
});
test("detectDelimiter splits on spaces only when every line has spaces", () => {
  assert.equal(detectDelimiter("apple pie\nbanana"), "\t");
  assert.equal(detectDelimiter("a b c\n1 2"), WS);
  assert.equal(detectDelimiter(""), "\t");
});
test("detectDelimiter", () => {
  assert.equal(detectDelimiter("a\tb\n1\t2"), "\t");
  assert.equal(detectDelimiter("a;b\n1,5;2"), ";");
  assert.equal(detectDelimiter("a, b, c, d"), ",");
  assert.equal(detectDelimiter("a b c\n1 2 3"), WS);
  assert.equal(detectDelimiter("single"), "\t");
});
test("delimLabel names the detected delimiter", () => {
  assert.equal(delimLabel(detectDelimiter("a;b\n1;2")), "Semicolon");
  assert.equal(delimLabel(detectDelimiter("a b\n1 2")), "Space(s)");
  assert.equal(delimLabel("\t"), "Tab");
});
test("decodeBytes reads UTF-8, drops a BOM and falls back to Windows-1252", () => {
  assert.equal(decodeBytes(Buffer.from("\ufeffM\u00fcller;1", "utf8")), "M\u00fcller;1");
  assert.equal(decodeBytes(Buffer.from([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72])), "M\u00fcller");
});
test("parseVersion reads the project version", () => {
  assert.equal(parseVersion('[project]\nname = "x"\nversion = "1.2.3"\nrequires-python = ">=3.12"'), "1.2.3");
  assert.equal(parseVersion("no version here"), "");
});
test("peek keeps whole lines and short text as it is", () => {
  assert.equal(peek("a\nb", 100), "a\nb");
  assert.equal(peek("aaaa\nbbbb\ncccc", 6), "aaaa\nbbbb");
  assert.equal(peek("x".repeat(30), 10), "x".repeat(30));
});
test("detection and column names only need the top of a long text", () => {
  const long = "h1;h2\n" + "a;1\n".repeat(40000);
  assert.equal(detectDelimiter(long), ";");
});
test("pickCol", () => {
  assert.equal(pickCol("last", 4), 3);
  assert.equal(pickCol("second", 4), 1);
  assert.equal(pickCol("second", 1), 0);
  assert.equal(pickCol("none", 4), -1);
  assert.equal(pickCol("9", 4, "first"), 0);
  assert.equal(pickCol("2", 4), 2);
});
