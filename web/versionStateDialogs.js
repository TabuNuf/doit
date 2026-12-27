// What a version's state buttons open: the lock, stabilizing, going back, the ship checklist and the merge after a patch.

import { S, esc, api, load, toast, redraw, proj, shownTasks } from "./state.js";
import { versionsOf, versionUrl } from "./versionList.js";
import { openDialog, closeDialog, drawDialog, addDialogs, reasonRow } from "./versionDialogs.js";

const WORDS = ["none", "one", "two", "three", "four", "five", "six"];
const capital = s => s[0].toUpperCase() + s.slice(1);

/** The state button: asks first where there is something to settle. */
export function startMove(project, v, to) {
  const base = { project, number: v.number, from: v.state };
  if (to === "Locked") openDialog({ step: "lock", ...base, outsiders: v.outsiders, choices: {} });
  else if (to === "Released") openDialog({ step: "ship", ...base, ...shipFacts(v) });
  else if (v.openFeatures.length) openDialog({ step: "stabilize", ...base, open: v.openFeatures });
  else return move(base, to);
}

export const goBack = (project, v, to) => openDialog({ step: "revert", project, number: v.number, from: v.state, to });

const shipFacts = v => ({ checklist: v.checklist, next: v.next, unfinished: v.epics.filter(e => e.open && e.done < e.total).map(e => e.id) });

let sending = false;

/** Writes the state; a server that asks brings its dialog back with its facts. */
async function move(d, to, more = {}) {
  if (sending) return;
  sending = true;
  const { project, number, from } = d;
  try {
    const result = await api("POST", `${versionUrl(project, number)}/state`, { to, ...more });
    closeDialog();
    await load();
    if (result.merge) openDialog({ step: "merge", project, number, merge: result.merge });
  } catch (e) {
    const now = versionsOf(project).find(v => v.number === number);
    if (e.ask === "outsiders") openDialog({ step: "lock", project, number, from, outsiders: e.facts.outsiders, choices: {} });
    else if (e.ask === "ship" && now) openDialog({ step: "ship", project, number, from, ...shipFacts(now), checklist: e.facts.checklist });
    else { closeDialog(); toast(e.message); }
  } finally { sending = false; }
}

/** Each unfinished epic goes to the next version, then the checklist is read again. */
async function moveUnfinished(d) {
  if (sending) return;
  sending = true;
  try {
    let to = d.next;
    for (const epic of d.unfinished) ({ number: to } = await api("POST", `${versionUrl(d.project, d.number)}/later`, { epic }));
    toast(`Moved ${d.unfinished.length} ${d.unfinished.length === 1 ? "epic" : "epics"} to ${to}`);
  } catch (e) { toast(e.message); }
  await load();
  const now = versionsOf(d.project).find(v => v.number === d.number);
  if (now && S.dialog === d) { Object.assign(d, shipFacts(now)); drawDialog(); }
  sending = false;
}

const eyebrow = (d, to) => `${d.number} · ${d.from} to ${to}`;
const cancel = `<button data-dlg="cancel">Cancel</button>`;

const taskOf = (project, id) => shownTasks().find(t => t.project === project && t.id === id);
const epicName = (project, id) => [...S.data.epics, ...(S.data.parkedEpics || []), ...(S.data.closedEpics || [])].find(e => e.project === project && e.id === id)?.name;

function lock(d) {
  const { number, outsiders, choices } = d;
  const seg = (e, to, label) => `<button data-dlg="choose" data-epic="${esc(e.id)}" data-to="${to}" aria-pressed="${choices[e.id] === to}">${label}</button>`;
  const rows = outsiders.map(e => `<div class="dlg-row"><div><b>${esc(e.name)}</b><div class="mono muted">${esc(e.id)} · ${e.done} of ${e.total} done</div>
    ${e.half ? `<div class="warnline">Its half-built work is on main, so the release would ship it.</div>` : ""}</div>
    <div class="seg" role="group" aria-label="${esc(e.name)}">${seg(e, "join", `Join ${esc(number)}`)}${seg(e, "wait", "Back to Planned")}</div></div>`).join("");
  const list = outsiders.length ? `<h2>Active, but not in ${esc(number)}</h2><p class="muted">Each one joins the version or waits.</p>${rows}<p class="muted">The rolling bug epic and campaigns are left alone.</p>` : "";
  const ready = outsiders.every(e => choices[e.id]);
  return [eyebrow(d, "Locked"), `<h1 id="dlg-title">Lock ${esc(number)}?</h1>
    <p>After this, no new feature joins without a warning, and no epic outside ${esc(number)} can be set Active until it is released.</p>${list}
    <div class="dlg-acts"><button class="v-next" data-dlg="lock"${ready ? "" : " disabled"}>Lock ${esc(number)}</button>${cancel}</div>`];
}

