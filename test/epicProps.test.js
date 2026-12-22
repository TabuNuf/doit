// EpicDesk.setProps (EPIC-038): an epic's state, deadline and After set together, through the moves and the limit that exist.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Board } from "../src/domain/board.js";
import { loadTasks } from "../src/domain/taskLoader.js";
import { BoardDb } from "../src/store/boardDb.js";
import { ProjectList } from "../src/store/projectList.js";
import { SettingsFile } from "../src/store/settings.js";
import { SqliteBoard } from "../src/store/sqliteBoard.js";

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-epic-props-"));
  const home = path.join(root, "home"), now = () => new Date("2026-12-21T09:00:00");
  const db = new BoardDb(home, now), source = new SqliteBoard(db, new ProjectList(new SettingsFile(home)));
  const board = new Board(source, now);
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "Docs" });
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const epic = (name, status = "Planned") => board.addEpic("game", name, status);
  const set = (id, props) => board.setEpicProps("game", id, props);
  const get = id => loadTasks(source, "game", true).epics.find(e => e.id === id);
  const place = id => { const e = get(id); return e.completed ? (e.archivedOn ? "archived" : "completed") : e.parked ? "parked" : "open"; };
  const text = id => board.epicText("game", id);
  return { board, epic, set, get, place, text, source };
}

function underWay(s, name) {
  const id = s.epic(name, "Active");
  s.board.addTask({ project: "game", epic: id, title: `Build ${name}` });
  s.board.addTask({ project: "game", epic: id, title: `Decide: ${name}`, owner: "human" });
  return id;
}

test("state walks Planned, Active, Parked, Completed, Archived and back, each by the move that exists", t => {
  const s = setup(t);
  const id = s.epic("Lobby");
  assert.deepEqual(s.set(id, { state: "Active" }), { warning: null });
  assert.deepEqual([s.get(id).status, s.place(id)], ["Active", "open"]);
  s.set(id, { state: "Planned" });
  assert.equal(s.get(id).status, "Planned");
  s.set(id, { state: "Parked" });
  assert.deepEqual([s.get(id).status, s.place(id)], ["Parked", "parked"]);
  s.set(id, { state: "Active" });
  assert.deepEqual([s.get(id).status, s.place(id)], ["Active", "open"]);
  s.set(id, { state: "Completed" });
  assert.deepEqual([s.get(id).status, s.place(id)], ["Done", "completed"]);
  s.set(id, { state: "Archived" });
  assert.equal(s.place(id), "archived");
  s.set(id, { state: "Planned" });
  assert.deepEqual([s.get(id).status, s.place(id), s.get(id).archivedOn], ["Planned", "open", null]);
  s.set(id, { state: "Completed" });
  s.set(id, { state: "Active" });
  assert.deepEqual([s.get(id).status, s.place(id)], ["Active", "open"]);
});

test("a state outside the five is refused naming them, and nothing is written", t => {
  const s = setup(t);
  const id = s.epic("Lobby");
  assert.throws(() => s.set(id, { state: "Done", deadline: "2026-12-31" }), /state must be one of: Planned, Active, Parked, Completed, Archived/);
  assert.equal(s.get(id).deadline, null);
  assert.throws(() => s.set("EPIC-099", { state: "Active" }), /No epic EPIC-099 in game/);
});

test("Active on a parked epic at the limit is refused and writes nothing, not even the deadline or After", t => {
  const s = setup(t);
  const one = underWay(s, "One"); underWay(s, "Two");
  const id = s.epic("Store", "Parked");
  const before = s.text(id);
  assert.throws(() => s.set(id, { state: "Active", deadline: "2026-12-31", after: one }), e => e.status === 409 && /two|2/i.test(e.message));
  assert.deepEqual([s.get(id).status, s.place(id), s.get(id).deadline, s.text(id)], ["Parked", "parked", null, before]);
  // Planned is never held by the limit.
  s.set(id, { state: "Planned" });
  assert.deepEqual([s.get(id).status, s.place(id)], ["Planned", "open"]);
});

