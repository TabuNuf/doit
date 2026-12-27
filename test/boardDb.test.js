import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BoardDb } from "../src/store/boardDb.js";

function dataDir() { return fs.mkdtempSync(path.join(os.tmpdir(), "doit-boarddb-")); }
// What v5 added, taken away again, to make an older file.
const DOWN5 = "DROP TABLE versions; DROP TABLE version_log; ALTER TABLE epics DROP COLUMN version; ALTER TABLE epics DROP COLUMN fixes; ";
const insert = db => db.db.prepare("INSERT INTO epics (project, id, text) VALUES ('p', 'EPIC-001', 'x')").run();

test("a fresh file has the schema; nothing is created until first use", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new BoardDb(dir);
  assert.ok(!fs.existsSync(path.join(dir, "board.db")));
  const tables = db.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(r => r.name);
  assert.deepEqual(tables, ["comments", "epics", "tasks", "version_log", "versions"]);
  assert.equal(db.db.prepare("PRAGMA user_version").get().user_version, 6);
  db.close();
});

test("CHECK constraints refuse a state, owner, type or effort the domain does not allow", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new BoardDb(dir);
  db.atomic(() => insert(db));
  const add = (col, value) => db.db.prepare(`INSERT INTO tasks (project, id, epic, position, title, ${col}) VALUES ('p', 'T-001.1', 'EPIC-001', 1, 't', ?)`).run(value);
  for (const [col, bad] of [["state", "stuck"], ["owner", "bob"], ["type", "story"], ["effort", "huge"]]) assert.throws(() => add(col, bad), /CHECK/, col);
  add("effort", "high");
  db.close();
});

test("the first write of a day makes one backup; a second write the same day makes none", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = new Date(2026, 11, 1, 9, 0);
  const db = new BoardDb(dir, () => now);
  db.atomic(() => insert(db));
  assert.deepEqual(db.backupFiles(), ["board-2026-12-01.db"]);
  const first = fs.statSync(path.join(dir, "backups", "board-2026-12-01.db")).mtimeMs;
  now = new Date(2026, 11, 1, 18, 0);
  db.atomic(() => db.db.prepare("UPDATE epics SET text = 'y'").run());
  assert.deepEqual(db.backupFiles(), ["board-2026-12-01.db"]);
  assert.equal(fs.statSync(path.join(dir, "backups", "board-2026-12-01.db")).mtimeMs, first);
  now = new Date(2026, 11, 2, 9, 0);
  db.atomic(() => db.db.prepare("UPDATE epics SET text = 'z'").run());
  assert.equal(db.backupFiles().length, 2);
  db.close();
});

test("a read leaves no backup; a failed write rolls back", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new BoardDb(dir);
  db.db.prepare("SELECT 1 FROM epics").all();
  assert.deepEqual(db.backupFiles(), []);
  assert.throws(() => db.atomic(() => { insert(db); throw new Error("boom"); }), /boom/);
  assert.equal(db.db.prepare("SELECT count(*) AS n FROM epics").get().n, 0);
  db.close();
});

test("the newest 14 backups are kept", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = new Date(2026, 10, 1, 9, 0);
  const db = new BoardDb(dir, () => now);
  for (let i = 0; i < 20; i++) {
    now = new Date(2026, 10, 1 + i, 9, 0);
    db.atomic(() => db.db.prepare("INSERT INTO epics (project, id) VALUES ('p', ?)").run(`EPIC-${i}`));
  }
  const files = db.backupFiles();
  assert.equal(files.length, 14);
  assert.equal(files[0], "board-2026-11-07.db");
  assert.equal(files.at(-1), "board-2026-11-20.db");
  db.close();
});

test("restore puts a copy back and keeps the replaced file", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = new Date(2026, 11, 1, 9, 0, 5);
  const db = new BoardDb(dir, () => now);
  db.atomic(() => insert(db));
  now = new Date(2026, 11, 2, 9, 0, 5);
  const copy = path.join(dir, "backups", "board-2026-12-02.db");
  db.atomic(() => db.db.prepare("INSERT INTO epics (project, id) VALUES ('p', 'EPIC-002')").run());
  db.restore(copy);
  assert.deepEqual(db.db.prepare("SELECT id FROM epics").all().map(r => r.id), ["EPIC-001"]);
  const replaced = fs.readdirSync(dir).filter(n => n.startsWith("board-replaced-"));
  assert.equal(replaced.length, 1);
  const old = new BoardDb(dir); old.file = path.join(dir, replaced[0]);
  const check = new BoardDb(path.join(dir, "x")); fs.mkdirSync(path.join(dir, "x")); fs.copyFileSync(old.file, check.file);
  assert.equal(check.db.prepare("SELECT count(*) AS n FROM epics").get().n, 2);
  assert.throws(() => db.restore(path.join(dir, "nothing.db")));
  db.close(); check.close();
});

test("a v3 file migrates: epics gain created, created_estimated and deadline, created filled from the earliest task", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const first = new BoardDb(dir);
  first.db.exec(DOWN5 + "PRAGMA user_version = 3; ALTER TABLE epics DROP COLUMN created; ALTER TABLE epics DROP COLUMN created_estimated; ALTER TABLE epics DROP COLUMN deadline");
  first.db.exec(`INSERT INTO epics (project, id) VALUES ('p', 'EPIC-001'), ('p', 'EPIC-002');
    INSERT INTO tasks (project, id, epic, position, title, created) VALUES
      ('p', 'T-001.1', 'EPIC-001', 1, 'a', '2026-12-05 10:00'), ('p', 'T-001.2', 'EPIC-001', 2, 'b', '2026-12-01 09:30'), ('p', 'T-001.3', 'EPIC-001', 3, 'c', NULL)`);
  first.close();
  const db = new BoardDb(dir);
  assert.equal(db.db.prepare("PRAGMA user_version").get().user_version, 6);
  const rows = db.db.prepare("SELECT id, created, created_estimated AS est, deadline FROM epics ORDER BY id").all().map(r => ({ ...r }));
  assert.deepEqual(rows, [
    { id: "EPIC-001", created: "2026-12-01 09:30", est: 1, deadline: null },
    { id: "EPIC-002", created: null, est: 0, deadline: null }]);
  db.close();
});

test("a v4 file opens with every epic, task and comment unchanged, in no version", t => {
  const dir = dataDir(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const first = new BoardDb(dir);
  first.db.exec(`INSERT INTO epics (project, id, status, text, created) VALUES ('p', 'EPIC-001', 'Active', 'x', '2026-12-01 09:00'), ('p', 'EPIC-002', 'Planned', 'y', NULL);
    INSERT INTO tasks (project, id, epic, position, title, state) VALUES ('p', 'T-001.1', 'EPIC-001', 1, 'a', 'done'), ('p', 'T-002.1', 'EPIC-002', 1, 'b', 'backlog');
    INSERT INTO comments VALUES ('p', 'T-001.1', '2026-12-01 10:00', 'ai', 'kept')`);
  first.db.exec(DOWN5 + "PRAGMA user_version = 4");
  const all = db => ["epics", "tasks", "comments"].map(name => db.db.prepare(`SELECT * FROM ${name} ORDER BY rowid`).all().map(r => ({ ...r })));
  const before = all(first);
  first.close();
  const db = new BoardDb(dir);
  assert.equal(db.db.prepare("PRAGMA user_version").get().user_version, 6);
  const [epics, ...rest] = all(db);
  assert.deepEqual(epics, before[0].map(e => ({ ...e, version: null, fixes: 0 })));
  assert.deepEqual(rest, before.slice(1));
  db.close();
});
