// The Contacts list as columns: header row, row cells and the sort a header click sets. Pure apart from the saved choice and the open dropdown (S.colMenu).

import { S, esc, fmtDate, compactCount } from "./state.js";
import { clickSort as sortClick, orderBy } from "./listSort.js";
import { headerRow as pickerHeader, visibleColumns, registerColumns } from "./columnPicker.js";

export const CONTACT_COLS = registerColumns("contacts", [
  { id: "name", label: "Name", width: "minmax(8em, 2fr)" }, { id: "type", label: "Type", width: "minmax(5em, 1fr)" }, { id: "reach", label: "Reach", width: "4.5em" },
  { id: "status", label: "Status", width: "5.5em" }, { id: "last", label: "Last contact", width: "6.5em" }, { id: "next", label: "Next contact", width: "7em" },
  { id: "tier", label: "Tier", width: "5.5em" },
]);
/** The columns on offer: Tier only while the Fits filter names a game, whose ratings fill it. */
const offered = () => S.mk.f.fits ? CONTACT_COLS : CONTACT_COLS.filter(c => c.id !== "tier");
/** The columns shown now, from the saved choice. */
export const shownContactCols = () => visibleColumns("contacts", offered());
/** The sort with none chosen: by rating while a game is picked. */
export const defaultSort = m => m.f.fits ? { key: "tier", dir: "desc" } : null;
/** Text columns sort A to Z first; reach and dates, largest and newest first. */
const FIRST_DOWN = new Set(["reach", "last", "tier"]);
const TIER_ORDER = ["strong", "good", "long shot"];
/** Strong before good before long shot, then points; a person without a rating after all. */
const tierKey = c => { const r = S.mk.ratingById?.[c.id]; return r ? (2 - TIER_ORDER.indexOf(r.tier)) * 100 + r.points : -1; };

const key = {
  name: c => c.name.toLowerCase(), type: c => (c.types[0] || ""), reach: c => c.reach ?? -1,
  status: c => c.status, tier: tierKey, last: c => c.last || "", next: c => c.next || "9999",
};

/** The sort after a click on a header: a new column starts in its own direction, the same column reverses. */
export const clickSort = (sort, column) => sortClick(sort, column, FIRST_DOWN);

/** The list in display order: the sort when one is set (ties by name), else due contacts first in the order given. */
export function orderContacts(list, sort) {
  if (!sort || !key[sort.key]) return [...list.filter(c => c.due), ...list.filter(c => !c.due)];
  return orderBy(list, sort, key, (a, b) => a.name.localeCompare(b.name));
}

export function headerRow(sort) {
  return pickerHeader({ list: "contacts", columns: offered(), cls: "mk-cols", open: S.colMenu === "contacts", cell: ({ id, label }) => {
    const on = sort && sort.key === id;
    return `<button class="mk-col" data-mk-sort="${id}" aria-sort="${on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}" title="Sort by ${label}">${label}${on ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</button>`;
  } });
}

const date = (d, what) => d ? `<span class="mono" title="${what}: ${esc(d)}">${esc(d)}</span>` : `<span class="muted">-</span>`;

/** The mark for a special relationship, its reason as the tooltip; none when the contact has none. */
export const specialMark = c => c.special ? `<span class="pill special" title="${esc(c.special)}">special</span>` : "";

/** The next contact date in full (a parked contact's review date), marked when due; "-" when empty. */
const nextCell = c => c.next
  ? `<span class="mono${c.due ? " pill due late" : ""}" title="${c.status === "parked" ? "Review" : "Next contact"} ${esc(c.next)}${c.due ? ", due" : ""}">${esc(c.next)}</span>`
  : `<span class="muted">-</span>`;

/** The rating's tier as a pill, its parts as the tooltip; "-" for a person without one. */
const tierCell = r => r ? `<span><span class="pill${r.tier === "strong" ? "" : " ai"}" title="type ${r.parts.type} · persona ${r.parts.persona} · comps ${r.parts.comps}">${esc(r.tier)}</span></span>` : `<span class="muted">-</span>`;

/** The cells of a row, only for the shown columns; the name cell also carries the fit mark and the special mark. */
export function rowCells(c, mark = "", cols) {
  const cell = {
    name: `<span class="title">${esc(c.name)}<span class="pills">${mark}</span>${c.group === "hidden" ? `<span class="muted mk-sub">${esc(c.groupReason)}</span>` : ""}</span>`,
    tier: tierCell(S.mk.ratingById?.[c.id]),
    type: `<span class="pills">${c.types.map(t => `<span class="pill">${esc(t)}</span>`).join("")}</span>`,
    reach: `<span class="mono" title="Reach ${esc(c.reach ?? "")}">${c.reach !== null && c.reach !== undefined ? esc(compactCount(c.reach)) : ""}</span>`,
    status: `<span><span class="pill${c.status === "active" ? "" : " ai"}">${esc(c.status)}</span></span>`,
    last: date(c.last, "Last contact, the newest mail, reply, video or sent draft logged for this contact"),
    next: nextCell(c),
  };
  return cols.map(k => cell[k.id]).join("");
}
