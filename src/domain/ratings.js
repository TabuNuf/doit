// Ratings: the rating facade. Who suits a game and how well, asked by the weekly list, the campaigns and the page alike.
// It reads the ContactBook (people, profiles) and the GameCatalog (comps, the type list); neither of them knows it.

import { rate, compareRatings, checkTier } from "./rating.js";
import { lastContact, ContactError } from "./contacts.js";
import { day } from "./contactFacts.js";

export class Ratings {
  constructor(book, games, now = () => new Date()) {
    this.book = book;
    this.games = games;
    this.now = now;
  }

  /** Every shown person rated for `game`, best first (tier, points, then reach): `{id, name, reach, status, next, rating, replied, lastAbout, last}`.
   *  `tier` keeps one tier, `limit` cuts the list. */
  forGame(game, { tier, limit } = {}) {
    const profile = this.#profile(game);
    const keep = tier ? checkTier(tier) : null;
    const n = limit === undefined || limit === null || limit === "" ? null : Number(limit);
    if (n !== null && (!Number.isInteger(n) || n < 1)) throw new ContactError(`Limit must be a whole number, 1 or more: ${limit}`);
    const rows = this.#rated(this.#shown(), profile).filter(r => !keep || r.rating.tier === keep);
    return n === null ? rows : rows.slice(0, n);
  }

  /** `forGame` for several games over one read of the book: `{game: rows}`. */
  forGames(games) {
    const people = this.#shown();
    return Object.fromEntries(games.map(g => [g, this.#rated(people, this.#profile(g))]));
  }

  #shown() { return this.book.list({}).filter(c => c.group === "shown"); }

  #rated(people, profile) {
    const context = this.#context(profile);
    return people.map(c => this.#row(c, profile, context))
      .sort((a, b) => compareRatings(a.rating, b.rating) || (b.reach ?? 0) - (a.reach ?? 0) || a.id - b.id);
  }

  /** One rating per game profile for a contact: `[{game, name, rating}]`. */
  of(contactId) {
    const c = this.book.get(contactId);
    return this.#gameProfiles().map(p => ({ game: p.game, name: p.name, rating: this.#rating(c, p, this.#context(p)) }));
  }

  #gameProfiles() { return this.book.profiles().filter(p => !p.missing && p.kind === "game"); }

  #profile(game) {
    const g = String(game ?? "").trim();
    const p = this.#gameProfiles().find(x => x.game === g);
    if (!p) throw new ContactError(`No game profile "${game}"`, 404);
    return p;
  }

  /** What every rating for one profile shares: the type list, the comps' titles and today. */
  #context(profile) {
    return { typeList: this.games.types(), comps: this.games.list({ comp: profile.game }).map(e => e.title), today: day(this.now()) };
  }

  /** The computed rating; a fit's tier set by hand wins, and the computed tier stays as `computed`. */
  #rating(c, profile, { typeList, comps, today }) {
    const r = rate({ games: c.games, profile, typeList, comps, today });
    const hand = (c.fit ?? []).find(f => f.game === profile.game && f.tier)?.tier;
    return hand ? { ...r, tier: hand, computed: r.tier, byHand: true } : r;
  }

  #row(c, profile, context) {
    const touches = c.touches ?? [];
    return {
      id: c.id, name: c.name, reach: c.reach ?? null, status: c.status, next: c.next ?? "",
      rating: this.#rating(c, profile, context),
      replied: touches.some(t => t.kind === "reply" || t.kind === "video"),
      lastAbout: lastContact(touches.filter(t => t.game === profile.game)),
      last: lastContact(touches),
    };
  }
}
