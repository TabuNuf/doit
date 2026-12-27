import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadTasks } from "../src/domain/taskLoader.js";
import { BoardDb } from "../src/store/boardDb.js";
import { ProjectList } from "../src/store/projectList.js";
import { SettingsFile } from "../src/store/settings.js";
import { SqliteBoard } from "../src/store/sqliteBoard.js";
import { SqliteVersions } from "../src/store/sqliteVersions.js";

/** Both stores over one board.db in a throwaway folder, with project "game" and its Bugs epic. */
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-versions-"));
  const db = new BoardDb(path.join(root, "home"));
  const board = new SqliteBoard(db, new ProjectList(new SettingsFile(path.join(root, "home"))));
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "GameDocs" });
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { board, versions: new SqliteVersions(db) };
}
const plan = number => ({ number, goal: "Ship it", target: null, state: "Planned", created: "2026-12-27 10:00" });
const epicOf = (board, id) => board.load("game", { archived: false }).epics.find(e => e.id === id);

test("versions are kept per project, sorted by number, each number once", t => {
  const { versions } = setup(t);
  versions.insert("game", plan("1.10.0"));
  const id = versions.insert("game", plan("1.9.0"));
  versions.insert("other", plan("1.9.0"));
  assert.ok(Number.isInteger(id));
  assert.deepEqual(versions.all("game").map(v => v.number), ["1.9.0", "1.10.0"]);
  assert.deepEqual(versions.all("game")[0], { id, ...plan("1.9.0"), locked: null, stabilizing: null, released: null, around: null });
  assert.throws(() => versions.insert("game", plan("1.9.0")), /UNIQUE/);
});

test("update sets only the given fields", t => {
  const { versions } = setup(t);
  const id = versions.insert("game", plan("1.5.0"));
  versions.update("game", id, { state: "Locked", locked: "2026-12-28", target: "2027-01-05" });
  versions.update("game", id, { target: null });
  const [v] = versions.all("game");
  assert.deepEqual([v.state, v.locked, v.target, v.goal], ["Locked", "2026-12-28", null, "Ship it"]);
});

test("an epic's version is on load and closedEpics, survives a replacing import, and goes with its version", t => {
  const { board, versions } = setup(t);
  const id = versions.insert("game", plan("1.5.0"));
  assert.equal(epicOf(board, "EPIC-001").version, null);
  versions.setEpicVersion("game", "EPIC-001", id);
  assert.equal(epicOf(board, "EPIC-001").version, id);
  assert.throws(() => versions.setEpicVersion("game", "EPIC-009", id), /No epic/);
  const { epics, tasks } = loadTasks(board, "game", true);
  board.importProject("game", epics.map(e => ({ ...e, text: board.epicText("game", e.id) })), tasks, true);
  assert.equal(epicOf(board, "EPIC-001").version, id);
  board.completeEpic("game", "EPIC-001", "2026-12-27");
  assert.equal(board.closedEpics("game")[0].version, id);
  versions.addLog("game", id, { at: "2026-12-27 10:00", kind: "state", ref: null, text: "Locked" });
  versions.remove("game", id);
  assert.equal(epicOf(board, "EPIC-001").version, null);
  assert.deepEqual([versions.all("game"), versions.log("game", id)], [[], []]);
});

test("the log reads newest first, and atomic rolls back as one", t => {
  const { versions } = setup(t);
  const id = versions.insert("game", plan("1.5.0"));
  versions.addLog("game", id, { at: "2026-12-27 10:00", kind: "feature", ref: "EPIC-001", text: "needed" });
  versions.addLog("game", id, { at: "2026-12-27 10:00", kind: "left", ref: "EPIC-002", text: "" });
  assert.deepEqual(versions.log("game", id).map(e => e.kind), ["left", "feature"]);
  assert.deepEqual(versions.log("game", id)[1], { at: "2026-12-27 10:00", kind: "feature", ref: "EPIC-001", text: "needed" });
  assert.throws(() => versions.atomic(() => { versions.update("game", id, { goal: "x" }); throw new Error("boom"); }), /boom/);
  assert.equal(versions.all("game")[0].goal, "Ship it");
});
