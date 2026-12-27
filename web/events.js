// Every listener on the page, and the live reload from the server's change events.

import { S, $, keyOf, api, act, load, patch, task, reloadHeld, toast } from "./state.js";
import { render } from "./render.js";
import { nudge, dragKey } from "./ordering.js";
import { epicDragging, dropEpic } from "./epicMove.js";
import { loadProjectPage, pageProject } from "./projectPage.js";
import { openEpic, closeEpic, addContacts, epicClick, epicInput, epicChange } from "./epicView.js";
import { toggleFold } from "./epicList.js";
import { versionListClick } from "./versionList.js";
import { attempt, dialogClick, dialogInput, dialogKey } from "./versionDialogs.js";
import { versionClick, versionChange, versionInput, versionSubmit } from "./versionPage.js";
import { docsClick, docsInput, docsLeave, leavesLayout, refreshDocs } from "./docsView.js";
import { mediaClick, mediaError } from "./mediaView.js";
import { mediaListClick } from "./mediaList.js";
import { fileClick, fileInput, fileSubmit } from "./fileView.js";
import { uploading, uploadsDone, fileDrag, fileDrop, filePaste } from "./mediaDrop.js";
import { claudeClick, refreshClaude } from "./claudeView.js";
import { settingsClick, settingsChange, settingsSubmit, settingsInput } from "./projectSettings.js";
import { appSettingsClick, appSettingsKey } from "./appSettings.js";
import { marketingKey, marketingClick, marketingChange, marketingFocusOut, marketingSubmit, refreshMarketing, openMarketing } from "./marketingView.js";

/** Loads what the current view shows beyond the board data. */
const refreshView = () => S.view === "board" ? refreshDocs().then(() => { const pp = pageProject(); if (pp && !S.sel && !S.epic && !S.docs.active) return loadProjectPage(pp.id); }) : S.view === "claude" ? refreshClaude() : S.view === "marketing" ? refreshMarketing() : undefined;

/* ---------- Events ---------- */

