// The views: top bar, epic pane, task list and detail pane, as HTML strings.

import { S, TABS, STATES, FUNNEL, $, esc, keyOf, daysLeft, fmtDate, tabOf, hasFilter, projects, proj, color, task, visible, sectionLists, dueSoonTasks } from "./state.js";
import { bindDrag } from "./ordering.js";
import { bindEpicDrag } from "./epicMove.js";
import { epicViewPane } from "./epicView.js";
import { shownVersion, versionPane } from "./versionPage.js";
import { leftPane } from "./leftPane.js";
import { versionLine } from "./versionList.js";
import { docsPanes } from "./docsView.js";
import { claudePanes } from "./claudeView.js";
import { marketingPanes, marketingTabs } from "./marketingView.js";
import { taskProps } from "./taskProps.js";
import { projectPage, pageProject } from "./projectPage.js";
import { whoChip } from "./chips.js";
import { setLayout } from "./resize.js";
import { contactButton, ensureContactNames } from "./contactNames.js";
import { renderMarkdown, inline } from "./markdown.js";
import { headline } from "./headline.js";
import { PROJECT_KINDS, settingsShown, settingsHtml } from "./projectSettings.js";
import { keepScroll } from "./scrollKeep.js";
import { draw } from "./keepMedia.js";
import { retryMissing } from "./mediaView.js";

const TYPE_LABEL = { task: "Task", bug: "Bug", test: "Test" };

export { PROJECT_KINDS };

/* ---------- Render ---------- */

export function render() {
  if (!S.data) return;
  if (S.data.tasks.some(t => t.contact)) ensureContactNames();
  document.documentElement.style.setProperty("--fs", S.font + "px");
  renderTop();
  const restoreScroll = keepScroll($("#panes"));
  renderPanes();
  restoreScroll();
  retryMissing($("#panes"));
}

function renderPanes() {
  const docLayout = S.view === "board" && S.docs.active;
  setLayout(docLayout ? "docs" : S.view, docLayout && S.docs.linkedClosed);
  if (docLayout) { draw($("#panes"), leftPane() + docsPanes(fontCtl())); return; }
  if (S.view === "claude") { draw($("#panes"), claudePanes()); return; }
  if (S.view === "marketing") { draw($("#panes"), marketingPanes()); return; }
  if (settingsShown()) { draw($("#panes"), leftPane() + settingsHtml()); return; }
  draw($("#panes"), leftPane() + listPane() + detailPane());
  bindDrag();
  bindEpicDrag();
}

function renderTop() {
  const tasks = dueSoonTasks(), due = tasks.length;
  const names = tasks.map(t => `${t.id} ${t.title} (due ${fmtDate(t.deadline)})`).join("\n");
  const what = esc(`${due} of your tasks ${due === 1 ? "is" : "are"} due within 7 days. Finish or move the deadline of:\n${names}\nThe Claude view lists them under Waiting on you.`);
  const badge = due ? `<span class="badge" title="${what}">${due} due</span>` : "";
  $("#views").innerHTML = [["board", "Board", ""], ["claude", "Claude", badge], ["marketing", "Marketing", ""]]
    .map(([v, l, b]) => `<button aria-pressed="${S.view === v}" data-view="${v}"${v === "claude" && due ? ` aria-label="Claude, ${what.replace(/\n/g, " ")}"` : ""}>${l}${b}</button>`).join("");
  $("#projects").innerHTML = S.view === "marketing" ? marketingTabs(S.mk.pane) : projectBar();
  $("#modal").innerHTML = S.newProj ? `<form class="form" id="np" aria-label="New project">
    <label for="np-name">Project name<input id="np-name" required placeholder="Storm Haven"></label>
    <label for="np-path">Folder<input id="np-path" required placeholder="~/Unity/Storm-Haven" style="width:240px"></label>
    <label for="np-docs">Docs folder<input id="np-docs" value="Docs" style="width:140px"></label>
    <button type="submit">Create project</button><button type="button" data-cancelproj>Cancel</button>
    <div class="muted" style="font-size:12px;width:100%">A project's board lives in Doit's board.db. Adding a project imports its epic files if it has any, and creates a rolling bug epic when it has no epics.</div>
    ${S.npErr ? `<div class="err">${esc(S.npErr)}</div>` : ""}</form>` : "";
}

