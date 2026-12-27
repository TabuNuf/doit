import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../src/domain/versionRules.js";

const version = (number, state, id = number) => ({ id, number, state });
const epic = (id, over = {}) => ({ id, name: id, status: "Active", version: null, lines: [], ...over });
const task = (id, epicId, over = {}) => ({ id, epic: epicId, title: id, state: "todo", type: "task", owner: "ai", ticked: over.state === "done", ...over });
/** An epic with its tasks' lines, so ticks count. */
const withLines = (e, tasks) => ({ ...e, lines: tasks.filter(t => t.epic === e.id).map(t => ({ id: t.id, ticked: t.ticked })) });
const conflict = pattern => err => err.status === 409 && pattern.test(err.message);

test("parseNumber reads three numbers, or two with patch 0", () => {
  assert.equal(V.parseNumber(" 1.5 "), "1.5.0");
  assert.equal(V.parseNumber("1.05.2"), "1.5.2");
  for (const bad of ["", "1", "v1.5.0", "1.5.0.1", "0.0.0", "0.0", "a.b"]) assert.throws(() => V.parseNumber(bad), /version number/, bad);
  for (const bad of ["1.6.0-dev1", "1.6-demo1"]) assert.throws(() => V.parseNumber(bad), /dev or demo/, bad);
});

test("a number gives its type, order, next minor and branch", () => {
  assert.deepEqual(["2.0.0", "1.6.0", "1.5.1", "0.1.0"].map(V.typeOf), ["major", "minor", "patch", "minor"]);
  assert.deepEqual(["1.10.0", "1.9.0", "1.9.1", "2.0.0"].sort(V.compareNumbers), ["1.9.0", "1.9.1", "1.10.0", "2.0.0"]);
  assert.equal(V.nextMinor("1.5.2"), "1.6.0");
  assert.equal(V.cutFrom("1.5.0"), "main");
  assert.equal(V.cutFrom("1.4.1"), "release/1.4");
});

test("Locked and Stabilizing run; only a minor or major holds other work", () => {
  assert.deepEqual(V.VERSION_STATES.map(s => V.isRunning(version("1.5.0", s))), [false, true, true, false]);
  assert.ok(V.holds(version("2.0.0", "Locked")));
  assert.ok(!V.holds(version("1.4.1", "Stabilizing")));
  assert.ok(!V.holds(version("1.5.0", "Planned")));
});

test("states move one step forward; a patch skips Locked", () => {
  assert.deepEqual(V.stateMove(version("1.5.0", "Planned"), "Locked", []), { back: false });
  assert.deepEqual(V.stateMove(version("1.5.0", "Locked"), "Stabilizing", []), { back: false });
  assert.deepEqual(V.stateMove(version("1.5.0", "Stabilizing"), "Released", []), { back: false });
  assert.deepEqual(V.stateMove(version("1.4.1", "Planned"), "Stabilizing", []), { back: false });
  assert.throws(() => V.stateMove(version("1.5.0", "Planned"), "Stabilizing", []), conflict(/next state is Locked/));
  assert.throws(() => V.stateMove(version("1.5.0", "Locked"), "Released", []), conflict(/Stabilizing/));
  assert.throws(() => V.stateMove(version("1.4.1", "Planned"), "Locked", []), conflict(/patch/));
  assert.throws(() => V.stateMove(version("1.4.1", "Planned"), "Released", []), conflict(/Stabilizing/));
  assert.throws(() => V.stateMove(version("1.5.0", "Locked"), "Locked", []), conflict(/already/));
  assert.throws(() => V.stateMove(version("1.5.0", "Locked"), "Shipped", []), err => !err.status && /State must be/.test(err.message));
});

test("a step back needs a reason; Released never moves", () => {
  assert.throws(() => V.stateMove(version("1.5.0", "Stabilizing"), "Locked", [], "  "), conflict(/reason/));
  assert.deepEqual(V.stateMove(version("1.5.0", "Stabilizing"), "Planned", [], "scope"), { back: true });
  assert.deepEqual(V.stateMove(version("1.5.0", "Locked"), "Planned", [], "scope"), { back: true });
  assert.throws(() => V.stateMove(version("1.5.0", "Released"), "Planned", [], "scope"), conflict(/released/));
});

