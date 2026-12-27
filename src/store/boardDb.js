// BoardDb: the one handle on `board.db` in the app's data folder, shared by the board's store.
// Opened on first use. The schema version is in `PRAGMA user_version`; a fresh file is created straight at the current version.
// The first write of a local day copies the file to backups/board-YYYY-MM-DD.db and keeps the newest 14.

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { STATES, OWNERS, TYPES, EFFORTS } from "../domain/task.js";
import { VERSION_STATES } from "../domain/versionRules.js";

const VERSION = 6;
const KEEP_BACKUPS = 14;

// The types a v1 and v2 file knew; v3 rebuilds tasks with the current TYPES.
const V1_TYPES = ["task", "bug"];

const list = values => values.map(v => `'${v}'`).join(", ");

// v2: the checklist tick of an archived task, which its state cannot say (archived done or not done).
const V2 = "ALTER TABLE tasks ADD COLUMN ticked INTEGER NOT NULL DEFAULT 0;";

// v3: a third type, test. The type check is baked into the table, so tasks is rebuilt with every column, the index and the rows.
const V3 = `
  CREATE TABLE tasks_new (
    project TEXT NOT NULL, id TEXT NOT NULL, epic TEXT NOT NULL,
    position INTEGER NOT NULL,
    title TEXT NOT NULL, done_when TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'todo' CHECK (state IN (${list(STATES)})),
    owner TEXT NOT NULL DEFAULT 'ai' CHECK (owner IN (${list(OWNERS)})),
    type TEXT NOT NULL DEFAULT 'task' CHECK (type IN (${list(TYPES)})),
    rank REAL NOT NULL DEFAULT 0,
    deadline TEXT, created TEXT, updated TEXT, completed TEXT, source TEXT, archived TEXT, blocks TEXT,
    contact INTEGER, agent TEXT, model TEXT,
    effort TEXT CHECK (effort IS NULL OR effort IN (${list(EFFORTS)})),
    description TEXT NOT NULL DEFAULT '',
    ticked INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (project, id),
    FOREIGN KEY (project, epic) REFERENCES epics(project, id) ON DELETE CASCADE
  );
  INSERT INTO tasks_new (project, id, epic, position, title, done_when, state, owner, type, rank, deadline, created, updated, completed, source, archived, blocks, contact, agent, model, effort, description, ticked)
    SELECT project, id, epic, position, title, done_when, state, owner, type, rank, deadline, created, updated, completed, source, archived, blocks, contact, agent, model, effort, description, ticked FROM tasks;
  DROP TABLE tasks;
  ALTER TABLE tasks_new RENAME TO tasks;
  CREATE INDEX tasks_epic ON tasks(project, epic, position);
`;

// v4: an epic's created date (estimated from its earliest task for the epics that exist; none leaves it null) and its deadline.
const V4 = `
  ALTER TABLE epics ADD COLUMN created TEXT;
  ALTER TABLE epics ADD COLUMN created_estimated INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE epics ADD COLUMN deadline TEXT;
  UPDATE epics SET created = (SELECT MIN(t.created) FROM tasks t WHERE t.project = epics.project AND t.epic = epics.id AND t.created IS NOT NULL AND t.created <> '');
  UPDATE epics SET created_estimated = 1 WHERE created IS NOT NULL;
`;

// v5: versions, which epic is in which (null is none) and each version's log.
const V5 = `
  CREATE TABLE versions (
    id INTEGER PRIMARY KEY,
    project TEXT NOT NULL, number TEXT NOT NULL,
    goal TEXT NOT NULL DEFAULT '', target TEXT,
    state TEXT NOT NULL DEFAULT 'Planned' CHECK (state IN (${list(VERSION_STATES)})),
    created TEXT, locked TEXT, stabilizing TEXT, released TEXT, around TEXT,
    UNIQUE (project, number)
  );
  ALTER TABLE epics ADD COLUMN version INTEGER;
  CREATE TABLE version_log (
    project TEXT NOT NULL, version INTEGER NOT NULL, at TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('feature', 'fix', 'left', 'back', 'state', 'around')),
    ref TEXT, text TEXT
  );
  CREATE INDEX version_log_version ON version_log(project, version);
`;

// v6: the epic that holds a version's quick fixes.
const V6 = "ALTER TABLE epics ADD COLUMN fixes INTEGER NOT NULL DEFAULT 0;";

