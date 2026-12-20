import test from "node:test";
import assert from "node:assert/strict";
import { Cli } from "../src/cli/cli.js";
import { setup } from "./helpers.js";
import { makeBoard } from "../src/root.js";
import { keyValues } from "../src/cli/parse.js";

function run(board, ...args) {
  let out = "", err = "";
  const code = new Cli(board, { write: s => { out += s; } }, { write: s => { err += s; } }).run(args);
  return { code, out, err };
}

test("every command runs", t => {
  const s = setup(); t.after(s.cleanup);
  const b = s.board;
  assert.match(run(b, "projects").out, /^game  Game  /);
  assert.match(run(b, "project", "set", "game", "kind=application").out, /game: application/);
  assert.match(run(b, "projects").out, /^game  Game  application  /);
  assert.match(run(b, "project", "set", "game", "kind=").out, /game: no kind/);
  assert.match(run(b, "project", "set", "game", "kind=toaster").err, /Kind must be/);
  assert.match(run(b, "epics", "game").out, /EPIC-014  Active  1\/3  Online lobby/);
  assert.match(run(b, "list", "--project", "game", "--state", "active").out, /game\/T-014.2  todo     ai    task Host migration/);
  assert.equal(JSON.parse(run(b, "list", "--owner", "human", "--json").out).length, 0);
  assert.match(run(b, "add", "game", "EPIC-014", "Lobby", "browser", "--type", "bug", "--owner", "human").out, /Added game\/T-014.4/);
  assert.match(run(b, "set", "game/T-014.4", "state=progress", "deadline=2026-12-01").out, /progress human bug  Lobby browser  due 2026-12-01/);
  assert.match(run(b, "comment", "game/T-014.4", "Looks", "good").out, /Commented/);
  const shown = run(b, "show", "game/T-014.4").out;
  assert.match(shown, /\[2026-11-20 09:00 ai\] Looks good/);
  assert.match(run(b, "epic", "add", "game", "Fog").out, /Added EPIC-017/);
  assert.match(run(b, "keep", "7").out, /kept 7 days/);
  assert.match(run(b, "sweep").out, /Archived 0/);
  assert.match(run(b, "help").out, /doit list/);
});

test("errors go to stderr with exit code 1", t => {
  const s = setup(); t.after(s.cleanup);
  const r = run(s.board, "set", "game/T-014.2", "state=nope");
  assert.equal(r.code, 1);
  assert.match(r.err, /^doit: state must be one of/);
  assert.equal(run(s.board, "frobnicate").code, 1);
});

test("epic close archives the epic's done tasks and leaves open ones hidden", t => {
  const s = setup(); t.after(s.cleanup);
  const b = s.board;
  run(b, "set", "game/T-014.2", "state=done");
  run(b, "set", "game/T-014.3", "state=progress");
  run(b, "set", "game/T-009.1", "state=progress");
  assert.match(run(b, "epic", "close", "game", "EPIC-014").out, /Archived 1 tasks of EPIC-014/);
  assert.equal(s.board.get("game/T-014.2").state, "archived", "the done task is archived");
  assert.deepEqual([s.board.get("game/T-014.3").state, s.board.get("game/T-014.3").hidden], ["progress", true], "the open task is left, hidden");
  assert.deepEqual([s.board.get("game/T-009.1").state, s.board.get("game/T-009.1").hidden], ["progress", false], "another epic's task is untouched");
  assert.ok(!s.board.view({ project: "game" }).epics.some(e => e.id === "EPIC-014"), "the epic is no longer open");
  assert.match(s.board.epicDocument("game", "EPIC-014").text, /^Status: Done$/m);
  assert.equal(s.board.epicDocument("game", "EPIC-014").completed, true);
  assert.equal(run(b, "epic", "close", "game", "EPIC-099").code, 1);
  assert.match(run(b, "help").out, /doit epic close.*completed tasks, leave open ones hidden/);
});

test("set blocks= round-trips through a fresh board, and an empty value clears it", t => {
  const s = setup(); t.after(s.cleanup);
  s.board.addTask({ project: "game", epic: "EPIC-014", title: "Decide the region list", owner: "human" });
  assert.equal(run(s.board, "set", "game/T-014.4", "blocks=T-014.2").code, 0);
  const fresh = () => makeBoard({ home: s.home, now: () => s.clock.t, log: { record() {} } });
  assert.equal(fresh().get("game/T-014.4").blocks, "T-014.2");
  assert.equal(s.board.get("game/T-014.4").blocks, "T-014.2");
  assert.match(run(s.board, "show", "game/T-014.4").out, /^blocks: T-014.2$/m);
  assert.match(run(s.board, "set", "game/T-014.4", "blocks=lobby").err, /Blocks must name a task/);
  run(s.board, "set", "game/T-014.4", "blocks=");
  assert.equal(s.board.get("game/T-014.4").blocks, null);
  assert.equal(fresh().get("game/T-014.4").blocks, null);
});

