// The epic limit (EPIC-037): which epics count, and how epic status, epic add and the page's status route answer.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { activation } from "../src/domain/epicLimit.js";
import { Board } from "../src/domain/board.js";
import { Cli } from "../src/cli/cli.js";
import { HttpServer } from "../src/server/server.js";
import { BoardDb } from "../src/store/boardDb.js";
import { ProjectList } from "../src/store/projectList.js";
import { SettingsFile } from "../src/store/settings.js";
import { SqliteBoard } from "../src/store/sqliteBoard.js";
import { S } from "../web/state.js";

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-epic-limit-"));
  const home = path.join(root, "home"), now = () => new Date("2026-12-21T09:00:00");
  const db = new BoardDb(home, now);
  const board = new Board(new SqliteBoard(db, new ProjectList(new SettingsFile(home))), now);
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "Docs" });
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const epic = (name, status = "Planned") => board.addEpic("game", name, status);
  const task = (epicId, title, o = {}) => board.addTask({ project: "game", epic: epicId, title, ...o }).id;
  const done = id => board.update(`game/${id}`, { state: "done" });
  const run = (...args) => {
    let out = "", err = "";
    const code = new Cli(board, { write: s => { out += s; } }, { write: s => { err += s; } }).run(args);
    return { code, out, err };
  };
  const status = id => board.epicDocument("game", id).status;
  return { board, epic, task, done, run, status };
}

/** An Active epic with an open Claude task and an open Decide: task, the shape most counted epics have. */
function underWay(s, name) {
  const id = s.epic(name, "Active");
  s.task(id, `Build ${name}`);
  s.task(id, `Decide: how ${name} looks`, { owner: "human" });
  return id;
}

test("with none counted, epic status sets Active and prints no warning", t => {
  const s = setup(t);
  const id = s.epic("Lobby");
  s.task(id, "Join by code");
  const r = s.run("epic", "status", "game", id, "Active");
  assert.equal(r.code, 0);
  assert.equal(r.out, `${id} is Active\n`);
  assert.equal(s.status(id), "Active");
});

test("with one counted, it sets Active and warns, naming the epic, its Claude tasks and its Decide: tasks", t => {
  const s = setup(t);
  const first = underWay(s, "Lobby");
  const id = s.epic("Store page");
  const r = s.run("epic", "status", "game", id, "Active");
  assert.equal(r.code, 0);
  assert.equal(s.status(id), "Active");
  assert.match(r.out, new RegExp(`Warning: ${first} is still under way\\. Finish it first`));
  assert.match(r.out, /Claude: T-\d+\.1 Build Lobby/);
  assert.match(r.out, /Decide: T-\d+\.2 Decide: how Lobby looks/);
});

test("with two counted, it refuses with exit 1, writes nothing and lists both; no flag gets past it", t => {
  const s = setup(t);
  const a = underWay(s, "Lobby"), b = underWay(s, "Netplay");
  const id = s.epic("Store page");
  const r = s.run("epic", "status", "game", id, "Active");
  assert.equal(r.code, 1);
  assert.equal(s.status(id), "Planned");
  assert.match(r.err, /2 epics are already under way.*Finish or park one first/);
  assert.match(r.err, new RegExp(`${a} Lobby \\(Active\\)[\\s\\S]*${b} Netplay \\(Active\\)`));
  assert.equal(s.run("epic", "status", "game", id, "Active", "--force").code, 1);
  assert.equal(s.status(id), "Planned");
  assert.equal(s.run("epic", "status", "game", id, "Planned").code, 0, "Planned is never held");
});

test("a Planned epic with a task done counts, whatever its status word", t => {
  const s = setup(t);
  underWay(s, "Lobby");
  const half = s.epic("Netplay");
  s.done(s.task(half, "Rollback"));
  s.task(half, "Prediction");
  const id = s.epic("Store page");
  assert.equal(s.run("epic", "status", "game", id, "Active").code, 1);
  assert.deepEqual(s.board.epicLimit("game", id).counted.map(e => e.name), ["Lobby", "Netplay"]);
});

test("an epic whose only open tasks are the designer's test tasks does not count; a designer task of another type does", t => {
  const s = setup(t);
  underWay(s, "Lobby");
  const checked = s.epic("Netplay", "Active");
  s.done(s.task(checked, "Rollback"));
  s.task(checked, "Check in play", { owner: "human", type: "test" });
  const id = s.epic("Store page");
  assert.equal(s.run("epic", "status", "game", id, "Active").code, 0);
  assert.deepEqual(s.board.epicLimit("game").counted.map(e => e.name), ["Lobby"]);

  s.task(checked, "Record the trailer", { owner: "human" });
  assert.deepEqual(s.board.epicLimit("game", "EPIC-099").counted.map(e => e.name), ["Lobby", "Netplay"]);
});

