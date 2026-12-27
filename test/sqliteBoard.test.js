import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Board } from "../src/domain/board.js";
import { loadTasks } from "../src/domain/taskLoader.js";
import { BoardDb } from "../src/store/boardDb.js";
import { ProjectList } from "../src/store/projectList.js";
import { SettingsFile } from "../src/store/settings.js";
import { SqliteBoard } from "../src/store/sqliteBoard.js";

/** A Board over SqliteBoard in a throwaway data folder, on a fixed clock, with one project "game" and EPIC-001 Bugs (rolling). */
function setup(now = "2026-11-20T09:00:00") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-sqlite-board-"));
  const clock = { t: new Date(now) };
  const db = new BoardDb(path.join(root, "home"), () => clock.t);
  const source = new SqliteBoard(db, new ProjectList(new SettingsFile(path.join(root, "home"))));
  const log = [];
  const board = new Board(source, () => clock.t, (ref, what) => log.push(`${ref} ${what}`));
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "GameDocs" });
  return { root, db, source, board, clock, log, cleanup: () => { db.close(); fs.rmSync(root, { recursive: true, force: true }); } };
}

/** EPIC-002 Online lobby (Active, two tasks), EPIC-003 Steam store page (Planned, one backlog task), EPIC-004 Mobile port (Parked). */
function filled(s) {
  const b = s.board;
  const lobby = b.addEpic("game", "Online lobby", "Active");
  b.addTask({ project: "game", epic: lobby, title: "Create and join lobby", doneWhen: "two clients join" });
  b.addTask({ project: "game", epic: lobby, title: "Host migration", doneWhen: "second player becomes host" });
  const store = b.addEpic("game", "Steam store page", "Planned");
  b.addTask({ project: "game", epic: store, title: "Capsule art brief", state: "backlog" });
  const parked = b.addEpic("game", "Mobile port", "Parked");
  return { lobby, store, parked };
}

const epicOf = (s, id) => s.source.load("game", { archived: false }).epics.find(e => e.id === id);

test("a new project gets the Bugs epic; epics are numbered from the highest id", t => {
  const s = setup(); t.after(s.cleanup);
  assert.deepEqual(s.source.load("game", { archived: false }).epics.map(e => `${e.id} ${e.name} ${e.status}`), ["EPIC-001 Bugs (rolling) Active"]);
  assert.equal(s.board.addEpic("game", "Online lobby", "Planned"), "EPIC-002");
  assert.equal(s.board.addEpic("game", "Store"), "EPIC-003");
  assert.equal(s.board.addEpic("game", "Port", "Parked"), "EPIC-004");
  assert.throws(() => s.board.addEpic("game", "  "), /needs a name/);
});

test("load: lines by position, ticked from state (an open task archived keeps no tick), files only for tasks that are not archived", t => {
  const s = setup(); t.after(s.cleanup);
  const { lobby } = filled(s);
  s.board.update("game/T-002.1", { state: "done" });
  s.board.update("game/T-002.2", { state: "archived" });
  const open = s.source.load("game", { archived: false });
  const epic = open.epics.find(e => e.id === lobby);
  assert.deepEqual(epic.lines.map(l => `${l.id} ${l.n} ${l.ticked} ${l.title}|${l.doneWhen}`),
    ["T-002.1 1 true Create and join lobby|two clients join", "T-002.2 2 false Host migration|second player becomes host"]);
  assert.deepEqual([...open.files.keys()], ["T-002.1", "T-003.1"]);
  assert.deepEqual([...open.archivedIds], ["T-002.2"]);
  assert.equal(open.files.get("T-002.1").state, "done");
  assert.ok(!("deadline" in open.files.get("T-002.1")), "empty fields are left out, as parseTaskFile does");
  assert.ok(s.source.load("game", { archived: true }).files.has("T-002.2"));
});

