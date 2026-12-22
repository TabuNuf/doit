// The epic page's properties box: state, deadline and After as controls, Created and Updated read only. Pure HTML, as taskProps.js.

import { S, esc, daysLeft } from "./state.js";

export const EPIC_STATES = ["Planned", "Active", "Parked", "Completed", "Archived"];

/** The state the select shows: the place when the epic is not open, else its status word. */
export function epicState(e) {
  if (e.completed) return (S.data?.closedEpics || []).find(c => c.project === e.project && c.id === e.id)?.archived ? "Archived" : "Completed";
  return e.parked ? "Parked" : e.status;
}

/** `props`: {after} read from the epic's Order line by the page. */
export function epicProps(e, { after = "" } = {}) {
  const state = epicState(e), states = EPIC_STATES.includes(state) ? EPIC_STATES : [state, ...EPIC_STATES];
  const passed = e.deadline && daysLeft(e.deadline) < 0;
  return `<div class="props ep-props">
    <p class="props-head">Change any value here. Claude changes the same fields with <code>doit epic set ${esc(e.project)}/${esc(e.id)} key=value</code>.</p>
    <dl class="kv">
      <dt>State</dt><dd><select id="ep-state" aria-label="State">${states.map(v => `<option value="${esc(v)}" ${state === v ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></dd>
      <dt>Deadline</dt><dd><input type="date" id="ep-dl" value="${esc(e.deadline || "")}" aria-label="Deadline">${passed ? ` <span class="warnline">Deadline passed</span>` : ""}</dd>
      <dt>After</dt><dd><input id="ep-after" value="${esc(after)}" placeholder="EPIC-014" pattern="EPIC-\\d+" size="10" aria-label="The epic this one comes after"> <span class="muted">the epic this one comes after</span></dd>
      <dt>Created</dt><dd class="mono">${esc(e.created || "-")}${e.createdEstimated ? " (estimated)" : ""} <span class="muted">set by the board</span></dd>
      <dt>Updated</dt><dd class="mono">${esc(e.updated || "-")} <span class="muted">set by the board</span></dd>
    </dl>
  </div>`;
}
