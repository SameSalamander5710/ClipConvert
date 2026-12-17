# ClipConvert

A lightweight, client-side toolkit for cleaning, reshaping, and converting tabular text and lists on your clipboard: from delimiter conversion and regex replace to long/wide pivoting and Venn diagrams. All running locally in your browser with zero uploads.

Hosted version: https://SameSalamander5710.github.io/ClipConvert/

## Tools

- **Delimiters**: comma, tab, semicolon, space, pipe or custom, in and out. "2+ spaces" reads aligned text (R `print`, pandas `to_string`, instrument files) and keeps single spaces inside a cell. Auto-detect picks it when every line has a gap of 2 or more spaces.
- **Prefix & suffix**: add text before and after every item, or remove from the start and end: the first N and last M characters, or specific text, or a pattern. The delimiter and the layout stay as they are, so a typical flow is Delimiters, then "Use as input", then this tab. Items are read as they are, so quotes are ordinary characters here. To change quote style, remove the old quotes, then add new ones.
- **Extract**: keep only the start and/or the end of every item: the first N and last M characters, or the text before or after a marker. With both ends, they are joined, with a text of your choice between them (for example ` & `).
- **Find & replace**: replace text in every cell, or in one column, as plain text or a regular expression. It works cell by cell, so delimiters and quotes are never touched. In a regular expression, `^` and `$` apply per cell and `$1` is the first group in the replacement.
- **Column to table**: cut a pasted column into a table, with a break every N items or at blank lines. 9 rows with a break of 3 gives a 3 x 3 table. Each group can become a row or a column.
- **Clean & sort**: trim or collapse spaces, drop empty rows, remove duplicates (whole row or by one column), sort by a column, fill down empty cells from the row above (for merged Excel cells and pivot tables), and reverse the row order, column order or both. Numbers (also with a decimal comma) sort by value, other text sorts naturally (item2 before item10), and empty cells go last. A header row stays on top.
- **Venn diagram**: compare 2 or 3 lists. The diagram counts the items of every region. Click a region, or focus it and press Enter, to list its items in the output. Shift-click or Ctrl-click adds more regions (or tick "Select several", then every click adds or removes one) and the output is the combined list, each item once. "Save SVG" and "Save PNG" keep the diagram with its counts. The output delimiter is Column by default.
- **Long / wide**: tidy long data to one column per group, and back. Optional ID column for paired or repeated data, with a choice to keep the first, keep the last or join repeated values. Values are kept as text, so numbers are never reformatted.

**Patterns.** In the text fields of Remove and Extract, `*` stands for the text you want to select, next to a marker. In the prefix, `*-` is everything before the first `-`. In the suffix, `_*` is everything after the last `_`. Text without a `*` is matched literally at the start or end, so `Frui` removes `Frui` from `Fruit-Apple`. The marker itself is left alone (`*-` turns `Fruit-Apple_32` into `-Apple_32`, and Extract gives `Fruit`), unless you tick "Include the marker". Remove takes out exactly what Extract would pull out.

Both text boxes are editable. The input box is shared by all tools, so paste once and try each tab, or chain tools with "Use as input". The input line shows which delimiter Auto-detect picked.

Output uses tabs by default, so it pastes straight into Excel and GraphPad. The output box is editable too, but a change to the input or the options replaces it. Open a file with the button above the input, or drop it anywhere on the page. The download button saves `.tsv`, `.csv` or `.txt` by the output delimiter. Options and the theme are remembered in your browser. Your data never is.

## Run locally

Needs [uv](https://docs.astral.sh/uv/). No other dependencies.

```bash
uv run clipconvert            # serve at http://localhost:8000/ and open the browser
uv run clipconvert serve -p 9000 --no-browser
uv run clipconvert test       # JS tests, needs Node.js 20+
```

Or without uv: `python -m http.server` in this folder. Do not open `index.html` from disk: browsers block ES modules on `file://`.

## Design

No backend and no framework. The conversions are small string operations, so plain JavaScript modules run them instantly, and the whole site is under 30 KB. Python (uv) is only used for the local dev server and test runner.

```
index.html              page shell
assets/style.css        layout, light and dark theme
assets/app.js           tabs, option controls, live conversion, copy and paste
assets/core.js          parse, write and detect delimiters
assets/cut.js           cut the ends of items by length, text or pattern
assets/state.js         input history, tab stops and download file (no DOM, tested)
assets/tools/*.js       one file per tool, listed in tools/index.js (venn.js also has the diagram layout)
tests/*.test.mjs        node:test tests
src/clipconvert/        uv launcher
```

## Add a tool

Copy `assets/tools/delimiter.js`, change it, and add it to `assets/tools/index.js`. A tool is an object with `id`, `name`, `short` (tab subtitle), `blurb`, `options`, `example` and `run(text, opts)`. `run` returns `{ text, info, warn }`. Throw `UserError` for bad settings. Option types: `select`, `checkbox`, `number`, `text` and `column` (a picker filled from the header row, needs a `columns(text, opts)` function; set `allowNone` and `noneLabel` for an optional column). The UI builds the controls itself. Options can also set `placeholder` and `title` (a tooltip). A tool with `lists: N` reads N input boxes: `run(texts, opts, region)` gets an array of texts, and may return a `view` for the UI (see `venn.js`). A column picker's `default` is `first`, `second`, `last` or `none`, and it keeps following that default as the input changes until the user picks a column.

## License

MIT
