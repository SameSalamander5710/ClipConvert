// UI logic without the DOM, so it can be tested: input history, tab stops, download file.

// History of the input text, as steps { t: text, s: source file name }. Fast typing (under 1 s
// apart) merges into one step. The oldest steps go when there are more than `limit` of them
// or more than `maxChars` characters in all.
export function createHistory({ limit = 100, maxChars = 2e7, now = Date.now } = {}) {
  const stack = [{ t: "", s: "" }];
  let at = 0, typedAt = 0;
  const move = (delta) => {
    const next = at + delta;
    if (next < 0 || next >= stack.length) return null;
    at = next; typedAt = 0;
    return stack[at];
  };
  return {
    get canUndo() { return at > 0; },
    get canRedo() { return at < stack.length - 1; },
    record(t, s, typing = false) {
      if (t === stack[at].t) return;
      const step = { t, s }, time = now();
      if (typing && at > 0 && time - typedAt < 1000) stack[at] = step;
      else { stack.splice(at + 1, Infinity, step); at++; }
      typedAt = typing ? time : 0;
      const size = () => stack.reduce((n, x) => n + x.t.length, 0);
      while (stack.length > 2 && (stack.length > limit || size() > maxChars)) { stack.shift(); at--; }
    },
    undo: () => move(-1),
    redo: () => move(1),
  };
}

// Tab stops that follow the widest cell (4 to 40 characters), so tab-separated columns line up.
// Only the first 2000 lines count, and the last cell of a line does not need room.
// Returns "" when there are no tabs, which leaves the default.
export function tabSize(text) {
  let max = -1;
  for (const line of text.split("\n", 2000)) {
    if (!line.includes("\t")) continue;
    const cells = line.split("\t");
    for (let i = 0; i < cells.length - 1; i++) if (cells[i].length > max) max = cells[i].length;
  }
  return max < 0 ? "" : Math.min(Math.max(max + 2, 4), 40);
}

// The value of a number field. 0 is a real value, and only an empty or broken field gives the default.
export const numberValue = (n, fallback) => (Number.isNaN(n) ? fallback : n);

// The extension follows the output delimiter: tab .tsv, comma or semicolon .csv, else .txt.
// A loaded file keeps its name: data.csv gives data-converted.tsv.
export function downloadName(source, outDelim) {
  const ext = { tab: "tsv", comma: "csv", semicolon: "csv" }[outDelim] ?? "txt";
  return `${(source || "clipconvert").replace(/\.[^.]*$/, "")}-converted.${ext}`;
}

// The name of a saved diagram: data.csv gives data-venn.svg.
export const imageName = (source, ext) => `${(source || "clipconvert").replace(/\.[^.]*$/, "")}-venn.${ext}`;

// The file to save: its name, and its text with a final newline.
export function downloadFile(text, source, outDelim) {
  return { name: downloadName(source, outDelim), body: text.endsWith("\n") ? text : text + "\n" };
}
