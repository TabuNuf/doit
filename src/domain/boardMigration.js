// BoardMigration: moves a project's board files into board.db and proves nothing was lost. Pure over its ports:
//   files: load(projectId, {archived}) as the Board's source port (BoardImport),
//   board: the Board's source port plus importProject(projectId, epics, tasks, replace) (SqliteBoard),
//   backups: restore(file) (BoardDb), null where restore is not needed.

import { loadTasks } from "./taskLoader.js";

const FIELDS = ["title", "doneWhen", "epic", "description", "state", "owner", "type", "rank", "deadline", "created", "updated", "completed", "source", "archived", "blocks", "contact", "agent", "model", "effort", "ticked"];
const EPIC_FIELDS = ["name", "status", "closed", "archivedOn", "completed", "parked"];
const show = v => v === null || v === undefined || v === "" ? "-" : String(v);

export class BoardMigration {
  constructor(files, board, backups) {
    this.files = files;
    this.board = board;
    this.backups = backups;
  }

  /** Reads the files (archived tasks too; a task file's state beats the checklist tick) and writes them to the database.
   *  Refuses a project that has rows unless `replace`. Returns {epics, tasks}. */
  import(projectId, { replace = false } = {}) {
    const { epics, tasks } = loadTasks(this.files, projectId, true);
    return this.board.importProject(projectId, epics, tasks, replace);
  }

  /** One line per difference between the files and the database: a missing epic or task, or a field with both values. Empty when they agree. */
  check(projectId) {
    const a = loadTasks(this.files, projectId, true), b = loadTasks(this.board, projectId, true);
    const out = [];
    const theirs = new Map(b.epics.map(e => [e.id, e]));
    for (const e of a.epics) {
      const o = theirs.get(e.id);
      if (!o) { out.push(`${e.id}: epic is in the files, not in board.db`); continue; }
      for (const k of EPIC_FIELDS) if (show(e[k]) !== show(o[k])) out.push(`${e.id}: ${k}: files ${show(e[k])}, board.db ${show(o[k])}`);
      if (e.lines.map(l => l.id).join() !== o.lines.map(l => l.id).join()) out.push(`${e.id}: lines: files ${e.lines.map(l => l.id).join(" ")}, board.db ${o.lines.map(l => l.id).join(" ")}`);
    }
    const known = new Set(a.epics.map(e => e.id));
    for (const e of b.epics) if (!known.has(e.id)) out.push(`${e.id}: epic is in board.db, not in the files`);
    const mine = new Map(b.tasks.map(t => [t.id, t]));
    for (const t of a.tasks) {
      const o = mine.get(t.id);
      if (!o) { out.push(`${t.id}: task is in the files, not in board.db`); continue; }
      for (const k of FIELDS) if (show(t[k]) !== show(o[k])) out.push(`${t.id}: ${k}: files ${show(t[k])}, board.db ${show(o[k])}`);
      if (JSON.stringify(t.comments) !== JSON.stringify(o.comments)) out.push(`${t.id}: comments: files ${t.comments.length}, board.db ${o.comments.length}`);
    }
    const files = new Set(a.tasks.map(t => t.id));
    for (const t of b.tasks) if (!files.has(t.id)) out.push(`${t.id}: task is in board.db, not in the files`);
    return out;
  }

  /** Puts a backup file in place of board.db (the current one is kept aside). */
  restore(file) {
    if (!this.backups) throw new Error("No backups here");
    this.backups.restore(file);
  }
}
