// The Detail column rules written in web/ and in src/ (web/ cannot import src/) stay the same (T-022.34).
import test from "node:test";
import assert from "node:assert/strict";
import { PLACEHOLDER as WEB_PLACEHOLDER } from "../web/epicDoc.js";
import { PLACEHOLDER, isPlaceholder } from "../src/domain/campaignBrief.js";
import { END_TEXTS, endSection } from "../web/epicParts.js";
import { NOTES_TEXT } from "../src/store/markdown.js";

test("the placeholder rule is one rule on both sides", () => {
  assert.equal(WEB_PLACEHOLDER.source, PLACEHOLDER.source);
  assert.ok(isPlaceholder("<name>") && !isPlaceholder("<a> and <b>") && !isPlaceholder("Steam"));
});

test("a new epic's Notes sentence reads as an empty Notes section on the page", () => {
  assert.equal(END_TEXTS.Notes[0], NOTES_TEXT);
  assert.match(endSection("g/EPIC-1", "Notes", NOTES_TEXT, {}), /none yet/);
  assert.match(endSection("g/EPIC-1", "Notes", "Decisions and deviations, newest first", {}), /none yet/);
});