test("open tasks follow epic status; parked epics stay out", t => {
  const s = setup(); t.after(s.cleanup);
  s.board.addTask({ project: "game", epic: "EPIC-001", title: "Menu music restarts", type: "bug" });
  filled(s);
  const tasks = s.board.list({ project: "game" });
  assert.deepEqual(tasks.map(x => `${x.id}:${x.state}`), ["T-001.1:todo", "T-003.1:backlog", "T-002.1:todo", "T-002.2:todo"]);
  assert.equal(tasks[0].type, "bug");
  const view = s.board.view({ project: "game" });
  assert.deepEqual(view.epics.map(e => `${e.id} ${e.done}/${e.total}`), ["EPIC-001 0/1", "EPIC-002 0/2", "EPIC-003 0/1"]);
  assert.deepEqual(view.parkedEpics.map(e => e.id), ["EPIC-004"]);
});

test("add task: fields, rank, created and the activity log", t => {
  const s = setup(); t.after(s.cleanup);
  const task = s.board.addTask({ project: "game", epic: "EPIC-001", title: "  Fix   crash ", doneWhen: "no crash", owner: "human", deadline: "2026-12-01",
    description: "Line one\n\nLine two", contact: 7, agent: "batch-builder", model: "Sonnet 5.5", effort: "high" });
  assert.equal(task.id, "T-001.1");
  const got = s.board.get("game/T-001.1");
  assert.deepEqual([got.title, got.doneWhen, got.owner, got.deadline, got.contact, got.effort, got.agent, got.model],
    ["Fix crash", "no crash", "human", "2026-12-01", 7, "high", "batch-builder", "Sonnet 5.5"]);
  assert.equal(got.description, "Line one\n\nLine two");
  assert.equal(got.created, "2026-11-20 09:00");
  assert.equal(got.rank, 1000);
  assert.equal(s.board.addTask({ project: "game", epic: "EPIC-001", title: "Second" }).rank, 2000);
  assert.ok(s.log.includes("game/T-001.1 added (human, todo)"));
  assert.throws(() => s.board.addTask({ project: "game", epic: "EPIC-099", title: "x" }), /No open epic/);
});

test("completing sets completed and ticks the line; reopening unticks it", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.update("game/T-002.2", { state: "done" });
  assert.equal(s.board.get("game/T-002.2").completed, "2026-11-20 09:00");
  assert.equal(epicOf(s, "EPIC-002").lines[1].ticked, true);
  assert.equal(s.board.view({ project: "game" }).epics.find(e => e.id === "EPIC-002").done, 1);
  s.board.update("game/T-002.2", { state: "todo" });
  assert.equal(epicOf(s, "EPIC-002").lines[1].ticked, false);
  assert.equal(s.board.view({ project: "game" }).epics.find(e => e.id === "EPIC-002").done, 0);
});

test("update changes title and done-when on the checklist line", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.update("game/T-002.1", { title: "Join by code", doneWhen: "it joins" });
  const line = epicOf(s, "EPIC-002").lines[0];
  assert.deepEqual([line.title, line.doneWhen], ["Join by code", "it joins"]);
});

test("archiving takes a task out of the open list and restoring brings it back", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.update("game/T-002.2", { state: "archived" });
  assert.ok(!s.board.list({ project: "game" }).some(x => x.id === "T-002.2"));
  assert.equal(s.board.list({ project: "game", state: "archived" }).filter(x => x.id === "T-002.2").length, 1);
  s.board.update("game/T-002.2", { state: "todo" });
  assert.ok(s.board.list({ project: "game" }).some(x => x.id === "T-002.2"));
  assert.deepEqual([...s.source.load("game", { archived: false }).archivedIds], []);
});