function stabilize(d) {
  const items = d.open.map(id => `<li><span class="mono muted">${esc(id)}</span> ${esc(taskOf(d.project, id)?.title ?? "")}</li>`).join("");
  return [eyebrow(d, "Stabilizing"), `<h1 id="dlg-title">Start stabilizing ${esc(d.number)}?</h1>
    <p>These features are still open. Stabilizing means playtest and fix only.</p><ul>${items}</ul>
    <div class="dlg-acts"><button class="v-next" data-dlg="stabilize">Start stabilizing anyway</button>${cancel}</div>`];
}

const revert = d => [eyebrow(d, d.to), `<h1 id="dlg-title">Take ${esc(d.number)} back to ${esc(d.to)}?</h1>
  <p>The reason is kept in the version's log.</p>${reasonRow("Why does it go back?", "goBack", `Go back to ${esc(d.to)}`)}
  <div class="dlg-acts">${cancel}</div>`];

/** What a checklist line is about: titles and names, the id when there is none. */
function detail(project, { key, ok, items }) {
  if (ok) return { conformance: "Nothing was left for before the release", rolling: `${proj(project).name} has none`, half: "The release ships what main holds" }[key] ?? "";
  const name = id => key === "half" ? epicName(project, id) : key === "check" ? taskOf(project, id)?.epicName : taskOf(project, id)?.title;
  const names = items.map(id => name(id) || id);
  return names.slice(0, 5).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : "");
}

const ICON = {
  true: `<svg class="met" aria-label="Met" role="img" viewBox="0 0 22 22"><circle cx="11" cy="11" r="9"/><path d="M6.5 11.5l3 3 6-6.5"/></svg>`,
  false: `<svg class="unmet" aria-label="Not met" role="img" viewBox="0 0 22 22"><circle cx="11" cy="11" r="9"/><path d="M11 6v6M11 15v1"/></svg>`,
};

function ship(d) {
  const unmet = d.checklist.filter(c => !c.ok).length, all = WORDS[d.checklist.length];
  const lead = unmet ? `${capital(WORDS[unmet])} of ${all} checks ${unmet === 1 ? "is" : "are"} not met.` : `All ${all} checks are met.`;
  const lines = d.checklist.map(c => `<li class="dlg-check">${ICON[c.ok]}<div><b>${esc(c.label)}</b><div class="muted">${esc(detail(d.project, c))}</div></div></li>`).join("");
  const later = d.unfinished.length ? `<button data-dlg="moveOut">Move unfinished epics to ${esc(d.next)}</button>` : "";
  const acts = unmet
    ? `${reasonRow("Ship without them? Write why.", "around", "Release anyway")}<div class="dlg-acts"><button class="v-next" data-dlg="openTasks">Back to the open tasks</button>${later}</div>`
    : `<div class="dlg-acts"><button class="v-next" data-dlg="release">Release</button>${cancel}${later}</div>`;
  return [eyebrow(d, "Released"), `<h1 id="dlg-title">${unmet ? "Not ready to ship yet" : "Ready to ship"}</h1><p>${lead}</p><ul class="dlg-checks">${lines}</ul>${acts}`];
}

const merge = d => [`${d.number} · Released`, `<h1 id="dlg-title">${esc(d.number)} is released</h1>
  <p>Merge ${esc(d.merge)} into main, so its fixes are in the next version too.</p><div class="dlg-acts"><button data-dlg="cancel">Close</button></div>`];

addDialogs({ lock, stabilize, revert, ship, merge }, {
  choose: (d, { epic, to }) => { d.choices[epic] = to; drawDialog(); },
  lock: d => {
    const chosen = to => d.outsiders.filter(e => d.choices[e.id] === to).map(e => e.id);
    if (d.outsiders.every(e => d.choices[e.id])) return move(d, "Locked", { join: chosen("join"), wait: chosen("wait") });
  },
  stabilize: d => move(d, "Stabilizing"),
  goBack: d => d.reason.trim() ? move(d, d.to, { reason: d.reason.trim() }) : undefined,
  release: d => move(d, "Released"),
  around: d => d.reason.trim() ? move(d, "Released", { reason: d.reason.trim() }) : undefined,
  moveOut: moveUnfinished,
  openTasks: () => { closeDialog(); Object.assign(S, { tab: "open", epic: null, epicView: null }); redraw(); },
});
