import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeCli, makeMarketing } from "../src/root.js";
import { ratingRoutes } from "../src/server/ratingRoutes.js";
import { setup, addProfiles } from "./helpers.js";

function cliFor(s) {
  return (...args) => {
    let out = "", err = "";
    const code = makeCli({ home: s.home, now: () => s.clock.t, out: { write: x => { out += x; } }, err: { write: x => { err += x; } } }).run(args);
    return { code, out, err };
  };
}

const PERSONAS = "\nTypes: tower defense\n\n## Personas\n\n### Defender\nWho: plays tower defense\nTypes: tower defense\nScores: achiever 3, explorer 1, socialiser 0, killer 0, pressure 3, creation 1\n";

/** Ada covers three scored tower defense games (one a comp), Bit one puzzle game, Cy nothing scored. */
function rated(s) {
  const docs = addProfiles(s);
  fs.writeFileSync(path.join(docs, "GameTypes.md"), "- tower defense: colony sim\n- colony sim: tower defense\n- puzzle: decorating game\n- decorating game: puzzle\n");
  fs.appendFileSync(path.join(docs, "Profiles", "bunny-bunker.md"), PERSONAS);
  const run = cliFor(s);
  run("contact", "add", "Ada", "--type", "influencer", "--reach", "300");
  run("contact", "add", "Bit", "--type", "influencer", "--reach", "90000");
  run("contact", "add", "Cy", "--type", "influencer", "--reach", "500");
  const cover = (id, title) => run("contact", "game", "add", id, title, "--scale", "indie", "--kind", "played", "--date", "2026-10-01", "--source", `https://v.test/${id}/${title}`);
  for (const t of ["Keep", "Wall", "Moat"]) {
    cover("1", t);
    run("game", "set", t, "types=tower defense", "achiever=3", "explorer=1", "socialiser=0", "killer=0", "pressure=3", "creation=1");
  }
  cover("2", "Tiles");
  run("game", "set", "Tiles", "types=puzzle", "achiever=1", "explorer=0", "socialiser=0", "killer=0", "pressure=0", "creation=0");
  cover("3", "Unscored");
  run("game", "comp", "Keep", "bunny-bunker", "same loop");
  return run;
}

test("doit rating lists people best first, with tier, parts and persona", t => {
  const s = setup(); t.after(s.cleanup);
  const run = rated(s);
  const rows = JSON.parse(run("rating", "bunny-bunker", "--json").out);
  assert.deepEqual(rows.map(r => r.name), ["Ada", "Bit", "Cy"]);
  assert.deepEqual(rows[0].rating, { tier: "strong", points: 8, parts: { type: 4, persona: 3, comps: 1 }, persona: "Defender", counted: 3 });
  assert.equal(rows[1].rating.tier, "long shot");
  assert.equal(rows[2].rating.counted, 0);
  const text = run("rating", "bunny-bunker", "--limit", "1").out;
  assert.match(text, /^1  Ada  reach 300  strong 8 \(type 4 · persona 3 · comps 1\)  Defender  3 counted\n$/);
  assert.deepEqual(JSON.parse(run("rating", "bunny-bunker", "--tier", "long-shot", "--json").out).map(r => r.name), ["Bit", "Cy"]);
  assert.match(run("rating", "no-such").err, /No game profile/);
  assert.match(run("rating", "bunny-bunker", "--limit", "0").err, /Limit/);
});

test("a fit's tier set by hand wins over the computed one and is kept when the fit is set again", t => {
  const s = setup(); t.after(s.cleanup);
  const run = rated(s);
  assert.match(run("fit", "2", "bunny-bunker", "knows", "the", "team", "--tier", "strong").out, /tier strong, set by hand/);
  run("fit", "2", "bunny-bunker", "new reason");
  const rows = JSON.parse(run("rating", "bunny-bunker", "--json").out);
  const bit = rows.find(r => r.name === "Bit");
  assert.equal(bit.rating.tier, "strong");
  assert.equal(bit.rating.computed, "long shot");
  assert.equal(bit.rating.byHand, true);
  assert.deepEqual(rows.map(r => r.name), ["Ada", "Bit", "Cy"], "same tier: Ada's points first");
  assert.match(run("fit", "2", "bunny-bunker", "x", "--tier", "great").err, /Unknown tier/);
  run("fit", "2", "bunny-bunker", "x", "--tier", "none");
  assert.equal(JSON.parse(run("rating", "bunny-bunker", "--json").out).find(r => r.name === "Bit").rating.byHand, undefined);
});

test("contact show prints one rating line per game profile", t => {
  const s = setup(); t.after(s.cleanup);
  const run = rated(s);
  const out = run("contact", "show", "1").out;
  assert.match(out, /rating bunny-bunker: strong 8 \(type 4 · persona 3 · comps 1\)  Defender  3 counted/);
  assert.match(out, /rating good-box: long shot 0 \(type 0 · persona 0 · comps 0\)  3 counted/);
});

test("the rating routes answer for a game and for one contact", t => {
  const s = setup(); t.after(s.cleanup);
  rated(s);
  const { ratings } = makeMarketing({ home: s.home, now: () => s.clock.t });
  const [forGame, ofContact] = ratingRoutes(ratings);
  const q = new URLSearchParams("game=bunny-bunker&limit=2");
  assert.deepEqual(forGame[2](q).map(r => r.name), ["Ada", "Bit"]);
  const m = "/api/contacts/1/ratings".match(ofContact[1]);
  assert.deepEqual(ofContact[2](new URLSearchParams(), {}, m).map(x => [x.game, x.rating.tier]), [["bunny-bunker", "strong"], ["good-box", "long shot"]]);
});

test("the contact book and the games catalog never import the ratings facade", () => {
  for (const f of ["src/domain/contactBook.js", "src/domain/gameCatalog.js"]) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /ratings\.js/, f);
});
