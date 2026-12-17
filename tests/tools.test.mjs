import test from "node:test";
import assert from "node:assert/strict";
import reshape from "../assets/tools/reshape.js";
import breaks from "../assets/tools/breaks.js";
import delimiter from "../assets/tools/delimiter.js";
import clean from "../assets/tools/clean.js";
import prefix from "../assets/tools/prefix.js";
import extract from "../assets/tools/extract.js";
import find from "../assets/tools/find.js";
import venn, { layout, listName, vennSvg, shortName } from "../assets/tools/venn.js";
import { UserError } from "../assets/core.js";

const run = (tool, text, o = {}) => {
  const full = {};
  for (const d of tool.options) full[d.id] = d.default;
  return tool.run(text, { ...full, ...o });
};

test("column to table: 9 items, break 3 -> 3 x 3", () => {
  const r = run(breaks, "1\n2\n3\n4\n5\n6\n7\n8\n9");
  assert.equal(r.text, "1\t2\t3\n4\t5\t6\n7\t8\t9");
});
test("column to table: groups as columns", () => {
  const r = run(breaks, "1\n2\n3\n4\n5\n6", { target: "col" });
  assert.equal(r.text, "1\t4\n2\t5\n3\t6");
});
test("column to table: pads last group and warns", () => {
  const r = run(breaks, "a\nb\nc\nd", { size: 3 });
  assert.equal(r.text, "a\tb\tc\nd\t\t");
  assert.match(r.warn, /1 of 3/);
});
test("column to table: item count includes kept blank lines", () => {
  const r = run(breaks, "a\n\nb\nc", { size: 2, skipBlank: false });
  assert.equal(r.text, "a\t\nb\tc");
  assert.match(r.info, /from 4 items/);
  assert.match(run(breaks, "a\n\nb\nc", { size: 2 }).info, /from 3 items/);
});
test("column to table: breaks at blank lines", () => {
  const r = run(breaks, "a\nb\n\n\nc\nd\ne", { mode: "blank" });
  assert.equal(r.text, "a\tb\t\nc\td\te");
});
test("long to wide without ID gives ragged columns", () => {
  const r = run(reshape, "g,v\nA,1\nA,2\nB,3\nA,4");
  assert.equal(r.text, "A\tB\n1\t3\n2\t\n4\t");
});
test("long to wide with ID pivots and warns on repeats", () => {
  const src = "id,cond,val\ns1,x,1\ns1,y,2\ns2,x,3\ns2,x,9";
  const r = run(reshape, src, { groupCol: "1", valueCol: "2", idCol: "0" });
  assert.equal(r.text, "id\tx\ty\ns1\t1\t2\ns2\t9\t");
  assert.match(r.warn, /1 repeated/);
});
test("long to wide: repeated ID + group can keep first or join", () => {
  const src = "id,cond,val\ns1,x,1\ns1,x,2\ns1,x,3";
  const o = { groupCol: "1", valueCol: "2", idCol: "0" };
  assert.equal(run(reshape, src, { ...o, dups: "first" }).text, "id\tx\ns1\t1");
  const joined = run(reshape, src, { ...o, dups: "join", outDelim: "tab" });
  assert.equal(joined.text, "id\tx\ns1\t1; 2; 3");
  assert.equal(joined.warn, "");
  assert.match(joined.info, /2 repeats joined/);
});
test("long to wide rejects equal columns", () => {
  assert.throws(() => run(reshape, "a,b\n1,2", { groupCol: "0", valueCol: "0" }), /different columns/);
});
test("wide to long, with and without ID", () => {
  const wide = "A\tB\n1\t3\n2\t";
  assert.equal(run(reshape, wide, { direction: "wide2long" }).text, "group\tvalue\nA\t1\nA\t2\nB\t3");
  const withId = run(reshape, "id\tA\tB\ns1\t1\t2", { direction: "wide2long", idFirst: true });
  assert.equal(withId.text, "id\tgroup\tvalue\ns1\tA\t1\ns1\tB\t2");
});
test("long -> wide -> long round trip keeps values", () => {
  const long = "group\tvalue\nA\t1.50\nA\t2\nB\t3";
  const wide = run(reshape, long).text;
  assert.equal(run(reshape, wide, { direction: "wide2long" }).text, "group\tvalue\nA\t1.50\nA\t2\nB\t3");
});
test("delimiters: comma sentence to columns and to lines", () => {
  assert.equal(run(delimiter, "apple, banana, cherry").text, "apple\tbanana\tcherry");
  assert.equal(run(delimiter, "apple, banana, cherry", { outDelim: "newline" }).text, "apple\nbanana\ncherry");
});
test("delimiters: semicolon with decimal comma to comma/point CSV", () => {
  const r = run(delimiter, "a;b\n1,5;2,25", { outDelim: "comma", decimal: "c2p" });
  assert.equal(r.text, "a,b\n1.5,2.25");
});
test("delimiters: quoted cells after comma and space lose their quotes", () => {
  const src = '"C1", "C2", "C3", "C4"';
  assert.equal(run(delimiter, src).text, "C1\tC2\tC3\tC4");
  assert.equal(run(delimiter, src, { outDelim: "newline" }).text, "C1\nC2\nC3\nC4");
  assert.equal(run(delimiter, src, { outDelim: "semicolon" }).text, "C1;C2;C3;C4");
  assert.equal(run(delimiter, '"a, b", "c"', { outDelim: "comma" }).text, '"a, b",c');
});
test("delimiters: transpose and custom delimiter", () => {
  assert.equal(run(delimiter, "a\tb\tc\n1\t2\t3", { transpose: true }).text, "a\t1\nb\t2\nc\t3");
  assert.equal(run(delimiter, "a::b::c", { inDelim: "custom", inCustom: "::", outDelim: "comma" }).text, "a,b,c");
});
test("delimiters: output quotes cells holding the delimiter", () => {
  assert.equal(run(delimiter, 'x\t"p,q"', { outDelim: "comma" }).text, 'x,"p,q"');
});

