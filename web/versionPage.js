// The version page in the Detail pane: the state's button, four figures, what holds it, its epics, their commits and the log.
// A Released version is read only.

import { S, esc, api, load, toast, redraw, progressBar, fmtDate, keyOf, shownTasks } from "./state.js";
import { versionsOf, daysText, versionUrl } from "./versionList.js";
import { attempt } from "./versionDialogs.js";
import { startMove, goBack } from "./versionStateDialogs.js";
import { whoChip } from "./chips.js";
import { heldByVersion } from "./epicList.js";
import { commitsBlock, commitsClick } from "./versionCommits.js";

/** The version `S.version` names, or null; one that has gone is forgotten. */
export function shownVersion() {
  if (!S.version) return null;
  const [project, number] = S.version.split("/");
  const v = versionsOf(project).find(x => x.number === number);
  if (!v) { S.version = null; return null; }
  return { project, v };
}

/** The state the version moves to next, with the button's words. */
export function nextState(v) {
  if (v.state === "Planned") return v.type === "patch" ? ["Stabilizing", "Start stabilizing"] : ["Locked", "Lock"];
  if (v.state === "Locked") return ["Stabilizing", "Start stabilizing"];
  return v.state === "Stabilizing" ? ["Released", "Release"] : null;
}

/** One state back, or null. */
export const previousState = v => v.state === "Locked" ? "Planned" : v.state === "Stabilizing" ? (v.type === "patch" ? "Planned" : "Locked") : null;

const figure = (n, label, cls = "") => `<div class="v-fig${cls}"><b>${n}</b><span>${label}</span></div>`;

function figures(v) {
  const d = v.daysLeft;
  const days = d === null ? figure("-", "no target date") : figure(Math.abs(d), daysText(d).replace(/^\d+ /, ""), d < 0 ? " late" : "");
  return `<div class="v-figs">${days}${figure(v.openHuman, "for you", " you")}${figure(v.openAi, "for Claude", " claude")}${figure(v.added, v.added === 1 ? "feature added" : "features added")}</div>`;
}

function holding(project, v) {
  const tasks = v.holding.map(id => shownTasks().find(t => t.project === project && t.id === id)).filter(Boolean);
  const rows = tasks.map(t => `<button class="pp-row" data-id="${esc(keyOf(t))}"><span class="mono muted">${esc(t.id)}</span><b>${esc(t.title)}</b>${whoChip(t.owner)}</button>`).join("");
  return `<div class="ep-sec"><h2>What is holding it</h2>${rows || `<div class="muted">No open task blocks another, and none waits for you.</div>`}</div>`;
}

function addEpic(project, v) {
  const out = [...S.data.epics, ...(S.data.parkedEpics || [])].filter(e => e.project === project && e.version !== v.number && !heldByVersion(e));
  return `<select id="v-add" aria-label="Add epic"><option value="">+ Add epic</option>${out.map(e => `<option value="${esc(e.id)}">${esc(e.id)} ${esc(e.name)}${e.version ? ` (in ${esc(e.version)})` : ""}</option>`).join("")}</select>`;
}

function epicRows(project, v, readOnly) {
  const rows = v.epics.map(e => {
    const pct = e.total ? Math.round(e.done / e.total * 100) : 0;
    const out = readOnly || e.fixes ? "" : `<button class="v-out" data-v-out="${esc(e.id)}" aria-label="Take ${esc(e.id)} out of ${esc(v.number)}">Take out</button>`;
    return `<div class="v-row"><button class="pp-row" data-open-epic="${esc(`${project}/${e.id}`)}"><span class="mono muted">${esc(e.id)}</span><b>${esc(e.name)}</b>${progressBar(pct)}<span class="mono muted">${e.done}/${e.total}</span></button>${out}</div>`;
  }).join("");
  return `<div class="ep-sec"><div class="v-h2"><h2>Epics</h2>${readOnly ? "" : addEpic(project, v)}</div>${rows || `<div class="muted">No epics yet.</div>`}</div>`;
}

function logRows(v) {
  const named = ["feature", "fix", "left"];
  const rows = v.log.map(l => `<div class="v-log"><span class="mono muted">${esc(fmtDate(l.at))}</span><span>${named.includes(l.kind) ? `${esc(l.ref)} ` : ""}${esc(l.text)}</span></div>`).join("");
  const title = v.state === "Locked" || v.state === "Stabilizing" ? "Since the lock" : "Log";
  return `<div class="ep-sec"><h2>${title}</h2>${rows || `<div class="muted">Nothing yet.</div>`}</div>`;
}

