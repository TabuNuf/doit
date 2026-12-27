// The epic page's properties box: state, deadline and After as controls, Created and Updated read only. Pure HTML, as taskProps.js.

import { S, esc, daysLeft } from "./state.js";
import { versionsOf, compareNumbers } from "./versionList.js";
import { heldByVersion } from "./epicList.js";

export const EPIC_STATES = ["Planned", "Active", "Parked", "Completed", "Archived"];

/** The state the select shows: the place when the epic is not open, else its status word. */
export function epicState(e) {
  if (e.completed) return (S.data?.closedEpics || []).find(c => c.project === e.project && c.id === e.id)?.archived ? "Archived" : "Completed";
  return e.parked ? "Parked" : e.status;
}

/** None and the versions that are not released; an epic that went out shows the version it went out with. */
function versionRow(e, mine, held) {
  const versions = versionsOf(e.project);
  if (!versions.length) return "";
  const numbers = versions.filter(v => v.state !== "Released" || v.number === mine).map(v => v.number).sort(compareNumbers);
  const options = [["", "None"], ...numbers.map(n => [n, n])].map(([v, l]) => `<option value="${esc(v)}" ${mine === v ? "selected" : ""}>${esc(l)}</option>`).join("");
  return `<dt>Version</dt><dd><select id="ep-version" aria-label="Version"${held ? " disabled" : ""}>${options}</select></dd>`;
}

/** `props`: {after} read from the epic's Order line by the page. */
export function epicProps(e, { after = "" } = {}) {
  const state = epicState(e), states = EPIC_STATES.includes(state) ? EPIC_STATES : [state, ...EPIC_STATES];
  const all = [...S.data?.epics || [], ...(S.data?.parkedEpics || []), ...(S.data?.closedEpics || [])];
  const listed = all.find(x => x.project === e.project && x.id === e.id), held = Boolean(listed) && heldByVersion(listed);
  const passed = e.deadline && daysLeft(e.deadline) < 0;
  return `<div class="props ep-props">
    <p class="props-head">Change any value here. Claude changes the same fields with <code>doit epic set ${esc(e.project)}/${esc(e.id)} key=value</code>.</p>
    <dl class="kv">
      <dt>State</dt><dd><select id="ep-state" aria-label="State"${held ? " disabled" : ""}>${states.map(v => `<option value="${esc(v)}" ${state === v ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></dd>
      ${versionRow(e, listed?.version ?? "", held)}
      <dt>Deadline</dt><dd><input type="date" id="ep-dl" value="${esc(e.deadline || "")}" aria-label="Deadline">${passed ? ` <span class="warnline">Deadline passed</span>` : ""}</dd>
      <dt>After</dt><dd><input id="ep-after" value="${esc(after)}" placeholder="EPIC-014" pattern="EPIC-\\d+" size="10" aria-label="The epic this one comes after"> <span class="muted">the epic this one comes after</span></dd>
      <dt>Created</dt><dd class="mono">${esc(e.created || "-")}${e.createdEstimated ? " (estimated)" : ""} <span class="muted">set by the board</span></dd>
      <dt>Updated</dt><dd class="mono">${esc(e.updated || "-")} <span class="muted">set by the board</span></dd>
    </dl>
  </div>`;
}