test("Active at one epic under way returns the warning", t => {
  const s = setup(t);
  const one = underWay(s, "One");
  const id = s.epic("Store", "Parked");
  const { warning } = s.set(id, { state: "Active" });
  assert.match(warning, new RegExp(one));
  assert.equal(s.get(id).status, "Active");
});

test("Completed keeps the Check in play hold and Parked refuses an Active epic, both writing nothing", t => {
  const s = setup(t);
  const id = s.epic("Lobby", "Active");
  const check = s.board.addTask({ project: "game", epic: id, title: "Check in play", owner: "human" }).id;
  s.board.epicText("game", id);
  s.board.appendEpicText("game", id, "Notes", `- Check in play: ${check}`);
  assert.throws(() => s.set(id, { state: "Completed", deadline: "2026-12-31" }), /Check in play/);
  assert.throws(() => s.set(id, { state: "Parked" }), /only a Planned epic can be parked/);
  assert.deepEqual([s.get(id).deadline, s.place(id)], [null, "open"]);
});

test("deadline sets, replaces and clears a YYYY-MM-DD date and refuses anything else", t => {
  const s = setup(t);
  const id = s.epic("Lobby");
  s.set(id, { deadline: "2027-01-15" });
  assert.equal(s.get(id).deadline, "2027-01-15");
  s.set(id, { state: "Active" });
  assert.equal(s.get(id).deadline, "2027-01-15", "a key not given is left alone");
  for (const bad of ["tomorrow", "2027-02-30", "15-01-2027", "2027-1-5"]) assert.throws(() => s.set(id, { deadline: bad }), /deadline must be a date, YYYY-MM-DD, or empty/, bad);
  s.set(id, { deadline: "" });
  assert.equal(s.get(id).deadline, null);
  s.set(id, { state: "Completed", deadline: "2027-02-01" });
  assert.equal(s.get(id).deadline, "2027-02-01", "a completed epic keeps a deadline too");
});

test("after writes the Order line, replaces it, and empty removes it", t => {
  const s = setup(t);
  const a = s.epic("First"), b = s.epic("Second"), c = s.epic("Third");
  s.set(b, { after: a });
  assert.match(s.text(b), new RegExp(`^Order: after ${a}$`, "m"));
  assert.equal(s.get(b).after, a);
  s.set(b, { after: c });
  assert.equal(s.get(b).after, c);
  assert.equal(s.text(b).match(/^Order:/gm).length, 1);
  s.set(b, { after: "" });
  assert.doesNotMatch(s.text(b), /^Order:/m);
  assert.equal(s.get(b).after, null);
});

test("after keeps a hand-written Order line when the epic is unchanged, and refuses an unknown id, itself, a bad shape and a closed epic", t => {
  const s = setup(t);
  const a = s.epic("First"), b = s.epic("Second");
  s.board.setEpicHeader("game", b, "Order", `after ${a}; EPIC-099 builds on it`);
  s.set(b, { after: a });
  assert.match(s.text(b), new RegExp(`^Order: after ${a}; EPIC-099 builds on it$`, "m"));
  assert.throws(() => s.set(b, { after: "EPIC-099" }), /No epic EPIC-099 in game/);
  assert.throws(() => s.set(b, { after: b }), new RegExp(`${b} cannot come after itself`));
  assert.throws(() => s.set(b, { after: "second" }), /after must be an epic id, EPIC-<nnn>, or empty/);
  s.set(b, { state: "Completed" });
  assert.throws(() => s.set(b, { after: a }), new RegExp(`${b} is completed; reopen it to change After`));
  assert.throws(() => s.set(a, { state: "Completed", after: b }), new RegExp(`${a} is completed; reopen it to change After`));
  assert.equal(s.place(a), "open", "the refused call moved nothing");
  s.set(b, { state: "Planned", after: "" });
  assert.doesNotMatch(s.text(b), /^Order:/m);
});

test("a new epic is stamped created, and load carries created, createdEstimated and deadline", t => {
  const s = setup(t);
  const id = s.epic("Lobby");
  const e = s.get(id);
  assert.deepEqual([e.created, e.createdEstimated, e.deadline], ["2026-12-21 09:00", false, null]);
});