test("one minor or major runs, and one patch beside it", () => {
  const others = [version("1.5.0", "Locked"), version("1.4.1", "Stabilizing")];
  assert.throws(() => V.stateMove(version("2.0.0", "Planned"), "Locked", others), conflict(/1\.5\.0/));
  assert.throws(() => V.stateMove(version("1.4.2", "Planned"), "Stabilizing", others), conflict(/1\.4\.1/));
  assert.ok(V.stateMove(version("1.4.2", "Planned"), "Stabilizing", others.slice(0, 1)));
  assert.ok(V.stateMove(version("1.6.0", "Planned"), "Locked", others.slice(1)));
  assert.ok(V.stateMove(others[0], "Stabilizing", others));
});

test("asks: an epic in a running version, a task in a Stabilizing one, both in a Planned patch", () => {
  const e = { id: "EPIC-001", name: "Tooltips" };
  const joins = { kind: "epic", epic: e };
  const adds = over => ({ kind: "task", epic: e, task: { title: "t", type: "task", owner: "ai", ...over } });
  assert.deepEqual(V.VERSION_STATES.map(s => V.asks(version("1.5.0", s), joins)), [false, true, true, false]);
  assert.deepEqual(V.VERSION_STATES.map(s => V.asks(version("1.5.0", s), adds())), [false, false, true, false]);
  assert.ok(V.asks(version("1.4.1", "Planned"), joins));
  assert.ok(V.asks(version("1.4.1", "Planned"), adds()));
  assert.ok(!V.asks(version("1.4.1", "Released"), joins));
});

test("asks never for a bug, a test, a designer's Decide:, the rolling epic or Conformance", () => {
  const v = version("1.5.0", "Stabilizing");
  const adds = over => V.asks(v, { kind: "task", epic: { name: "A" }, task: { title: "t", type: "task", owner: "ai", ...over } });
  assert.ok(!adds({ type: "bug" }));
  assert.ok(!adds({ type: "test" }));
  assert.ok(!adds({ owner: "human", title: "Decide: colour" }));
  assert.ok(adds({ title: "Decide: colour" }));
  for (const name of ["Bugs (rolling)", "conformance"]) assert.ok(!V.asks(v, { kind: "epic", epic: { name } }), name);
  assert.ok(V.isRolling({ name: "Bugs (rolling)" }) && V.isConformance({ name: "Conformance" }));
});

test("the late warning reads as the canvas has it", () => {
  const facts = { number: "1.5.0", adds: 11, daysLeft: 12, tasksLeft: 5, added: 0 };
  assert.deepEqual(V.lateWarning(facts), {
    title: "Adding this now is a bad idea",
    text: "1.5.0 has 5 tasks left and 12 days to go. This adds 11 tasks that must be built, playtested and fixed before players get any of it. No feature has joined since the lock. This would be the first.",
  });
  const text = over => V.lateWarning({ ...facts, ...over }).text;
  assert.match(text({ tasksLeft: 1, daysLeft: 1, adds: 1, added: 1 }), /has 1 task left and 1 day to go\. This adds 1 task .* get it\. 1 feature has joined since the lock\.$/);
  assert.match(text({ daysLeft: null, added: 2 }), /has 5 tasks left\. .*2 features have joined since the lock\./);
  assert.match(text({ daysLeft: -3, adds: 0 }), /left and is 3 days late\. This adds work that/);
  assert.match(text({ locked: false }), /No feature has joined since it was planned/);
});

test("the question says why it is asked", () => {
  const ask = (number, state) => V.question({ number, state, name: "Mama and Papa teach level 1." });
  assert.equal(ask("1.5.0", "Stabilizing"), "Is this a fix or a new feature? Mama and Papa teach level 1. 1.5.0 is Stabilizing, so only fixes belong in it.");
  assert.match(ask("1.5.0", "Locked"), /1\.5\.0 is Locked, so no new feature joins it\.$/);
  assert.match(ask("1.4.1", "Planned"), /1\.4\.1 is a patch, so only fixes belong in it\.$/);
});

