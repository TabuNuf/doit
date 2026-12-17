import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeBoardDb } from "../src/root.js";
import { Board } from "../src/domain/board.js";
import { Cli } from "../src/cli/cli.js";
import { loadTasks } from "../src/domain/taskLoader.js";
import { formatTaskFile } from "../src/store/markdown.js";

const FIX = path.join(import.meta.dirname, "fixtures", "epics");
const NOW = () => new Date("2026-11-20T09:00:00");

const COMPLETED = `# EPIC-040: Old work

Status: Done
Closed: 2026-10-01
Archived: 2026-11-01

In short: finished.

## Tasks

- [x] T-040.1 Ship it (done when: shipped)
- [x] T-040.2 Tick without a file
- [ ] T-040.3 Never ticked, no file

## Notes

Done.
`;

const task = (id, title, o = {}) => formatTaskFile({ id, title, description: "Do it.\n\nWith detail.", comments: [], state: "todo", owner: "ai", type: "task", rank: 1000, created: "2026-11-01 10:00", updated: "2026-11-02 11:00", ...o });

/** A project folder: fixture epics open, parked and completed, task files, an archived task, a checklist line without a file. */
function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-import-"));
  const docs = path.join(root, "game", "Docs"), epics = path.join(docs, "Epics");
  for (const d of ["Parked", "Completed", "Tasks"]) fs.mkdirSync(path.join(epics, d), { recursive: true });
  fs.mkdirSync(path.join(docs, "Archive", "Tasks"), { recursive: true });
  const put = (rel, text) => fs.writeFileSync(path.join(docs, rel), text);
  const fix = n => fs.readFileSync(path.join(FIX, n), "utf8");
  put("Epics/EPIC-135-steady.md", fix("new-shape.md"));
  put("Epics/EPIC-006-release.md", fix("placeholder.md"));
  put("Epics/EPIC-038-online.md", fix("status-with-words.md"));
  put("Epics/EPIC-004-not-an-epic.md", fix("no-in-short-no-goal.md"));
  put("Epics/EPIC-135-steady.notes.md", "# notes, not an epic\n");
  put("Epics/README.md", "# EPIC-999: not an epic file by name\n");
  put("Epics/Parked/EPIC-005-parked.md", fix("goal-no-in-short.md"));
  put("Epics/Completed/EPIC-040-old.md", COMPLETED);
  put("Epics/Tasks/T-135.1.md", task("T-135.1", "Plan", { state: "done", completed: "2026-11-03 09:00", deadline: "2026-12-01", contact: 7, blocks: "T-135.2", source: "Playtest", agent: "batch-builder", model: "Sonnet 5.5", effort: "high",
    comments: [{ at: "2026-11-02 11:00", who: "ai", text: "First.\n\nSecond paragraph." }, { at: "2026-11-02 12:00", who: "human", text: "Ok" }] }));
  put("Epics/Tasks/T-135.2.md", task("T-135.2", "Goal", { state: "progress", rank: 2500.5, owner: "human", type: "bug" }));
  put("Epics/Tasks/T-006.1.md", task("T-006.1", "Release", { state: "backlog" }));
  put("Archive/Tasks/T-040.1.md", task("T-040.1", "Ship it", { state: "archived", archived: "Epic closed", completed: "2026-09-30 10:00" }));
  const home = path.join(root, "home");
  const b = makeBoardDb({ home, now: NOW });
  const board = new Board(b.source, NOW);
  const cli = (...args) => {
    let out = "", err = "";
    const code = new Cli(board, { write: s => { out += s; } }, { write: s => { err += s; } }, null, null, null, null, null, null, null, null, { migration: b.migration }).run(args);
    return { code, out, err };
  };
  return { ...b, root, docs, board, cli, cleanup: () => { b.db.close(); fs.rmSync(root, { recursive: true, force: true }); } };
}

const addProject = s => s.source.list.addProject({ name: "Game", path: path.join(s.root, "game"), docs: "Docs" });

test("import then check: no difference, every kind of epic and task kept", t => {
  const s = setup(); t.after(s.cleanup);
  addProject(s);
  assert.deepEqual(s.migration.import("game"), { epics: 5, tasks: 7 });
  assert.deepEqual(s.migration.check("game"), []);
  const { epics, tasks } = loadAll(s);
  assert.deepEqual(epics.map(e => `${e.id} ${e.completed ? "completed" : e.parked ? "parked" : "open"}`), ["EPIC-006 open", "EPIC-038 open", "EPIC-135 open", "EPIC-005 parked", "EPIC-040 completed"]);
  const old = epics.find(e => e.id === "EPIC-040");
  assert.equal(old.closed, "2026-10-01");
  assert.equal(old.archivedOn, "2026-11-01");
  assert.deepEqual(epics.find(e => e.id === "EPIC-135").lines.map(l => l.id), ["T-135.1", "T-135.2", "T-135.3"]);
  const one = tasks.find(x => x.id === "T-135.1");
  assert.equal(one.contact, 7);
  assert.equal(one.comments.length, 2);
  assert.equal(one.comments[0].text, "First.\n\nSecond paragraph.");
  assert.equal(tasks.find(x => x.id === "T-135.2").rank, 2500.5);
  assert.equal(tasks.find(x => x.id === "T-040.1").archived, "Epic closed");
  assert.equal(tasks.find(x => x.id === "T-040.1").state, "archived");
  assert.equal(tasks.find(x => x.id === "T-040.2").state, "archived", "a checklist line without a task file is built as makeTask builds it");
  assert.equal(tasks.find(x => x.id === "T-040.3").ticked, false);
  assert.equal(tasks.find(x => x.id === "T-135.3").hasFile, true);
});