document.addEventListener("click", ev => {
  if (dialogClick(ev.target)) return;
  if (appSettingsClick(ev.target)) return;
  const b = ev.target.closest("button, .row, tr[data-id]");
  if ("editdesc" in (b?.dataset || {}) || (ev.target.closest(".desc-view") && !ev.target.closest("a, img, video, .mdlink, .media-missing"))) return editDescription();
  if (S.projOpen && !ev.target.closest(".projmenu")) { S.projOpen = false; if (!b) return render(); }
  if (!b) { if (S.fOpen && !ev.target.closest(".pop")) { S.fOpen = false; render(); } return; }
  const d = b.dataset;
  const sel = () => task(S.sel);
  docsLeave(d);
  if (leavesLayout(d) || d.view || d.projectPage) S.settings.open = false;
  if (d.view) { S.view = d.view; render(); return d.view === "marketing" ? openMarketing() : refreshView(); }
  if (mediaListClick(d) || fileClick(d) || epicClick(d) || docsClick(d) || mediaClick(d) || claudeClick(d) || marketingClick(d) || settingsClick(d) || versionListClick(d) || versionClick(d)) return;
  // An epic that uses a media file, opened from the file's page.
  if (d.useEpic) {
    const project = d.useEpic.split("/")[0];
    S.docs.active = false;
    if (S.project !== "all" && S.project !== project) S.project = project;
    return openEpic(d.useEpic);
  }
  if ("projmenu" in d) { S.projOpen = !S.projOpen; return render(); }
  if (d.star) { const p = S.data.projects.find(x => x.id === d.star); return act(() => api("PATCH", `/api/projects/${encodeURIComponent(d.star)}`, { starred: !p.starred })); }
  if ("newproj" in d) { S.projOpen = false; S.newProj = true; S.npErr = ""; render(); $("#np-name").focus(); return; }
  if ("cancelproj" in d) { S.newProj = false; return render(); }
  if (d.newepic) { S.newEpic = d.newepic; render(); $("#ne-name").focus(); return; }
  if ("newtask" in d) { S.newTask = !S.newTask; render(); if (S.newTask) $("#nt-title")?.focus(); return; }
  if ("canceltask" in d) { S.newTask = false; return render(); }
  if (d.cyc) { const t = task(d.cyc); S.sel = d.cyc; return patch(t, { state: { backlog: "todo", todo: "progress", progress: "done" }[t.state] ?? "todo" }); }
  if (d.reopen) { S.sel = d.reopen; return patch(task(d.reopen), { state: "todo" }); }
  if (d.p) { S.projOpen = false; S.project = d.p; S.version = null; S.projectPage = null; S.epic = null; S.epicView = null; S.newTask = false; try { localStorage.setItem("doit.project", d.p); } catch { /* */ } return load().then(refreshView); }
  if (d.projectPage) { S.projectPage = d.projectPage; S.version = null; S.sel = null; S.epic = null; S.epicView = null; S.docs.active = false; render(); return loadProjectPage(d.projectPage); }
  if (d.ppParked) { S.ppParkedOpen[d.ppParked] = !S.ppParkedOpen[d.ppParked]; return render(); }
  if (d.openEpic) {
    // A second click on the epic already shown clears it; with a task open, it brings the epic back.
    if (S.epic === d.openEpic && S.epicView && !S.sel) { S.epic = null; S.epicView = null; return render(); }
    return openEpic(d.openEpic);
  }
  if (d.closeEpic) return closeEpic(d.closeEpic);
  if (d.addContacts) return addContacts(d.addContacts);
  if (d.epicOpen) { S.epicOpen[d.epicOpen] = !S.epicOpen[d.epicOpen]; return render(); }
  if (d.epicFold) { toggleFold(d.epicFoldP, d.epicFold); return render(); }
  if ("clearEpic" in d) { S.epic = null; S.epicView = null; return render(); }
  if (d.t) { const reload = d.t === "archived" || S.tab === "archived"; S.tab = d.t; return reload ? load() : render(); }
  if (d.o) { S.owner = d.o; return render(); }
  if ("fopen" in d) { S.fOpen = !S.fOpen; return render(); }
  if ("freset" in d) { S.f = { task: true, bug: true, test: true, due: "any" }; return render(); }
  if (d.fs) { S.font = Math.min(22, Math.max(12, S.font + Number(d.fs))); try { localStorage.setItem("doit.font", S.font); } catch { /* */ } return render(); }
  if (d.own) return patch(sel(), { owner: d.own });
  if (d.type) return patch(sel(), { type: d.type });
  if ("addcmt" in d) {
    const text = $("#cmt").value.trim();
    if (!text) return;
    const t = sel();
    return act(() => api("POST", `/api/tasks/${t.project}/${t.id}/comments`, { text, who: "human" }));
  }
  if (d.id) { S.sel = d.id; return render(); }
});

document.addEventListener("submit", ev => {
  ev.preventDefault();
  const f = ev.target;
  if (marketingSubmit(f) || settingsSubmit(f) || fileSubmit(f) || versionSubmit(f)) return;
  if (f.id === "np") {
    const body = { name: $("#np-name").value, path: $("#np-path").value, docs: $("#np-docs").value || "Docs" };
    api("POST", "/api/projects", body)
      .then(p => { S.newProj = false; S.project = p.id; S.epic = null; return load(); })
      .catch(e => { S.npErr = e.message; render(); });
  } else if (f.dataset.epicform) {
    const [project, number] = f.dataset.epicform.split("/"), name = $("#ne-name").value.trim();
    if (!name) { S.newEpic = null; return render(); }
    let key = null;
    // The epic is made first, then joins its version as a dragged one does: a patch asks "fix or new feature?".
    act(async () => { const r = await api("POST", "/api/epics", { project, name }); S.newEpic = null; S.epic = key = `${project}/${r.id}`; })
      .then(() => { if (key && number) return dropEpic(key, `version:${number}`); });
  } else if (f.id === "nt") {
    const [project, epic] = $("#nt-epic").value.split("/");
    const body = { project, epic, title: $("#nt-title").value, type: $("#nt-type").value, owner: $("#nt-owner").value };
    // The form stays until the task is written, in case a version asks about it first.
    const { title, type, owner } = body;
    attempt({ method: "POST", path: "/api/tasks", body, project, what: { task: { title, type, owner } },
      done: (t, later) => { S.newTask = false; if (!later) { S.sel = keyOf(t); S.tab = "open"; } } });
  }
});