const SRC = "name\tscore\n  Zoe \t10\nanna\t 2\n\nBob\t33\nanna\t2\nZoe\t10";
test("clean: trims, drops empty rows and reports it", () => {
  const r = run(clean, SRC);
  assert.equal(r.text, "name\tscore\nZoe\t10\nanna\t2\nBob\t33\nanna\t2\nZoe\t10");
  assert.match(r.info, /removed 1 empty row$/);
});
test("clean: space modes", () => {
  assert.equal(run(clean, " a   b ", { header: false, inDelim: "tab", space: "keep" }).text, " a   b ");
  assert.equal(run(clean, " a   b ", { header: false, inDelim: "tab", space: "trim" }).text, "a   b");
  assert.equal(run(clean, " a   b ", { header: false, inDelim: "tab", space: "collapse" }).text, "a b");
});
test("clean: removes duplicate rows, or duplicates by key column", () => {
  const whole = run(clean, SRC, { dedupe: true });
  assert.equal(whole.text, "name\tscore\nZoe\t10\nanna\t2\nBob\t33");
  assert.match(whole.info, /2 duplicates/);
  const byName = run(clean, "n\tv\nx\t1\ny\t2\nx\t3", { dedupe: true, keyCol: "0" });
  assert.equal(byName.text, "n\tv\nx\t1\ny\t2");
});
test("clean: sort keeps the header, numbers by value, empty cells last", () => {
  const src = "k\tv\na\t10\nb\t2\nc\t\nd\t1,5";
  assert.equal(run(clean, src, { sortCol: "1" }).text, "k\tv\nd\t1,5\nb\t2\na\t10\nc\t");
  assert.equal(run(clean, src, { sortCol: "1", order: "desc" }).text, "k\tv\na\t10\nb\t2\nd\t1,5\nc\t");
});
test("clean: sort text naturally and ignoring case, numbers before text", () => {
  const r = run(clean, "item10\nItem2\napple\n7\nitem1", { header: false, sortCol: "0" });
  assert.equal(r.text, "7\napple\nitem1\nItem2\nitem10");
});
test("clean: dedupe runs before sort, header is never sorted or removed", () => {
  const r = run(clean, "n\nb\na\nb\nn", { dedupe: true, sortCol: "0" });
  assert.equal(r.text, "n\na\nb\nn");
});
test("clean: reads and writes other delimiters", () => {
  assert.equal(run(clean, "b;2\na;1", { header: false, sortCol: "0", outDelim: "comma" }).text, "a,1\nb,2");
});

