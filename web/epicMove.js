// Moving an epic by dragging its button: between Open, Parked, Completed and Archived, onto a version and onto No version.

import { S, api, act, toast } from "./state.js";
import { toggleFold } from "./epicList.js";
import { versionUrl, versionsOf, toggleVersionFold } from "./versionList.js";
import { attempt } from "./versionDialogs.js";

export const ASK = {
  completed: id => `Close ${id}? Its completed tasks move to the archive, its open tasks are hidden, and it moves to Completed.`,
  archived: id => `Close ${id}? Its completed tasks move to the archive, its open tasks are hidden, and it goes straight to Archived.`,
};

/** Moves the epic `key` ("project/EPIC-nnn") to `to`; Completed and Archived ask first. Returns the pending request. */
export function dropEpic(key, to) {
  const [project, id] = key.split("/");
  if (to.startsWith("version:")) return joinVersion(project, id, to.slice("version:".length));
  if (to === "none") return leaveVersion(project, id);
  if (ASK[to] && !confirm(ASK[to](id))) return;
  return act(() => api("POST", `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}/move`, { to }));
}

/** The epic as the page has it, and whether it is among the open ones. */
function epicOf(project, id) {
  const { epics = [], parkedEpics = [], closedEpics = [] } = S.data;
  const mine = e => e.project === project && e.id === id;
  const open = epics.find(mine);
  return { epic: open ?? parkedEpics.find(mine) ?? closedEpics.find(mine), open: Boolean(open) };
}

/** Joins the epic to the version; the server opens a parked or closed one, and a running version asks first. */
function joinVersion(project, id, number) {
  const { epic, open } = epicOf(project, id);
  if (open && epic.version === number) return;
  return attempt({ method: "POST", path: `${versionUrl(project, number)}/join`, body: { epic: id }, project, what: { epic: id } });
}

/** No version: a parked or closed epic is opened first, then whatever version it has is left. */
function leaveVersion(project, id) {
  const { epic, open } = epicOf(project, id);
  if (!epic || (open && !epic.version)) return;
  // A released version refuses the leave, so ask for that alone and reopen nothing.
  const released = versionsOf(project).find(v => v.number === epic.version)?.state === "Released";
  return act(async () => {
    if (!open && !released) await api("POST", `/api/epics/${encodeURIComponent(project)}/${encodeURIComponent(id)}/move`, { to: "open" });
    if (!epic.version) return;
    const { planned } = await api("POST", `${versionUrl(project, epic.version)}/leave`, { epic: id });
    if (planned) toast(`${id} is back to Planned: it is in no version that runs.`);
  });
}

let dragged = null;
/** True while an epic button is being dragged, so the timed reload waits. */
export const epicDragging = () => dragged !== null;

// A header unfolds only after the pointer rests on it, so passing over one on the way to another does not push that one away.
const DWELL_MS = 600;

/** Opens a folded section or version in place: a full render would remove the dragged button and end the drag. */
function unfold(t, toggle) {
  const version = toggle.dataset.vFold;
  if (version) toggleVersionFold(version);
  else toggleFold(t.dataset.project, t.dataset.dropEpic, true);
  toggle.setAttribute("aria-expanded", "true");
  toggle.innerHTML = toggle.innerHTML.replace("\u25b8", "\u25be");
  (version ? t.querySelector(".vbody") : t.nextElementSibling)?.removeAttribute("hidden");
}

/** Wires epic buttons as drag sources and section headers, versions, No version and the open list as drop targets, within one project. */
export function bindEpicDrag() {
  document.querySelectorAll(".epic[data-epic-key]").forEach(b => {
    b.addEventListener("dragstart", ev => { dragged = b.dataset.epicKey; b.classList.add("dragging"); ev.dataTransfer.effectAllowed = "move"; });
    b.addEventListener("dragend", () => { b.classList.remove("dragging"); dragged = null; });
  });
  document.querySelectorAll("[data-drop-epic]").forEach(t => {
    let timer = null;
    const stop = () => { clearTimeout(timer); timer = null; };
    const mine = () => dragged && dragged.split("/")[0] === t.dataset.project;
    t.addEventListener("dragover", ev => { if (mine()) { ev.preventDefault(); t.classList.add("over"); } });
    t.addEventListener("dragenter", () => {
      // A version row's fold is inside its drop target; a section header is its own.
      const toggle = t.querySelector("[data-v-fold]") ?? t;
      if (!mine() || toggle.getAttribute("aria-expanded") !== "false" || timer) return;
      timer = setTimeout(() => { timer = null; unfold(t, toggle); }, DWELL_MS);
    });
    t.addEventListener("dragleave", ev => { if (t.contains(ev.relatedTarget)) return; stop(); t.classList.remove("over"); });
    t.addEventListener("drop", ev => {
      ev.preventDefault(); stop(); t.classList.remove("over");
      const k = dragged; dragged = null;
      if (k && k.split("/")[0] === t.dataset.project) dropEpic(k, t.dataset.dropEpic);
    });
  });
}
