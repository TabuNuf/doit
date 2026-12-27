// The freeze holds on every write (EPIC-040): Active outside the running version, and tasks added while Stabilizing.
import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "./versionSetup.js";

/** 1.5.0 runs with one epic in it; `out` is an epic outside. */
function running(t, state = "Locked") {
  const s = setup(t), a = s.epic("Balancer"), out = s.epic("Tutorial");
  s.board.addVersion("game", { number: "1.5.0" });
  s.board.joinVersion("game", "1.5.0", a);
  s.board.setVersionState("game", "1.5.0", "Locked");
  if (state === "Stabilizing") s.board.setVersionState("game", "1.5.0", "Stabilizing");
  return { ...s, a, out };
}
const add = (s, epic, more) => s.board.addTask({ project: "game", epic, title: "Hats", ...more });

test("an epic outside the running version is not set Active, whichever way it is asked", t => {
  const s = running(t);
  assert.match(s.refused(() => s.board.setEpicStatus("game", s.out, "Active")).message, /1\.5\.0 is Locked.*join 1\.5\.0, or wait/);
  s.refused(() => s.board.setEpicProps("game", s.out, { state: "Active" }));
  s.refused(() => s.board.addEpic("game", "New idea", "Active"));
  s.board.moveEpic("game", s.out, "parked");
  s.refused(() => s.board.setEpicProps("game", s.out, { state: "Active" }));
  s.board.setEpicStatus("game", s.a, "Active");
  assert.equal(s.status(s.a), "Active");
});

test("campaigns and rolling epics are exempt, and a patch alone holds nothing back", t => {
  const s = running(t);
  s.board.addEpic("game", "Next Fest", { status: "Active", game: "game" });
  s.board.addEpic("game", "Playtest bugs (rolling)", "Active");
  const p = setup(t), e = p.epic("Tutorial");
  p.board.addVersion("game", { number: "1.4.1" });
  p.board.setVersionState("game", "1.4.1", "Stabilizing");
  p.board.setEpicStatus("game", e, "Active");
  assert.equal(p.status(e), "Active");
});

test("the version's refusal comes before the epic limit's", t => {
  const s = running(t);
  s.board.leaveVersion("game", "1.5.0", s.a);
  assert.match(s.refused(() => s.board.setEpicStatus("game", s.a, "Active")).message, /1\.5\.0/);
});

test("a task added while Stabilizing asks; bugs, tests and Decide: tasks do not", t => {
  const s = running(t, "Stabilizing");
  const e = s.refused(() => add(s, s.a), "fix-or-feature");
  assert.equal(e.facts.name, "Hats");
  add(s, s.a, { type: "bug" }); add(s, s.a, { type: "test", owner: "human" }); add(s, s.a, { title: "Decide: hats", owner: "human" });
  assert.equal(s.v("1.5.0").log.length, 2);
  add(s, s.a, { fix: true });
  add(s, s.a, { reason: "Festival" });
  assert.deepEqual([s.v("1.5.0").added, s.v("1.5.0").log[0].kind, s.v("1.5.0").log[1].kind], [1, "feature", "fix"]);
  add(s, s.out);
});

test("while Locked a version's epics take tasks freely", t => {
  const s = running(t);
  add(s, s.a);
  assert.equal(s.v("1.5.0").added, 0);
});

test("the Version field joins, moves and leaves, on its own", t => {
  const s = running(t);
  s.board.addVersion("game", { number: "1.6.0" });
  s.refused(() => s.board.setEpicProps("game", s.out, { version: "1.5.0" }), "fix-or-feature");
  assert.throws(() => s.board.setEpicProps("game", s.out, { version: "1.6.0", state: "Active" }), /on its own/);
  s.board.setEpicProps("game", s.out, { version: "1.6.0" });
  assert.equal(s.v("1.6.0").epics[0].id, s.out);
  s.board.setEpicProps("game", s.out, { version: "" });
  assert.equal(s.v("1.6.0").epics.length, 0);
  s.board.setEpicStatus("game", s.a, "Active");
  assert.match(s.board.setEpicProps("game", s.a, { version: "" }).warning, /back to Planned/);
});