test("clean: reverse row order keeps the header on top", () => {
  const r = run(clean, "h\n1\n2\n3", { reverse: "rows" });
  assert.equal(r.text, "h\n3\n2\n1");
  assert.match(r.info, /reversed rows$/);
});
test("clean: reverse column order flips the header too", () => {
  assert.equal(run(clean, "a\tb\tc\n1\t2\t3", { reverse: "cols" }).text, "c\tb\ta\n3\t2\t1");
});
test("clean: reverse rows and columns together", () => {
  const r = run(clean, "a\tb\n1\t2\n3\t4", { header: false, reverse: "both" });
  assert.equal(r.text, "4\t3\n2\t1\nb\ta");
});
test("clean: short rows stay in line when columns are reversed", () => {
  assert.equal(run(clean, "a\tb\tc\n1\t2", { header: false, reverse: "cols" }).text, "c\tb\ta\n\t2\t1");
});
test("clean: reverse runs after sort and dedupe, columns as pasted", () => {
  const r = run(clean, "n\tv\nb\t1\na\t2\nb\t3", { dedupe: true, keyCol: "0", sortCol: "0", reverse: "rows" });
  assert.equal(r.text, "n\tv\nb\t1\na\t2");
  const c = run(clean, "n\tv\nb\t2\na\t1", { sortCol: "1", reverse: "cols" });
  assert.equal(c.text, "v\tn\n1\ta\n2\tb");
});
test("clean: info lists removals and reversals together", () => {
  const r = run(clean, "h\n1\n\n2", { reverse: "rows" });
  assert.match(r.info, /removed 1 empty row, reversed rows$/);
});

test("long to wide: value column defaults to the second column", () => {
  const r = run(reshape, "g,v,x\nA,1,9\nB,2,8");
  assert.equal(r.text, "A\tB\n1\t2");
});

test("delimiters: a column as input becomes one delimited row", () => {
  assert.equal(run(delimiter, "apple\nbanana\ndragon fruit", { inDelim: "newline", outDelim: "comma" }).text, "apple,banana,dragon fruit");
  assert.equal(run(delimiter, "apple\nbanana", { inDelim: "newline" }).text, "apple\tbanana");
});
test("delimiters: column in and column out keep the list", () => {
  assert.equal(run(delimiter, " a \n\nb\n", { inDelim: "newline", outDelim: "newline" }).text, "a\n\nb");
});
test("delimiters: a column input keeps quoted values together", () => {
  assert.equal(run(delimiter, '"x,y"\nz', { inDelim: "newline", outDelim: "comma" }).text, '"x,y",z');
});
test("delimiters: one row to a column and back", () => {
  const col = run(delimiter, "a, b, c", { outDelim: "newline" }).text;
  assert.equal(col, "a\nb\nc");
  assert.equal(run(delimiter, col, { inDelim: "newline", outDelim: "comma" }).text, "a,b,c");
});

test("prefix & suffix: wraps a column and keeps it a column", () => {
  const r = run(prefix, "apple\nbanana\ndragon fruit", { prefix: '"', suffix: '"', inDelim: "newline" });
  assert.equal(r.text, '"apple"\n"banana"\n"dragon fruit"');
  assert.match(r.info, /3 items wrapped/);
});
test("prefix & suffix: a longer suffix, as in a quoted list with commas", () => {
  const r = run(prefix, "a\nb", { prefix: '"', suffix: '",', inDelim: "newline" });
  assert.equal(r.text, '"a",\n"b",');
});
test("prefix & suffix: the delimiter in use is kept", () => {
  assert.equal(run(prefix, "a,b,c", { prefix: "'", suffix: "'" }).text, "'a','b','c'");
  assert.equal(run(prefix, "a;b\n1;2", { prefix: "<", suffix: ">" }).text, "<a>;<b>\n<1>;<2>");
  assert.equal(run(prefix, "a\tb\nc\td", { prefix: "[", suffix: "]" }).text, "[a]\t[b]\n[c]\t[d]");
});
test("prefix & suffix: items are read as they are, quotes included, and not quoted again", () => {
  assert.equal(run(prefix, '"a","b"', { prefix: "'", suffix: "'" }).text, `'"a"','"b"'`);
  assert.equal(run(prefix, "x,y", { prefix: '"', suffix: '"' }).text, '"x","y"');
  // a lone quote no longer swallows the next line
  assert.equal(run(prefix, '"a\n"b', { prefix: "(", suffix: ")", inDelim: "newline" }).text, '("a)\n("b)');
});
test("prefix & suffix: column input keeps items with commas whole", () => {
  assert.equal(run(prefix, "x, y\nz", { prefix: "[", suffix: "]", inDelim: "newline" }).text, "[x, y]\n[z]");
});
test("prefix & suffix: output delimiter can change the layout", () => {
  assert.equal(run(prefix, "a\nb\nc", { prefix: "'", suffix: "'", inDelim: "newline", outDelim: "comma" }).text, "'a','b','c'");
  assert.equal(run(prefix, "a,b", { prefix: "'", suffix: "'", outDelim: "newline" }).text, "'a'\n'b'");
});
test("prefix & suffix: trims spaces around items unless turned off", () => {
  assert.equal(run(prefix, "a, b ,c", { prefix: '"', suffix: '"' }).text, '"a","b","c"');
  assert.equal(run(prefix, "a, b", { prefix: '"', suffix: '"', trim: false }).text, '"a"," b"');
});
test("prefix & suffix: empty items are wrapped too, and \\t works", () => {
  assert.equal(run(prefix, "a\t\tc", { prefix: "(", suffix: ")" }).text, "(a)\t()\t(c)");
  assert.equal(run(prefix, "a", { prefix: "\\t" }).text, "\ta");
});
test("prefix & suffix: tells you what to do while both are empty", () => {
  const r = run(prefix, "a\nb");
  assert.equal(r.text, "a\nb");
  assert.match(r.info, /Type a prefix/);
});

