// `doit fix` (EPIC-042): which version takes the fix, moving a task with --from, and the question a --type task meets.
import test from "node:test";
import assert from "node:assert/strict";
import { Cli } from "../src/cli/cli.js";
import { setup } from "./versionSetup.js";

function fixSetup(t) {
  const s = setup(t);
  s.run = (...args) => {
    let out = "", err = "";
    const code = new Cli(s.board, { write: x => { out += x; } }, { write: x => { err += x; } }).run(["fix", "game", ...args]);
    return { code, out, err };
  };
  s.add = number => s.board.addVersion("game", { number });
  s.state = (number, ...states) => { for (const to of states) s.board.setVersionState("game", number, to); };
  s.rolling = () => s.board.view({ project: "game" }).epics.find(e => /rolling/.test(e.name)).id;
  /** The epic the one task with this title is in. */
  s.epicOf = title => s.board.list({ project: "game" }).find(x => x.title === title).epic;
  return s;
}

test("a fix is a bug in the lowest unreleased version, and names what to commit on", t => {
  const s = fixSetup(t);
  s.add("1.6.0"); s.add("1.5.0");
  const r = s.run("Menu", "flickers", "--description", "On start");
  const task = s.board.list({ project: "game" }).find(x => x.title === "Menu flickers");
  assert.deepEqual([task.epic, task.type, task.description], [s.fixes("1.5.0"), "bug", "On start"]);
  assert.equal(r.out, `Added game/${task.id} in ${task.epic} (Fixes for 1.5.0)\nCommit as ${task.id}: <summary> on main\n`);
});

test("the running version wins over a lower one; --version wins over both", t => {
  const s = fixSetup(t);
  s.add("1.5.0"); s.add("1.6.0");
  s.state("1.6.0", "Locked");
  s.run("Running");
  s.run("Named", "--version", "1.5");
  assert.deepEqual([s.epicOf("Running"), s.epicOf("Named")], [s.fixes("1.6.0"), s.fixes("1.5.0")]);
});

test("a patch and a minor both running: refused, naming both; --version picks, and a patch is cut from its branch", t => {
  const s = fixSetup(t);
  s.add("1.5.0"); s.add("1.4.1");
  s.state("1.5.0", "Locked");
  const r = s.run("Which");
  assert.equal(r.code, 1);
  assert.match(r.err, /1\.4\.1 is Stabilizing and 1\.5\.0 is Locked.*--version/);
  assert.match(s.run("Which", "--version", "1.4.1").out, / on release\/1\.4\n$/);
});

test("with no unreleased version, or versions off, the rolling bug epic takes it; without one it is refused", t => {
  const s = fixSetup(t), rolling = s.rolling();
  assert.match(s.run("No version").out, / on main\n$/);
  s.add("1.5.0");
  s.board.setProjectVersions("game", "no");
  s.run("Off");
  assert.deepEqual([s.epicOf("No version"), s.epicOf("Off")], [rolling, rolling]);
  assert.match(s.run("Off", "--version", "1.5.0").err, /Versions are off/);
  s.board.moveEpic("game", rolling, "completed");
  assert.match(s.run("Nowhere").err, /no open rolling bug epic/);
});

test("a Released version takes no fix", t => {
  const s = fixSetup(t);
  s.add("1.5.0");
  s.state("1.5.0", "Locked", "Stabilizing", "Released");
  assert.match(s.run("Late", "--version", "1.5.0").err, /Released and no longer changes/);
});

test("--from moves a task with its fields and comments, repoints what blocked it and archives the old one", t => {
  const s = fixSetup(t), rolling = s.rolling();
  const old = s.board.addTask({ project: "game", epic: rolling, title: "Crash", type: "bug", owner: "human", doneWhen: "No crash", description: "Text", deadline: "2027-01-02", state: "progress", agent: "a", model: "m", effort: "low" }).id;
  const blocker = s.board.addTask({ project: "game", epic: rolling, title: "Log it", type: "bug" }).id;
  s.board.update(`game/${blocker}`, { blocks: old });
  s.board.comment(`game/${old}`, "human", "Seen twice");
  s.add("1.5.0");
  const r = s.run("--from", `game/${old}`);
  const gone = s.board.get(`game/${old}`), task = s.board.list({ project: "game" }).find(x => x.title === "Crash");
  assert.match(r.out, new RegExp(`^Moved game/${old} to game/${task.id} in ${s.fixes("1.5.0")}`));
  const kept = x => [x.title, x.doneWhen, x.type, x.owner, x.description, x.deadline, x.state, x.agent, x.model, x.effort, x.contact, x.comments];
  assert.deepEqual(kept(task), kept({ ...gone, state: "progress" }));
  assert.equal(task.comments[0].text, "Seen twice");
  assert.deepEqual([gone.state, gone.archived], ["archived", `moved to ${task.id}`]);
  assert.equal(s.board.get(`game/${blocker}`).blocks, task.id);
});

test("--from is refused for a task already there or not open, and beside a title; nothing is written", t => {
  const s = fixSetup(t);
  s.add("1.5.0");
  s.run("Here");
  const here = s.board.list({ project: "game" })[0].id;
  assert.match(s.run("--from", here).err, /already in/);
  assert.match(s.run("Title", "--from", here).err, /one of the two/);
  assert.match(s.run().err, /one of the two/);
  assert.match(s.run("--from", here, "--type", "task").err, /takes no --type/);
  s.board.update(`game/${here}`, { state: "done" });
  assert.match(s.run("--from", here, "--version", "1.5.0").err, /only an open task moves/);
  assert.equal(s.board.list({ project: "game", state: "done" }).length, 1);
});

test("a --type task in a Stabilizing version is asked about; --fix and --anyway answer it", t => {
  const s = fixSetup(t);
  s.add("1.5.0");
  s.state("1.5.0", "Locked", "Stabilizing");
  s.refused(() => s.board.addFix("game", { title: "Hats", type: "task" }), "fix-or-feature");
  const r = s.run("Hats", "--type", "task");
  assert.equal(r.code, 1);
  assert.match(r.err, /fix or a new feature[\s\S]*--anyway/);
  assert.equal(s.run("Hats", "--type", "task", "--fix").code, 0);
  assert.equal(s.run("Capes", "--type", "task", "--anyway", "Demo").code, 0);
  assert.deepEqual(s.v("1.5.0").log.slice(0, 2).map(l => l.kind), ["feature", "fix"]);
});

test("a moved task of type task is asked about too, and a refusal leaves it where it was", t => {
  const s = fixSetup(t);
  const old = s.board.addTask({ project: "game", epic: s.rolling(), title: "Hats" }).id;
  s.add("1.5.0");
  s.state("1.5.0", "Locked", "Stabilizing");
  s.refused(() => s.board.addFix("game", { from: old }), "fix-or-feature");
  assert.equal(s.run("--from", old, "--fix").code, 0);
  assert.equal(s.epicOf("Hats"), s.fixes("1.5.0"));
});
