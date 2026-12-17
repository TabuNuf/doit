// The Marketing view: the tabs Campaigns, Contacts, Festivals, Events, Drafts and Overview in the top bar.
// The server filters and ranks; the page sends the filters.

import { S, $, esc, api, redraw, toast, today, fmtDate, compactCount } from "./state.js";
import { detailPane, editRequest, touchRequest } from "./contactDetail.js";
import { gameRemove } from "./contactCovered.js";
import { EMPTY_FILTERS, FILTERS, contactPath, parkedPath, filterPane } from "./contactFilters.js";
import { fitRequest, unfitRequest } from "./contactGames.js";
import { channelRemove, channelAdd } from "./contactChannels.js";
import { clickSort, orderContacts, headerRow, rowCells, specialMark, shownContactCols, defaultSort } from "./contactColumns.js";
import { groupedPath, ratingsFor, loadGroups, hiddenState, groupsClick, notResearchedSection } from "./contactGroupsPane.js";
import { nextRow } from "./listSort.js";
import { gridStyle } from "./columnPicker.js";
import { festivalPath, eventsInfoPane, festivalsPane } from "./festivalsPane.js";
import { eventPane, eventEditRequest } from "./eventDetail.js";
import { overviewPanes } from "./weekPane.js";
import { campaignsList, campaignsPane, campaignForm, campaignOf, loadCampaigns, campaignClick, campaignChange, campaignSubmit } from "./campaignsPane.js";
import { briefPane } from "./campaignBrief.js";
import { openEpic } from "./epicView.js";
import { openSettingsFor } from "./projectSettings.js";
import { gamesPanes, loadGames, gamesClick, gamesChange, gamesFocusOut, gamesSubmit, gamesKey } from "./gamesTab.js";
import { draftsPane, draftEditRequest, sendQuestion, sweepSummary } from "./draftsPane.js";

export { TYPES, REACH_OPTIONS, contactPath, filterPane, EMPTY_FILTERS, FILTERS } from "./contactFilters.js";

/** The game the Fits filter names, as {id, name} for the fit mark, or null. */
const fitGame = m => (m.f.fits ? { id: m.f.fits, name: m.profiles.find(p => p.game === m.f.fits)?.name || m.f.fits } : null);

/** Due contacts first, each group in the order the server gave (the order with no sort chosen). */
export const dueFirst = list => orderContacts(list, null);

/** The mark on a contact that fits the picked game, saying what it means and why. */
export function fitMark(c, game) {
  const fit = game && (c.fit ?? []).find(f => f.game === game.id);
  return fit ? `<span class="pill fit" title="Fits ${esc(game.name)}: ${esc(fit.reason)}">fits</span>` : "";
}

export function contactRow(c, sel, game = null, cols = shownContactCols()) {
  return `<button class="mk-row mk-cols" data-contact="${esc(c.id)}" aria-pressed="${String(sel) === String(c.id)}" ${gridStyle(cols)}>${rowCells(c, specialMark(c) + fitMark(c, game), cols)}</button>`;
}

/** The list column: a header row, then (with no sort chosen) a Due group when any contact is due and the rest, or one list in the chosen order. */
export function listPane(contacts, sel, draftCount = null, game = null, filtered = false, sort = null, parked = [], parkedOpen = false) {
  if (!contacts) return `<section class="pane"><div class="pane-h">Contacts</div><div class="pane-b"><div class="empty">Loading…</div></div></section>`;
  const cols = shownContactCols();
  const rows = list => list.map(c => contactRow(c, sel, game, cols)).join("");
  const due = sort ? [] : contacts.filter(c => c.due), rest = sort ? orderContacts(contacts, sort) : contacts.filter(c => !c.due);
  const group = (name, list) => list.length ? `<div class="sec-h">${name}<span class="c">${list.length}</span></div>${rows(list)}` : "";
  const body = contacts.length ? headerRow(sort) + (sort ? rows(rest) : group("Due", due) + group(due.length ? "Others" : "All", rest)) : filtered ? `<div class="empty">No contact matches these filters. <button data-mk-clear>Clear filters</button></div>` : `<div class="empty">No contacts yet.</div>`;
  return `<section class="pane" aria-label="Contacts"><div class="pane-h">Contacts<span class="c">${contacts.length}</span><button data-mk-pane="drafts" class="pane-close">Drafts${draftCount === null ? "" : ` (${draftCount})`}</button></div><div class="pane-b">${body}${parkedSection(parked, parkedOpen, sel, game)}${notResearchedSection(S.mk, c => contactRow(c, sel, game, cols))}</div></section>`;
}

