// The Rating block in the contact pane and the tier on Overview and suggestion rows.
import test from "node:test";
import assert from "node:assert/strict";
import { ratingBlock, tierPills } from "../web/contactRating.js";
import { detailPane } from "../web/contactDetail.js";
import { contactLine } from "../web/weekPane.js";
import { contactSuggestion } from "../web/campaignBrief.js";

const parts = { type: 4, persona: 3, comps: 0 };
const rows = [
  { game: "bb", name: "Bunny Bunker", rating: { tier: "strong", points: 7, parts, persona: "Defender", counted: 3 } },
  { game: "gb", name: "Good Box", rating: { tier: "good", points: 5, parts: { type: 2, persona: 2, comps: 1 }, persona: "", counted: 1, byHand: true, computed: "long shot" } },
];
const contact = { id: 1, name: "Ada", types: ["influencer"], status: "active", next: "", due: false, channels: [], fit: [], touches: [], notes: "", games: [] };

test("the Rating block shows tier, parts, persona and counted games per game; a hand-set tier is marked", () => {
  const html = ratingBlock(rows);
  assert.match(html, /Bunny Bunker<\/span><span class="pill">strong/);
  assert.match(html, /type 4 · persona 3 · comps 0/);
  assert.match(html, /persona Defender · 3 counted games/);
  assert.match(html, /1 counted game · set by hand \(computed long shot\)/);
  assert.doesNotMatch(html.split("Good Box")[0], /set by hand/);
  assert.equal(ratingBlock(null), "");
  assert.equal(ratingBlock([]), "");
});

test("the contact pane puts the Rating block before the Games block", () => {
  const html = detailPane(contact, [], false, "2026-11-21", null, false, rows);
  assert.ok(html.indexOf(">Rating<") > 0 && html.indexOf(">Rating<") < html.indexOf(">Games<"));
  assert.doesNotMatch(detailPane(contact, [], false, "2026-11-21"), />Rating</);
});

test("Overview and suggestion rows show the tier and the persona, and still open the contact", () => {
  const week = contactLine({ id: 1, name: "Ada", game: "bb", why: "rated", tier: "strong", parts, persona: "Defender" }, null);
  assert.match(week, /data-contact="1" data-mk-to="contacts"/);
  assert.match(week, /strong<\/span><span class="pill">Defender/);
  assert.match(contactLine({ id: 2, name: "Bit", game: "bb", why: "campaign" }, null), /campaign task/);
  assert.equal(tierPills({ why: "campaign" }), "");
  const sug = contactSuggestion({ id: 1, name: "Ada", reach: 10, game: "bb", reason: "plays it", lastAbout: "", tier: "good", parts, persona: "Cook" }, null);
  assert.match(sug, /data-contact="1"/);
  assert.match(sug, /good<\/span><span class="pill">Cook/);
});