test("a Parked epic does not count, nor an epic with no open task", t => {
  const s = setup(t);
  underWay(s, "Lobby");
  const parked = s.epic("Netplay");
  s.done(s.task(parked, "Rollback"));
  s.task(parked, "Prediction");
  s.board.moveEpic("game", parked, "parked");
  const finished = s.epic("Menus", "Active");
  s.done(s.task(finished, "Title screen"));
  const id = s.epic("Store page");
  const r = s.run("epic", "status", "game", id, "Active");
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /Netplay|Menus/);
});

test("the epic being set Active never counts against itself, and an epic already Active is not checked again", t => {
  const s = setup(t);
  const a = underWay(s, "Lobby"), b = underWay(s, "Netplay");
  assert.equal(s.run("epic", "status", "game", a, "Active").code, 0);
  assert.deepEqual(s.board.epicLimit("game", a).counted.map(e => e.id), [b]);
});

test("epic add --status Active is held the same way", t => {
  const s = setup(t);
  underWay(s, "Lobby");
  const warned = s.run("epic", "add", "game", "Netplay", "--status", "Active");
  assert.equal(warned.code, 0);
  assert.match(warned.out, /Added EPIC-\d+\nWarning:/);
  s.task(warned.out.match(/EPIC-\d+/)[0], "Rollback");
  const before = s.run("epics", "game").out;
  const refused = s.run("epic", "add", "game", "Store page", "--status", "Active");
  assert.equal(refused.code, 1);
  assert.match(refused.err, /already under way/);
  assert.equal(s.run("epics", "game").out, before, "nothing written");
});

test("activation is pure over loaded epics and tasks", () => {
  const e = (id, status, lines = []) => ({ id, name: id, status, completed: false, parked: false, lines });
  const t = (epic, n, o = {}) => ({ id: `T-${epic}.${n}`, epic, title: `t${n}`, state: "todo", owner: "ai", type: "task", ticked: false, ...o });
  assert.deepEqual(activation([e("A", "Planned")], [t("A", 1)], "B"), { counted: [], refused: false, message: null });
  const r = activation([e("A", "Active"), e("C", "Done")], [t("A", 1), t("C", 1)], "B");
  assert.equal(r.counted.length, 1);
  assert.equal(r.refused, false);
});

test("the page's status route sets, warns and refuses as the CLI does", async t => {
  const s = setup(t);
  const server = new HttpServer(s.board, path.join(import.meta.dirname, "..", "web"));
  const port = await server.listen(0);
  t.after(() => server.close());
  const post = (id, status) => fetch(`http://127.0.0.1:${port}/api/epics/game/${id}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) })
    .then(async r => ({ status: r.status, body: await r.json() }));

  const a = s.epic("Lobby");
  s.task(a, "Join by code");
  assert.deepEqual((await post(a, "Active")).body, { status: "Active", warning: null });
  const b = s.epic("Netplay");
  s.task(b, "Rollback");
  const warned = await post(b, "Active");
  assert.equal(warned.status, 200);
  assert.match(warned.body.warning, new RegExp(`Warning: ${a} is still under way`));
  const c = s.epic("Store page");
  const refused = await post(c, "Active");
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, s.board.epicLimit("game", c).message);
  assert.equal(s.status(c), "Planned");
});

test("the epic page shows Set Active on a Planned epic and Set Planned on an Active one", async () => {
  const { epicViewPane } = await import("../web/epicView.js");
  Object.assign(S, { data: { tasks: [], pages: {} }, epic: null, docs: { ...S.docs, trees: {} } });
  const doc = o => ({ project: "g", id: "EPIC-001", text: "# EPIC-001: X\n", open: true, completed: false, ...o });
  S.epicView = doc({ status: "Planned" });
  assert.match(epicViewPane(""), /data-epic-status="g\/EPIC-001" data-to="Active"[^>]*>Set Active</);
  S.epicView = doc({ status: "Active" });
  assert.match(epicViewPane(""), /data-to="Planned"[^>]*>Set Planned</);
  S.epicView = doc({ status: "Parked", open: false });
  assert.doesNotMatch(epicViewPane(""), /data-epic-status/);
  S.epicView = null;
});
