// What ContactBook and FestivalBook both need: the facts a stored contact is shown with, and small helpers. Pure.

import { nowRelevant, isDue, relevance, whyText, lastContact, lastActive, ContactError } from "./contacts.js";
import { isPlatformEvent } from "./events.js";
import { entryKey } from "./gameEntries.js";

/** A date as YYYY-MM-DD in local time. */
export const day = d => {
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** The input fields of a stored contact: what `makeContact` takes, without the facts the book adds. */
export const plain = ({ fit, games, touches, due, id, last, active, relevant, why, nowRelevant, ...fields }) => fields;

/** A link compared without scheme, www and trailing slashes. */
export const linkKey = url => String(url).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");

/** A contact id as a whole number, or a ContactError. */
export function contactId(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) throw new ContactError(`Not a contact id: ${id}`);
  return n;
}

/** The stored contact `id` with its facts, or a 404 ContactError; both books' get. */
export function getFacts(source, shelf, id, today) {
  const c = source.get(contactId(id));
  if (!c) throw new ContactError(`No contact ${id}`, 404);
  return contactFacts(c, today, shelf.list());
}

/** The contact with the facts the book adds: due, last, active, relevant, why (the paths, see `relevance`) nowRelevant (parked yet relevant), the `key` of each covered game's Games entry (read-only, never stored), and for an event `platform` (a store event); a festival is never relevant. */
export function contactFacts(c, today, profiles) {
  const paths = c.event ? [] : relevance(c, profiles);
  return { ...c, ...(c.games ? { games: c.games.map(g => ({ ...g, key: entryKey(g.title) })) } : {}), ...(c.event ? { platform: isPlatformEvent(c.event) } : {}), due: isDue(c, today), last: lastContact(c.touches), active: lastActive(c.touches), relevant: paths.length > 0, why: whyText(paths), nowRelevant: nowRelevant(c, profiles) };
}