const SCHEMA_V1 = `
  CREATE TABLE epics (
    project TEXT NOT NULL, id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Planned',
    place TEXT NOT NULL DEFAULT 'open' CHECK (place IN ('open', 'parked', 'completed')),
    closed TEXT, archived TEXT,
    text TEXT NOT NULL DEFAULT '',
    updated TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (project, id)
  );
  CREATE TABLE tasks (
    project TEXT NOT NULL, id TEXT NOT NULL, epic TEXT NOT NULL,
    position INTEGER NOT NULL,
    title TEXT NOT NULL, done_when TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'todo' CHECK (state IN (${list(STATES)})),
    owner TEXT NOT NULL DEFAULT 'ai' CHECK (owner IN (${list(OWNERS)})),
    type TEXT NOT NULL DEFAULT 'task' CHECK (type IN (${list(V1_TYPES)})),
    rank REAL NOT NULL DEFAULT 0,
    deadline TEXT, created TEXT, updated TEXT, completed TEXT, source TEXT, archived TEXT, blocks TEXT,
    contact INTEGER, agent TEXT, model TEXT,
    effort TEXT CHECK (effort IS NULL OR effort IN (${list(EFFORTS)})),
    description TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (project, id),
    FOREIGN KEY (project, epic) REFERENCES epics(project, id) ON DELETE CASCADE
  );
  CREATE INDEX tasks_epic ON tasks(project, epic, position);
  CREATE TABLE comments (
    project TEXT NOT NULL, task TEXT NOT NULL, at TEXT NOT NULL,
    who TEXT NOT NULL CHECK (who IN ('ai', 'human')),
    text TEXT NOT NULL,
    FOREIGN KEY (project, task) REFERENCES tasks(project, id) ON DELETE CASCADE
  );
  CREATE INDEX comments_task ON comments(project, task);
`;

const pad = n => String(n).padStart(2, "0");
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = d => `${day(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

export class BoardDb {
  /** `now` is the clock (a Date); tests hand in their own. */
  constructor(dir, now = () => new Date()) {
    this.dir = dir;
    this.now = now;
    this.file = path.join(dir, "board.db");
    this.backups = path.join(dir, "backups");
    this.handle = null;
    this.depth = 0;
  }

  /** Opened on first use, so a command that never touches the board leaves no file behind. */
  get db() {
    if (!this.handle) {
      fs.mkdirSync(this.dir, { recursive: true });
      const db = new DatabaseSync(this.file);
      db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000");
      this.handle = db;
      try { this.#migrate(); } catch (e) { this.close(); throw e; }
    }
    return this.handle;
  }

  close() { this.handle?.close(); this.handle = null; }

  /** Runs fn in one transaction; the first write of a local day is preceded by a backup. */
  atomic(fn) {
    if (this.depth > 0) return fn();
    this.#backup();
    return this.#transaction(fn);
  }

  /** Puts a copy of `file` in place of board.db; the current file is kept as board-replaced-<time>.db. */
  restore(file) {
    this.#check(file);
    this.close();
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, path.join(this.dir, `board-replaced-${clock(this.now())}.db`));
    fs.copyFileSync(file, this.file);
  }

  /** The backup files, oldest first. */
  backupFiles() {
    try { return fs.readdirSync(this.backups).filter(n => /^board-\d{4}-\d{2}-\d{2}\.db$/.test(n)).sort(); } catch { return []; }
  }

  #transaction(fn) {
    const db = this.db;
    db.exec("BEGIN IMMEDIATE");
    this.depth++;
    try { const out = fn(); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; } finally { this.depth--; }
  }

  #backup() {
    const db = this.db;
    const name = `board-${day(this.now())}.db`;
    if (fs.existsSync(path.join(this.backups, name))) return;
    fs.mkdirSync(this.backups, { recursive: true });
    db.exec(`VACUUM INTO '${path.join(this.backups, name).replace(/'/g, "''")}'`);
    for (const old of this.backupFiles().slice(0, -KEEP_BACKUPS)) fs.rmSync(path.join(this.backups, old), { force: true });
  }

  #check(file) {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const { user_version: v } = db.prepare("PRAGMA user_version").get();
      if (v < 1 || v > VERSION) throw new Error(`${file} is version ${v}; this Doit knows ${VERSION}`);
      db.prepare("SELECT 1 FROM epics LIMIT 1").get();
    } finally { db.close(); }
  }

  #migrate() {
    const { user_version: v } = this.handle.prepare("PRAGMA user_version").get();
    if (v > VERSION) throw new Error(`${this.file} is version ${v}; this Doit knows ${VERSION}`);
    if (v === VERSION) return;
    // Foreign keys are off while tasks is dropped, or the delete would cascade into comments; the pragma is a no-op inside a transaction.
    this.handle.exec("PRAGMA foreign_keys = OFF");
    try {
      this.#transaction(() => {
        if (v < 1) this.handle.exec(SCHEMA_V1);
        if (v < 2) this.handle.exec(V2);
        if (v < 3) this.handle.exec(V3);
        if (v < 4) this.handle.exec(V4);
        if (v < 5) this.handle.exec(V5);
        if (v < 6) this.handle.exec(V6);
        this.handle.exec(`PRAGMA user_version = ${VERSION}`);
      });
    } finally { this.handle.exec("PRAGMA foreign_keys = ON"); }
  }
}
