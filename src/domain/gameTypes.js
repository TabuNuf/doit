// The fixed list of game types and each type's neighbours, read from `GameTypes.md`. Pure.

import { ContactError } from "./contacts.js";

const name = s => String(s).trim().toLowerCase();

/** `- <type>: <neighbour>, <neighbour>` lines as [{type, neighbours}], lower case; other lines are ignored. */
export function parseGameTypes(text) {
  const out = [];
  for (const line of String(text ?? "").split("\n")) {
    const m = line.match(/^-\s+([^:]+?)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    out.push({ type: name(m[1]), neighbours: m[2].split(",").map(name).filter(Boolean) });
  }
  return out;
}

/** One or two known types (an array or a comma string) as a lower-case list; anything else is refused. */
export function checkTypes(value, list) {
  const given = (Array.isArray(value) ? value : String(value ?? "").split(",")).map(name).filter(Boolean);
  const types = [...new Set(given)];
  if (types.length < 1 || types.length > 2) throw new ContactError(`A game has one or two types: ${value}`);
  const known = new Set(list.map(t => t.type));
  for (const t of types) if (!known.has(t)) throw new ContactError(`Unknown game type "${t}"; see doit game-types`);
  return types;
}

/** 1 for a type of the profile, 0.5 for a neighbour of one (either way round), else 0. */
export function typeWeight(type, profileTypes, list) {
  const t = name(type);
  const mine = profileTypes.map(name);
  if (mine.includes(t)) return 1;
  const near = x => list.find(e => e.type === x)?.neighbours ?? [];
  return mine.some(p => near(p).includes(t) || near(t).includes(p)) ? 0.5 : 0;
}
