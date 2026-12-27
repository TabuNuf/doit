// Page state, small helpers, and the API calls. Every other web module reads and changes the page through this.

export const COLORS = ["var(--p1)", "var(--p2)", "var(--p3)", "var(--p4)", "var(--p5)", "var(--p6)", "var(--p7)"];
export const TABS = [["open", "Open"], ["done", "Completed"], ["archived", "Archive"]];
/** The stages a profile or an event criterion can name. */
export const GAME_STAGES = ["in development", "demo", "released"];
export const STATES = [["todo", "To-do"], ["progress", "In progress"], ["backlog", "Backlog"], ["done", "Completed"], ["archived", "Archived"]];
export const FUNNEL = '<svg viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>';

export const S = {
  project: "all", epic: null, tab: "open", q: "", owner: "all",
  f: { task: true, bug: true, test: true, due: "any" }, fOpen: false, projOpen: false,
  view: "board", claude: null, mk: { contacts: null, parked: [], parkedOpen: false, profiles: [], game: "", f: { type: "", reach: "", status: "", genre: "", fits: "", contacted: "" }, genres: [], sel: null, detail: null, history: null, touchOpen: false, fitOpen: false, pane: "campaigns", newCampaign: false, newEvent: "", campaign: null, suggest: null, events: [], fest: null, campaigns: null, drafts: null, status: null, sweep: "", week: null, sort: null }, show: { epics: true, docs: true }, docs: { project: null, trees: {}, active: false, path: null, doc: null, linked: [], open: {}, editing: false, draft: "", linkedClosed: false, file: null },
  media: { lists: {}, offline: false, open: {}, renaming: false, draft: "", location: null, place: "" },
  gm: { list: null, tags: { genres: [], keywords: [] }, f: { genre: "", keyword: "", scale: "", stage: "", store: "", rating: "", reviews: "", covered: "", comp: "", similar: "", noFacts: "" }, sort: null, sel: null, detail: null, compOpen: false },
  settings: { open: false, profiles: [], msg: "" },
  colMenu: "", sel: null, descEdit: null, font: 15, newProj: false, newTask: false, newEpic: null, projectPage: null, pp: {}, ppParkedOpen: {}, epicView: null, epicEdit: null, epicFold: {}, epicOpen: {}, data: null, npErr: "",
  version: null, newVersion: null, vFold: {}, versionAll: {}, dialog: null,
};
try { S.mk.sort = JSON.parse(localStorage.getItem("doit.contacts.sort") || "null"); } catch { /* storage off or unreadable */ }
try { S.gm.sort = JSON.parse(localStorage.getItem("doit.games.sort") || "null"); } catch { /* storage off or unreadable */ }
try { Object.assign(S.versionAll, JSON.parse(localStorage.getItem("doit.versionAll") || "{}")); } catch { /* storage off or unreadable */ }
try { Object.assign(S.vFold, JSON.parse(localStorage.getItem("doit.versionFold") || "{}")); } catch { /* storage off or unreadable */ }
try { S.font = Number(localStorage.getItem("doit.font")) || 15; S.project = localStorage.getItem("doit.project") || "all"; S.docs.linkedClosed = localStorage.getItem("doit.docs.linked") === "closed"; Object.assign(S.show, JSON.parse(localStorage.getItem("doit.show") || "{}")); } catch { /* storage off */ }

let renderer = () => {};
/** The page registers its render function here, so loading does not import the views. */
export const setRenderer = fn => { renderer = fn; };
export const redraw = () => renderer();

