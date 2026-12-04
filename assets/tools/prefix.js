// Add text before and after every item, or remove it from the start and the end.
// Delimiters and layout stay as they are, and quotes are not read as CSV.
import { toText, readRows, resolveOutDelim, unescapeText, delimOptions, COLUMN_CHOICE } from "../core.js";
import { cutFields, cutRules, cutItem } from "../cut.js";

const FRUIT = "apple\nbanana\ncherry\ndragon fruit\nelderberry\nfig";
const CODES = "Fruit-Apple_32\nFruit-Banana_7\nVeg-Carrot_15\nVeg-Leek_8\nNut-Walnut_120";
const isAdd = (o) => (o.mode ?? "add") === "add";

export default {
  id: "prefix-suffix",
  name: "Prefix & suffix",
  short: "Add or remove text at the ends",
  blurb: "Add text before and after every item, for example quotes, or remove characters, text or a pattern from the start and the end. The delimiters and the layout stay as they are.",
  options: [
    { id: "mode", label: "Mode", type: "select", default: "add",
      choices: [["add", "Add"], ["removeChars", "Remove first / last characters"], ["removeText", "Remove text or pattern"]] },
    { id: "prefix", label: "Prefix", type: "text", default: "", showIf: isAdd },
    { id: "suffix", label: "Suffix", type: "text", default: "", showIf: isAdd },
    ...cutFields(
      { first: "Remove first N characters", last: "Remove last M characters", start: "Prefix to remove", end: "Suffix to remove" },
      (o) => o.mode === "removeChars",
      (o) => o.mode === "removeText",
    ),
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    ...delimOptions({ extraIn: [COLUMN_CHOICE], extraOut: [COLUMN_CHOICE], sameOut: true }),
  ],
  example: (o) => (isAdd(o) ? FRUIT : CODES),
  run(text, o) {
    const { rows, delim } = readRows(text, o, false);
    let change, hint = "";
    if (isAdd(o)) {
      const pre = unescapeText(o.prefix ?? ""), suf = unescapeText(o.suffix ?? "");
      change = (c) => pre + c + suf;
      if (!pre && !suf) hint = "Type a prefix or a suffix to wrap every item.";
    } else {
      const rules = cutRules(o, o.mode === "removeText");
      change = (c) => cutItem(c, rules).mid;
      if (!rules.start && !rules.end) hint = "Set what to remove from the start or the end.";
    }
    let count = 0, changed = 0;
    const out = rows.map((r) => r.map((c) => {
      if (o.trim !== false) c = c.trim();
      const v = change(c);
      count++;
      if (v !== c) changed++;
      return v;
    }));
    const info = hint || (isAdd(o) ? `${count} item${count === 1 ? "" : "s"} wrapped` : `${changed} of ${count} items changed`);
    return { text: toText(out, resolveOutDelim(o, delim), false), info, warn: "" };
  },
};
