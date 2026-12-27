// The Board's left pane: per project, an Epics headline over the epics and a Docs headline over the doc tree.

import { S, esc, projects, proj, color } from "./state.js";
import { epicBtn, epicSections } from "./epicList.js";
import { treeHtml } from "./docsView.js";
import { mediaSection } from "./mediaList.js";
import { gearButton, settingsShown } from "./projectSettings.js";
import { versionsOf, versionList, newVersion } from "./versionList.js";

function epics(p) {
  const adding = S.newEpic === p.id
    ? `<form class="inline-add" data-epicform="${esc(p.id)}"><input id="ne-name" placeholder="Epic name" aria-label="Epic name"><button type="submit">Add</button></form>`
    : `<button class="addbtn" data-newepic="${esc(p.id)}">+ New epic</button>`;
  const open = S.data.epics.filter(e => e.project === p.id);
  const more = p.versions === false ? "" : newVersion(p.id);
  const area = versionsOf(p.id).length ? versionList(p.id, open, adding)
    : `<div class="open-zone" data-drop-epic="open" data-project="${esc(p.id)}">${open.map(epicBtn).join("")}</div>${adding}${more}`;
  return area + epicSections(p.id);
}

const docs = p => `<div class="tree" aria-label="Documents of ${esc(p.name)}">${S.docs.trees[p.id] ? treeHtml(p.id, S.docs.trees[p.id]) || `<div class="empty">No documents.</div>` : `<div class="empty">Loading…</div>`}</div>`;

/** The epics and doc trees of the shown projects. */
export function leftPane() {
  const ps = S.project === "all" ? projects() : [proj(S.project)];
  const { epics: ep, docs: dc } = S.show;
  const groups = ps.map(p => `<div class="group-h"><span class="dot" style="background:${color(p.id)}"></span><button class="pname" data-project-page="${esc(p.id)}" title="Open the page of ${esc(p.name)}">${esc(p.name)}</button>${gearButton(p.id, settingsShown() && S.project === p.id)}</div>`
    + (ep ? `<div class="part-h">Epics</div>${epics(p)}` : "") + (ep && dc ? `<hr class="part-rule">` : "") + (dc ? `<div class="part-h">Docs</div>${docs(p)}${mediaSection(p)}` : "")).join("");
  const toggle = (k, label) => `<button class="fsz" data-show="${k}" aria-pressed="${!!S.show[k]}" style="margin-left:0">${label}</button>`;
  const none = groups && !ep && !dc ? `<div class="empty">Epics and Docs are both off. Turn one on in the header.</div>` : "";
  return `<section class="pane"><div class="pane-h">Projects${S.epic ? `<button class="fsz" data-clear-epic style="text-transform:none">Show all</button>` : ""}<span class="show-row">${toggle("epics", "Epics")}${toggle("docs", "Docs")}${dc ? toggle("files", "Files") : ""}</span></div>
    <div class="pane-b">${groups}${none}${groups ? "" : `<div class="empty">No projects yet. Add one under Projects ▾, + New project.</div>`}</div></section>`;
}
