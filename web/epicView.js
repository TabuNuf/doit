// The epic view: one epic's document, edited as text, shown in the Detail pane while its tasks fill the list.

import { S, esc, api, act, toast, redraw, fmtDate, load } from "./state.js";
import { ASK } from "./epicMove.js";
import { epicPage } from "./epicPage.js";
import { heldByVersion } from "./epicList.js";
import { attempt } from "./versionDialogs.js";
import { uploading, uploadsDone } from "./mediaDrop.js";

/** Filters the list to the epic and shows its document in the Detail pane. */
export const openEpic = key => act(async () => {
  const [project, id] = key.split("/");
  S.epic = key; S.sel = null; S.version = null; S.epicEdit = null;
  S.epicView = await api("GET", `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}`);
});

/** Closes the epic after a confirmation, reloads, and keeps its document shown. */
export const closeEpic = key => {
  if (!confirm(`Close ${key.split("/")[1]}? Its completed tasks move to the archive, its open tasks are hidden, and it moves to Completed.`)) return;
  return act(async () => {
    const [project, id] = key.split("/");
    await api("POST", `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}/move`, { to: "completed" });
    S.epicView = await api("GET", `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}`);
  });
};

/** Sets one property of the epic (state, deadline or after) through the set route; Completed and Archived ask first.
 *  A refusal shows as the toast and the page is drawn again with the stored values; a warning shows after the change. */
export const setEpicProp = async (key, prop, value) => {
  const [project, id] = key.split("/");
  if (prop === "state" && ASK[value.toLowerCase()] && !confirm(ASK[value.toLowerCase()](id))) return redraw();
  try {
    const { warning } = await api("POST", `${urlOf(project, id)}/set`, { [prop]: value });
    S.epicView = await api("GET", urlOf(project, id));
    await load();
    if (warning) alert(warning);
  } catch (e) { toast(e.message); redraw(); }
};

/** Puts the epic in a version, or in none; a running one asks first. */
function setVersion(key, version) {
  const [project, id] = key.split("/");
  attempt({ method: "POST", path: `${urlOf(project, id)}/set`, body: { version }, project, what: { epic: id }, revert: true,
    done: async () => { S.epicView = await api("GET", urlOf(project, id)); } });
}

/** A change on one of the properties box's controls. */
export function epicChange(ev) {
  if (ev.target.id === "ep-version" && S.epicView) {
    setVersion(S.epic || `${S.epicView.project}/${S.epicView.id}`, ev.target.value);
    return true;
  }
  const prop = { "ep-state": "state", "ep-dl": "deadline", "ep-after": "after" }[ev.target.id];
  if (!prop || !S.epicView) return false;
  setEpicProp(S.epic || `${S.epicView.project}/${S.epicView.id}`, prop, ev.target.value.trim());
  return true;
}

/** Makes one task per fitting contact for a campaign epic, then reloads. */
export const addContacts = key => act(async () => {
  const [project, id] = key.split("/");
  const { refs } = await api("POST", `/api/campaigns/${encodeURIComponent(project)}/${encodeURIComponent(id)}/contacts`, {});
  toast(refs.length ? `Added ${refs.length} contact task${refs.length === 1 ? "" : "s"}` : "No contacts to add");
  // The document lists the new task lines, so it is read again.
  S.epicView = await api("GET", `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}`);
});

/** True for an open epic whose document has a Game line: a campaign. */
export const isCampaign = e => !e.completed && /^Game:\s*\S/m.test(e.text || "");

const urlOf = (project, id) => `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}`;

/** The text box is open for this epic. */
const editing = e => S.epicEdit && S.epicEdit.key === `${e.project}/${e.id}`;

/** Edit opens a plain text box over the epic's whole text; Done saves it and shows the page again, as the Docs view does. */
export function epicClick(d) {
  if (d.epicEdit) {
    const [project, id] = d.epicEdit.split("/");
    api("GET", `${urlOf(project, id)}/text`).then(r => {
      S.epicEdit = { key: d.epicEdit, draft: r.text };
      redraw();
      document.querySelector("#epic-text")?.focus();
    }, e => toast(e.message));
    return true;
  }
  if (d.epicDone) { saveText(d.epicDone); return true; }
  return false;
}

/** Keeps what is typed in the text box, so a redraw does not lose it. */
export function epicInput(ev) {
  if (ev.target.id !== "epic-text" || !S.epicEdit) return false;
  S.epicEdit.draft = ev.target.value;
  return true;
}

async function saveText(key) {
  const [project, id] = key.split("/");
  try {
    if (uploading()) await uploadsDone();
    if (S.epicEdit?.key !== key) return;
    await api("PUT", `${urlOf(project, id)}/text`, { text: S.epicEdit.draft });
    S.epicEdit = null;
    S.epicView = await api("GET", urlOf(project, id));
    redraw();
  } catch (e) { toast(e.message); }
}

const editButton = e => `<button class="fsz" ${editing(e) ? "data-epic-done" : "data-epic-edit"}="${esc(`${e.project}/${e.id}`)}" style="text-transform:none">${editing(e) ? "Done" : "Edit"}</button>`;

const held = e => (S.data?.epics || []).some(x => x.project === e.project && x.id === e.id && heldByVersion(x));

const changeNote = e => e.updated ? `<div class="muted doc-change" style="padding:4px 12px">changed ${esc(fmtDate(e.updated))}</div>` : "";

/** The Detail pane holding the open epic's document; `tools` is the header's right-hand controls.
 *  A completed epic brings its own tasks with its document, since the board leaves archived tasks out. */
export function epicViewPane(tools) {
  const e = S.epicView;
  return `<section class="pane" aria-label="Epic ${esc(e.id)}">
    <div class="pane-h">Epic · ${esc(e.id)} · ${esc(e.status)}${!e.open || held(e) ? "" : `<button class="fsz" data-close-epic="${esc(S.epic || `${e.project}/${e.id}`)}" style="text-transform:none">Close epic</button>`}${isCampaign(e) ? `<button class="fsz" data-add-contacts="${esc(S.epic || `${e.project}/${e.id}`)}" style="text-transform:none">Add contacts</button>` : ""}${editButton(e)}${tools}</div>
    <div class="pane-b" data-scroll="epic:${esc(`${e.project}/${e.id}`)}">${changeNote(e)}${editing(e) ? `<textarea id="epic-text" class="doc-edit" aria-label="Epic text" spellcheck="false">${esc(S.epicEdit.draft)}</textarea>` : epicPage(e, e.tasks || (S.data ? S.data.tasks : []))}</div></section>`;
}
