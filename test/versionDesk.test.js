// VersionDesk (EPIC-040): planning, joining, locking, releasing, and that a refused or unanswered step writes nothing.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeBoard, makeBoardDb } from "../src/root.js";

export function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-versions-")), home = path.join(root, "home");
  const now = () => new Date("2026-12-27T09:00:00"), store = makeBoardDb({ home, now });
  const board = makeBoard({ home, now, store });
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "Docs" });
  t.after(() => { store.db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const epic = (name, status = "Planned", tasks = 1) => {
    const id = board.addEpic("game", name, status);
    for (let i = 1; i <= tasks; i++) board.addTask({ project: "game", epic: id, title: `Build ${name} ${i}` });
    return id;
  };
  const tasksOf = id => board.list({ project: "game", epic: id });
  const finish = id => { for (const x of tasksOf(id)) board.update(`game/${x.id}`, { state: "done" }); };
  const status = id => board.epicDocument("game", id).status;
  const v = n => board.showVersion("game", n);
  /** Everything a refusal must leave alone. */
  const snapshot = () => JSON.stringify([board.listVersions("game"), board.view({ project: "game" }).epics, board.list({ project: "game" })]);
  const refused = (fn, ask) => {
    const before = snapshot();
    let error;
    assert.throws(fn, e => { error = e; return e.status === 409; });
    assert.equal(error.ask, ask);
    assert.equal(snapshot(), before);
    return error;
  };
  return { board, epic, finish, status, v, refused, tasksOf };
}

/** 1.5.0 with one epic, locked. */
function locked(t) {
  const s = setup(t), a = s.epic("Balancer");
  s.board.addVersion("game", { number: "1.5", goal: "Out", target: "2027-01-08" });
  s.board.joinVersion("game", "1.5.0", a);
  s.board.setVersionState("game", "1.5.0", "Locked");
  return { ...s, a };
}

test("a version is planned, changed and removed; its epics stay", t => {
  const s = setup(t), a = s.epic("Balancer", "Planned", 2);
  s.board.addVersion("game", { number: "1.5", goal: " Out ", target: "2027-01-08" });
  s.refused(() => s.board.addVersion("game", { number: "1.5.0" }));
  assert.throws(() => s.board.addVersion("game", { number: "1.7.0", target: "soon" }), /target must be a date/);
  s.board.joinVersion("game", "1.5.0", a);
  const v = s.v("1.5.0");
  assert.deepEqual([v.goal, v.daysLeft, v.done, v.total, v.openAi, v.type, v.cutFrom, v.next], ["Out", 12, 0, 2, 2, "minor", "main", "1.6.0"]);
  assert.equal(s.board.setVersion("game", "1.5.0", { number: "2.0.0", target: "" }).target, null);
  s.board.removeVersion("game", "2.0.0");
  assert.equal(s.board.listVersions("game").length, 0);
  assert.equal(s.tasksOf(a).length, 2);
});

test("a planned version takes epics freely, and an epic is in one version", t => {
  const s = setup(t), a = s.epic("Balancer");
  s.board.addVersion("game", { number: "1.5.0" }); s.board.addVersion("game", { number: "1.6.0" });
  s.board.joinVersion("game", "1.5.0", a); s.board.joinVersion("game", "1.6.0", a);
  assert.deepEqual([s.v("1.5.0").epics.length, s.v("1.6.0").epics.length, s.v("1.6.0").log.length], [0, 1, 0]);
  s.refused(() => s.board.joinVersion("game", "1.6.0", a));
  s.board.leaveVersion("game", "1.6.0", a);
  assert.equal(s.v("1.6.0").epics.length, 0);
});

test("a lock waits until every Active outsider has an answer, then writes all of them", t => {
  const s = setup(t), a = s.epic("Balancer", "Active"), b = s.epic("Tutorial", "Active");
  s.board.addVersion("game", { number: "1.5.0" });
  const e = s.refused(() => s.board.setVersionState("game", "1.5.0", "Locked", { join: [a] }), "outsiders");
  assert.deepEqual(e.facts.outsiders.map(x => x.id), [a, b]);
  s.refused(() => s.board.setVersionState("game", "1.5.0", "Locked", { join: [a, b], wait: [b] }));
  s.refused(() => s.board.setVersionState("game", "1.5.0", "Locked", { join: [a, b, "EPIC-999"] }));
  s.board.setVersionState("game", "1.5.0", "Locked", { join: [a], wait: [b] });
  assert.deepEqual([s.status(a), s.status(b)], ["Active", "Planned"]);
  assert.deepEqual([s.v("1.5.0").state, s.v("1.5.0").locked, s.v("1.5.0").epics.map(x => x.id)], ["Locked", "2026-12-27", [a]]);
});

test("a running version asks, and the answer is logged", t => {
  const s = locked(t), b = s.epic("Tutorial", "Planned", 3), c = s.epic("Crash");
  const e = s.refused(() => s.board.joinVersion("game", "1.5.0", b), "fix-or-feature");
  assert.deepEqual([e.facts.next, e.facts.ref, e.facts.number], ["1.6.0", b, "1.5.0"]);
  assert.match(e.message, /adds 3 tasks/);
  s.refused(() => s.board.joinVersion("game", "1.5.0", b, { reason: "  " }), "fix-or-feature");
  s.board.joinVersion("game", "1.5.0", b, { reason: "The demo needs it" });
  s.board.joinVersion("game", "1.5.0", c, { fix: true });
  const v = s.v("1.5.0");
  assert.equal(v.added, 1);
  assert.deepEqual(v.log.map(l => l.kind), ["fix", "feature", "state"]);
  assert.match(v.log[1].text, /The demo needs it/);
});

test("an Active epic that leaves the running version goes back to Planned, and the log says it left", t => {
  const s = locked(t);
  s.board.setEpicStatus("game", s.a, "Active");
  assert.equal(s.board.leaveVersion("game", "1.5.0", s.a).planned, true);
  assert.equal(s.status(s.a), "Planned");
  assert.equal(s.v("1.5.0").log[0].kind, "left");
});

test("a parked epic comes back and joins; an unanswered question leaves it parked", t => {
  const s = locked(t), b = s.epic("Port");
  s.board.moveEpic("game", b, "parked");
  s.refused(() => s.board.joinVersion("game", "1.5.0", b), "fix-or-feature");
  assert.equal(s.status(b), "Parked");
  s.board.joinVersion("game", "1.5.0", b, { fix: true });
  assert.equal(s.status(b), "Planned");
  assert.equal(s.v("1.5.0").epics.length, 2);
});

test("one minor or major runs at a time, and a patch runs beside it", t => {
  const s = locked(t);
  s.board.addVersion("game", { number: "2.0.0" }); s.board.addVersion("game", { number: "1.4.1" });
  s.refused(() => s.board.setVersionState("game", "2.0.0", "Locked"));
  s.refused(() => s.board.setVersionState("game", "1.4.1", "Locked"));
  s.board.setVersionState("game", "1.4.1", "Stabilizing");
  assert.deepEqual([s.v("1.4.1").state, s.v("1.4.1").cutFrom, s.v("1.4.1").checklist.length, s.v("1.5.0").checklist.length], ["Stabilizing", "release/1.4", 3, 6]);
  s.refused(() => s.board.setVersion("game", "1.4.1", { number: "1.7.0" }));
  assert.equal(s.board.setVersionState("game", "1.4.1", "Released").merge, "release/1.4");
});

test("a release with unmet checks needs a reason, which is kept, and closes no epic", t => {
  const s = locked(t);
  assert.equal(s.board.setVersionState("game", "1.5.0", "Stabilizing").openFeatures.length, 1);
  const e = s.refused(() => s.board.setVersionState("game", "1.5.0", "Released"), "ship");
  assert.equal(e.facts.checklist[0].ok, false);
  s.board.setVersionState("game", "1.5.0", "Released", { reason: "Festival tomorrow" });
  const v = s.v("1.5.0");
  assert.deepEqual([v.state, v.around, v.released, s.status(s.a)], ["Released", "Festival tomorrow", "2026-12-27", "Planned"]);
  s.refused(() => s.board.leaveVersion("game", "1.5.0", s.a));
  s.refused(() => s.board.setVersionState("game", "1.5.0", "Planned", { reason: "x" }));
});

test("a release with every check met needs no reason", t => {
  const s = locked(t);
  s.finish(s.a);
  s.board.setVersionState("game", "1.5.0", "Stabilizing");
  s.board.setVersionState("game", "1.5.0", "Released");
  assert.equal(s.v("1.5.0").around, null);
});

test("a step back needs a reason and starts the feature count over", t => {
  const s = locked(t), b = s.epic("Tutorial");
  s.board.joinVersion("game", "1.5.0", b, { reason: "Demo" });
  s.refused(() => s.board.setVersionState("game", "1.5.0", "Planned"));
  s.board.setVersionState("game", "1.5.0", "Planned", { reason: "Rethink" });
  assert.deepEqual([s.v("1.5.0").added, s.v("1.5.0").locked, s.v("1.5.0").log[0].kind], [0, null, "back"]);
});

test("later takes the lowest Planned minor or major above, never a patch, and makes one when there is none", t => {
  const s = locked(t), b = s.epic("Tutorial");
  s.board.addVersion("game", { number: "1.5.1" });
  assert.equal(s.board.laterVersion("game", "1.5.0", { epic: b }).number, "1.6.0");
  assert.equal(s.v("1.6.0").epics[0].id, b);
  const one = s.board.laterVersion("game", "1.5.0", { task: { title: "Hats" } });
  const two = s.board.laterVersion("game", "1.5.0", { task: { title: "Capes" } });
  assert.equal(one.epic, two.epic);
  assert.equal(s.v("1.6.0").epics.find(e => e.id === one.epic).name, "Ideas from 1.5.0");
  assert.equal(s.tasksOf(one.epic).length, 2);
});

test("a parked epic in the version does not hold the release", t => {
  const s = locked(t), b = s.epic("Port");
  s.board.joinVersion("game", "1.5.0", b, { fix: true });
  s.board.moveEpic("game", b, "parked");
  s.finish(s.a);
  assert.ok(s.v("1.5.0").checklist.every(l => l.ok));
  assert.equal(s.v("1.5.0").openAi, 0);
});
