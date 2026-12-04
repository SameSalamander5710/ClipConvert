// Keep only the start and/or the end of every item.
import { toText, readRows, resolveOutDelim, unescapeText, delimOptions, COLUMN_CHOICE } from "../core.js";
import { cutFields, cutRules, cutItem } from "../cut.js";

const EXAMPLE = "Fruit-Apple_32\nFruit-Banana_7\nVeg-Carrot_15\nVeg-Leek_8\nNut-Walnut_120";
const byText = (o) => o.by === "text";
const bothEnds = (o) => (byText(o) ? !!(o.startPat && o.endPat) : o.first > 0 && o.last > 0);

export default {
  id: "extract",
  name: "Extract",
  short: "Keep the start or end of items",
  blurb: "Keep only the first or last characters of every item, or the text before or after a marker such as -. With both, the two parts are joined.",
  options: [
    { id: "by", label: "Extract by", type: "select", default: "chars",
      choices: [["chars", "First / last characters"], ["text", "Text or pattern"]] },
    ...cutFields(
      { first: "First N characters", last: "Last M characters", start: "Start (prefix)", end: "End (suffix)" },
      (o) => !byText(o),
      byText,
      3,
    ),
    { id: "joiner", label: "Join with", type: "text", default: "", placeholder: " & ", showIf: bothEnds,
      title: "Put this between the start part and the end part, for example ' & '." },
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    ...delimOptions({ extraIn: [COLUMN_CHOICE], extraOut: [COLUMN_CHOICE], sameOut: true }),
  ],
  example: () => EXAMPLE,
  run(text, o) {
    const rules = cutRules(o, byText(o));
    const joiner = unescapeText(o.joiner ?? "");
    const { rows, delim } = readRows(text, o, false);
    const none = !rules.start && !rules.end;
    let count = 0, matched = 0;
    const out = rows.map((r) => r.map((c) => {
      if (o.trim !== false) c = c.trim();
      count++;
      if (none) return c;
      const { head, tail } = cutItem(c, rules);
      if (head || tail) matched++;
      return [head, tail].filter(Boolean).join(joiner);
    }));
    const info = none ? "Set the first or last characters, or a start or end, to extract." : `${matched} of ${count} items matched`;
    return { text: toText(out, resolveOutDelim(o, delim), false), info, warn: "" };
  },
};
