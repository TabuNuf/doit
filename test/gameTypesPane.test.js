// T-033.15: types and scores in the game pane, the Type and Not typed filters, the profile form's Types and its read-only personas.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeServer, makeContacts } from "../src/root.js";
import { setup, addProfiles } from "./helpers.js";
import { gameDetailPane, gameEditRequest } from "../web/gameDetail.js";
import { filterPane, gamePath, EMPTY_GM_FILTERS } from "../web/gameFilters.js";
import { profilePane, profileRequest } from "../web/projectSettings.js";

async function serve(t) {
  const s = setup(); t.after(s.cleanup);
  const docs = addProfiles(s);
  fs.writeFileSync(path.join(docs, "GameTypes.md"), "- colony sim: city builder\n- city builder: colony sim\n- puzzle:\n");
  const book = makeContacts({ home: s.home, now: () => s.clock.t });
  book.add({ name: "Ada Plays", types: ["influencer"], reach: 5000 });
  for (const title of ["Keep", "Tiles"]) book.addGame("1", { title, scales: "indie", kind: "played", date: "2026-11-01", source: `https://v.test/${title}` });
  book.source.close();
  const server = makeServer({ home: s.home, now: () => s.clock.t });
  const port = await server.listen(0);
  t.after(() => server.close());
  const api = async (p, method = "GET", body) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return r.json(); };
  return { api };
}

test("the game pane has two type selects and six score selects, and an edit sends the whole types list", async t => {
  const { api } = await serve(t);
  const types = await api("/api/game-types");
  assert.deepEqual(types.map(x => x.type), ["colony sim", "city builder", "puzzle"]);
  const e = await api("/api/games/keep");
  const html = gameDetailPane(e, false, types);
  for (const id of ["type1", "type2", "achiever", "explorer", "socialiser", "killer", "pressure", "creation"]) assert.ok(html.includes(`id="gm-f-${id}"`), id);
  assert.match(html, /<option value="colony sim" >colony sim/);
  const first = gameEditRequest({ id: "gm-f-type1", value: "colony sim" }, e);
  assert.deepEqual(first.body, { types: ["colony sim"] });
  assert.equal(gameEditRequest({ id: "gm-f-type1", value: "" }, e), null, "nothing new");
  let saved = await api(first.path, first.method, first.body);
  assert.deepEqual(saved.types, ["colony sim"]);
  const second = gameEditRequest({ id: "gm-f-type2", value: "city builder" }, saved);
  assert.deepEqual(second.body, { types: ["colony sim", "city builder"] });
  assert.deepEqual(gameEditRequest({ id: "gm-f-type1", value: "" }, { ...saved, types: ["colony sim", "city builder"] }).body, { types: ["city builder"] });
  const score = gameEditRequest({ id: "gm-f-pressure", value: "2" }, saved);
  assert.deepEqual(score.body, { pressure: "2" });
  saved = await api(score.path, score.method, score.body);
  assert.equal(saved.pressure, 2);
  assert.match(gameDetailPane(saved, false, types), /<option value="2" selected>2/);
  assert.equal(gameEditRequest({ id: "gm-f-pressure", value: "2" }, saved), null);
  assert.deepEqual(gameEditRequest({ id: "gm-f-pressure", value: "" }, saved).body, { pressure: "" });
});

test("the Type filter and the Not typed checkbox reach the list", async t => {
  const { api } = await serve(t);
  await api("/api/games/keep", "PATCH", { types: ["colony sim"] });
  assert.deepEqual((await api("/api/games?type=colony%20sim")).map(e => e.title), ["Keep"]);
  assert.deepEqual((await api("/api/games?noTypes=1")).map(e => e.title).sort(), ["Keep", "Tiles"], "Keep has a type but no scores");
  assert.equal(gamePath({ ...EMPTY_GM_FILTERS, type: "puzzle", noTypes: "1" }), "/api/games?type=puzzle&noTypes=1");
  const html = filterPane({ noTypes: "1" }, undefined, [], [{ type: "puzzle", neighbours: [] }]);
  assert.match(html, /id="gm-type"[^>]*>.*<option value="puzzle"/s);
  assert.match(html, /id="gm-notypes" checked> Not typed/);
});

test("the profile form saves Types through the PUT and lists personas, beats and problems read only", () => {
  const p = { name: "Bunny Bunker", kind: "game", id: "bb" };
  const profile = { genres: [], platforms: [], needs: [], stage: "demo", release: "", types: ["tower defense"], beats: [{ date: "2027-03-01", name: "Release" }],
    personas: [{ name: "Defender", who: "plays tower defense", types: ["tower defense"], scores: { achiever: 3, explorer: null } }], problems: ["Beat date must be YYYY-MM-DD: soon"] };
  const html = profilePane(p, profile);
  assert.match(html, /id="ps-types" value="tower defense"/);
  assert.match(html, /<strong>Defender<\/strong> plays tower defense/);
  assert.match(html, /achiever 3/);
  assert.doesNotMatch(html, /explorer null/);
  assert.match(html, /2027-03-01 Release/);
  assert.match(html, /Beat date must be YYYY-MM-DD: soon/);
  assert.match(html, /Edit them in Marketing\/Profile\.md/);
  assert.doesNotMatch(html, /id="ps-persona/);
  assert.equal(profileRequest("bb", { genres: "", platforms: "", stage: "demo", release: "", needs: "", types: "puzzle" }).body.types, "puzzle");
});