document.addEventListener("keydown", ev => {
  if (dialogKey(ev) || appSettingsKey(ev) || marketingKey(ev)) return;
  const r = ev.target.closest && ev.target.closest(".row");
  if (r && (ev.key === "Enter" || ev.key === " ") && ev.target === r) { ev.preventDefault(); S.sel = r.dataset.id; docsLeave({ id: 1 }); render(); }
  if (r && ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown") && r.draggable) { ev.preventDefault(); nudge(r.dataset.id, ev.key === "ArrowUp" ? -1 : 1); }
  if (ev.key === "Escape") { S.fOpen = false; S.projOpen = false; S.newProj = false; S.newTask = false; S.newEpic = null; S.newVersion = null; S.mk.touchOpen = false; S.mk.newCampaign = false; S.media.renaming = false; render(); }
});

document.addEventListener("input", ev => {
  if (dialogInput(ev) || docsInput(ev) || epicInput(ev) || fileInput(ev) || settingsInput(ev) || versionInput(ev)) return;
  if (ev.target.id !== "q") return;
  S.q = ev.target.value;
  const pos = ev.target.selectionStart;
  render();
  const q = $("#q"); q.focus(); q.setSelectionRange(pos, pos);
});

document.addEventListener("change", ev => {
  if (marketingChange(ev) || settingsChange(ev) || epicChange(ev) || versionChange(ev)) return;
  const id = ev.target.id;
  if (id === "keep") return act(() => api("PUT", "/api/settings", { keepCompletedDays: Number(ev.target.value) }));
  if (id === "f-task" || id === "f-bug" || id === "f-test") { S.f[id.slice(2)] = ev.target.checked; return render(); }
  if (ev.target.name === "f-due") { S.f.due = ev.target.value; return render(); }
  const t = task(S.sel);
  if (!t) return;
  // A state change moves the task between tabs; the middle column stays on the tab the user chose.
  if (id === "st") return patch(t, { state: ev.target.value });
  if (id === "dlon") {
    const d = new Date(); d.setDate(d.getDate() + 7);
    return patch(t, { deadline: ev.target.checked ? d.toISOString().slice(0, 10) : "" });
  }
  if (id === "dl") return patch(t, { deadline: ev.target.value });
  if (id === "ag" || id === "mdl" || id === "eff") return patch(t, { [{ ag: "agent", mdl: "model", eff: "effort" }[id]]: ev.target.value.trim() });
  if (id === "blk") return patch(t, { blocks: ev.target.value.trim() });
});

// A picture or video that fails to load; the event does not bubble.
document.addEventListener("error", mediaError, true);

// A file dropped or pasted into a text box.
document.addEventListener("dragover", fileDrag);
document.addEventListener("drop", fileDrop);
document.addEventListener("paste", filePaste);

// Description saves when the field loses focus.
document.addEventListener("focusout", ev => {
  if (marketingFocusOut(ev)) return;
  if (ev.target.id !== "desc") return;
  // A box still active here means the window lost focus, not the box: a file may be on its way to it.
  saveDescription(ev.target, ev.target === document.activeElement);
});

async function saveDescription(box, away) {
  const t = task(S.sel);
  if (uploading()) await uploadsDone();
  const url = t && `/api/tasks/${t.project}/${t.id}`;
  if (away) {
    // Saved without a redraw, so the box and its cursor stay.
    if (!t || box.value === t.description) return;
    const description = box.value;
    return api("PATCH", url, { description }).then(() => { t.description = description; }, e => toast(e.message));
  }
  const editing = S.descEdit;
  if (!t || editing === keyOf(t)) S.descEdit = null;
  if (!t || box.value === t.description) { if (editing) render(); return; }
  act(async () => { await api("PATCH", url, { description: box.value }); });
}

function editDescription() {
  S.descEdit = S.sel;
  render();
  $("#desc")?.focus();
}

// The server says "changed" on any disk change. Reload at once unless the user is mid-edit, else
// remember it and reload when the hold ends.
let pending = false;
const held = () => uploading() || reloadHeld(S, document.activeElement, Boolean(dragKey || epicDragging()));
function reloadNow() {
  pending = false;
  load().then(refreshView);
}
function maybeReload() {
  if (!pending || document.visibilityState !== "visible" || held()) return;
  reloadNow();
}
const onChanged = () => { pending = true; maybeReload(); };
if (typeof EventSource !== "undefined") new EventSource("/api/events").onmessage = onChanged;
// Each way a hold can end; the cheap tick catches forms and menus closed by a click.
for (const ev of ["focusout", "pointerup", "dragend", "visibilitychange"]) document.addEventListener(ev, () => setTimeout(maybeReload, 0));
setInterval(maybeReload, 500);

load().then(refreshView);
