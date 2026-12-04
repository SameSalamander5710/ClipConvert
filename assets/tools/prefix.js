// Add text before and after every item. Delimiters and layout stay as they are.
import { toText, readRows, resolveOutDelim, unescapeText, delimOptions, COLUMN_CHOICE } from "../core.js";

const EXAMPLE = "apple\nbanana\ncherry\ndragon fruit\nelderberry\nfig";

export default {
  id: "prefix-suffix",
  name: "Prefix & suffix",
  short: "Wrap every item in text",
  blurb: "Add text before and after every item, for example quotes. The delimiters and the layout stay as they are.",
  options: [
    { id: "prefix", label: "Prefix", type: "text", default: "" },
    { id: "suffix", label: "Suffix", type: "text", default: "" },
    { id: "trim", label: "Trim spaces", type: "checkbox", default: true },
    ...delimOptions({ extraIn: [COLUMN_CHOICE], extraOut: [COLUMN_CHOICE], sameOut: true }),
  ],
  example: () => EXAMPLE,
  run(text, o) {
    const pre = unescapeText(o.prefix ?? ""), suf = unescapeText(o.suffix ?? "");
    const { rows, delim } = readRows(text, o, false);
    const wrapped = rows.map((r) => r.map((c) => pre + (o.trim === false ? c : c.trim()) + suf));
    const count = rows.reduce((n, r) => n + r.length, 0);
    return {
      text: toText(wrapped, resolveOutDelim(o, delim), false),
      info: pre || suf ? `${count} item${count === 1 ? "" : "s"} wrapped` : "Type a prefix or a suffix to wrap every item.",
      warn: "",
    };
  },
};
