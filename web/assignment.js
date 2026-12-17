// Agent, model and effort rows of the task detail pane: live for a task Claude does, greyed for the designer's. Pure HTML.

import { esc } from "./state.js";

const MODELS = ["Haiku 5.5", "Sonnet 5.5", "Opus 5.5", "Fable 5.2"];

/** `efforts` is the scale the server sends with the board view (the domain's EFFORTS). */
export function assignmentRows(t, efforts) {
  const off = t.owner === "ai" ? "" : " disabled";
  const cls = t.owner === "ai" ? "" : ' class="off"';
  const hint = t.owner === "ai" ? "" : ' <span class="muted">used when Claude owns it</span>';
  const eff = options(efforts, t.effort);
  // A model set from the CLI that is not in the list stays selectable, so opening the pane never drops it.
  const mdl = options(t.model && !MODELS.includes(t.model) ? [...MODELS, t.model] : MODELS, t.model);
  return `<dt${cls}>Agent</dt><dd><input type="text" id="ag" value="${esc(t.agent || "")}" aria-label="Agent that does the task" placeholder="${off ? "used when Claude owns it" : "batch-builder"}"${off}></dd>
      <dt${cls}>Model</dt><dd><select id="mdl" aria-label="Model the task runs on"${off}>${mdl}</select></dd>
      <dt${cls}>Effort</dt><dd><select id="eff" aria-label="Effort"${off}>${eff}</select>${hint}</dd>`;
}

// Options with a leading "-" for none, the stored value selected.
function options(values, current) {
  return [["", "-"], ...values.map(v => [v, v])].map(([v, l]) => `<option value="${esc(v)}" ${(current || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("");
}