test("the stored text has no checklist and no Status, Closed or Archived line; the document puts the header back", t => {
  const s = setup(); t.after(s.cleanup);
  addProject(s);
  s.migration.import("game");
  const text = s.source.epicText("game", "EPIC-135");
  assert.doesNotMatch(text, /^- \[[ x]\] T-/m);
  assert.doesNotMatch(text, /^Status:/m);
  assert.match(text, /^## Findings/m);
  assert.doesNotMatch(s.source.epicText("game", "EPIC-040"), /^(Closed|Archived):/m);
  assert.match(s.source.epicDocument("game", "EPIC-040").text, /^Status: Done\nClosed: 2026-10-01\nArchived: 2026-11-01$/m);
  assert.equal(s.source.epicText("game", "EPIC-004"), null, "a file that is not an epic is skipped");
});

test("a changed task field is reported with both values; a missing task and epic too", t => {
  const s = setup(); t.after(s.cleanup);
  addProject(s);
  s.migration.import("game");
  s.db.db.prepare("UPDATE tasks SET title = 'Changed', rank = 9 WHERE project = 'game' AND id = 'T-135.2'").run();
  s.db.db.prepare("DELETE FROM tasks WHERE project = 'game' AND id = 'T-135.3'").run();
  s.db.db.prepare("DELETE FROM epics WHERE project = 'game' AND id = 'EPIC-005'").run();
  const diff = s.migration.check("game");
  assert.ok(diff.includes("T-135.2: title: files Goal and GoalList: add, update, end by fact, board.db Changed"), diff.join("\n"));
  assert.ok(diff.includes("T-135.2: rank: files 2500.5, board.db 9"));
  assert.ok(diff.some(d => /^T-135\.3: task is in the files, not in board\.db/.test(d)));
  assert.ok(diff.some(d => /^EPIC-005: epic is in the files, not in board\.db/.test(d)));
});

test("import refuses a project that has rows unless --replace", t => {
  const s = setup(); t.after(s.cleanup);
  addProject(s);
  s.migration.import("game");
  assert.throws(() => s.migration.import("game"), /already has epics.*--replace/);
  s.db.db.prepare("UPDATE tasks SET title = 'Changed' WHERE project = 'game' AND id = 'T-135.2'").run();
  s.migration.import("game", { replace: true });
  assert.deepEqual(s.migration.check("game"), []);
});

test("adding a project over a folder with epic files imports them; any other folder gets the Bugs epic", t => {
  const s = setup(); t.after(s.cleanup);
  s.source.addProject({ name: "Game", path: path.join(s.root, "game"), docs: "Docs" });
  assert.deepEqual(s.migration.check("game"), []);
  assert.equal(loadAll(s).epics.length, 5);
  s.source.addProject({ name: "Fresh", path: path.join(s.root, "fresh"), docs: "Docs" });
  assert.deepEqual(s.source.load("fresh", { archived: false }).epics.map(e => e.name), ["Bugs (rolling)"]);
});

test("doit board import and check: exit 0 when equal, exit 1 and one line per difference otherwise", t => {
  const s = setup(); t.after(s.cleanup);
  addProject(s);
  assert.match(s.cli("board", "import", "game").out, /Imported 5 epics and 7 tasks of game/);
  assert.equal(s.cli("board", "import", "game").code, 1);
  assert.match(s.cli("board", "check", "game").out, /board\.db matches the files/);
  s.db.db.prepare("UPDATE tasks SET owner = 'human' WHERE project = 'game' AND id = 'T-135.1'").run();
  const r = s.cli("board", "check", "game");
  assert.equal(r.code, 1);
  assert.match(r.out, /^T-135\.1: owner: files ai, board\.db human$/m);
  assert.equal(s.cli("board", "import", "game", "--replace").code, 0);
  assert.equal(s.cli("board", "check", "game").code, 0);
  assert.match(s.cli("board", "help").err, /Usage: doit board import/);
  assert.match(s.cli("help").out, /doit board import[\s\S]*doit board check[\s\S]*doit board restore/);
});

test("doit board restore puts a backup in place of board.db", t => {
  const s = setup(); t.after(s.cleanup);
  addProject(s);
  s.cli("board", "import", "game");
  const backup = path.join(s.db.backups, s.db.backupFiles()[0]);
  assert.equal(s.source.load("game", { archived: false }).epics.length, 5);
  assert.match(s.cli("board", "restore", backup).out, /Restored/);
  assert.equal(s.source.load("game", { archived: false }).epics.length, 0, "the backup was taken before the import");
  assert.equal(s.cli("board", "restore", path.join(s.root, "nope.db")).code, 1);
});

/** The project's epics and tasks as the Board loads them, archived tasks included. */
function loadAll(s) { return loadTasks(s.source, "game", true); }
