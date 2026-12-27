// The Open tab while a version runs: only its tasks, a line that says so, and ranks of the rest left alone.
import test from "node:test";
import assert from "node:assert/strict";
import { S, visible, tabOf } from "../web/state.js";
import { listPane } from "../web/render.js";
import { versionListClick } from "../web/versionList.js";
import { setup } from "./versionSetup.js";

const v = (number, type, running, ...epics) => ({ number, type, running, epics: epics.map(id => ({ id })) });
const t = (n, epic, o = {}) => ({ project: "g", id: `T-${n}`, epic, title: `Task ${n}`, state: "todo", type: "task", owner: "ai", comments: [], ...o });
const tasks = () => [t(1, "EPIC-001"), t(2, "EPIC-002"), t(3, "EPIC-003"), t(4, "EPIC-003", { state: "done" }), t(5, "EPIC-003", { owner: "human", state: "backlog" })];

const reset = (versions, o = {}) => Object.assign(S, { project: "g", epic: null, tab: "open", q: "", owner: "all", versionAll: {}, sel: null,
  data: { projects: [{ id: "g", name: "Game" }], epics: [{ project: "g", id: "EPIC-003", name: "Out" }], tasks: tasks(), versions: { g: versions }, settings: { keepCompletedDays: 14 } }, ...o });
const shown = () => visible().filter(x => tabOf(x.state) === "open").map(x => x.id);
const running = [v("1.5.0", "minor", true, "EPIC-001"), v("1.4.1", "patch", true, "EPIC-002")];

test("only the running versions' open tasks show, a patch's too, and the line counts the rest", () => {
  reset(running);
  assert.deepEqual(shown(), ["T-1", "T-2"]);
  const h = listPane();
  assert.match(h, /<b>Only 1\.5\.0 and 1\.4\.1\.<\/b> 2 other tasks are left out\.<\/span><button data-v-all>Show all/);
  assert.match(h, /Completed<span class="c">1</);
  assert.ok(h.indexOf("v-line") < h.indexOf('data-drop="active"'));
});

test("search and owner work inside the filter, and one task left out reads singular", () => {
  reset(running, { q: "task 2" });
  assert.deepEqual(shown(), ["T-2"]);
  reset([v("1.5.0", "minor", true, "EPIC-001", "EPIC-002")], { owner: "human" });
  assert.deepEqual(shown(), []);
  reset([v("1.5.0", "minor", true, "EPIC-001", "EPIC-002")]);
  S.data.tasks.pop();
  assert.match(listPane(), /1 other task is left out\./);
});

test("Show all brings the rest back and turns back to Only", () => {
  reset(running);
  versionListClick({ vAll: "" });
  assert.deepEqual(shown(), ["T-1", "T-2", "T-3", "T-5"]);
  assert.match(listPane(), /All tasks are shown\.<\/span><button data-v-all>Only 1\.5\.0 and 1\.4\.1</);
  versionListClick({ vAll: "" });
  assert.deepEqual(shown(), ["T-1", "T-2"]);
});

test("a selected epic, All projects and a patch alone leave the list as before", () => {
  for (const [versions, o] of [[running, { epic: "g/EPIC-003" }], [running, { project: "all" }], [[v("1.4.1", "patch", true, "EPIC-002")], {}], [[v("1.5.0", "minor", false, "EPIC-001")], {}]]) {
    reset(versions, o);
    assert.ok(shown().includes("T-3"));
    assert.doesNotMatch(listPane(), /v-line/);
  }
});

test("moving a task among the shown ones keeps the order of those left out", t => {
  const { board, epic } = setup(t);
  const inside = epic("In", "Planned", 0), outside = epic("Out", "Planned", 0);
  const add = (id, title) => board.addTask({ project: "game", epic: id, title }).id;
  const [a, x, y, b] = [add(inside, "A"), add(outside, "X"), add(outside, "Y"), add(inside, "B")];
  const order = () => board.list({ project: "game" }).filter(t => t.state === "todo" || t.state === "backlog").sort((p, q) => p.rank - q.rank).map(t => t.id);
  const section = board.list({ project: "game" })[0].state === "backlog" ? "backlog" : "active";
  board.move(`game/${b}`, { section, before: `game/${a}` });
  const after = order();
  assert.ok(after.indexOf(b) < after.indexOf(a));
  assert.ok(after.indexOf(x) < after.indexOf(y));
});
