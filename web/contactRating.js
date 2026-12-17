// The rating where a person is offered: the Rating block of the contact pane (one row per game) and the tier pills of the Overview
// and suggestion rows. Pure; the rows come from GET /api/contacts/:id/ratings (`ratingsFor` in contactGroupsPane.js).

import { esc } from "./state.js";

const partsText = p => `type ${p.type} · persona ${p.persona} · comps ${p.comps}`;

/** The tier and the persona as pills, for a row that names a person; "" for a row without a rating (a campaign task). */
export function tierPills(r) {
  if (!r.tier) return "";
  return `${tierPill(r)}${r.persona ? `<span class="pill">${esc(r.persona)}</span>` : ""}`;
}

/** The tier as one pill, its parts in the title. */
export function tierPill(r) {
  return `<span class="pill${r.tier === "strong" ? "" : " ai"}" title="${r.parts ? esc(partsText(r.parts)) : ""}">${esc(r.tier)}</span>`;
}

/** The Rating block: per game profile the tier, the three parts, the persona and the counted games; `set by hand` when a fit set the tier. */
export function ratingBlock(rows) {
  if (!rows || !rows.length) return "";
  const one = ({ name, rating: r }) => `<div class="cmt"><div class="cmt-h"><span>${esc(name)}</span><span class="pill${r.tier === "strong" ? "" : " ai"}">${esc(r.tier)}</span></div>
    <div class="mono">${esc(partsText(r.parts))}</div>
    <div class="muted">${r.persona ? `persona ${esc(r.persona)} · ` : ""}${r.counted} counted game${r.counted === 1 ? "" : "s"}${r.byHand ? ` · set by hand (computed ${esc(r.computed)})` : ""}</div></div>`;
  return `<div class="sect">Rating</div>${rows.map(one).join("")}`;
}
