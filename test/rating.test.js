import test from "node:test";
import assert from "node:assert/strict";
import { creatorProfile, rate, compareRatings } from "../src/domain/rating.js";
import { parseGameTypes } from "../src/domain/gameTypes.js";

const LIST = parseGameTypes("- colony sim: tower defense\n- tower defense: colony sim\n- roguelike: \n");
const TODAY = "2026-12-17";
const six = (a, e, s, k, p, c) => ({ achiever: a, explorer: e, socialiser: s, killer: k, pressure: p, creation: c });
const game = (title, types, scores = six(2, 2, 0, 0, 2, 2), date = "2026-10-01") => ({ title, types, date, ...scores });
const profile = { types: ["colony sim"], personas: [{ name: "builder", scores: six(2, 2, 0, 0, 2, 2) }, { name: "other", scores: six(0, 0, 3, 3, 0, 0) }] };
const rateOf = (games, extra = {}) => rate({ games, profile, typeList: LIST, comps: [], today: TODAY, ...extra });

test("creatorProfile counts only games of 12 months with a type and six scores", () => {
  const p = creatorProfile([game("a", ["colony sim"]), game("b", ["roguelike"], six(0, 0, 0, 0, 0, 0)), game("old", ["colony sim"], undefined, "2025-12-16"),
    game("none", []), { title: "partial", types: ["colony sim"], date: TODAY, achiever: 1 }], TODAY);
  assert.equal(p.counted, 2);
  assert.deepEqual(p.shares, { "colony sim": 0.5, roguelike: 0.5 });
  assert.equal(p.scores.achiever, 1);
  assert.equal(creatorProfile([game("edge", ["colony sim"], undefined, "2025-12-17")], TODAY).counted, 1);
});

test("type points step at 0.6, 0.4, 0.2 and above 0", () => {
  const mix = n => Array.from({ length: 10 }, (_, i) => game(`g${i}`, [i < n ? "colony sim" : "roguelike"]));
  assert.equal(rateOf(mix(6)).parts.type, 4);
  assert.equal(rateOf(mix(5)).parts.type, 3);
  assert.equal(rateOf(mix(4)).parts.type, 3);
  assert.equal(rateOf(mix(3)).parts.type, 2);
  assert.equal(rateOf(mix(2)).parts.type, 2);
  assert.equal(rateOf(mix(1)).parts.type, 1);
  assert.equal(rateOf(mix(0)).parts.type, 0);
});

test("a neighbour counts half", () => {
  const games = [game("a", ["tower defense"]), game("b", ["tower defense"]), game("c", ["tower defense"])];
  assert.equal(rateOf(games).parts.type, 3); // 0.5 share
  assert.equal(rateOf([game("a", ["tower defense"]), game("b", ["roguelike"]), game("c", ["roguelike"])]).parts.type, 1); // 0.17
});

test("persona points step at 3, 5 and 7 and name the nearest persona", () => {
  const at = d => rateOf([game("a", ["colony sim"], six(2 + d, 2, 0, 0, 2, 2))]);
  assert.deepEqual([at(0).parts.persona, at(0).persona], [3, "builder"]);
  assert.equal(at(3).parts.persona, 3);
  assert.equal(at(4).parts.persona, 2);
  assert.equal(at(5).parts.persona, 2);
  assert.equal(at(6).parts.persona, 1);
  assert.equal(at(7).parts.persona, 1);
  assert.equal(at(8).parts.persona, 0);
  assert.equal(at(8).persona, "");
  assert.equal(rateOf([game("a", ["colony sim"])], { profile: { types: ["colony sim"], personas: [] } }).parts.persona, 0);
});

test("comps give a point per covered comp title, 2 at most", () => {
  const games = [game("A", ["roguelike"]), game("B", ["roguelike"]), game("C", ["roguelike"])];
  assert.equal(rateOf(games, { comps: ["a"] }).parts.comps, 1);
  assert.equal(rateOf(games, { comps: ["a", "b", "c", "zzz"] }).parts.comps, 2);
});

test("tier limits at 7 and 4, and under three counted games stops at good", () => {
  const three = n => Array.from({ length: 3 }, (_, i) => game(`g${i}`, ["colony sim"], i < n ? six(2, 2, 0, 0, 2, 2) : six(3, 3, 3, 3, 3, 3)));
  const full = rateOf(three(3));
  assert.deepEqual([full.points, full.tier], [7, "strong"]);
  const thin = rateOf([game("a", ["colony sim"]), game("b", ["colony sim"])]);
  assert.deepEqual([thin.points, thin.tier, thin.counted], [7, "good", 2]);
  assert.equal(rateOf([game("a", ["colony sim"])], { comps: [] }).tier, "good");
  const four = rateOf(Array.from({ length: 3 }, (_, i) => game(`g${i}`, ["colony sim"], six(3, 3, 3, 3, 3, 3))));
  assert.deepEqual([four.points, four.tier], [4, "good"]);
  const low = rateOf([game("a", ["roguelike"], six(3, 3, 3, 3, 3, 3))]);
  assert.deepEqual([low.points, low.tier], [0, "long shot"]);
});

test("compareRatings orders by tier, then points", () => {
  const rs = [{ tier: "good", points: 6 }, { tier: "strong", points: 7 }, { tier: "good", points: 4 }, { tier: "long shot", points: 3 }];
  assert.deepEqual(rs.sort(compareRatings).map(r => r.points), [7, 6, 4, 3]);
  assert.ok(compareRatings({ tier: "strong", points: 7 }, { tier: "good", points: 6 }) < 0);
});
