// The rating command: `doit rating <game>`, and the rating lines `doit contact show` prints.

export const USAGE = "doit rating <game> [--tier strong|good|long-shot] [--limit n] [--json]";

/** `good 5 (type 3 · persona 2 · comps 0)  Defence strategist  4 counted`, with `set by hand` when a fit set the tier. */
export function ratingText(r) {
  const parts = `type ${r.parts.type} · persona ${r.parts.persona} · comps ${r.parts.comps}`;
  return `${r.tier} ${r.points} (${parts})${r.persona ? `  ${r.persona}` : ""}  ${r.counted} counted${r.byHand ? `  set by hand (computed ${r.computed})` : ""}`;
}

export class RatingCli {
  constructor(ratings, print) {
    this.ratings = ratings;
    this.print = print;
  }

  rating(pos, flags = {}) {
    if (!pos[0]) throw new Error(`Usage: ${USAGE}`);
    const rows = this.ratings.forGame(pos[0], { tier: flags.tier, limit: flags.limit });
    if (flags.json) return this.print(JSON.stringify(rows, null, 1));
    if (!rows.length) return this.print(`No people rated for ${pos[0]}`);
    for (const r of rows) this.print(`${r.id}  ${r.name}  reach ${r.reach ?? "-"}  ${ratingText(r.rating)}`);
  }

  /** The `rating <game>: ...` lines of one contact, one per game profile. */
  contactLines(id) {
    return this.ratings.of(id).map(x => `rating ${x.game}: ${ratingText(x.rating)}`);
  }
}