export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const keyOf = t => `${t.project}/${t.id}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const daysLeft = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
/** A follower count in few characters: 950, 12k, 1.3M; "" when empty. */
export const compactCount = n => {
  if (n === null || n === undefined) return "";
  const f = (v, u) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10)) + u;
  return n >= 1e6 ? f(n / 1e6, "M") : n >= 1e3 ? f(n / 1e3, "k") : String(n);
};
export const fmtDate = d => new Date(d.slice(0, 10) + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const tabOf = st => (st === "done" || st === "archived") ? st : "open";
/** A task not done and not archived; the one test the pages use. */
export const isOpen = t => tabOf(t.state) === "open";
/** A progress bar at `pct` percent; `select` colours it as the epic and project pages do, `tag` is its element. */
export const progressBar = (pct, { select = true, tag = "span" } = {}) => `<${tag} class="bar"><i style="width:${pct}%${select ? ";background:var(--select)" : ""}"></i></${tag}>`;
/** A project's docs tree from the server; `files` adds its pictures, videos, PDFs and HTML files. */
export const docsTree = (project, files) => api("GET", `/api/docs/tree?project=${encodeURIComponent(project)}${files ? "&files=1" : ""}`);
/** The first file in a docs tree whose path satisfies `pred`, or null. */
export function findDoc(tree, pred) {
  for (const n of tree || []) {
    const hit = n.type === "file" ? (pred(n) ? n : null) : findDoc(n.children, pred);
    if (hit) return hit;
  }
  return null;
}
export const secOf = st => st === "backlog" ? "backlog" : "active";
export const hasFilter = () => !S.f.task || !S.f.bug || !S.f.test || S.f.due !== "any";

/* ---------- API ---------- */

export async function api(method, path, body) {
  return answer(await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }));
}

/** Sends a file's bytes into a project's media library; gives `{ref, name, kind, markdown}`. */
export async function upload(project, name, blob) {
  return answer(await fetch(`/api/media/${encodeURIComponent(project)}?name=${encodeURIComponent(name)}`, { method: "POST", body: blob }));
}

async function answer(res) {
  const data = await res.json().catch(() => ({ error: "The server sent something unreadable" }));
  // A question from the server carries what to ask and the facts for the dialog.
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, ask: data.ask, facts: data.facts });
  return data;
}

const NON_TEXT = ["checkbox", "radio", "range", "button", "submit", "reset", "file", "color", "image"];

/** True while a reload would disturb the user: a text field has focus, a drag runs, or a menu or form is open. */
export function reloadHeld(state, active, dragging = false) {
  const tag = active && active.tagName;
  const typing = tag === "TEXTAREA" || (tag === "INPUT" && !NON_TEXT.includes(active.type));
  return Boolean(typing || dragging || state.newProj || state.newTask || state.newEpic !== null || state.newVersion || state.dialog || state.fOpen || state.projOpen || state.colMenu
    || (state.view === "board" && state.docs.active && (state.docs.editing || (state.docs.file && state.media?.renaming))) || (state.view === "marketing" && (state.mk.touchOpen || state.mk.fitOpen || state.mk.newCampaign)));
}

export async function load() {
  try {
    S.data = await api("GET", `/api/board?project=${encodeURIComponent(S.project)}${S.tab === "archived" ? "&archived=1" : ""}`);
    if (S.project !== "all" && !S.data.projects.some(p => p.id === S.project)) { S.project = "all"; return load(); }
    renderer();
  } catch (e) { toast(e.message.includes("fetch") ? "Doit's server is not running. Start Doit.app." : e.message); }
}

export async function act(fn) {
  try { await fn(); await load(); } catch (e) { toast(e.message); }
}

/** Back to the Board with the task selected, in its own project when one project is shown. */
export function openOnBoard(key) {
  S.view = "board"; S.docs.active = false; S.version = null; S.epic = null; S.epicView = null; S.sel = key; S.tab = "open";
  if (S.project !== "all" && S.project !== key.split("/")[0]) S.project = key.split("/")[0];
  // An archived task is only loaded with its own tab.
  return load().then(() => {
    if (S.sel !== key || !S.data || S.data.tasks.some(t => keyOf(t) === key)) return;
    S.tab = "archived";
    return load();
  });
}

export const patch = (t, changes) => act(() => api("PATCH", `/api/tasks/${t.project}/${t.id}`, changes));

export function toast(msg) {
  const el = $("#toast");
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 5000);
}

/* ---------- Helpers on loaded data ---------- */

export const projects = () => S.data ? S.data.projects : [];
export const proj = id => projects().find(p => p.id === id) || { id, name: id };
export const color = id => COLORS[Math.max(0, projects().findIndex(p => p.id === id)) % COLORS.length];
/** The tasks a list may show: `/api/board` also sends hidden ones (of a parked or completed epic). */
export const shownTasks = (data = S.data) => data.tasks.filter(t => !t.hidden);
export const task = key => S.data && S.data.tasks.find(t => keyOf(t) === key);

/** The "due within 7 days" test, shared by the Board's filter and the Claude view's badge. */
export const dueWithinWeek = t => Boolean(t.deadline) && daysLeft(t.deadline) <= 7;

/** Tabu's open tasks due within 7 days in the loaded project(s): the count on the Claude view's badge. */
export const dueSoonTasks = () => S.data ? shownTasks().filter(t => t.owner === "human" && tabOf(t.state) === "open" && dueWithinWeek(t)).sort((a, b) => a.deadline.localeCompare(b.deadline)) : [];
export const dueSoonCount = () => dueSoonTasks().length;

/** While a minor or major runs in the one selected project, with no epic picked: the running versions' numbers and epics; else null. */
export function freeze() {
  if (S.project === "all" || S.epic) return null;
  const running = (S.data?.versions?.[S.project] || []).filter(v => v.running);
  if (!running.some(v => v.type !== "patch")) return null;
  running.sort((a, b) => (a.type === "patch") - (b.type === "patch"));
  return { numbers: running.map(v => v.number), epics: new Set(running.flatMap(v => v.epics.map(e => e.id))) };
}

/** The version filter narrows open tasks only, so Completed and Archive keep their counts. */
const inVersion = (t, f) => !isOpen(t) || (t.project === S.project && f.epics.has(t.epic));

/** How many open tasks the filter leaves out. */
export const leftOut = f => shownTasks().filter(t => !inVersion(t, f)).length;

export function visible() {
  const f = S.versionAll[S.project] ? null : freeze();
  const q = S.q.trim().toLowerCase();
  const dueOk = t => S.f.due === "any" || (S.f.due === "has" && t.deadline) || (S.f.due === "none" && !t.deadline) || (S.f.due === "week" && dueWithinWeek(t));
  return (S.epic ? S.data.tasks.filter(t => `${t.project}/${t.epic}` === S.epic) : shownTasks()).filter(t =>
    (!f || inVersion(t, f)) && (S.owner === "all" || t.owner === S.owner) && S.f[t.type] && dueOk(t) &&
    (!q || t.id.toLowerCase().includes(q) || t.title.toLowerCase().includes(q) || (t.description || "").toLowerCase().includes(q)));
}

export function sectionLists(base) {
  return {
    active: base.filter(t => t.state === "todo" || t.state === "progress"),
    backlog: base.filter(t => t.state === "backlog"),
  };
}