test("move puts a task between its neighbours in rank and across sections", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.move("game/T-002.2", { section: "active", before: "game/T-002.1" });
  assert.deepEqual(s.board.list({ project: "game" }).filter(x => x.epic === "EPIC-002").map(x => x.id), ["T-002.2", "T-002.1"]);
  s.board.move("game/T-002.1", { section: "backlog" });
  assert.equal(s.board.get("game/T-002.1").state, "backlog");
  s.board.move("game/T-002.1", { section: "active" });
  assert.equal(s.board.get("game/T-002.1").state, "todo");
});

test("comments keep their order, author and paragraphs", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.comment("game/T-002.1", "human", "First");
  s.clock.t = new Date("2026-11-20T10:30:00");
  s.board.comment("game/T-002.1", "ai", "Second\n\nwith a paragraph");
  assert.deepEqual(s.board.get("game/T-002.1").comments.map(x => `${x.at} ${x.who} ${x.text}`),
    ["2026-11-20 09:00 human First", "2026-11-20 10:30 ai Second\n\nwith a paragraph"]);
  s.board.update("game/T-002.1", { title: "Renamed" });
  assert.equal(s.board.get("game/T-002.1").comments.length, 2, "a later write keeps the comments");
  assert.throws(() => s.board.comment("game/T-002.1", "bob", "x"), /author/);
  assert.throws(() => s.board.comment("game/T-002.1", "ai", " "), /needs text/);
});

test("the sweep archives done tasks past the retention", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.update("game/T-002.1", { state: "done" });
  assert.equal(s.board.sweep(), 0);
  s.clock.t = new Date("2026-12-10T09:00:00");
  assert.deepEqual(s.board.sweepTasks(), ["game/T-002.1"]);
  assert.equal(s.board.get("game/T-002.1").state, "archived");
  assert.ok(s.board.get("game/T-002.1").archived);
});

test("closing an epic archives its done tasks, completes it and lists it as closed", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  s.board.update("game/T-002.1", { state: "done" });
  assert.equal(s.board.closeEpic("game", "EPIC-002"), 1);
  assert.equal(s.board.get("game/T-002.1").state, "archived");
  const doc = s.board.epicDocument("game", "EPIC-002");
  assert.equal(doc.completed, true);
  assert.equal(doc.status, "Done");
  assert.match(doc.text, /^Status: Done\nClosed: 2026-11-20$/m);
  assert.equal(doc.path, null);
  assert.equal(doc.open, false);
  assert.deepEqual(doc.tasks.map(x => x.id), ["T-002.1", "T-002.2"]);
  const view = s.board.view({ project: "game" });
  assert.deepEqual(view.closedEpics.map(e => `${e.id} ${e.done}/${e.total} ${e.closed}`), ["EPIC-002 1/2 2026-11-20"]);
  assert.ok(!view.epics.some(e => e.id === "EPIC-002"));
  assert.ok(!s.board.list({ project: "game" }).some(x => x.id === "T-002.2"), "an open task of a closed epic is hidden");
  assert.throws(() => s.board.closeEpic("game", "EPIC-002"), /No open epic/);
});

test("move an epic: park, reopen, close, archive, unarchive", t => {
  const s = setup(); t.after(s.cleanup);
  const { store: lobby } = filled(s);
  s.board.moveEpic("game", lobby, "parked");
  assert.deepEqual([s.board.epicDocument("game", lobby).parked, s.board.epicDocument("game", lobby).status], [true, "Parked"]);
  assert.ok(!s.board.list({ project: "game" }).some(x => x.epic === lobby));
  s.board.moveEpic("game", lobby, "open");
  const doc = s.board.epicDocument("game", lobby);
  assert.deepEqual([doc.parked, doc.completed, doc.status], [false, false, "Planned"]);
  s.board.moveEpic("game", lobby, "completed");
  assert.equal(s.board.epicDocument("game", lobby).completed, true);
  s.board.moveEpic("game", lobby, "archived");
  assert.match(s.board.epicDocument("game", lobby).text, /^Archived: 2026-11-20$/m);
  s.board.moveEpic("game", lobby, "completed");
  assert.doesNotMatch(s.board.epicDocument("game", lobby).text, /^Archived:/m);
  s.board.moveEpic("game", lobby, "open");
  assert.doesNotMatch(s.board.epicDocument("game", lobby).text, /^(Closed|Archived):/m);
  assert.equal(s.board.get("game/T-003.1").state, "backlog");
});

