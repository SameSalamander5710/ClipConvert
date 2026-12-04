// Cut the ends off an item, by characters or by text or a * pattern.
// Shared by Prefix & suffix (Remove keeps the middle) and Extract (keeps the ends).
import { UserError, unescapeText } from "./core.js";

const START_HELP = "Text at the start of the item. Use * for everything before a marker: *- is everything before the first -.";
const END_HELP = "Text at the end of the item. Use * for everything after a marker: _* is everything after the last _.";
const MARKER_HELP = "The marker is the text next to the *. Off: the marker is left out, so *- takes the text before the first - but not the - itself. On: the marker is taken too.";

// Option fields for both tools. chars(o) and text(o) say when each group is shown.
export function cutFields(labels, chars, text, firstDefault = 0) {
  return [
    { id: "first", label: labels.first, type: "number", default: firstDefault, min: 0, showIf: chars },
    { id: "last", label: labels.last, type: "number", default: 0, min: 0, showIf: chars },
    { id: "startPat", label: labels.start, type: "text", default: "", placeholder: "Frui or *-", title: START_HELP, showIf: text },
    { id: "endPat", label: labels.end, type: "text", default: "", placeholder: ".txt or _*", title: END_HELP, showIf: text },
    { id: "include", label: "Include the marker", type: "checkbox", default: false, title: MARKER_HELP, showIf: text },
  ];
}

// Characters are counted as whole characters, so an emoji is never cut in half.
function afterFirst(s, n) {
  let i = 0;
  for (let k = 0; k < n && i < s.length; k++) i += s.codePointAt(i) > 0xffff ? 2 : 1;
  return i;
}
function beforeLast(s, m) {
  let i = s.length;
  for (let k = 0; k < m && i > 0; k++) i -= i > 1 && s.charCodeAt(i - 1) >= 0xdc00 && s.charCodeAt(i - 1) <= 0xdfff ? 2 : 1;
  return i;
}

// "Frui" is text. "*-" (start) is everything before the first -. "_*" (end) is everything after the last _.
function textRule(p, side, include) {
  if (p === "") return null;
  const start = side === "start";
  const star = start ? p.startsWith("*") : p.endsWith("*");
  const marker = star ? (start ? p.slice(1) : p.slice(0, -1)) : p;
  if (marker.includes("*")) throw new UserError(start ? "In the prefix, * can only be the first character, as in *-" : "In the suffix, * can only be the last character, as in _*");
  if (marker === "") throw new UserError("Add the marker text next to the *, for example *- or _*");
  return { star, marker, include };
}

// Read the rules from the options. byText: text or pattern fields, else first and last characters.
export function cutRules(o, byText) {
  if (!byText) {
    const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
    return { start: n(o.first) ? { chars: n(o.first) } : null, end: n(o.last) ? { chars: n(o.last) } : null };
  }
  return {
    start: textRule(unescapeText(o.startPat ?? ""), "start", !!o.include),
    end: textRule(unescapeText(o.endPat ?? ""), "end", !!o.include),
  };
}

// Split an item in head, mid and tail. A rule that does not match leaves its part empty.
// The head and the tail never overlap.
export function cutItem(s, { start, end }) {
  let he = 0, ts = s.length;
  if (start) {
    if (start.chars) he = afterFirst(s, start.chars);
    else if (!start.star) he = s.startsWith(start.marker) ? start.marker.length : 0;
    else {
      const i = s.indexOf(start.marker);
      he = i < 0 ? 0 : start.include ? i + start.marker.length : i;
    }
  }
  if (end) {
    if (end.chars) ts = beforeLast(s, end.chars);
    else if (!end.star) ts = s.endsWith(end.marker) ? s.length - end.marker.length : s.length;
    else {
      const i = s.lastIndexOf(end.marker);
      ts = i < 0 ? s.length : end.include ? i : i + end.marker.length;
    }
  }
  ts = Math.max(ts, he);
  return { head: s.slice(0, he), mid: s.slice(he, ts), tail: s.slice(ts) };
}
