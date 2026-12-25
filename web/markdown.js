// Markdown to HTML for reading epic documents and docs: headings, lists, checkboxes, bold, code, links,
// files, pipe tables and fenced blocks. Text is escaped first, so nothing in a document can inject markup.

import { esc } from "./state.js";
import { resolveRef, refHtml } from "./mediaView.js";

// `[text](address)` or `![alt](address)` in escaped text; an address with spaces or signs is written `<...>`.
const REF = /(!?)\[([^\]]*)\]\(\s*(?:&lt;(.*?)&gt;|((?:[^\s()]|\([^\s()]*\))+))\s*\)/g;
const ENTITY = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const unesc = s => s.replace(/&(amp|lt|gt|quot|#39);/g, m => ENTITY[m]);
const strong = s => s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

// Finished HTML is set aside under a numbered mark, so no later rule reads inside a code span or an attribute.
const KEPT = /\u0003(\d+)\u0004/g;

/** `ctx = {project, dir}` is the place of the document, for its relative links. */
export function inline(text, ctx) {
  const kept = [];
  const keep = html => `\u0003${kept.push(html) - 1}\u0004`;
  const restore = s => s.replace(KEPT, (m, i) => restore(kept[i]));
  const plain = s => s.replace(KEPT, (m, i) => plain(kept[i].replace(/<[^>]*>/g, ""))).replace(/[\u0001\u0002]/g, "");
  const s = esc(String(text).replace(/[\u0003\u0004]/g, ""))
    .replace(/`([^`]+)`/g, (m, code) => keep(`<code>${code}</code>`))
    .replace(REF, (m, bang, label, angled, bare) => {
      const address = angled ?? bare;
      const target = address.includes("\u0003") ? null : resolveRef(unesc(address), ctx);
      return target ? keep(refHtml(target, { shown: Boolean(bang), label: strong(label), alt: plain(label) })) : m;
    });
  return restore(strong(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\u0001([^\u0002]*)\u0002/g, '<span class="md-note">$1</span>'));
}

function item(text, ctx) {
  const box = /^\[( |x|X)\]\s+(.*)$/.exec(text);
  if (!box) return `<li>${inline(text, ctx)}</li>`;
  const on = box[1] !== " ";
  return `<li class="check"><input type="checkbox" disabled ${on ? "checked" : ""} aria-label="${on ? "Done" : "Not done"}"> ${inline(box[2], ctx)}</li>`;
}

// A list row: its indent, its marker and its text. A row indented past the list's first row nests one level
// under the item above; deeper rows join that same nested list.
const LIST_ROW = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const tagOf = marker => (/\d/.test(marker) ? "ol" : "ul");

const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const isTableAt = (rows, i) => rows[i].includes("|") && i + 1 < rows.length && rows[i + 1].includes("|") && SEPARATOR.test(rows[i + 1]);

/** The cells of a table row: outer pipes dropped, "\\|" kept inside a cell. */
function cells(row) {
  const t = row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  return t.split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));
}

function table(rows, i, ctx) {
  const head = cells(rows[i]);
  const body = [];
  for (i += 2; i < rows.length && rows[i].trim() && rows[i].includes("|"); i++) body.push(cells(rows[i]));
  const tr = (cs, tag) => `<tr>${head.map((_, k) => `<${tag}>${inline(cs[k] ?? "", ctx)}</${tag}>`).join("")}</tr>`;
  return { html: `<table><thead>${tr(head, "th")}</thead><tbody>${body.map(r => tr(r, "td")).join("")}</tbody></table>`, next: i };
}

// An HTML comment becomes a note: its text between these two marks, on one line, so the reader sees the note
// and not the markup. Fenced blocks and code spans keep their comments as written.
const OPEN = "\u0001", SHUT = "\u0002";
const NOTE_ROW = new RegExp(`^\\s*${OPEN}[^${SHUT}]*${SHUT}\\s*$`);

function markComments(text) {
  return text.split(/(^```[^\n]*\n[\s\S]*?(?:^```[^\n]*$|(?![\s\S])))/m).map((part, k) => k % 2 ? part
    : part.replace(/(`[^`\n]+`)|<!--([\s\S]*?)-->/g, (m, code, body) => code ?? (body.trim() ? OPEN + body.trim().replace(/\s*\n\s*/g, " ") + SHUT : ""))).join("");
}

export function renderMarkdown(md, ctx) {
  const out = [];
  const rows = markComments(String(md).replace(/\r/g, "")).split("\n");
  let i = 0;
  while (i < rows.length) {
    const row = rows[i];
    if (!row.trim()) { i++; continue; }
    if (/^```/.test(row)) {
      const code = [];
      for (i++; i < rows.length && !/^```/.test(rows[i]); i++) code.push(rows[i]);
      i++;
      out.push(`<pre>${esc(code.join("\n"))}</pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(row);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2], ctx)}</h${h[1].length}>`); i++; continue; }
    const list = LIST_ROW.exec(row);
    if (list) {
      const items = [];
      for (; i < rows.length && (LIST_ROW.test(rows[i]) || (items.length && NOTE_ROW.test(rows[i]))); i++) {
        const last = items.at(-1), m = LIST_ROW.exec(rows[i]);
        const nested = last && (m ? m[1].length > list[1].length : last.sub.length);
        const note = li => li.replace(/<\/li>$/, `<br>${inline(rows[i].trim(), ctx)}</li>`);
        if (!m && nested) last.sub.push(note(last.sub.pop()));
        else if (!m) last.li = note(last.li);
        else if (nested) { last.subTag ??= tagOf(m[2]); last.sub.push(item(m[3], ctx)); }
        else items.push({ li: item(m[3], ctx), sub: [] });
      }
      const lis = items.map(it => it.sub.length ? it.li.replace(/<\/li>$/, `<${it.subTag}>${it.sub.join("")}</${it.subTag}></li>`) : it.li);
      out.push(`<${tagOf(list[2])}>${lis.join("")}</${tagOf(list[2])}>`);
      continue;
    }
    if (isTableAt(rows, i)) { const t = table(rows, i, ctx); out.push(t.html); i = t.next; continue; }
    const para = [];
    for (; i < rows.length && rows[i].trim() && !/^(#{1,6}\s|```|\s*([-*]|\d+\.)\s)/.test(rows[i]) && !(para.length && isTableAt(rows, i)); i++) para.push(rows[i].trim());
    out.push(`<p>${para.map(row => inline(row, ctx)).join("<br>")}</p>`);
  }
  return out.join("\n");
}