function head(v) {
  const next = nextState(v);
  return `<div class="v-head"><div><input id="v-number" class="v-number" value="${esc(v.number)}" aria-label="Version number"><div class="mono muted">Cut from ${esc(v.cutFrom)}</div></div>
    <div class="v-acts">${previousState(v) ? `<button class="v-quiet" data-v-back>Go back</button>` : ""}<button class="v-next" data-v-state="${next[0]}">${next[1]}</button></div></div>
    <textarea id="v-goal" class="v-goal" rows="2" aria-label="Goal" placeholder="One line: what this version is for">${esc(v.goal)}</textarea>
    <label class="v-target" for="v-target">Target date <input type="date" id="v-target" value="${esc(v.target || "")}"></label>`;
}

function releasedHead(v) {
  const dates = [["Target", v.target], ["Locked", v.locked], ["Stabilizing", v.stabilizing], ["Released", v.released]].filter(([, d]) => d);
  return `<div class="v-head"><div><h1>${esc(v.number)}</h1><div class="mono muted">Cut from ${esc(v.cutFrom)}</div></div></div>
    <p>${esc(v.goal)}</p><div class="mono muted">${dates.map(([l, d]) => `${l} ${esc(fmtDate(d))}`).join(" · ")}</div>
    ${v.around ? `<p class="warnline">Shipped around: ${esc(v.around)}</p>` : ""}`;
}

/** The Detail pane for one version; `tools` is the header's right-hand controls. */
export function versionPane({ project, v }, tools) {
  const done = v.state === "Released";
  return `<section class="pane" aria-label="Version ${esc(v.number)}"><div class="pane-h">Version · ${esc(v.number)} · ${esc(v.state)}${tools}</div>
    <div class="pane-b detail" data-scroll="version:${esc(`${project}/${v.number}`)}"><div class="epic-page version-page">
    ${done ? releasedHead(v) : head(v) + figures(v) + holding(project, v)}${epicRows(project, v, done)}${commitsBlock(project, v.number)}${logRows(v)}
    ${v.state === "Planned" ? `<button class="v-quiet" data-v-remove>Remove version</button>` : ""}</div></div></section>`;
}

/** Sends a change, then reloads; a refusal shows as the toast and the stored values come back. Focus stays in its field. */
async function send(method, path, body, after) {
  const focused = document.activeElement?.id;
  try { after?.(await api(method, path, body)); await load(); }
  catch (e) { toast(e.message); redraw(); }
  if (focused) document.getElementById(focused)?.focus();
}

/** The page's buttons. */
export function versionClick(d) {
  if (commitsClick(d)) return true;
  const shown = shownVersion();
  if (!shown) return false;
  const { project, v } = shown, url = versionUrl(project, v.number);
  if (d.vState) startMove(project, v, d.vState);
  else if ("vBack" in d) goBack(project, v, previousState(v));
  else if (d.vOut) attempt({ method: "POST", path: `${url}/leave`, body: { epic: d.vOut }, project, what: { epic: d.vOut } });
  else if ("vRemove" in d) {
    if (confirm(`Remove ${v.number}? Its epics stay, in no version.`)) send("DELETE", url, undefined, () => { S.version = null; });
  } else return false;
  return true;
}

/** A field edited in place, or an epic picked in + Add epic. */
export function versionChange(ev) {
  const { id, value } = ev.target;
  const field = { "v-number": "number", "v-goal": "goal", "v-target": "target" }[id];
  if (!field && id !== "v-add") return false;
  const shown = shownVersion();
  if (!shown) return true;
  const { project, v } = shown, url = versionUrl(project, v.number);
  if (id === "v-add") { if (value) attempt({ method: "POST", path: `${url}/join`, body: { epic: value }, project, what: { epic: value }, revert: true }); }
  else send("PATCH", url, { [field]: value.replace(/\s*\n\s*/g, " ").trim() }, r => { S.version = `${project}/${r.number}`; });
  return true;
}

/** Keeps what is typed in the New version form, so a redraw does not lose it. */
export function versionInput(ev) {
  const field = { "nv-number": "number", "nv-goal": "goal", "nv-target": "target" }[ev.target.id];
  if (!field || !S.newVersion) return false;
  S.newVersion[field] = ev.target.value;
  return true;
}

export function versionSubmit(form) {
  const project = form.dataset.vform;
  if (!project) return false;
  const { number, goal, target } = S.newVersion;
  send("POST", `/api/versions/${encodeURIComponent(project)}`, { number, goal, target: target || null }, r => {
    Object.assign(S, { newVersion: null, version: `${project}/${r.number}`, sel: null, epic: null, epicView: null, projectPage: null });
  });
  return true;
}
