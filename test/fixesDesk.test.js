// The Fixes epic (EPIC-042): made with every version, following its number, and staying in it.
import test from "node:test";
import assert from "node:assert/strict";
import { makeBoardDb, makeServer } from "../src/root.js";
import { setup } from "./versionSetup.js";

const add = (s, number) => { s.board.addVersion("game", { number }); return s.fixes(number); };
const nameOf = (s, id) => s.board.epicDocument("game", id).name;

test("a version is made with its Fixes epic, last among its epics", t => {
  const s = setup(t), fixes = add(s, "1.5");
  assert.equal(nameOf(s, fixes), "Fixes for 1.5.0");
  s.board.joinVersion("game", "1.5.0", s.epic("Balancer"));
  assert.deepEqual(s.v("1.5.0").epics.map(e => e.fixes), [false, true]);
  assert.equal(s.board.view({ project: "game" }).epics.find(e => e.id === fixes).fixes, true);
  assert.equal(s.board.epicDocument("game", fixes).status, "Planned");
});

test("a new number renames it, and keeps the rest of its text", t => {
  const s = setup(t), fixes = add(s, "1.5.0");
  s.board.appendEpicText("game", fixes, "Notes", "Kept");
  s.board.setVersion("game", "1.5.0", { number: "1.6.0" });
  const text = s.board.epicText("game", fixes);
  assert.equal(nameOf(s, fixes), "Fixes for 1.6.0");
  assert.match(text, /go out in 1\.6\.0\./);
  assert.match(text, /Kept/);
});

test("an empty one is deleted with its version; one with tasks stays as an ordinary epic", t => {
  const s = setup(t), empty = add(s, "1.5.0"), used = add(s, "1.6.0");
  s.board.addTask({ project: "game", epic: used, title: "Crash", type: "bug" });
  s.board.removeVersion("game", "1.5.0"); s.board.removeVersion("game", "1.6.0");
  assert.throws(() => s.board.epicDocument("game", empty), /No epic/);
  const left = s.board.view({ project: "game" }).epics.find(e => e.id === used);
  assert.deepEqual([left.fixes, left.version, left.total], [false, null, 1]);
  s.board.moveEpic("game", used, "parked");
});

test("it stays in its version: leaving, joining another, parking and closing are refused", t => {
  const s = setup(t), fixes = add(s, "1.5.0"), id = fixes;
  add(s, "1.6.0");
  s.refused(() => s.board.leaveVersion("game", "1.5.0", id));
  s.refused(() => s.board.joinVersion("game", "1.6.0", id));
  s.refused(() => s.board.setEpicProps("game", id, { version: "" }));
  s.refused(() => s.board.moveEpic("game", id, "parked"));
  s.refused(() => s.board.moveEpic("game", id, "completed"));
  s.refused(() => s.board.setEpicProps("game", id, { state: "Archived" }));
  s.refused(() => s.board.closeEpic("game", id));
});

test("the server's start gives versions from before one each, once; a released one gets none", t => {
  const s = setup(t);
  const store = makeBoardDb({ home: s.home });
  t.after(() => store.db.close());
  for (const [number, state] of [["1.4.0", "Released"], ["1.5.0", "Planned"], ["1.6.0", "Locked"]]) store.versions.insert("game", { number, state });
  makeServer({ home: s.home }); makeServer({ home: s.home });
  assert.deepEqual(["1.4.0", "1.5.0", "1.6.0"].map(n => s.v(n).epics.length), [0, 1, 1]);
});

test("turning versions on fills them too, and opens one that was closed meanwhile", t => {
  const s = setup(t), fixes = add(s, "1.5.0");
  s.board.setProjectVersions("game", "no");
  s.board.moveEpic("game", fixes, "completed");
  s.board.setProjectVersions("game", "yes");
  assert.deepEqual([s.fixes("1.5.0"), s.v("1.5.0").epics[0].open], [fixes, true]);
});
