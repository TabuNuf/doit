// The Contacts tab's Tier column, Show hidden switch and Not researched section (pure builders).
import test from "node:test";
import assert from "node:assert/strict";
import { S } from "../web/state.js";
import { splitGroups, groupedPath, hiddenSwitch, notResearchedSection, groupsClick, ratingsPath } from "../web/contactGroupsPane.js";
import { rowCells, headerRow, orderContacts, defaultSort, shownContactCols } from "../web/contactColumns.js";
import { filterPane } from "../web/contactFilters.js";

const c = (id, group = "shown", extra = {}) => ({ id, name: `C${id}`, types: ["influencer"], status: "active", reach: 10, group, ...extra });
const rating = (tier, points) => ({ tier, points, parts: { type: 4, persona: 3, comps: 0 } });

test("the Tier column exists only while a game is picked, and the list sorts by rating then", () => {
  S.mk.f = { ...S.mk.f, fits: "" };
  assert.ok(!shownContactCols().some(k => k.id === "tier"));
  assert.doesNotMatch(headerRow(null), /Tier/);
  assert.equal(defaultSort(S.mk), null);
  S.mk.f = { ...S.mk.f, fits: "bb" };
  S.mk.ratingById = { 1: { ...rating("good", 5), place: 2 }, 2: { ...rating("strong", 7), place: 1 }, 3: { ...rating("strong", 9), place: 0 } };
  try {
    assert.ok(shownContactCols().some(k => k.id === "tier"));
    assert.match(headerRow(defaultSort(S.mk)), /Tier ▼/);
    assert.deepEqual(orderContacts([c(4), c(1), c(2), c(3)], defaultSort(S.mk)).map(x => x.id), [3, 2, 1, 4]);
    assert.deepEqual(orderContacts([c(1), c(2)], { key: "tier", dir: "asc" }).map(x => x.id), [1, 2], "a header click reverses");
    const cells = rowCells(c(3), "", shownContactCols());
    assert.match(cells, /strong/);
    assert.match(cells, /type 4 · persona 3 · comps 0/);
    assert.match(rowCells(c(4), "", shownContactCols()), /<span class="muted">-<\/span><\/span>?$|muted">-/);
  } finally { S.mk.f = { ...S.mk.f, fits: "" }; S.mk.ratingById = null; }
});

test("every group is requested once and split: hidden behind the switch with its count, not researched apart", () => {
  assert.match(groupedPath({ type: "", reach: "", status: "" }), /&all=1$/);
  const all = [c(1), c(2, "hidden", { groupReason: "covers only AAA games" }), c(3, "unresearched"), c(4, "hidden", { groupReason: "every channel is dead" })];
  assert.deepEqual(splitGroups(all, false), { list: [all[0]], hidden: 2 });
  assert.deepEqual(splitGroups(all, true).list.map(x => x.id), [1, 2, 4]);
  assert.match(hiddenSwitch({ on: false, count: 2 }), /aria-pressed="false"[^>]*>Show hidden<span class="c"> 2<\/span>/);
  assert.match(filterPane({}, [], [], { on: true, count: 2 }), /data-mk-hidden aria-pressed="true"/);
  assert.doesNotMatch(filterPane({}, [], []), /Show hidden/);
  assert.match(rowCells(all[1], "", shownContactCols()), /covers only AAA games/);
  assert.doesNotMatch(rowCells(all[0], "", shownContactCols()), /mk-sub/);
  assert.equal(ratingsPath("bb"), "/api/ratings?game=bb");
});

test("Not researched is a folded section with its count, opened by its header, absent when empty", () => {
  const row = x => `<i>${x.name}</i>`;
  assert.equal(notResearchedSection({ unres: [] }, row), "");
  const folded = notResearchedSection({ unres: [c(3), c(5)] }, row);
  assert.match(folded, /aria-expanded="false"[^>]*>▸ Not researched<span class="c">2<\/span>/);
  assert.doesNotMatch(folded, /<i>/);
  assert.match(notResearchedSection({ unres: [c(3)], unresOpen: true }, row), /<i>C3<\/i>/);
  const m = {}; let redrawn = 0, refreshed = 0;
  assert.ok(groupsClick({ mkUnres: "" }, m, () => refreshed++, () => redrawn++));
  assert.ok(groupsClick({ mkHidden: "" }, m, () => refreshed++, () => redrawn++));
  assert.deepEqual([m.unresOpen, m.showHidden, redrawn, refreshed], [true, true, 1, 1]);
  assert.equal(groupsClick({ mkParked: "" }, m, () => {}, () => {}), false);
});
