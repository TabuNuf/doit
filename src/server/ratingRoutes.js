// The rating routes of the JSON API: who suits a game, best first, and one contact's rating per game profile.

export function ratingRoutes(ratings) {
  return [
    ["GET", /^\/api\/ratings$/, q => ratings.forGame(q.get("game"), { tier: q.get("tier") || undefined, limit: q.get("limit") || undefined })],
    ["GET", /^\/api\/contacts\/([^/]+)\/ratings$/, (q, b, m) => ratings.of(m[1])],
  ];
}