test("epic header lines: set, replace, remove; Status sets the status column", t => {
  const s = setup(); t.after(s.cleanup);
  const id = s.board.addEpic("game", "Launch", { status: "Planned", game: "Bunny Bunker", brief: { goal: "Wishlists" } });
  assert.match(s.board.epicDocument("game", id).text, /^Game: Bunny Bunker$/m);
  s.board.setEpicHeader("game", id, "Game", "Good Box");
  s.board.setEpicHeader("game", id, "Event", "Next Fest");
  s.board.setEpicHeader("game", id, "Goal", "");
  const text = s.board.epicDocument("game", id).text;
  assert.match(text, /^Game: Good Box$/m);
  assert.match(text, /^Event: Next Fest$/m);
  assert.doesNotMatch(text, /^Goal:/m);
  assert.throws(() => s.board.setEpicHeader("game", id, "Colour", "red"), /Not a header key/);
  s.board.setEpicHeader("game", id, "Status", "Active");
  assert.equal(epicOf(s, id).status, "Active");
  assert.deepEqual([epicOf(s, id).game, epicOf(s, id).event], ["Good Box", "Next Fest"]);
  assert.ok(s.log.includes(`game/${id} Game: Good Box`));
  assert.throws(() => s.board.setEpicHeader("game", "EPIC-099", "Game", "x"), /No epic/);
});

test("the Check in play line of the epic text is read from the stored text", t => {
  const s = setup(); t.after(s.cleanup);
  const id = s.board.addEpic("game", "Gate", "Active");
  s.board.addTask({ project: "game", epic: id, title: "Build" });
  s.board.addTask({ project: "game", epic: id, title: "Check in play" });
  s.board.update("game/T-002.1", { state: "done" });
  s.source.boardDb.db.prepare("UPDATE epics SET text = replace(text, '## Test plan', '## Test plan' || char(10) || char(10) || '- Check in play: T-002.2') WHERE id = ?").run(id);
  assert.equal(epicOf(s, id).check, "T-002.2");
  assert.throws(() => s.board.closeEpic("game", id), /waits for T-002.2/);
  s.board.update("game/T-002.2", { state: "done" });
  assert.equal(s.board.closeEpic("game", id), 2);
});

test("a failed write rolls back the task and its comments", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  const task = s.board.get("game/T-002.1");
  assert.throws(() => s.source.writeTask("game", { ...task, title: "Changed", comments: [{ at: "x", who: "bob", text: "y" }] }), /CHECK/);
  const again = s.board.get("game/T-002.1");
  assert.deepEqual([again.title, again.comments.length], ["Create and join lobby", 0]);
  assert.throws(() => s.source.writeTask("game", { ...task, state: "stuck" }), /CHECK/);
});

test("the settings half works through ProjectList: star, kind, marketed, keep days", t => {
  const s = setup(); t.after(s.cleanup);
  s.board.starProject("game", true);
  s.board.setProjectKind("game", "game");
  s.board.setProjectMarketed("game", false);
  s.board.setKeepDays(5);
  const p = s.board.projects().find(x => x.id === "game");
  assert.deepEqual([p.starred, p.kind, p.marketed, s.board.settings().keepCompletedDays], [true, "game", false, 5]);
  assert.throws(() => s.board.addProject({ name: "Again", path: p.path, docs: "GameDocs" }), /already a project/);
});