test("prefix & suffix: remove first and last characters", () => {
  const o = { mode: "removeChars", inDelim: "newline" };
  assert.equal(run(prefix, "Fruit-Apple_32\nVeg-Leek_8", { ...o, first: 2 }).text, "uit-Apple_32\ng-Leek_8");
  assert.equal(run(prefix, "Fruit-Apple_32", { ...o, last: 3 }).text, "Fruit-Apple");
  const r = run(prefix, "Fruit-Apple_32\nab", { ...o, first: 3, last: 3 });
  assert.equal(r.text, "it-Apple\n");
  assert.match(r.info, /2 of 2 items changed/);
});
test("prefix & suffix: remove text only when the item starts or ends with it", () => {
  const o = { mode: "removeText", inDelim: "newline" };
  assert.equal(run(prefix, "Fruit-Apple_32", { ...o, startPat: "Frui" }).text, "t-Apple_32");
  assert.equal(run(prefix, "Fruit-Apple_32\nVeg-Leek_8", { ...o, startPat: "Frui" }).text, "t-Apple_32\nVeg-Leek_8");
  assert.match(run(prefix, "Fruit-Apple_32\nVeg-Leek_8", { ...o, startPat: "Frui" }).info, /1 of 2 items changed/);
  assert.equal(run(prefix, "report.txt", { ...o, endPat: ".txt" }).text, "report");
});
test("prefix & suffix: remove a pattern, then the leftover dash with a second pass", () => {
  const o = { mode: "removeText", inDelim: "newline" };
  const first = run(prefix, "Fruit-Apple_32\nVeg-Leek_8", { ...o, startPat: "*-" });
  assert.equal(first.text, "-Apple_32\n-Leek_8");
  assert.equal(run(prefix, first.text, { mode: "removeChars", inDelim: "newline", first: 1 }).text, "Apple_32\nLeek_8");
  assert.equal(run(prefix, "Fruit-Apple_32", { ...o, startPat: "*-", include: true }).text, "Apple_32");
  assert.equal(run(prefix, "Fruit-Apple_32", { ...o, endPat: "_*" }).text, "Fruit-Apple_");
});
test("prefix & suffix: removing keeps the delimiter and the layout", () => {
  assert.equal(run(prefix, "a-1,b-2,c-3", { mode: "removeText", startPat: "*-", include: true }).text, "1,2,3");
  assert.equal(run(prefix, "x1;y2\nx3;y4", { mode: "removeChars", first: 1 }).text, "1;2\n3;4");
});
test("prefix & suffix: quotes added in one pass come off in another", () => {
  const added = run(prefix, "apple\nbanana", { prefix: '"', suffix: '",', inDelim: "newline" }).text;
  assert.equal(added, '"apple",\n"banana",');
  const back = run(prefix, added, { mode: "removeText", startPat: '"', endPat: '",', inDelim: "newline" });
  assert.equal(back.text, "apple\nbanana");
});
test("prefix & suffix: remove modes explain what to set, and a bad pattern is an error", () => {
  assert.match(run(prefix, "abc", { mode: "removeChars" }).info, /Set what to remove/);
  assert.throws(() => run(prefix, "abc", { mode: "removeText", startPat: "a*b" }), /first character/);
});

