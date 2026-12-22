// The epic page: status, progress and counts, the properties box, the In short block and the facts grid, from the epic's text and tasks.

import { esc, S, isOpen, progressBar } from "./state.js";
import { renderMarkdown, inline } from "./markdown.js";
import { parseEpicDoc } from "./epicDoc.js";
import { whoChip } from "./chips.js";
import { epicProps } from "./epicProps.js";
import { findingsBlock, tasksTable, testPlan, endSection, isEndSection, md } from "./epicParts.js";

const num = t => t.id.split(".")[1];

/** The epic's tasks among `tasks`, by the epic's number in their ids. */
const mine = (e, tasks) => (tasks || []).filter(t => t.project === e.project && t.id.startsWith(`T-${e.id.slice(5)}.`));

/** "after .n" for a task an open task of its epic blocks (the board view's `pages`), else "". */
const afterOf = t => { const b = S.data?.pages?.[t.project]?.after?.[t.id]; return b ? ` after .${num({ id: b })}` : ""; };

/** The ids of the project's epics the board knows, open, parked and closed. */
function knownEpics(e) {
  const d = S.data || {};
  return new Set([e, ...(d.epics || []), ...(d.parkedEpics || []), ...(d.closedEpics || [])].filter(x => x.project === e.project).map(x => x.id));
}

/** A fact's value as inline markdown. A known epic id in plain text becomes a button that opens that epic;
 *  ids inside tags, links or code stay text, and so do ids the board does not know. */
function factValue(e, v, known = knownEpics(e)) {
  let skip = 0;
  return inline(v).split(/(<[^>]*>)/).map(part => {
    if (part.startsWith("<")) {
      const m = /^<(\/?)(a|code)\b/i.exec(part);
      if (m) skip += m[1] ? -1 : 1;
      return part;
    }
    return skip > 0 ? part : part.replace(/EPIC-\d+/g, id => known.has(id) ? `<button class="link" data-open-epic="${esc(e.project)}/${id}">${id}</button>` : id);
  }).join("");
}

function header(e, d, tasks) {
  const open = tasks.filter(isOpen), done = tasks.length - open.length;
  const pct = tasks.length ? Math.round(done / tasks.length * 100) : 0;
  const you = open.filter(t => t.owner === "human"), ai = open.filter(t => t.owner !== "human");
  const after = you.map(afterOf).find(Boolean) || "";
  const status = d.status || e.status;
  return `<div class="ep-head"><span class="dchip status">${esc(status)}</span>
    <span class="ep-prog">${progressBar(pct)}<span>${done} of ${tasks.length} tasks done</span></span>
    ${ai.length ? `<span class="ep-count">${whoChip("ai", `${ai.length} for Claude`)}</span>` : ""}
    ${you.length ? `<span class="ep-count">${whoChip("human", `${you.length} for you${after}`)}</span>` : ""}</div>
    ${d.statusRest ? `<p class="ep-rest">${esc(d.statusRest)}</p>` : ""}`;
}

function inShort(d) {
  if (!d.inShort && !d.why) return "";
  return `<div class="ep-short">${d.inShort ? `<p class="ep-lead" data-key="${esc(d.inShortKey)}">${esc(d.inShort)}</p>` : ""}${d.why ? `<p class="ep-why"><b>Why it exists</b> ${esc(d.why)}</p>` : ""}</div>`;
}

function grid(e, d) {
  const known = knownEpics(e), rows = d.facts.filter(f => f.value && f.key !== "Order");
  if (!rows.length) return "";
  return `<dl class="ep-facts">${rows.map(f => `<dt>${esc(f.key)}</dt><dd>${factValue(e, f.value, known)}</dd>`).join("")}</dl>`;
}

/** One `##` section as the page shows it; tasks and findings come from the parsed doc and the board. */
function section(s, at, e, tasks, open, scope) {
  const h = s.heading.toLowerCase();
  if (h.startsWith("findings") && s.findings) return findingsBlock(scope, s.findings, open, at);
  if (h === "tasks" && tasks.length) return tasksTable(tasks, afterOf);
  if (h === "test plan") return testPlan(s.body);
  if (isEndSection(s.heading)) return endSection(scope, s.heading, s.body, open);
  return md(`## ${s.heading}\n\n${s.body}`);
}

/** The page for an open epic `e` (with its `text`), given the loaded tasks and the map of opened rows. */
export function epicPage(e, allTasks, open = S.epicOpen) {
  const d = parseEpicDoc(e.text), tasks = mine(e, allTasks), scope = `${e.project}/${e.id}`;
  const rest = d.sections.map((s, at) => section(s, at, e, tasks, open, scope)).join("");
  return `<div class="epic-page">${d.name ? `<h1>${esc(d.name)}</h1>` : ""}${header(e, d, tasks)}${epicProps(e, { after: /\bafter\s+(EPIC-\d+)/i.exec(d.facts.find(f => f.key === "Order")?.value || "")?.[1] || "" })}${inShort(d)}${grid(e, d)}${md(d.loose.filter(Boolean).join("\n\n"))}${rest}</div>`;
}
