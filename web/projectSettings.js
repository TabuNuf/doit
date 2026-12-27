// A project's settings on the Board: its kind, and for a project with a kind its marketing profile
// (genres, platforms, stage, release date, what it needs now), saved to <docs>/Marketing/Profile.md.
// Opened from the gear beside a project's name in the left pane, in place; the pure parts build HTML and requests.

import { S, $, esc, api, act, load, toast, proj, redraw, GAME_STAGES } from "./state.js";

/** What a project is, as the server accepts it; "" is no kind. */
export const PROJECT_KINDS = [["", "no kind"], ["game", "game"], ["application", "application"], ["podcast", "podcast"]];
const list = v => (v || []).join(", ");
const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel === v ? "selected" : ""}>${esc(l)}</option>`;

/** The gear beside a project's name in the left pane; pressed while that project's settings are open. */
export const gearButton = (project, open) => `<button class="gear" data-settings="${esc(project)}" aria-pressed="${open}" aria-label="Settings of ${esc(project)}" title="Kind and marketing profile of ${esc(project)}">\u2699</button>`;

/** The media library's part, the same on every project's page; `lib` is what GET /api/media/location gave. */
export function libraryPart(lib, place = "") {
  const counts = lib && lib.missing !== undefined ? `<div class="muted">${lib.missing} missing, ${lib.unused} unused. <span class="mono">doit media check</span> lists them.</div>` : "";
  const state = { ready: "ready", empty: "not made yet: the first file added makes it", offline: "offline: connect its drive or set a new place" };
  const now = lib?.folder ? `<dl class="kv"><dt>Folder</dt><dd class="mono">${esc(lib.folder)}</dd><dt>State</dt><dd>${state[lib.state] ?? esc(lib.state)}</dd></dl>` : `<div class="muted">Loading…</div>`;
  return `<div class="sect">Media library</div><div class="muted">Shared by all projects.</div>${now}${counts}
    <form class="form" id="ps-library" aria-label="Place of the media library"><label for="ps-folder">New place<input id="ps-folder" value="${esc(place)}" placeholder="/Volumes/Disk/Doit Library"></label><button type="submit">Use folder</button></form>
    <div class="muted">Move the folder in Finder first. No file and no text is moved.</div>`;
}

export async function refreshLibrary() {
  try { S.media.location = await api("GET", "/api/media/location"); } catch (e) { toast(e.message); }
}

async function moveLibrary() {
  try {
    const lib = await api("PUT", "/api/media/location", { folder: S.media.place });
    S.media.location = lib; S.media.place = "";
    toast(lib.found === undefined ? "Library moved" : `Library moved: ${lib.found} referenced files found, ${lib.missing} missing`);
    redraw();
  } catch (e) { toast(e.message); }
}

/** Keeps the typed folder through a redraw. */
export function settingsInput(ev) {
  if (ev.target.id !== "ps-folder") return false;
  S.media.place = ev.target.value;
  return true;
}

const versionsSwitch = p => `<label class="ps-marketed"><input type="checkbox" id="ps-versions" ${p.versions === false ? "" : "checked"}> Versions</label>
    <div class="muted">Off: for an internal app that is never released. Its epics are one plain list, and nothing asks about a freeze. Its versions are kept.</div>`;

/** The middle column: what the project is, whether it has versions, and the media library. */
export function kindPane(p, lib, place) {
  const why = p.kind ? `Marketing lists ${esc(p.name)} as a ${esc(p.kind)}: it has a profile, campaigns and contacts that fit it.` : `${esc(p.name)} has no kind, so Marketing does not list it. Pick game, application or podcast to give it a profile and campaigns.`;
  return `<section class="pane" aria-label="Project settings"><div class="pane-h">Settings<span class="c">${esc(p.name)}</span></div><div class="pane-b detail">
    <dl class="kv"><dt>Kind</dt><dd><select id="ps-kind" aria-label="Kind of ${esc(p.name)}">${PROJECT_KINDS.map(([v, l]) => opt(v, l, p.kind || "")).join("")}</select></dd></dl>
    ${p.kind ? `<label class="ps-marketed"><input type="checkbox" id="ps-marketed" ${p.marketed === false ? "" : "checked"}> Marketed</label>
    <div class="muted">${p.marketed === false ? `${esc(p.name)} keeps its kind but is not marketed for now: Marketing leaves it out of its picker, + Campaign, Overview and fit.` : why}</div>` : `<div class="muted">${why}</div>`}${versionsSwitch(p)}${libraryPart(lib, place)}</div></section>`;
}

/** The personas, the beats and any problems found in the file, read only; they are edited in the file. */
function readOnlyBlocks(f) {
  const personas = (f.personas ?? []).map(x => `<li><strong>${esc(x.name)}</strong> ${esc(x.who ?? "")}<div class="muted">${esc(list(x.types))}${x.scores ? ` · ${Object.entries(x.scores).filter(([, v]) => v !== null).map(([k, v]) => `${esc(k)} ${esc(v)}`).join(", ")}` : ""}</div></li>`).join("");
  const beats = (f.beats ?? []).map(b => `<li>${esc(b.date)} ${esc(b.name)}</li>`).join("");
  const problems = (f.problems ?? []).map(x => `<li>${esc(x)}</li>`).join("");
  const part = (h, rows) => rows ? `<div class="sect">${h}</div><ul class="ps-ro">${rows}</ul>` : "";
  return `${part("Personas", personas)}${part("Beats", beats)}${part("Problems", problems)}${personas || beats || problems ? "" : `<div class="muted">No personas or beats yet.</div>`}<div class="muted">Edit them in Marketing/Profile.md</div>`;
}

/** The right column: the marketing profile form; `profile` is the project's entry of /api/profiles (or undefined). */
export function profilePane(p, profile, msg = "") {
  const wrap = body => `<section class="pane" aria-label="Marketing profile"><div class="pane-h">Marketing profile</div><div class="pane-b detail">${body}</div></section>`;
  if (p.kind && p.marketed === false) return wrap(`<div class="muted">${esc(p.name)} is not marketed, so it has no marketing profile. Tick Marketed to set one.</div>`);
  if (!p.kind) return wrap(`<div class="muted">A project with no kind has no marketing profile. Pick a kind to set one.</div>`);
  const f = profile && !profile.missing ? profile : { genres: [], platforms: [], needs: [], types: [], stage: "in development", release: "" };
  const note = profile && !profile.missing ? "Saving updates Marketing/Profile.md and keeps anything else written in it." : "There is no Marketing/Profile.md yet. Saving creates it from the template.";
  return wrap(`<form class="form ps-form" id="ps-form" aria-label="Marketing profile of ${esc(p.name)}">
    <label for="ps-genres">Genres<input id="ps-genres" value="${esc(list(f.genres))}" placeholder="co-op, cozy"></label>
    <label for="ps-platforms">Platforms<input id="ps-platforms" value="${esc(list(f.platforms))}" placeholder="Steam, Switch"></label>
    <label for="ps-stage">Stage<select id="ps-stage">${GAME_STAGES.map(s => opt(s, s, f.stage)).join("")}</select></label>
    <label for="ps-release">Release date<input type="date" id="ps-release" value="${esc(f.release)}"></label>
    <label for="ps-types">Types<input id="ps-types" value="${esc(list(f.types))}" placeholder="colony sim, city builder"></label>
    <label for="ps-needs">Needs now<input id="ps-needs" value="${esc(list(f.needs))}" placeholder="wishlists, press coverage"></label>
    ${readOnlyBlocks(f)}
    <button type="submit">Save profile</button>
    <div class="muted ps-note">${note}</div>${msg ? `<div class="ps-note" role="status">${esc(msg)}</div>` : ""}</form>`);
}

/** Both panes for the project shown. */
export const settingsPanes = (p, profile, msg, lib, place) => kindPane(p, lib, place) + profilePane(p, profile, msg);

/** The requests the two controls send: the kind on the project, the profile fields under it. */
export const kindRequest = (project, kind) => ({ method: "PATCH", path: `/api/projects/${encodeURIComponent(project)}`, body: { kind } });
export const marketedRequest = (project, marketed) => ({ method: "PATCH", path: `/api/projects/${encodeURIComponent(project)}`, body: { marketed } });
export const versionsRequest = (project, versions) => ({ method: "PATCH", path: `/api/projects/${encodeURIComponent(project)}`, body: { versions } });
export const profileRequest = (project, v) => ({ method: "PUT", path: `/api/projects/${encodeURIComponent(project)}/profile`, body: { genres: v.genres, platforms: v.platforms, stage: v.stage, release: v.release, needs: v.needs, types: v.types } });

const read = () => ({ genres: $("#ps-genres").value, platforms: $("#ps-platforms").value, stage: $("#ps-stage").value, release: $("#ps-release").value, needs: $("#ps-needs").value, types: $("#ps-types").value });

async function refreshProfiles() {
  try { S.settings.profiles = await api("GET", "/api/profiles"); } catch (e) { toast(e.message); }
}

/** Handles a click on a project's gear: it opens that project's settings in place, a second click closes them; true when it was one. */
export function settingsClick(d) {
  if (!("settings" in d)) return false;
  const was = S.settings.open && S.project === d.settings;
  S.settings.open = !was; S.settings.msg = "";
  if (was) { redraw(); return true; }
  S.docs.active = false;
  if (S.project !== d.settings) {
    S.project = d.settings; S.epic = null; S.epicView = null;
    try { localStorage.setItem("doit.project", d.settings); } catch { /* storage off */ }
    load().then(refreshProfiles).then(refreshLibrary).then(redraw);
    return true;
  }
  refreshProfiles().then(refreshLibrary).then(redraw);
  return true;
}

/** A changed kind or switch; true when the change was one of this pane's. */
export function settingsChange(ev) {
  if (ev.target.id === "ps-versions") {
    const box = ev.target, req = versionsRequest(S.project, box.checked);
    // A refusal is a toast, and the box goes back to what is stored.
    act(() => api(req.method, req.path, req.body).catch(e => { box.checked = !box.checked; throw e; }));
    return true;
  }
  if (ev.target.id !== "ps-kind" && ev.target.id !== "ps-marketed") return false;
  const req = ev.target.id === "ps-marketed" ? marketedRequest(S.project, ev.target.checked) : kindRequest(S.project, ev.target.value);
  act(async () => { await api(req.method, req.path, req.body); S.settings.msg = ""; await refreshProfiles(); });
  return true;
}

/** The profile form's submit; true when the form was this one. */
export function settingsSubmit(f) {
  if (f.id === "ps-library") { moveLibrary(); return true; }
  if (f.id !== "ps-form") return false;
  const req = profileRequest(S.project, read());
  act(async () => { await api(req.method, req.path, req.body); S.settings.msg = "Saved to Marketing/Profile.md."; await refreshProfiles(); });
  return true;
}

/** The settings replace the epic and task columns while they are open on one project of the Board. */
export const settingsShown = () => S.view === "board" && S.settings.open && S.project !== "all";
export const settingsHtml = () => { const p = proj(S.project); return settingsPanes(p, (S.settings.profiles || []).find(x => x.game === p.id), S.settings.msg, S.media.location, S.media.place); };

/** Opens a project's settings on the Board (from the Marketing view's profile pane). */
export function openSettingsFor(project) {
  S.view = "board"; S.project = project; S.epic = null; S.epicView = null; S.docs.active = false; S.settings.open = true; S.settings.msg = "";
  return Promise.all([refreshProfiles(), refreshLibrary(), load()]);
}