test("agent, model and effort: flags, keys, check, owner hiding, help", t => {
  const s = setup(); t.after(s.cleanup);
  const b = s.board;
  run(b, "add", "game", "EPIC-014", "Build", "it", "--agent", "batch-builder", "--model", "Sonnet 5.5", "--effort", "medium");
  const ref = "game/T-014.4";
  const j = JSON.parse(run(b, "show", ref, "--json").out);
  assert.deepEqual([j.agent, j.model, j.effort], ["batch-builder", "Sonnet 5.5", "medium"]);
  assert.match(run(b, "show", ref).out, /agent batch-builder · model Sonnet 5.5 · effort medium/);
  const bad = run(b, "set", ref, "effort=bogus");
  assert.equal(bad.code, 1);
  assert.match(bad.err, /low, medium, high, xhigh, max/);
  run(b, "set", ref, "owner=human");
  assert.doesNotMatch(run(b, "show", ref).out, /agent /);
  assert.equal(JSON.parse(run(b, "show", ref, "--json").out).effort, "medium");
  const l = JSON.parse(run(b, "list", "--owner", "human", "--json").out).find(x => x.ref === ref);
  assert.deepEqual([l.agent, l.model, l.effort], ["batch-builder", "Sonnet 5.5", "medium"]);
  run(b, "set", ref, "owner=ai");
  assert.match(run(b, "show", ref).out, /agent batch-builder · model Sonnet 5.5 · effort medium/);
  run(b, "set", ref, "agent=");
  assert.match(run(b, "show", ref).out, /^model Sonnet 5.5 · effort medium$/m);
  assert.equal(JSON.parse(run(b, "list", "--json").out).find(x => x.ref === "game/T-014.2").agent, null);
  assert.match(run(b, "help").out, /--agent a\] \[--model m\] \[--effort[\s\S]*keys:.* agent model effort/);
});

test("a parked epic's task is left out of list, listed by --epic, and shown with a hidden line", t => {
  const s = setup(); t.after(s.cleanup);
  const id = s.board.addEpic("game", "Side quest", "Planned");
  const task = s.board.addTask({ project: "game", epic: id, title: "Sketch it" });
  s.board.moveEpic("game", id, "parked");
  assert.doesNotMatch(run(s.board, "list", "--project", "game").out, /Sketch it/);
  assert.match(run(s.board, "list", "--epic", id).out, /Sketch it/);
  assert.match(run(s.board, "show", `game/${task.id}`).out, new RegExp(`hidden: ${id} is not open \\(parked, completed or archived\\)\\. doit list leaves it out unless --epic names the epic\\.`));
  assert.equal(JSON.parse(run(s.board, "list", "--epic", id, "--json").out)[0].hidden, true);
  assert.doesNotMatch(run(s.board, "show", "game/T-014.2").out, /hidden:/);
  assert.match(run(s.board, "help").out, /only with --epic\)/);
});

test("keyValues reads key=value words and lets only the listed keys repeat", () => {
  assert.deepEqual(keyValues(["a=1", "b=x=y"]), { a: "1", b: "x=y" });
  assert.deepEqual(keyValues(["store=a", "store=b", "c=1"], ["store"]), { store: ["a", "b"], c: "1" });
  assert.throws(() => keyValues(["nope"]), /Expected key=value, got: nope/);
  assert.throws(() => keyValues(["a=1", "a=2"], ["store", "tracker"]), /Key "a" is given twice; nothing was written\. Only store= and tracker= may repeat/);
  assert.throws(() => keyValues(["a=1", "a=2"], ["channel"]), /Only channel= may repeat/);
});

test("add --type test and set type=test work; another type is refused", t => {
  const s = setup(); t.after(s.cleanup);
  assert.match(run(s.board, "add", "game", "EPIC-014", "Try lobby", "--type", "test").out, /Added game\/T-014.4/);
  assert.match(run(s.board, "show", "game/T-014.4").out, / test /);
  assert.match(run(s.board, "set", "game/T-014.2", "type=test").out, /test/);
  const r = run(s.board, "set", "game/T-014.2", "type=other");
  assert.equal(r.code, 1);
  assert.match(r.err, /type must be one of/);
  assert.match(run(s.board, "add", "game", "EPIC-014", "X", "--type", "other").err, /type must be one of/);
});
