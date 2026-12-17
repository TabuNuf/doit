// The Contacts tab's groups and ratings: the Show hidden switch, the Not researched section and the Tier column's data.
// The server groups every person (shown, hidden, not researched) and rates them; the page splits the lists. Pure builders and requests.

import { esc, api } from "./state.js";
import { contactPath, unresearchedPath } from "./contactFilters.js";

/** The list request with every group, so the page can show or hide the hidden people without asking again. */
export const groupedPath = f => contactPath(f) + "&all=1";

/** The ratings request for the game the Fits filter names. */
export const ratingsPath = game => `/api/ratings?game=${encodeURIComponent(game)}`;

/** The shown people (and the hidden ones with the switch on), and how many are hidden. Not researched people have their own section. */
export function splitGroups(all, showHidden) {
  const hidden = all.filter(c => c.group === "hidden");
  const list = all.filter(c => c.group !== "unresearched" && (showHidden || c.group !== "hidden"));
  return { list, hidden: hidden.length };
}

/** The rating rows of the selected contact, one per game profile; null while none is selected or when the request fails. */
export const ratingsFor = (id, detail) => detail ? api("GET", `/api/contacts/${encodeURIComponent(id)}/ratings`).catch(() => null) : null;

/** Splits `m.contacts` and loads the Not researched people and, when a game is picked, its ratings by contact id. */
export async function loadGroups(m) {
  const { list, hidden } = splitGroups(m.contacts, m.showHidden);
  m.contacts = list;
  m.hiddenCount = hidden;
  const [unres, rows] = await Promise.all([api("GET", unresearchedPath()), m.f.fits ? api("GET", ratingsPath(m.f.fits)).catch(() => []) : []]);
  m.unres = unres;
  m.ratingById = m.f.fits ? Object.fromEntries(rows.map((r, place) => [r.id, { ...r.rating, place }])) : null;
}

/** What the filter column shows: the switch's state and the count of hidden people. */
export const hiddenState = m => ({ on: Boolean(m.showHidden), count: m.hiddenCount ?? 0 });

/** A click on the switch or the section header; true when it was one. `refresh` reloads the tab. */
export function groupsClick(d, m, refresh, redraw) {
  if ("mkHidden" in d) { m.showHidden = !m.showHidden; refresh(); return true; }
  if ("mkUnres" in d) { m.unresOpen = !m.unresOpen; redraw(); return true; }
  return false;
}

/** The collapsed Not researched section under the list: people with no scales and no covered games, the research backlog. `row(c)` draws one. */
export function notResearchedSection(m, row) {
  const list = m.unres ?? [];
  if (!list.length) return "";
  const open = Boolean(m.unresOpen);
  const rows = open ? `<div class="muted" style="padding:4px 0">No scale and no covered game known yet. Research them to rate them.</div>${list.map(row).join("")}` : "";
  return `<div class="mk-parked"><button class="sec-h" data-mk-unres aria-expanded="${open}">${open ? "▾" : "▸"} Not researched<span class="c">${list.length}</span></button>${rows}</div>`;
}

/** The Show hidden switch with its count. */
export const hiddenSwitch = ({ on, count }) => `<button data-mk-hidden aria-pressed="${on}" title="People who cover only games of other scales, or whose every channel is dead">Show hidden<span class="c"> ${esc(count)}</span></button>`;