/** All projects, the starred projects, then a menu of every project to pick, star or add one. */
function projectBar() {
  const dot = p => `<span class="dot" style="background:${color(p.id)}"></span>`;
  const chip = p => `<button class="chip" aria-pressed="${S.project === p.id}" data-p="${esc(p.id)}">${p.id !== "all" ? dot(p) : ""}${esc(p.name)}</button>`;
  const ps = projects();
  const cur = S.project !== "all" && !proj(S.project).starred ? proj(S.project) : null;
  const rows = ps.map(p => `<div class="projrow">
      <button class="star" data-star="${esc(p.id)}" aria-pressed="${!!p.starred}" aria-label="${p.starred ? "Unstar" : "Star"} ${esc(p.name)}" title="${p.starred ? "Take off the top bar" : "Pin to the top bar"}">${p.starred ? "★" : "☆"}</button>
      <button class="projpick" data-p="${esc(p.id)}" aria-current="${S.project === p.id}">${dot(p)}${esc(p.name)}</button></div>`).join("");
  const menu = S.projOpen ? `<div class="pop projpop" role="dialog" aria-label="Projects">${rows}<button class="projpick projnew" data-newproj>+ New project</button></div>` : "";
  return chip({ id: "all", name: "All projects" }) + ps.filter(p => p.starred).map(chip).join("")
    + `<div class="projmenu"><button class="chip" data-projmenu aria-expanded="${S.projOpen}" aria-pressed="${!!cur}">${cur ? dot(cur) + esc(cur.name) : "Projects"}<span aria-hidden="true">▾</span></button>${menu}</div>`;
}

export function rowHtml(t, i, sec) {
  const dl = t.deadline ? daysLeft(t.deadline) : null;
  const due = t.deadline && tabOf(t.state) === "open" ? `<span class="pill due ${dl <= 2 ? "late" : ""}" title="Deadline ${t.deadline}">${dl < 0 ? "late" : "due " + fmtDate(t.deadline)}</span>` : "";
  const open = sec === "active" || sec === "backlog";
  const k = esc(keyOf(t));
  const grip = open ? `<span class="grip" title="Drag to reorder (or Alt + arrow keys)" aria-hidden="true"></span>` : "<span></span>";
  const rank = sec === "active" ? `<span class="rank">${i + 1}</span>` : `<span class="rank"></span>`;
  const stLabel = { backlog: ["Backlog", "To-do"], todo: ["To-do", "In progress"], progress: ["In progress", "Completed"] }[t.state];
  const st = open && stLabel ? `<button class="pill st ${t.state === "progress" ? "prog" : ""}" data-cyc="${k}" title="Click to move to ${stLabel[1]}">${stLabel[0]}</button>` : "";
  const left = t.state === "done" && t.completed ? `<span class="pill due" title="Moves to the archive">archives in ${Math.max(0, S.data.settings.keepCompletedDays + daysLeft(t.completed))} d</span><button class="pill st" data-reopen="${k}">Reopen</button>` : "";
  const arch = t.state === "archived" ? `<button class="pill st" data-reopen="${k}">Restore</button>` : "";
  const contact = t.contact ? contactButton(t.contact) : "";
  const projPill = S.project === "all" ? `<span class="pill"><span class="dot" style="background:${color(t.project)}"></span>${esc(proj(t.project).name)}</span>` : "";
  return `<div class="row" tabindex="0" role="option" aria-selected="${S.sel === keyOf(t)}" data-id="${k}" data-sec="${sec}" draggable="${open}">
    ${grip}${rank}<span class="tdot ${t.type}" title="${TYPE_LABEL[t.type] || "Task"}"></span><span class="mono muted">${t.id}</span><span class="title">${inline(headline(t.title).head)}</span>
    <span class="pills">${st}${due}${contact}${projPill}${left}${arch}<span class="own" title="${t.owner === "ai" ? "Claude" : "You"}">${t.owner === "ai" ? "🤖" : "🧑"}</span></span></div>`;
}

/** One line above the Active section when the selected epic is not open and its open tasks are listed. */
function hiddenNote(base) {
  if (!S.epic || !base.some(t => t.hidden)) return "";
  const same = e => `${e.project}/${e.id}` === S.epic;
  const closed = (S.data.closedEpics || []).find(same);
  const place = (S.data.parkedEpics || []).some(same) ? "parked" : closed ? (closed.archived ? "archived" : "completed") : "not open";
  return `<div class="note">${esc(S.epic.split("/")[1])} is ${place}, so its open tasks show only here. Drag it onto the open epics to bring them back.</div>`;
}