/** The Parked section under the list: contacts that suit no game, folded until its header is clicked; each row shows the review date. */
export function parkedSection(parked, open, sel, game = null) {
  if (!parked || !parked.length) return "";
  const rows = open ? `<div class="muted" style="padding:4px 0">Not relevant to any game. Each comes up for review on its date.</div>${parked.map(c => contactRow(c, sel, game, shownContactCols())).join("")}` : "";
  return `<div class="mk-parked"><button class="sec-h" data-mk-parked aria-expanded="${open}">${open ? "▾" : "▸"} Parked<span class="c">${parked.length}</span></button>${rows}</div>`;
}

export const MK_TABS = [["campaigns", "Campaigns"], ["contacts", "Contacts"], ["games", "Games"], ["festivals", "Festivals"], ["events", "Events"], ["drafts", "Drafts"], ["overview", "Overview"]];
/** The `platform` each event tab asks for: Events are the store events (Steam, Epic, GOG, itch), Festivals every other. */
const EVENT_TAB = { festivals: "0", events: "1" };

/** Marketing's own tabs, shown in the top bar where the project chips are on the other views. */
export function marketingTabs(pane) {
  return MK_TABS.map(([id, label]) => `<button class="chip" data-mk-pane="${id}" aria-pressed="${pane === id}">${label}</button>`).join("");
}

export function marketingPanes() {
  const m = S.mk;
  // A festival or event picked in another tab keeps its own fields here too, never a contact's.
  const detail = () => m.detail && m.detail.event
    ? eventPane(m.detail, m.detail.platform ? "Event" : "Festival")
    : detailPane(m.detail, m.profiles, m.touchOpen, today(), m.history, m.fitOpen, m.rated);
  if (m.pane === "games") return gamesPanes();
  if (m.pane === "overview") return overviewPanes(m.week, m.sel);
  if (m.pane === "campaigns") return campaignsPane(m.campaigns && campaignsList(m.campaigns), "", m.campaign || "")
    + briefPane(campaignOf(m), m.profiles, m.events, m.suggest, m.sel, m.newCampaign ? campaignForm(m.profiles, m.game, m.events, m.newEvent) : "") + detail();
  if (EVENT_TAB[m.pane]) { const title = m.pane === "events" ? "Events" : "Festivals"; return eventsInfoPane(title, m.game, m.profiles) + festivalsPane(m.fest, m.sel, title) + eventPane(m.detail && m.detail.event ? m.detail : null, title === "Events" ? "Event" : "Festival"); }
  const middle = m.pane === "drafts" ? draftsPane(m.drafts, m.status, m.sweep) : listPane(m.contacts, m.sel, m.drafts && m.drafts.length, fitGame(m), Object.values(m.f).some(Boolean), m.sort || defaultSort(m), m.f.status ? [] : m.parked, m.parkedOpen);
  return filterPane(m.f, m.genres, m.profiles, hiddenState(m)) + middle + detail();
}

/** The Contacts rows in the order drawn: the main list, then the parked rows when that section is open and no status filter hides it. */
export function contactIds(m) {
  const parked = m.parkedOpen && !m.f.status ? m.parked || [] : [];
  return [...orderContacts(m.contacts || [], m.sort), ...parked].map(c => c.id);
}

