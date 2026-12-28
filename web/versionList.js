// A project's versions in the left pane: each with its open epics nested, then + New version, No version and Released.
// Folds are kept per browser.

import { S, esc, redraw, progressBar, freeze, leftOut } from "./state.js";
import { epicBtn, newEpic } from "./epicList.js";

export const versionsOf = project => S.data?.versions?.[project] || [];

export const compareNumbers = (a, b) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

export const daysText = d => `${Math.abs(d)} ${Math.abs(d) === 1 ? "day" : "days"} ${d < 0 ? "late" : "left"}`;

export const versionUrl = (project, number) => `/api/versions/${encodeURIComponent(project)}/${encodeURIComponent(number)}`;

/** Running first (a minor or major before a patch), then by number. */
const order = v => v.running ? (v.type === "patch" ? 1 : 0) : 2;

/** A fold the reader has not touched takes `dflt`. */
const unfolded = (key, dflt = true) => S.vFold[key] ?? dflt;

export function toggleVersionFold(key, dflt = true) {
  S.vFold[key] = !unfolded(key, dflt);
  try { localStorage.setItem("doit.versionFold", JSON.stringify(S.vFold)); } catch { /* storage off */ }
}

function versionRow(project, v, epics) {
  const key = `${project}/${v.number}`, open = unfolded(key);
  const late = v.daysLeft !== null && v.daysLeft < 0;
  const days = v.daysLeft === null ? "" : `<span${late ? ` class="late"` : ""}>${daysText(v.daysLeft)}</span> · `;
  const pct = v.total ? Math.round(v.done / v.total * 100) : 0;
  const mine = epics.filter(e => e.version === v.number).sort((a, b) => Boolean(a.fixes) - Boolean(b.fixes));
  const empty = v.state === "Released" ? `<div class="vnone muted">No open epics</div>` : "";
  // A released version takes nothing, so it is no drop target.
  const drop = v.state === "Released" ? "" : ` data-drop-epic="version:${esc(v.number)}" data-project="${esc(project)}"`;
  return `<div class="vdrop"${drop}><div class="ver"><button class="vfold" data-v-fold="${esc(key)}" aria-expanded="${open}" aria-label="Epics of ${esc(v.number)}">${open ? "▾" : "▸"}</button>
    <button class="vrow" data-open-version="${esc(key)}" aria-pressed="${S.version === key}" title="Show this version">
      <span class="t"><span><b>${esc(v.number)}</b><span class="estate vtag${v.running ? " running" : ""}">${esc(v.state)}</span></span><span class="n">${days}${v.done}/${v.total}</span></span>
      ${v.goal ? `<span class="vgoal" title="${esc(v.goal)}">${esc(v.goal)}</span>` : ""}
      ${v.running ? progressBar(pct, { select: false }) : ""}</button></div>
    <div class="sec-body vbody"${open ? "" : " hidden"}>${mine.map(epicBtn).join("") || empty}${v.state === "Planned" ? newEpic(project, v.number) : ""}</div></div>`;
}

/** The + New version button, or its form; what is typed stays in `S.newVersion` across redraws. */
export function newVersion(project) {
  const n = S.newVersion;
  if (n?.project !== project) return `<button class="addbtn" data-new-version="${esc(project)}">+ New version</button>`;
  return `<form class="vform" data-vform="${esc(project)}" aria-label="New version">
    <input id="nv-number" aria-label="Version number" placeholder="Number, such as 1.5.0" required value="${esc(n.number)}">
    <input id="nv-goal" aria-label="Goal" placeholder="Goal, one line" value="${esc(n.goal)}">
    <label for="nv-target">Target date<input type="date" id="nv-target" value="${esc(n.target)}"></label>
    <div><button type="submit">Add</button><button type="button" data-v-cancel>Cancel</button></div></form>`;
}

function released(project, list, epics) {
  if (!list.length) return "";
  const key = `${project}/released`, open = unfolded(key, false);
  const held = epics.filter(e => list.some(v => v.number === e.version)).length;
  return `<button class="sub-h fold" data-v-released="${esc(project)}" aria-expanded="${open}">${open ? "▾" : "▸"} Released<span class="c">${list.length}</span>${held ? `<span class="c">· ${held} open ${held === 1 ? "epic" : "epics"}</span>` : ""}</button>`
    + `<div class="sec-body"${open ? "" : " hidden"}>${list.map(v => versionRow(project, v, epics)).join("")}</div>`;
}

/** The epics area of a project that has versions; `adding` is the + New epic button or form. Every open epic is drawn once. */
export function versionList(project, epics, adding) {
  const all = [...versionsOf(project)].sort((a, b) => order(a) - order(b) || compareNumbers(a.number, b.number));
  const numbers = new Set(all.map(v => v.number));
  const loose = epics.filter(e => !numbers.has(e.version));
  return all.filter(v => v.state !== "Released").map(v => versionRow(project, v, epics)).join("")
    + newVersion(project)
    + `<div class="open-zone" data-drop-epic="none" data-project="${esc(project)}"><div class="sub-h">No version<span class="c">${loose.length}</span></div>${loose.map(epicBtn).join("")}</div>${adding}`
    + released(project, all.filter(v => v.state === "Released"), epics);
}

/** The line above the Open tab's lists while a version runs: what is shown, and the way to the rest. */
export function versionLine() {
  const f = freeze();
  if (!f) return "";
  const only = `Only ${f.numbers.join(" and ")}`, all = S.versionAll[S.project], n = leftOut(f);
  const rest = n === 1 ? "1 other task is left out." : `${n || "No"} other ${n ? "tasks are" : "task is"} left out.`;
  return `<div class="v-line"><span>${all ? "All tasks are shown." : `<b>${esc(only)}.</b> ${rest}`}</span><button data-v-all>${all ? esc(only) : "Show all"}</button></div>`;
}

function toggleAll() {
  S.versionAll[S.project] = !S.versionAll[S.project];
  try { localStorage.setItem("doit.versionAll", JSON.stringify(S.versionAll)); } catch { /* storage off */ }
}

/** A click on the list's own controls, and on the Open tab's version line. */
export function versionListClick(d) {
  if (d.openVersion) {
    Object.assign(S, { version: d.openVersion, sel: null, epic: null, epicView: null, projectPage: null });
    S.docs.active = false; S.settings.open = false;
  } else if ("vAll" in d) toggleAll();
  else if (d.vFold) toggleVersionFold(d.vFold);
  else if (d.vReleased) toggleVersionFold(`${d.vReleased}/released`, false);
  else if (d.newVersion) {
    S.newVersion = { project: d.newVersion, number: "", goal: "", target: "" };
    redraw();
    document.querySelector("#nv-number")?.focus();
    return true;
  } else if ("vCancel" in d) S.newVersion = null;
  else return false;
  redraw();
  return true;
}
