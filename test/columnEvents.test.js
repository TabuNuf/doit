// The column picker's listeners over a fake document: open, close and tick, for registered lists only.
import test from "node:test";
import assert from "node:assert/strict";
import { S } from "../web/state.js";
import { registerColumns, columnsOf } from "../web/columnPicker.js";
import { columnEvents } from "../web/columnEvents.js";

const COLS = registerColumns("test-list", [{ id: "a", label: "A", width: "1fr" }, { id: "b", label: "B", width: "1fr" }]);

/** A document that keeps its listeners, and elements that answer closest() from a set of matching selectors. */
function fakeDoc() {
  const on = {};
  return { addEventListener: (type, fn) => { on[type] = fn; }, fire: (type, ev) => on[type](ev) };
}
const el = (matches = {}, dataset = {}) => ({ dataset, closest: sel => matches[sel] ?? null });

test("each list registers its columns once; the contacts, games and epic task lists are known", async () => {
  await import("../web/contactColumns.js"); await import("../web/gameColumns.js"); await import("../web/epicParts.js");
  for (const list of ["contacts", "games", "epic-tasks"]) assert.ok(columnsOf(list), list);
  assert.equal(columnsOf("nobody"), null);
});

test("a right click on a registered header opens its dropdown; an unknown list is left alone", () => {
  const doc = fakeDoc(); let draws = 0;
  columnEvents(doc, () => draws++);
  S.colMenu = "";
  let prevented = false;
  doc.fire("contextmenu", { target: el({ "[data-col-head]": { dataset: { colHead: "nobody" } } }), preventDefault: () => { prevented = true; } });
  assert.equal(S.colMenu, ""); assert.equal(prevented, false);
  doc.fire("contextmenu", { target: el({ "[data-col-head]": { dataset: { colHead: "test-list" } } }), preventDefault: () => { prevented = true; } });
  assert.equal(S.colMenu, "test-list"); assert.ok(prevented); assert.equal(draws, 1);
  doc.fire("keydown", { key: "Escape" });
  assert.equal(S.colMenu, "");
});

test("the corner button toggles the dropdown, a click outside closes it", () => {
  const doc = fakeDoc();
  columnEvents(doc, () => {});
  S.colMenu = "";
  const btn = el({ "[data-col-menu]": { dataset: { colMenu: "test-list" } } });
  doc.fire("click", { target: btn });
  assert.equal(S.colMenu, "test-list");
  doc.fire("click", { target: el() });
  assert.equal(S.colMenu, "");
});

test("a ticked box hides its column through the registered columns; an unknown list's box does nothing", () => {
  const doc = fakeDoc(); let draws = 0;
  columnEvents(doc, () => draws++);
  const saved = {};
  globalThis.localStorage = { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } };
  try {
    doc.fire("change", { target: { dataset: { colToggle: "nobody", col: "b" } } });
    assert.equal(draws, 0);
    doc.fire("change", { target: { dataset: { colToggle: "test-list", col: "b" } } });
    assert.equal(draws, 1);
    assert.deepEqual(Object.values(saved).map(v => JSON.parse(v)), [["b"]]);
    assert.equal(COLS.length, 2);
  } finally { delete globalThis.localStorage; }
});