function listBody(base) {
  const none = msg => `<div class="empty">${msg}</div>`;
  if (S.tab === "open") {
    const { active, backlog } = sectionLists(base);
    return `${hiddenNote(base)}${versionLine()}<div class="sec-h" data-drop="active">Active<span class="c">${active.length}</span><span class="muted">Ranked. Drag rows by the handle; drop here to put a task at the top.</span></div>
      ${active.map((t, i) => rowHtml(t, i, "active")).join("") || none("Nothing active.")}
      <div class="sec-h" data-drop="backlog">Backlog<span class="c">${backlog.length}</span><span class="muted">Not planned. Claude does not pick these up.</span></div>
      ${backlog.map((t, i) => rowHtml(t, i, "backlog")).join("") || none("Backlog is empty.")}`;
  }
  if (S.tab === "done") {
    const list = base.filter(t => t.state === "done").sort((a, b) => (b.completed || "").localeCompare(a.completed || ""));
    return `<div class="setting"><label for="keep">Move completed tasks to the archive after</label><input type="number" id="keep" min="1" max="90" value="${S.data.settings.keepCompletedDays}"> days</div>
      ${list.map((t, i) => rowHtml(t, i, "done")).join("") || none("Nothing completed recently.")}`;
  }
  const list = base.filter(t => t.state === "archived");
  return `<div class="setting">Claude never reads the archive. Archived task files live in the docs folder's Archive/.</div>
    ${list.map((t, i) => rowHtml(t, i, "archived")).join("") || none("Archive is empty.")}`;
}

function newTaskForm() {
  if (!S.newTask) return "";
  const epics = S.data.epics.filter(e => S.project === "all" || e.project === S.project);
  if (!epics.length) return `<div class="setting">Add an epic first.</div>`;
  const pre = S.epic || "";
  return `<form class="form form-task" id="nt">
    <label for="nt-title" style="flex:1;min-width:200px">Title<input id="nt-title" required></label>
    <label for="nt-epic">Epic<select id="nt-epic">${epics.map(e => { const k = `${e.project}/${e.id}`; return `<option value="${esc(k)}" ${k === pre ? "selected" : ""}>${S.project === "all" ? esc(proj(e.project).name) + " · " : ""}${e.id} ${esc(e.name)}</option>`; }).join("")}</select></label>
    <label for="nt-type">Type<select id="nt-type"><option value="task">Task</option><option value="bug">Bug</option><option value="test">Test</option></select></label>
    <label for="nt-owner">Owner<select id="nt-owner"><option value="human">🧑 Me</option><option value="ai">🤖 Claude</option></select></label>
    <button type="submit">Add task</button><button type="button" data-canceltask>Cancel</button></form>`;
}

export function listPane() {
  const base = visible();
  const count = v => base.filter(t => tabOf(t.state) === v).length;
  const epic = S.epic && S.data.epics.find(e => `${e.project}/${e.id}` === S.epic);
  return `<section class="pane">
    <div class="toolbar">
      <input type="search" id="q" placeholder="Search by number (T-014) or text" value="${esc(S.q)}" aria-label="Search tasks">
      <div class="seg" role="group" aria-label="Owner">${[["all", "All"], ["human", "🧑 Mine"], ["ai", "🤖 Claude's"]].map(([v, l]) => `<button aria-pressed="${S.owner === v}" data-o="${v}">${l}</button>`).join("")}</div>
      <div class="filt"><button data-fopen aria-expanded="${S.fOpen}" aria-label="Filter" class="${hasFilter() ? "on" : ""}">${FUNNEL}${hasFilter() ? "On" : ""}</button>
        ${S.fOpen ? `<div class="pop" role="dialog" aria-label="Filter">
          <div class="sect">Type</div>
          <label><input type="checkbox" id="f-task" ${S.f.task ? "checked" : ""}><span class="tdot task"></span>Tasks</label>
          <label><input type="checkbox" id="f-bug" ${S.f.bug ? "checked" : ""}><span class="tdot bug"></span>Bugs</label>
          <label><input type="checkbox" id="f-test" ${S.f.test ? "checked" : ""}><span class="tdot test"></span>Tests</label>
          <div class="sect">Due date</div>
          ${[["any", "Any"], ["week", "Due within 7 days"], ["has", "Has a due date"], ["none", "No due date"]].map(([v, l]) => `<label><input type="radio" name="f-due" value="${v}" ${S.f.due === v ? "checked" : ""}>${l}</label>`).join("")}
          <button data-freset style="margin-top:6px">Clear filters</button></div>` : ""}</div>
      <button data-newtask>+ Task</button>
    </div>
    ${newTaskForm()}
    <div class="tabs" role="tablist">${TABS.map(([v, l]) => `<button role="tab" aria-pressed="${S.tab === v}" data-t="${v}">${l}${v === "archived" && S.tab !== "archived" ? "" : `<span class="c">${count(v)}</span>`}</button>`).join("")}</div>
    ${epic ? `<div class="filterline">Filtered to <b>${epic.id} ${esc(epic.name)}</b><button data-clear-epic>Clear</button></div>` : ""}
    <div class="pane-b" role="listbox" id="list">${listBody(base)}</div>
  </section>`;
}

