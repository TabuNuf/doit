// FestivalBook: festivals and conferences, split out of ContactBook (T-022.13). They are stored as contacts with an event,
// over the same ContactSource and ProfileShelf (see contactBook.js), so the two books share the store but never each other.

import { makeContact, isDue, line, ContactError } from "./contacts.js";
import { EventMatch } from "./eventMatch.js";
import { daysLeft, checkWatchState, checkYear, isPlatformEvent } from "./events.js";
import { day, plain, linkKey, contactId, contactFacts } from "./contactFacts.js";

export class FestivalBook {
  constructor(source, shelf, now = () => new Date()) {
    this.source = source;
    this.shelf = shelf;
    this.now = now;
    this.matcher = new EventMatch();
  }

  today() { return day(this.now()); }

  /** Festivals and conferences by deadline (those with none last), each with `daysLeft`.
   *  `state` keeps one watching state; by default the past ones are left out.
   *  `fits` (a game) keeps the events whose criteria match that game's profile, each with `match`, and drops those past their deadline.
   *  `type` keeps the events of that type (festival or conference).
   *  `platform` true keeps the store events (where steam, epic, gog or itch), false every other one.
   *  `open` drops events past their deadline without a game (a game always does). `deadlineWithin` (days) keeps deadlines from today to that many days ahead. */
  festivals({ fits, deadlineWithin, state, type, platform, open = false } = {}) {
    const today = this.today();
    const profile = fits ? this.shelf.list().find(p => p.game === String(fits).trim()) : null;
    if (fits && !profile) throw new ContactError(`No profile for game "${fits}"`);
    const within = deadlineWithin === undefined || deadlineWithin === "" ? null : Number(deadlineWithin);
    if (within !== null && (!Number.isInteger(within) || within < 0)) throw new ContactError(`Days must be a whole number, 0 or more: ${deadlineWithin}`);
    const want = state ? checkWatchState(state) : null;
    return this.source.all().filter(c => c.event)
      .map(c => ({ ...c, platform: isPlatformEvent(c.event), due: isDue(c, today), daysLeft: daysLeft(c.event.deadline, today), match: profile ? this.matcher.check(profile, c) : null }))
      .filter(c => (want ? c.event.state === want : c.event.state !== "past")
        && (!type || c.types.includes(type))
        && (platform === undefined || isPlatformEvent(c.event) === platform)
        && (!profile || c.match.match)
        && (!(profile || open) || c.daysLeft === null || c.daysLeft >= 0)
        && (within === null || (c.daysLeft !== null && c.daysLeft >= 0 && c.daysLeft <= within)))
      .sort((a, b) => (a.event.deadline || "9999").localeCompare(b.event.deadline || "9999") || a.name.localeCompare(b.name));
  }

  /** The festival or conference of that name and year gets the fields given (event fields in `event`, criteria lists per key), or is added.
   *  Returns {contact, created}. Fields not given stay, so a rerun that knows less does not erase. */
  upsertFestival(name, year, { types, topic, notes, url, event = {} } = {}) {
    const key = line(name).toLowerCase();
    const y = checkYear(year);
    const known = this.source.all().find(c => c.event && c.event.year === y && c.name.toLowerCase() === key);
    const given = o => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined));
    const merged = { ...known?.event, ...given(event), year: y, criteria: { ...known?.event.criteria, ...given(event.criteria) } };
    const channels = known?.channels ?? [];
    const more = url && !channels.some(c => linkKey(c.url) === linkKey(url)) ? [{ kind: "website", url }] : [];
    if (!known) {
      const id = this.source.insert(makeContact({ name, types: types ?? ["festival"], topic, notes, channels: more, event: merged }));
      return { contact: this.#get(id), created: true };
    }
    const { id } = known;
    this.source.update(id, makeContact({
      ...plain(known), types: types ?? known.types, topic: topic ?? known.topic, notes: notes ?? known.notes,
      channels: [...channels, ...more], event: merged,
    }));
    return { contact: this.#get(id), created: false };
  }

  /** The watching state of a festival or conference. */
  setFestivalState(id, state) {
    const c = this.#get(id);
    if (!c.event) throw new ContactError(`Contact ${c.id} is not a festival or conference with an event`);
    this.source.update(c.id, makeContact({ ...plain(c), event: { ...c.event, state: checkWatchState(state) } }));
    return this.#get(c.id);
  }

  #get(id) {
    const c = this.source.get(contactId(id));
    if (!c) throw new ContactError(`No contact ${id}`, 404);
    return contactFacts(c, this.today(), this.shelf.list());
  }
}