test("extract: first and last characters, joined with nothing by default", () => {
  const o = { inDelim: "newline" };
  assert.equal(run(extract, "Fruit-Apple_32\nVeg-Leek_8").text, "Fru\nVeg");
  assert.equal(run(extract, "Fruit-Apple_32", { ...o, first: 0, last: 2 }).text, "32");
  assert.equal(run(extract, "Fruit-Apple_32", { ...o, first: 3, last: 2 }).text, "Fru32");
  assert.equal(run(extract, "Fruit-Apple_32", { ...o, first: 3, last: 2, joiner: " & " }).text, "Fru & 32");
});
test("extract: a pattern takes the text before the first marker or after the last one", () => {
  const o = { by: "text", inDelim: "newline" };
  assert.equal(run(extract, "Fruit-Apple_32\nVeg-Leek_8", { ...o, startPat: "*-" }).text, "Fruit\nVeg");
  assert.equal(run(extract, "Fruit-Apple_32\nVeg-Leek_8", { ...o, endPat: "_*" }).text, "32\n8");
  assert.equal(run(extract, "Fruit-Apple_32", { ...o, startPat: "*it-" }).text, "Fru");
  assert.equal(run(extract, "a-it-b-it-c", { ...o, endPat: "it-*" }).text, "c");
});
test("extract: start and end patterns are joined with the joiner", () => {
  const o = { by: "text", startPat: "*-", endPat: "_*", inDelim: "newline" };
  assert.equal(run(extract, "Fruit-Apple_32\nVeg-Leek_8", { ...o, joiner: " & " }).text, "Fruit & 32\nVeg & 8");
  assert.equal(run(extract, "Fruit-Apple_32", o).text, "Fruit32");
});
test("extract: include the marker keeps it in the extracted text", () => {
  const o = { by: "text", inDelim: "newline", include: true };
  assert.equal(run(extract, "Fruit-Apple_32", { ...o, startPat: "*-" }).text, "Fruit-");
  assert.equal(run(extract, "Fruit-Apple_32", { ...o, endPat: "_*" }).text, "_32");
});
test("extract: an item without the marker gives an empty result, and the joiner is not left dangling", () => {
  const o = { by: "text", startPat: "*-", endPat: "_*", inDelim: "newline", joiner: " & " };
  const r = run(extract, "Fruit-Apple_32\nplain\nVeg-Leek", o);
  assert.equal(r.text, "Fruit & 32\n\nVeg");
  assert.match(r.info, /2 of 3 items matched/);
});
test("extract: keeps the delimiter and the layout, and trims spaces", () => {
  assert.equal(run(extract, "Fruit-Apple, Veg-Leek", { by: "text", startPat: "*-" }).text, "Fruit,Veg");
  assert.equal(run(extract, "abcdef;ghijkl\nmnopqr;stuvwx", { first: 2 }).text, "ab;gh\nmn;st");
});
test("extract: explains what to set, and a bad pattern is an error", () => {
  assert.match(run(extract, "abc", { first: 0, last: 0 }).info, /Set the first or last/);
  assert.equal(run(extract, "abc", { first: 0, last: 0 }).text, "abc");
  assert.throws(() => run(extract, "abc", { by: "text", endPat: "*x" }), /last character/);
});

test("delimiters: 2+ spaces input, as printed by R, pandas or instruments", () => {
  const table = "   group  value\n1  Drug A  4.2\n2  Drug B  5.1";
  assert.equal(run(delimiter, table, { inDelim: "spaces2", outDelim: "comma" }).text, "group,value\n1,Drug A,4.2\n2,Drug B,5.1");
  assert.equal(run(delimiter, "a  b c", { inDelim: "spaces2", outDelim: "newline" }).text, "a\nb c");
});
test("prefix & suffix: output Same as input keeps 2+ spaces", () => {
  assert.equal(run(prefix, "a  b", { prefix: "<", suffix: ">", inDelim: "spaces2" }).text, "<a>  <b>");
});

test("clean: duplicate rows ignore empty cells at the end of a short row", () => {
  const r = run(clean, "a\tb\na\tb\t\nc\td\t", { header: false, dedupe: true });
  assert.equal(r.text, "a\tb\nc\td\t");
  assert.match(r.info, /removed 1 duplicate/);
});