test("outsiders: Active epics outside a running version with work left, and an open Conformance epic", () => {
  const versions = [version("1.5.0", "Planned", 1), version("1.4.1", "Stabilizing", 2), version("1.6.0", "Planned", 3)];
  const tasks = [
    task("T-001.1", "half", { state: "done" }), task("T-001.2", "half", { state: "backlog" }),
    task("T-002.1", "testing", { owner: "human", type: "test" }),
    task("T-003.1", "planned"), task("T-004.1", "inPatch"), task("T-005.1", "joining"), task("T-006.1", "campaign"),
    task("T-007.1", "rolling"), task("T-008.1", "conf"), task("T-009.1", "other"),
  ];
  const epics = [
    epic("half"), epic("testing"), epic("planned", { status: "Planned" }), epic("inPatch", { version: 2 }), epic("joining", { version: 1 }),
    epic("campaign", { game: "bb" }), epic("rolling", { name: "Bugs (rolling)" }), epic("conf", { name: "Conformance", status: "Planned" }),
    epic("other", { version: 3 }),
  ].map(e => withLines(e, tasks));
  const found = V.outsiders(epics, tasks, versions, 1);
  assert.deepEqual(found.map(e => e.id), ["half", "conf", "other"]);
  assert.deepEqual(found[0], { id: "half", name: "half", status: "Active", done: 1, total: 2, half: true });
  assert.ok(V.outsiders(epics, tasks, versions).some(e => e.id === "joining"));
});

test("a minor's checklist has six lines, each met or named", () => {
  const v = version("1.5.0", "Stabilizing", 1);
  const tasks = [
    task("T-001.1", "in", { state: "backlog" }), task("T-001.2", "in", { type: "bug" }),
    task("T-001.3", "in", { owner: "human", type: "test", title: "Check in play" }), task("T-002.1", "named", { owner: "human" }),
    task("T-003.1", "rolling", { type: "bug" }), task("T-004.1", "conf"),
    task("T-005.1", "half", { state: "done" }), task("T-005.2", "half"),
    task("T-006.1", "testing", { state: "done" }), task("T-006.2", "testing", { owner: "human", type: "test" }),
    task("T-007.1", "campaign", { state: "done" }), task("T-007.2", "campaign"),
    task("T-008.1", "closed", { state: "done" }), task("T-008.2", "closed"),
  ];
  const epics = [
    epic("in", { version: 1 }), epic("named", { version: 1, check: "T-002.1" }), epic("rolling", { name: "Bugs (rolling)" }),
    epic("conf", { name: "Conformance" }), epic("half", { parked: true, status: "Parked" }), epic("testing"),
    epic("campaign", { game: "bb" }), epic("closed", { completed: true }),
  ].map(e => withLines(e, tasks));
  const list = V.shipChecklist(v, epics, tasks, [v]);
  assert.deepEqual(list.map(l => [l.key, l.ok, l.items]), [
    ["tasks", false, ["T-001.1", "T-001.2", "T-001.3", "T-002.1"]], ["bugs", false, ["T-001.2"]], ["check", false, ["T-001.3", "T-002.1"]],
    ["rolling", false, ["T-003.1"]], ["conformance", false, ["T-004.1"]], ["half", false, ["half"]],
  ]);
  assert.deepEqual(list.map(l => l.label), ["4 tasks are open in the version", "1 bug is open", "2 Check in play are not done",
    "The rolling bug epic has 1 open bug", "1 Conformance task is open", "1 other epic is half built on main"]);
});

test("a Fixes epic is no outsider and not half built, and its open tasks still count in its own version", () => {
  const tasks = [task("T-001.1", "fixes", { state: "done" }), task("T-001.2", "fixes", { type: "bug" })];
  const epics = [withLines(epic("fixes", { version: 1, fixes: true }), tasks)];
  const next = version("1.6.0", "Stabilizing", 2);
  assert.deepEqual(V.outsiders(epics, tasks, [next]), []);
  assert.ok(V.shipChecklist(next, epics, tasks, [next]).every(l => l.ok));
  assert.deepEqual(V.shipChecklist(version("1.5.0", "Stabilizing", 1), epics, tasks, []).filter(l => !l.ok).map(l => l.key), ["tasks", "bugs"]);
});

test("a patch's checklist has three lines, and a clean one is all met", () => {
  const patch = V.shipChecklist(version("1.4.1", "Stabilizing", 1), [], [], []);
  assert.deepEqual(patch.map(l => l.key), ["tasks", "bugs", "check"]);
  const minor = V.shipChecklist(version("1.5.0", "Stabilizing", 1), [], [], []);
  assert.ok(minor.every(l => l.ok && !l.items.length));
  assert.deepEqual(minor.map(l => l.label), ["No task is open in the version", "No bug is open", "Every Check in play is done",
    "The rolling bug epic has no open bug", "No Conformance work is open", "No other epic is half built on main"]);
});