test("loadTasks over SqliteBoard gives the Board's task shape", t => {
  const s = setup(); t.after(s.cleanup);
  filled(s);
  const { tasks } = loadTasks(s.source, "game", false);
  const task = tasks.find(x => x.id === "T-002.1");
  assert.deepEqual([task.hasFile, task.epicName, task.epicOpen, task.hidden], [true, "Online lobby", true, false]);
  assert.equal(tasks.find(x => x.id === "T-003.1").state, "backlog");
});

test("a v2 board.db opens as v4, keeps every task and comment, and accepts type test", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-v2-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, "home");
  fs.mkdirSync(home);
  const old = new DatabaseSync(path.join(home, "board.db"));
  old.exec(`
    CREATE TABLE epics (project TEXT NOT NULL, id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Planned',
      place TEXT NOT NULL DEFAULT 'open' CHECK (place IN ('open', 'parked', 'completed')), closed TEXT, archived TEXT,
      text TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL DEFAULT '', PRIMARY KEY (project, id));
    CREATE TABLE tasks (project TEXT NOT NULL, id TEXT NOT NULL, epic TEXT NOT NULL, position INTEGER NOT NULL,
      title TEXT NOT NULL, done_when TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'todo', owner TEXT NOT NULL DEFAULT 'ai',
      type TEXT NOT NULL DEFAULT 'task' CHECK (type IN ('task', 'bug')),
      rank REAL NOT NULL DEFAULT 0, deadline TEXT, created TEXT, updated TEXT, completed TEXT, source TEXT, archived TEXT, blocks TEXT,
      contact INTEGER, agent TEXT, model TEXT, effort TEXT, description TEXT NOT NULL DEFAULT '', ticked INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (project, id), FOREIGN KEY (project, epic) REFERENCES epics(project, id) ON DELETE CASCADE);
    CREATE INDEX tasks_epic ON tasks(project, epic, position);
    CREATE TABLE comments (project TEXT NOT NULL, task TEXT NOT NULL, at TEXT NOT NULL,
      who TEXT NOT NULL CHECK (who IN ('ai', 'human')), text TEXT NOT NULL,
      FOREIGN KEY (project, task) REFERENCES tasks(project, id) ON DELETE CASCADE);
    CREATE INDEX comments_task ON comments(project, task);
    INSERT INTO epics (project, id) VALUES ('p', 'EPIC-001');
    INSERT INTO tasks (project, id, epic, position, title, type, ticked) VALUES ('p', 'T-001.1', 'EPIC-001', 1, 'One', 'bug', 1), ('p', 'T-001.2', 'EPIC-001', 2, 'Two', 'task', 0);
    INSERT INTO comments VALUES ('p', 'T-001.1', '2026-12-01 10:00', 'ai', 'kept');
    PRAGMA user_version = 2;`);
  old.close();
  const bdb = new BoardDb(home);
  t.after(() => bdb.close());
  const q = sql => bdb.db.prepare(sql);
  assert.equal(q("PRAGMA user_version").get().user_version, 5);
  assert.deepEqual(q("SELECT id, type, ticked FROM tasks ORDER BY id").all().map(r => ({ ...r })), [
    { id: "T-001.1", type: "bug", ticked: 1 }, { id: "T-001.2", type: "task", ticked: 0 }]);
  assert.equal(q("SELECT text FROM comments WHERE task = 'T-001.1'").get().text, "kept");
  q("UPDATE tasks SET type = 'test' WHERE id = 'T-001.2'").run();
  assert.throws(() => q("UPDATE tasks SET type = 'other' WHERE id = 'T-001.2'").run(), /CHECK/);
  assert.equal(q("PRAGMA foreign_keys").get().foreign_keys, 1);
});

test("a fresh board.db is v5 and takes type test", t => {
  const s = setup(); t.after(s.cleanup);
  assert.equal(s.db.db.prepare("PRAGMA user_version").get().user_version, 5);
  filled(s);
  s.board.update("game/T-002.1", { type: "test" });
  assert.equal(s.board.get("game/T-002.1").type, "test");
});
