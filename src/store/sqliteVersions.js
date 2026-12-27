// SqliteVersions: the versions port on board.db: a project's versions, which epic is in which (`epics.version`),
// which is its Fixes epic (`epics.fixes`) and each version's log.

import { compareNumbers } from "../domain/versionRules.js";

const FIELDS = ["number", "goal", "target", "state", "locked", "stabilizing", "released", "around"];

export class SqliteVersions {
  constructor(boardDb) { this.boardDb = boardDb; }

  /** The project's versions, lowest number first. */
  all(projectId) {
    return this.boardDb.db.prepare("SELECT id, number, goal, target, state, created, locked, stabilizing, released, around FROM versions WHERE project = ?")
      .all(projectId).map(r => ({ ...r })).sort((a, b) => compareNumbers(a.number, b.number));
  }

  /** Returns the new version's id. */
  insert(projectId, { number, goal, target, state, created }) {
    return this.atomic(() => Number(this.boardDb.db.prepare("INSERT INTO versions (project, number, goal, target, state, created) VALUES (?, ?, ?, ?, ?, ?)")
      .run(projectId, number, goal ?? "", target ?? null, state ?? "Planned", created ?? null).lastInsertRowid));
  }

  /** Sets the fields that are given; null clears one. */
  update(projectId, id, fields) {
    const keys = FIELDS.filter(k => fields[k] !== undefined);
    if (!keys.length) return;
    this.atomic(() => this.boardDb.db.prepare(`UPDATE versions SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE project = ? AND id = ?`)
      .run(...keys.map(k => fields[k]), projectId, id));
  }

  /** Deletes the version and its log; its epics are then in none. */
  remove(projectId, id) {
    this.atomic(() => {
      const db = this.boardDb.db;
      db.prepare("UPDATE epics SET version = NULL WHERE project = ? AND version = ?").run(projectId, id);
      db.prepare("DELETE FROM version_log WHERE project = ? AND version = ?").run(projectId, id);
      db.prepare("DELETE FROM versions WHERE project = ? AND id = ?").run(projectId, id);
    });
  }

  /** Puts the epic in the version, or with null in none. */
  setEpicVersion(projectId, epicId, id) {
    this.atomic(() => {
      const { changes } = this.boardDb.db.prepare("UPDATE epics SET version = ? WHERE project = ? AND id = ?").run(id, projectId, epicId);
      if (!changes) throw new Error(`No epic file for ${epicId}`);
    });
  }

  /** Marks the epic as its version's Fixes epic, or as an ordinary one. */
  setFixes(projectId, epicId, on) {
    this.atomic(() => this.boardDb.db.prepare("UPDATE epics SET fixes = ? WHERE project = ? AND id = ?").run(on ? 1 : 0, projectId, epicId));
  }

  /** The version's log, newest first. */
  log(projectId, id) {
    return this.boardDb.db.prepare("SELECT at, kind, ref, text FROM version_log WHERE project = ? AND version = ? ORDER BY rowid DESC")
      .all(projectId, id).map(r => ({ ...r }));
  }

  addLog(projectId, id, { at, kind, ref, text }) {
    this.atomic(() => this.boardDb.db.prepare("INSERT INTO version_log (project, version, at, kind, ref, text) VALUES (?, ?, ?, ?, ?, ?)")
      .run(projectId, id, at, kind, ref ?? null, text ?? null));
  }

  atomic(fn) { return this.boardDb.atomic(fn); }
}