test("clean: fill down copies the label from the row above, as from merged Excel cells", () => {
  const src = "Control\t4.2\n\t5.1\nDrug A\t6.3\n\t7.0";
  const r = run(clean, src, { header: false, fillDown: 1 });
  assert.equal(r.text, "Control\t4.2\nControl\t5.1\nDrug A\t6.3\nDrug A\t7.0");
  assert.match(r.info, /2 cells filled/);
});
test("clean: fill down works per column, skips the header and never fills past the first row", () => {
  const src = "g\tsub\tv\n\tx\t1\nA\t\t2\n\t\t3\nB\ty\t4";
  assert.equal(run(clean, src, { fillDown: 2 }).text, "g\tsub\tv\n\tx\t1\nA\tx\t2\nA\tx\t3\nB\ty\t4");
  assert.equal(run(clean, src, { fillDown: 0 }).text, src);
  assert.equal(run(clean, "a\tb\n\t1", { fillDown: 5 }).text, "a\tb\n\t1");
});
test("clean: fill down fills short rows and empty rows are removed first", () => {
  assert.equal(run(clean, "A\tx\ty\nB", { header: false, fillDown: 3 }).text, "A\tx\ty\nB\tx\ty");
  assert.equal(run(clean, "A\t1\n\t\n\t2", { header: false, fillDown: 1 }).text, "A\t1\nA\t2");
});
test("clean: fill down runs before sort, so a pivot style paste can be sorted", () => {
  const r = run(clean, "g\tv\nb\t2\n\t1\na\t3", { fillDown: 1, sortCol: "1" });
  assert.equal(r.text, "g\tv\nb\t1\nb\t2\na\t3");
});

const SAMPLES = "sample\tvalue\nSample_01\t4.2\nSample_02\tNA\nsample_03\t5.1";
test("find: replaces text in every cell, and the header row is left alone", () => {
  const r = run(find, SAMPLES, { find: "Sample_", replace: "S" });
  assert.equal(r.text, "sample\tvalue\nS01\t4.2\nS02\tNA\nS03\t5.1");
  assert.match(r.info, /3 cells changed/);
  assert.equal(run(find, SAMPLES, { find: "sample", replace: "id", header: false }).text, "id\tvalue\nid_01\t4.2\nid_02\tNA\nid_03\t5.1");
});
test("find: an empty replacement removes the text", () => {
  assert.equal(run(find, "Sample_01\nSample_02", { find: "Sample_", header: false, inDelim: "newline" }).text, "01\n02");
});
test("find: match case is off by default and can be turned on", () => {
  assert.equal(run(find, SAMPLES, { find: "sample_", replace: "x" }).text, "sample\tvalue\nx01\t4.2\nx02\tNA\nx03\t5.1");
  const r = run(find, SAMPLES, { find: "sample_", replace: "x", matchCase: true });
  assert.equal(r.text, "sample\tvalue\nSample_01\t4.2\nSample_02\tNA\nx03\t5.1");
  assert.match(r.info, /1 cell changed/);
});
test("find: in one column only", () => {
  const src = "a\tb\nx1\tx2\nx3\tx4";
  assert.equal(run(find, src, { find: "x", replace: "y", col: "1" }).text, "a\tb\nx1\ty2\nx3\ty4");
  assert.equal(run(find, src, { find: "x", replace: "y", col: "none" }).text, "a\tb\ny1\ty2\ny3\ty4");
});
test("find: whole cell only changes exact cells, as for NA tokens", () => {
  const src = "k\tv\na\tNA\nNAME\tna\nb\tN/A";
  const r = run(find, src, { find: "NA", replace: "", whole: true });
  assert.equal(r.text, "k\tv\na\t\nNAME\t\nb\tN/A");
  assert.equal(run(find, src, { find: "^(NA|N/A)$", replace: "", regex: true }).text, "k\tv\na\t\nNAME\t\nb\t");
});
test("find: whole cell with nothing to find fills empty cells", () => {
  assert.equal(run(find, "a\tb\n1\t\n\t2", { whole: true, replace: "0" }).text, "a\tb\n1\t0\n0\t2");
});
test("find: regular expressions, anchors per cell, and $1 groups", () => {
  assert.equal(run(find, "id\n007\n0100", { find: "^0+", regex: true }).text, "id\n7\n100");
  assert.equal(run(find, "r\n12-34", { find: "(\\d+)-(\\d+)", replace: "$2-$1", regex: true }).text, "r\n34-12");
});
test("find: plain text is not a pattern and the replacement is not read for $", () => {
  assert.equal(run(find, "a\n1.5 (x)", { find: "(x)", replace: "$&!" }).text, "a\n1.5 $&!");
  assert.equal(run(find, "a\n1.5", { find: ".", replace: ",", header: true }).text, "a\n1,5");
  assert.equal(run(find, "a\nb\tc", { find: "\\t", replace: "-", inDelim: "newline" }).text, "a\nb-c");
});
test("find: delimiters and quotes are never touched", () => {
  const r = run(find, '"a,b",c', { find: ",", replace: ";", header: false, inDelim: "comma", outDelim: "comma" });
  assert.equal(r.text, "a;b,c");
  assert.equal(run(find, '"a,b",c', { find: "a", replace: "z", header: false, inDelim: "comma", outDelim: "comma" }).text, '"z,b",c');
});
test("find: nothing to find, no match, and a bad pattern are explained", () => {
  assert.match(run(find, SAMPLES).info, /Type the text to find/);
  assert.equal(run(find, SAMPLES).text, SAMPLES);
  assert.match(run(find, SAMPLES, { find: "zzz" }).info, /No cell matched/);
  assert.throws(() => run(find, SAMPLES, { find: "(", regex: true }), /Not a valid pattern/);
});

