// epicText: an epic's text as sections. Pure: text in, text out. A section is the body under `## <name>`.

const HEADING = /^## (.+?)\s*$/;

/** The headings and their line numbers, in order. */
function headings(rows) {
  const out = [];
  rows.forEach((r, i) => { const m = HEADING.exec(r); if (m) out.push({ name: m[1], at: i }); });
  return out;
}

/** The heading's index and the line where its body ends; an unknown name is an error naming the sections there are. */
function find(rows, name) {
  const list = headings(rows);
  const i = list.findIndex(h => h.name.toLowerCase() === String(name).trim().toLowerCase());
  if (i < 0) throw new Error(`No section "${name}". Sections: ${list.map(h => h.name).join(", ") || "none"}`);
  return { start: list[i].at, end: i + 1 < list.length ? list[i + 1].at : rows.length };
}

const trimLines = rows => {
  let a = 0, b = rows.length;
  while (a < b && rows[a].trim() === "") a++;
  while (b > a && rows[b - 1].trim() === "") b--;
  return rows.slice(a, b);
};

/** The body under `## <name>`, up to the next `## `, without the blank lines around it. */
export function section(text, name) {
  const rows = text.split("\n"), { start, end } = find(rows, name);
  return trimLines(rows.slice(start + 1, end)).join("\n");
}

/** The text with the body of `## <name>` replaced; the heading and every other section stay as they were. */
export function replaceSection(text, name, body) {
  const rows = text.split("\n"), { start, end } = find(rows, name);
  const fresh = trimLines(String(body).split("\n"));
  const tail = end < rows.length ? [""] : [];
  return [...rows.slice(0, start + 1), "", ...fresh, ...tail, ...rows.slice(end)].join("\n").replace(/\n*$/, "\n");
}

const ITEM = /^\s*(?:[-*] |\d+\. )/;

const NEWEST_FIRST = /^notes$/i;

/** The text with `line` added to `## <name>`: at the end, right under the last item of a list, else after a blank line.
 *  Notes are kept newest first, so there the line goes at the top. */
export function appendToSection(text, name, line) {
  const rows = text.split("\n"), { start, end } = find(rows, name);
  if (NEWEST_FIRST.test(String(name).trim())) return newestFirst(rows, start, end, line);
  let last = end - 1;
  while (last > start && rows[last].trim() === "") last--;
  const joins = last > start && ITEM.test(rows[last]) && ITEM.test(line);
  const add = last === start ? ["", line] : joins ? [line] : ["", line];
  rows.splice(last + 1, 0, ...add);
  return rows.join("\n").replace(/\n*$/, "\n");
}

/** `line` above the section's first line, a blank line between them unless both are list items. */
function newestFirst(rows, start, end, line) {
  let first = start + 1;
  while (first < end && rows[first].trim() === "") first++;
  const empty = first === end;
  const joins = !empty && ITEM.test(rows[first]) && ITEM.test(line);
  rows.splice(start + 1, first - start - 1, "", line, ...(empty ? (end < rows.length ? [""] : []) : joins ? [] : [""]));
  return rows.join("\n").replace(/\n*$/, "\n");
}

/** The section names in order. */
export function sectionNames(text) { return headings(text.split("\n")).map(h => h.name); }