/** Arrow up and down in a Contacts, Festivals or Events list move the selection, and the pane follows; true when the key was one of those. */
export function marketingKey(ev) {
  const m = S.mk;
  if (S.view !== "marketing" || (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") || ev.altKey || ev.ctrlKey || ev.metaKey) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName) || ev.target.isContentEditable) return false;
  if (m.pane === "games") return gamesKey(ev);
  const ids = m.pane === "contacts" ? contactIds(m) : EVENT_TAB[m.pane] ? (m.fest || []).map(c => c.id) : null;
  if (!ids) return false;
  ev.preventDefault();
  const id = nextRow(ids, m.sel, ev.key);
  if (id === null || String(id) === String(m.sel)) return true;
  m.sel = id; m.touchOpen = false; m.fitOpen = false;
  refreshMarketing().then(() => $(`[data-contact="${id}"]`)?.focus());
  return true;
}

/** Opening the view: loads it, then sweeps the mailbox once, quietly (its result is a line in the Drafts pane). */
export async function openMarketing() {
  S.mk.sweep = "";
  await refreshMarketing();
  try { S.mk.sweep = sweepSummary(await api("POST", "/api/mail/sweep")); } catch (e) { S.mk.sweep = `Sweep failed: ${e.message}`; }
  return refreshMarketing();
}

/** Loads profiles, the filtered list, the drafts, the mail status and the selected contact. */
export async function refreshMarketing() {
  const m = S.mk;
  try {
    [m.profiles, m.contacts, m.parked, m.drafts, m.status, m.genres] = await Promise.all([api("GET", "/api/profiles"), api("GET", groupedPath(m.f)), api("GET", parkedPath()), api("GET", "/api/drafts"), api("GET", "/api/mail/status"), api("GET", "/api/genres")]);
    await loadGroups(m);
    if (m.pane === "games") await loadGames();
    if (m.pane === "overview") m.week = await api("GET", "/api/outreach").catch(() => null);
    if (EVENT_TAB[m.pane]) m.fest = await api("GET", festivalPath(m.game, EVENT_TAB[m.pane]));
    if (m.pane === "campaigns") await loadCampaigns(m);
    m.detail = m.sel ? await api("GET", `/api/contacts/${encodeURIComponent(m.sel)}`).catch(() => null) : null;
    m.history = m.detail ? await api("GET", `/api/contacts/${encodeURIComponent(m.sel)}/history`).catch(() => null) : null; m.rated = await ratingsFor(m.sel, m.detail);
    if (!m.detail) { m.sel = null; m.touchOpen = false; m.fitOpen = false; }
    redraw();
  } catch (e) { toast(e.message); }
}

/** Sends an edit, shows the saved contact and reloads the list; a refused value goes to the toast. */
async function send(req) {
  try {
    S.mk.detail = await api(req.method, req.path, req.body);
    if (req.path.endsWith("/touch")) S.mk.touchOpen = false;
    if (req.path.endsWith("/fit")) S.mk.fitOpen = false;
  } catch (e) { toast(e.message); }
  return refreshMarketing();
}

/** Handles a click on a Marketing control; true when the click was one. */
export function marketingClick(d) {
  const m = S.mk;
  if ((m.pane === "games" || d.gmOpen) && gamesClick(d)) return true;
  if (d.taskContact) { S.view = "marketing"; m.pane = "contacts"; m.sel = d.taskContact; m.detail = null; m.touchOpen = false; m.fitOpen = false; redraw(); refreshMarketing(); return true; }
  if (d.contact) { if (d.mkTo) m.pane = d.mkTo; m.sel = d.contact; m.detail = null; m.touchOpen = false; m.fitOpen = false; redraw(); refreshMarketing(); return true; }
  if (groupsClick(d, m, refreshMarketing, redraw)) return true;
  if ("mkParked" in d) { m.parkedOpen = !m.parkedOpen; redraw(); return true; }
  if (d.mkSort) { m.sort = clickSort(m.sort, d.mkSort); try { localStorage.setItem("doit.contacts.sort", JSON.stringify(m.sort)); } catch { /* storage off */ } redraw(); return true; }
  if (d.mkSettings) { openSettingsFor(d.mkSettings); return true; }
  if (campaignClick(d, refreshMarketing)) return true;
  if (d.mkPane) { m.pane = d.mkPane; m.fest = null; redraw(); refreshMarketing(); return true; }
  if (d.campaign) { S.view = "board"; S.project = d.campaign.split("/")[0]; S.tab = "open"; openEpic(d.campaign); return true; }
  if (d.mkSend) { sendDraft(d.mkSend); return true; }
  if (d.mkDiscard) { discardDraft(d.mkDiscard); return true; }
  if (d.mkChDel !== undefined && m.detail) { send(channelRemove(m.detail, d.mkChDel)); return true; }
  if (d.mkGameDel !== undefined && m.detail) { send(gameRemove(m.detail, d.mkGameDel)); return true; }
  if ("mkChAdd" in d && m.detail) { const req = channelAdd(m.detail, $("#mk-chk-new").value, $("#mk-chu-new").value); req ? send(req) : toast("Give the channel a URL first."); return true; }
  if ("mkTouch" in d) { m.touchOpen = true; redraw(); $("#mk-tk-kind")?.focus(); return true; }
  if (d.mkUnfit !== undefined && m.detail) { send(unfitRequest(m.detail, d.mkUnfit)); return true; }
  if ("mkFit" in d) { m.fitOpen = true; redraw(); $("#mk-fit-reason")?.focus(); return true; }
  if ("mkFitCancel" in d) { m.fitOpen = false; redraw(); return true; }
  if ("mkTouchCancel" in d) { m.touchOpen = false; redraw(); return true; }
  if ("mkClear" in d) { m.f = { ...EMPTY_FILTERS }; refreshMarketing(); return true; }
  return false;
}

/** Saves an edited subject or body; a refused one goes to the toast and the saved text comes back. */
async function saveDraft(req) {
  try { await api(req.method, req.path, req.body); } catch (e) { toast(e.message); }
  return refreshMarketing();
}

async function sendDraft(id) {
  const draft = S.mk.drafts.find(x => String(x.id) === String(id));
  if (!draft || !confirm(sendQuestion(draft))) return;
  try { await api("POST", `/api/drafts/${encodeURIComponent(id)}/send`); } catch (e) { toast(e.message); }
  return refreshMarketing();
}

async function discardDraft(id) {
  try { await api("DELETE", `/api/drafts/${encodeURIComponent(id)}`); } catch (e) { toast(e.message); }
  return refreshMarketing();
}

/** A changed filter or detail field; true when the change was one. */
export function marketingChange(ev) {
  const el = ev.target;
  if (el.id.startsWith("gm-")) return gamesChange(ev);
  if (el.id === "mk-ev-game") { S.mk.game = el.value; S.mk.fest = null; refreshMarketing(); return true; }
  if (campaignChange(el, refreshMarketing)) return true;
  if (FILTERS[el.id]) { S.mk.f[FILTERS[el.id]] = el.value; refreshMarketing(); return true; }
  const dr = draftEditRequest(el, S.mk.drafts);
  if (dr) { saveDraft(dr); return true; }
  const d = S.view === "marketing" && S.mk.detail;
  const req = d && (el.id.startsWith("ev-") ? d.event && eventEditRequest(el, d) : el.id !== "mk-notes" && el.id !== "mk-about" && editRequest(el, d));
  if (req) send(req);
  return Boolean(req) || el.id.startsWith("mk-") || el.id.startsWith("ev-");
}

/** Notes and About save when the field loses focus; true when the event was one of them. */
export function marketingFocusOut(ev) {
  if (S.mk.pane === "games") return gamesFocusOut(ev);
  if ((ev.target.id !== "mk-notes" && ev.target.id !== "mk-about") || !S.mk.detail) return false;
  const req = editRequest(ev.target, S.mk.detail);
  if (req) send(req);
  return true;
}

/** The add-touch form; true when the form was this one. */
export function marketingSubmit(f) {
  if (f.id.startsWith("gm-")) return gamesSubmit(f);
  if (campaignSubmit(f, refreshMarketing)) return true;
  if (f.id === "mk-fit" && S.mk.detail) { send(fitRequest(S.mk.detail, $("#mk-fit-game").value, $("#mk-fit-reason").value)); return true; }
  if (f.id !== "mk-touch" || !S.mk.detail) return false;
  send(touchRequest(S.mk.detail, { kind: $("#mk-tk-kind").value, game: $("#mk-tk-game").value, date: $("#mk-tk-date").value }, today()));
  return true;
}
