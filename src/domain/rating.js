// The rating: how well one contact suits one game profile. Pure; every limit is a named constant to tune.

import { typeWeight } from "./gameTypes.js";
import { ContactError } from "./contacts.js";
import { SCORES } from "./gameEntries.js";

export const SCORE_KEYS = SCORES;
export const WINDOW_MONTHS = 12;
export const TYPE_STEPS = [[0.6, 4], [0.4, 3], [0.2, 2]]; // share at least -> points; anything above 0 is 1
export const PERSONA_STEPS = [[3, 3], [5, 2], [7, 1]]; // summed difference at most -> points
export const COMPS_MAX = 2;
export const STRONG_FROM = 7;
export const GOOD_FROM = 4;
export const THIN_COUNT = 3; // fewer counted games stops the tier at good

const lower = s => String(s).trim().toLowerCase();
/** The tiers, best first. */
export const TIERS = ["strong", "good", "long shot"];
const rank = tier => TIERS.length - TIERS.indexOf(tier);

/** A tier as written (`long-shot` reads as `long shot`), or a ContactError. */
export function checkTier(value) {
  const t = lower(value ?? "").replace(/-/g, " ");
  if (!TIERS.includes(t)) throw new ContactError(`Unknown tier "${value}"; use strong, good or long-shot`);
  return t;
}

function since(today, months) {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

/** Games of the last 12 months with a type and all six scores. */
function counted(games, today) {
  const from = since(today, WINDOW_MONTHS);
  return (games ?? []).filter(g => g.date >= from && g.date <= today && (g.types ?? []).length && SCORE_KEYS.every(k => Number.isInteger(g[k])));
}

/** `{counted, shares, scores}`: games counted, the share of them per type, the six averages. */
export function creatorProfile(games, today) { return profileOf(counted(games, today)); }

function profileOf(used) {
  const shares = {};
  for (const g of used) for (const t of new Set(g.types.map(lower))) shares[t] = (shares[t] ?? 0) + 1 / used.length;
  const scores = Object.fromEntries(SCORE_KEYS.map(k => [k, used.length ? used.reduce((s, g) => s + g[k], 0) / used.length : null]));
  return { counted: used.length, shares, scores };
}

const stepped = (value, steps, floor) => (steps.find(([limit]) => value >= limit)?.[1] ?? floor);

/** Type points: each counted game weighs 1 for a profile type, 0.5 for a neighbour (its best type counts). */
function typePoints(used, profile, typeList) {
  if (!used.length) return 0;
  const share = used.reduce((s, g) => s + Math.max(...g.types.map(t => typeWeight(t, profile.types ?? [], typeList))), 0) / used.length;
  return share <= 0 ? 0 : stepped(share + 1e-9, TYPE_STEPS, 1);
}

/** The persona closest to the creator's averages, with its points. */
function personaPoints(scores, personas) {
  let best = { points: 0, name: "" };
  let nearest = Infinity;
  for (const p of personas ?? []) {
    const diff = SCORE_KEYS.reduce((s, k) => s + Math.abs((scores[k] ?? 0) - (p.scores?.[k] ?? 0)), 0);
    if (diff >= nearest) continue;
    nearest = diff;
    best = { points: PERSONA_STEPS.find(([limit]) => diff <= limit + 1e-9)?.[1] ?? 0, name: p.name };
  }
  return best;
}

/** `{tier, points, parts: {type, persona, comps}, persona, counted}`; `comps` is the titles marked Comparable to the profile. */
export function rate({ games, profile, typeList, comps = [], today }) {
  const used = counted(games, today);
  const cp = profileOf(used);
  const type = typePoints(used, profile, typeList);
  const { points: persona, name } = used.length ? personaPoints(cp.scores, profile.personas) : { points: 0, name: "" };
  const covered = new Set((games ?? []).map(g => lower(g.title)));
  const compPoints = Math.min(COMPS_MAX, new Set(comps.map(lower).filter(t => covered.has(t))).size);
  const points = type + persona + compPoints;
  let tier = points >= STRONG_FROM ? "strong" : points >= GOOD_FROM ? "good" : "long shot";
  if (cp.counted < THIN_COUNT && tier === "strong") tier = "good";
  return { tier, points, parts: { type, persona, comps: compPoints }, persona: persona > 0 ? name : "", counted: cp.counted };
}

/** Best first: tier, then points. */
export function compareRatings(a, b) {
  return rank(b.tier) - rank(a.tier) || b.points - a.points;
}
