import test from "node:test";
import assert from "node:assert/strict";
import { groupOf } from "../src/domain/contactGroups.js";
import { setup } from "./helpers.js";
import { cliFor } from "./contactsCli.test.js";

const profiles = [{ game: "bb", scale: ["indie"] }];
const game = scales => ({ title: "G", scales });

test("a person with no scales and no covered games is not researched", () => {
  assert.deepEqual(groupOf({ scales: [], games: [], channels: [] }, profiles), { group: "unresearched", reason: "" });
});

test("scales or covered games of another scale hide, with the reason", () => {
  assert.deepEqual(groupOf({ scales: ["aaa"], games: [] }, profiles), { group: "hidden", reason: "covers only aaa" });
  assert.deepEqual(groupOf({ scales: [], games: [game(["aa"]), game(["aaa"])] }, profiles), { group: "hidden", reason: "covers only aa, aaa" });
  assert.equal(groupOf({ scales: ["aaa"], games: [game(["indie"])] }, profiles).group, "shown");
  assert.equal(groupOf({ scales: ["indie", "aaa"], games: [] }, profiles).group, "shown");
});

test("every channel dead hides; one alive keeps the person shown", () => {
  const ch = dead => ({ kind: "youtube", url: "u", dead });
  assert.deepEqual(groupOf({ scales: ["indie"], games: [], channels: [ch("2026-01-01"), ch("2026-02-01")] }, profiles), { group: "hidden", reason: "every channel is dead" });
  assert.equal(groupOf({ scales: ["indie"], games: [], channels: [ch("2026-01-01"), ch("")] }, profiles).group, "shown");
  assert.equal(groupOf({ scales: ["indie"], games: [], channels: [] }, profiles).group, "shown");
});

test("a fit or a special relationship is always shown; an event has no group", () => {
  assert.equal(groupOf({ scales: ["aaa"], games: [], fit: [{ game: "bb", reason: "x" }] }, profiles).group, "shown");
  assert.equal(groupOf({ scales: ["aaa"], games: [], special: "old friend" }, profiles).group, "shown");
  assert.equal(groupOf({ scales: [], games: [], special: "friend" }, profiles).group, "shown");
  assert.equal(groupOf({ scales: ["aaa"], event: "festival" }, profiles).group, null);
});

test("doit contacts hides hidden people; --hidden lists only them with the reason; --unresearched only those", t => {
  const s = setup(); t.after(s.cleanup);
  const run = cliFor(s);
  assert.equal(run("project", "add", "bb", `${s.root}/bb`).code, 0);
  run("project", "set", "bb", "kind=game");
  run("profile", "add", "bb");
  run("profile", "set", "bb", "scale=indie");
  run("contact", "add", "Ada", "--type", "influencer", "--scales", "indie");
  run("contact", "add", "Bo", "--type", "influencer", "--scales", "aaa");
  run("contact", "add", "Cy", "--type", "influencer");
  const names = (...a) => run("contacts", ...a).out.split("\n").filter(Boolean).map(l => l.split("  ")[1]);
  assert.deepEqual(names().sort(), ["Ada", "Cy"]);
  assert.deepEqual(names("--hidden"), ["Bo"]);
  assert.match(run("contacts", "--hidden").out, /hidden: covers only aaa/);
  assert.deepEqual(names("--unresearched"), ["Cy"]);
  assert.deepEqual(names("--all").sort(), ["Ada", "Bo", "Cy"]);
  const json = JSON.parse(run("contacts", "--hidden", "--json").out);
  assert.deepEqual([json[0].group, json[0].groupReason], ["hidden", "covers only aaa"]);
});