// Venn diagram. texts are the lists, region is the id of a region to list (or an array of ids).
const runVenn = (texts, o = {}, region = []) => {
  const full = {};
  for (const d of venn.options) full[d.id] = d.default;
  return venn.run(texts, { ...full, ...o }, [].concat(region));
};
const counts = (r) => Object.fromEntries(r.view.regions.map((g) => [g.id, g.count]));

test("venn: counts every region of the example", () => {
  const r = runVenn(venn.example());
  assert.deepEqual(counts(r), { 1: 3, 2: 2, 12: 1, 3: 2, 13: 1, 23: 1, 123: 2 });
  assert.deepEqual(r.view.active, [0, 1, 2]);
  assert.deepEqual(r.view.sets.map((s) => s.total), [7, 6, 6]);
});
test("venn: lists the items of the chosen region, in input order", () => {
  const ex = venn.example();
  assert.equal(runVenn(ex, {}, "1").text, "apple\ndate\nelderberry");
  assert.equal(runVenn(ex, {}, "123").text, "cherry\nfig");
  assert.equal(runVenn(ex, {}, "23").text, "kiwi");
  assert.equal(runVenn(ex).text, "");
});
test("venn: output delimiter applies to the listed items", () => {
  assert.equal(runVenn(venn.example(), { outDelim: "comma" }, "123").text, "cherry,fig");
  assert.equal(runVenn(venn.example(), { outDelim: "tab" }, "123").text, "cherry\tfig");
});
test("venn: every list has its own auto-detected delimiter", () => {
  const r = runVenn(["a, b, c", "b\nc\nd", "c;d;e"]);
  assert.deepEqual(r.view.lists.map((l) => l.count), [3, 3, 3]);
  assert.deepEqual(counts(r), { 1: 1, 2: 0, 12: 1, 3: 1, 13: 0, 23: 1, 123: 1 });
});
test("venn: input delimiter setting is the same for all lists", () => {
  const r = runVenn(["a|b", "b|c", ""], { inDelim: "pipe" }, "12");
  assert.equal(r.text, "b");
});
test("venn: repeats, empty cells and spaces are ignored", () => {
  const r = runVenn(["a\n a \n\nb\na", "b", ""]);
  assert.equal(r.view.lists[0].count, 2);
  assert.equal(r.view.lists[0].repeats, 2);
  const raw = runVenn(["a\n a", "", ""], { trim: false });
  assert.equal(raw.view.lists[0].count, 2);
});
test("venn: ignore case merges items and keeps the first spelling", () => {
  const r = runVenn(["Apple\nBob", "apple\nbob\nCarl", ""], { ignoreCase: true }, "12");
  assert.equal(r.text, "Apple\nBob");
  assert.equal(runVenn(["Apple", "apple", ""], {}, "12").text, "");
});
test("venn: two lists draw two circles, in any pair of lists", () => {
  const two = runVenn(["a\nb", "b\nc", ""]);
  assert.deepEqual(two.view.regions.map((g) => g.id).sort(), ["1", "12", "2"]);
  const split = runVenn(["a\nb", "", "b\nc"], {}, "13");
  assert.deepEqual(split.view.regions.map((g) => g.id).sort(), ["1", "13", "3"]);
  assert.equal(split.text, "b");
  assert.equal(split.view.sets[1].name, "List 3");
});
test("venn: one list or none still gives two circles", () => {
  assert.deepEqual(runVenn(["a", "", ""]).view.active, [0, 1]);
  assert.deepEqual(runVenn(["", "", "a"]).view.active, [0, 2]);
  assert.deepEqual(runVenn(["", "", ""]).view.active, [0, 1]);
});
test("venn: a region that is not drawn is dropped", () => {
  const r = runVenn(["a", "a", ""], {}, "3");
  assert.deepEqual(r.view.selected, []);
  assert.equal(r.text, "");
});
test("venn: several regions list together, each item once, in input order", () => {
  const ex = venn.example();
  const r = runVenn(ex, {}, ["23", "1", "123"]);
  assert.equal(r.text, "apple\ncherry\ndate\nelderberry\nfig\nkiwi");
  assert.equal(r.info, "3 regions: 6 items");
  assert.deepEqual(r.view.selected, ["1", "23", "123"]);
  assert.equal(runVenn(ex, {}, ["12", "12"]).text, "banana");
});
test("venn: all regions together give the union of the lists", () => {
  const ex = venn.example();
  const all = runVenn(ex).view.regions.map((g) => g.id);
  const r = runVenn(ex, { outDelim: "comma" }, all);
  assert.equal(r.text.split(",").length, 12);
  assert.equal(r.info, "7 regions: 12 items");
});
test("venn: only the drawn regions of a selection are kept", () => {
  const r = runVenn(["a", "a", ""], {}, ["12", "3", "23"]);
  assert.deepEqual(r.view.selected, ["12"]);
  assert.equal(r.text, "a");
});
test("venn: saved SVG holds the counts, the names and no page style", () => {
  const svg = vennSvg(runVenn(venn.example(), { name1: "Fruit & <veg>" }).view);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 400 380"/);
  assert.equal((svg.match(/<circle /g) || []).length, 3);
  assert.match(svg, /Fruit &amp; &lt;veg&gt; \(7\)/);
  assert.match(svg, />3<\/text>/);
  assert.doesNotMatch(svg, /var\(|class=/);
  assert.equal((vennSvg(runVenn(["a", "b", ""]).view).match(/<circle /g) || []).length, 2);
});
test("venn: saved SVG follows the background and width settings", () => {
  const view = runVenn(venn.example()).view;
  const white = vennSvg(view);
  assert.match(white, /<rect width="400" height="380" fill="#fff"\/>/);
  assert.match(white, /width="1600" height="1520"/);
  const clear = vennSvg(view, { background: "transparent", width: 800 });
  assert.doesNotMatch(clear, /<rect/);
  assert.match(clear, /fill="#18212d"/);
  assert.match(clear, /width="800" height="760"/);
  const dark = vennSvg(view, { background: "dark" });
  assert.match(dark, /<rect [^>]*fill="#181f29"/);
  assert.match(dark, /fill="#e6ebf2"/);
  assert.doesNotMatch(dark, /#18212d/);
  assert.match(vennSvg(view, { background: "nope" }), /fill="#fff"/);
  assert.match(vennSvg(view, { width: "abc" }), /width="1600"/);
  assert.match(vennSvg(view, { width: 99999 }), /width="8000"/);
  assert.deepEqual(venn.options.find((d) => d.id === "saveBg").choices.map((c) => c[0]), ["white", "transparent", "dark"]);
});
test("venn: long names are shortened", () => {
  assert.equal(shortName("short"), "short");
  assert.equal(shortName("x".repeat(30)), "x".repeat(19) + "...");
});
test("venn: info names the region, or says what to do", () => {
  assert.match(runVenn(["", "", ""]).info, /Paste/);
  assert.match(runVenn(venn.example()).info, /Click a region/);
  assert.equal(runVenn(venn.example(), {}, "1").info, "Only in List 1: 3 items");
  assert.equal(runVenn(venn.example(), {}, "23").info, "In List 2 and List 3 only: 1 item");
  assert.equal(runVenn(venn.example(), {}, "123").info, "In List 1, List 2 and List 3: 2 items");
  assert.equal(runVenn(["a", "a", ""], {}, "12").info, "In List 1 and List 2: 1 item");
});
test("venn: list names come from the options", () => {
  const r = runVenn(venn.example(), { name1: " Fruit ", name3: "Mine" }, "13");
  assert.equal(r.info, "In Fruit and Mine only: 1 item");
  assert.deepEqual(r.view.sets.map((s) => s.name), ["Fruit", "List 2", "Mine"]);
  assert.equal(listName({}, 1), "List 2");
});
test("venn: a custom delimiter must be typed", () => {
  assert.throws(() => runVenn(["a", "b", ""], { inDelim: "custom" }), UserError);
});
test("venn: each count sits inside its own region of the diagram", () => {
  for (const active of [[0, 1, 2], [0, 1], [0, 2]]) {
    const lay = layout(active);
    for (const g of lay.regions) {
      lay.circles.forEach((c, p) => {
        const inside = Math.hypot(g.x - c.x, g.y - c.y) < lay.r - 10;
        const outside = Math.hypot(g.x - c.x, g.y - c.y) > lay.r + 10;
        assert.ok(g.pos.includes(p) ? inside : outside, `region ${g.id} point vs circle ${p}`);
      });
    }
  }
});
