// The weekly outreach list and the contact pick for a campaign. Pure: today and every input are passed in.

import { daysBetween } from "./rules.js";
import { isPlatformEvent } from "./events.js";
import { TIERS, compareRatings } from "./rating.js";

const open = t => t.state === "todo" || t.state === "progress";
const reachOf = c => c.reach ?? 0;

export const QUIET_DAYS = 56; // nobody touched within this many days is offered
export const BEAT_DAYS = 42; // within this many days of a beat a game also offers `good`

const tierRank = r => TIERS.indexOf(r.tier);
const dayOf = d => String(d).slice(0, 10);

/** The tiers a game offers: only `strong` unless its next beat is within BEAT_DAYS, then `good` too; never `long shot`. */
function offered(beat, today) {
  const near = beat && daysBetween(today, beat) <= BEAT_DAYS;
  return near ? ["strong", "good"] : ["strong"];
}

/** Active rated people not touched in QUIET_DAYS and not on a campaign task, each with the best rating among the games that offer them. */
function ratedPicks({ rated, beats, today, skip }) {
  const best = new Map();
  for (const [game, rows] of Object.entries(rated)) {
    const tiers = offered(beats[game], today);
    for (const r of rows) {
      if (skip.has(r.id) || r.status !== "active" || !tiers.includes(r.rating.tier)) continue;
      if (r.last && daysBetween(dayOf(r.last), today) < QUIET_DAYS) continue;
      const cur = best.get(r.id);
      if (!cur || compareRatings(r.rating, cur.rating) < 0) best.set(r.id, { ...r, game });
    }
  }
  return [...best.values()].sort((a, b) => tierRank(a.rating) - tierRank(b.rating) || Number(b.replied) - Number(a.replied)
    || b.rating.points - a.rating.points || (b.reach ?? 0) - (a.reach ?? 0) || a.id - b.id);
}

/** {contacts, festivals, steps} for the week; the caps keep it to what fits in about 30 minutes.
 *  `rated` is per game the Ratings.forGame rows, `beats` per game the next beat's date (or none). */
export function planWeek({ contacts = [], festivals = [], tasks = [], today, rated = {}, beats = {}, caps = { contacts: 5, steps: 3 }, window = 14 }) {
  const byId = new Map(contacts.map(c => [c.id, c]));
  const campaign = tasks.filter(t => t.game && open(t)).sort((a, b) => a.rank - b.rank);
  const listed = new Set();
  const out = [];
  for (const t of campaign.filter(x => x.contact)) {
    if (listed.has(t.contact)) continue;
    listed.add(t.contact);
    out.push({ id: t.contact, name: byId.get(t.contact)?.name ?? `contact ${t.contact}`, game: t.game, ref: `${t.project}/${t.id}`, why: "campaign" });
  }
  for (const r of ratedPicks({ rated, beats, today, skip: listed })) {
    out.push({ id: r.id, name: r.name, game: r.game, why: "rated", tier: r.rating.tier, parts: r.rating.parts, persona: r.rating.persona });
  }
  return {
    contacts: out.slice(0, caps.contacts),
    festivals: festivals
      .filter(f => (!f.event.state || f.event.state === "watching") && f.event.deadline && f.games?.length)
      .map(f => ({ id: f.id, name: f.name, year: f.event.year, deadline: f.event.deadline, daysLeft: daysBetween(today, f.event.deadline), games: f.games, platform: isPlatformEvent(f.event) }))
      .filter(f => f.daysLeft >= 0 && f.daysLeft <= window)
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.name.localeCompare(b.name)),
    steps: campaign.filter(t => !t.contact).slice(0, caps.steps).map(t => ({ ref: `${t.project}/${t.id}`, title: t.title, game: t.game })),
  };
}

/** Contacts for a campaign: active, rated for any of its games (`rated`, per game the Ratings.forGame rows), not due after `until` (empty: no limit),
 *  not in `taken` (ids); `long shot` people only with a fit for one of the games. Best rating across the games first, then reach.
 *  Each is the contact plus `rating` and `ratedGame`, the game that rating is for. */
export function pickContacts({ contacts, games, rated = {}, until = "", taken = [], limit = 10 }) {
  const skip = new Set(taken);
  const best = new Map();
  for (const game of games) {
    for (const r of rated[game] ?? []) {
      const cur = best.get(r.id);
      if (!cur || compareRatings(r.rating, cur.rating) < 0) best.set(r.id, { rating: r.rating, ratedGame: game });
    }
  }
  return contacts
    .filter(c => c.status === "active" && best.has(c.id) && !skip.has(c.id) && (!until || !c.next || c.next <= until)
      && (best.get(c.id).rating.tier !== "long shot" || c.fit?.some(f => games.includes(f.game))))
    .map(c => ({ ...c, ...best.get(c.id) }))
    .sort((a, b) => compareRatings(a.rating, b.rating) || reachOf(b) - reachOf(a) || a.id - b.id)
    .slice(0, limit);
}

/** The morning report's outreach lines. */
export function outreachLines(plan) {
  const { contacts, festivals, steps } = plan;
  if (!contacts.length && !festivals.length && !steps.length) return ["Outreach this week: nothing"];
  const part = (label, items) => items.length ? `${label} ${items.length}: ${items.join("; ")}` : `${label}: none`;
  return [
    part("Outreach contacts", contacts.map(c => `${c.name} (${c.game}, ${c.tier ?? c.why})`)),
    part("Festival deadlines within 14 days", festivals.map(f => `${f.name} ${f.year} (${f.deadline}, ${f.daysLeft} days)`)),
    part("Campaign steps", steps.map(s => `${s.ref} ${s.title}`)),
  ];
}