function fontCtl() {
  return `<span class="fsz"><button data-fs="-1" aria-label="Smaller text">A−</button><span class="mono">${S.font}</span><button data-fs="1" aria-label="Larger text">A+</button></span>`;
}

// The description reads as markdown; a click (or Edit) turns it into the text box, which saves on leaving.
// Story openers (As, I want, so that) in the first three lines show bold; the stored text is untouched.
export function boldStory(text) {
  return text.split("\n").map((l, i) => i < 3 ? l.replace(/^(As|I want|So that)\b/i, "**$1**") : l).join("\n");
}

export function descSection(t) {
  if (S.descEdit !== keyOf(t) && t.description) {
    return `<div class="sect">Description<button class="lnk" data-editdesc aria-label="Edit the description">Edit</button></div>
    <div class="doc desc-view" title="Click to edit">${renderMarkdown(boldStory(t.description))}</div>`;
  }
  return `<div class="sect">Description<span id="saved"></span></div>
    <textarea id="desc" class="desc-in" aria-label="Description" placeholder="No description yet. Click to write one.">${esc(t.description)}</textarea>`;
}

function detailPane() {
  const t = S.sel && task(S.sel);
  const version = !t && shownVersion();
  if (version) return versionPane(version, fontCtl());
  if (!t && S.epicView) return epicViewPane(fontCtl());
  const pp = !t && pageProject();
  if (pp) return `<section class="pane"><div class="pane-h">Detail${fontCtl()}</div><div class="pane-b detail" data-scroll="project:${esc(pp.id)}">${projectPage(pp)}</div></section>`;
  if (!t) return `<section class="pane"><div class="pane-h">Detail${fontCtl()}</div><div class="pane-b"><div class="empty">Select a task.</div></div></section>`;
  const { head, rest } = headline(t.title);
  return `<section class="pane"><div class="pane-h">Detail${fontCtl()}</div><div class="pane-b detail" data-scroll="task:${esc(keyOf(t))}">
    <div class="mono muted">${t.id} · ${esc(t.epicName)}</div>
    <h2>${inline(head)}</h2>
    <div class="pills" style="justify-content:flex-start"><span class="pill"><span class="tdot ${t.type}"></span>${TYPE_LABEL[t.type] || "Task"}</span>${whoChip(t.owner)}<span class="pill"><span class="dot" style="background:${color(t.project)}"></span>${esc(proj(t.project).name)}</span></div>
    ${rest ? `<div class="sect" style="margin-top:8px">Spec</div><div class="doc spec">${renderMarkdown(rest)}</div>` : ""}
    ${taskProps(t)}
    ${descSection(t)}
    <div class="sect">Done when</div>
    <p>${esc(t.doneWhen || "Not written yet.")}</p>
    <div class="sect">Comments<span class="muted" style="text-transform:none;letter-spacing:0"> · ${t.comments.length}</span></div>
    ${t.comments.map(c => `<div class="cmt"><div class="cmt-h"><span>${c.who === "ai" ? "🤖 Claude" : "🧑 You"}</span><span class="mono muted">${esc(c.at)}</span></div><div style="white-space:pre-wrap">${esc(c.text)}</div></div>`).join("")}
    <label for="cmt" class="muted" style="font-size:12px">Add a comment</label>
    <textarea id="cmt" class="cmt-in" rows="3" placeholder="Claude reads new comments on its tasks before it continues."></textarea>
    <div style="display:flex;justify-content:flex-end;margin-top:6px"><button data-addcmt>Comment</button></div>
  </div></section>`;
}
