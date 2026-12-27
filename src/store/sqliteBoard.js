// SqliteBoard: the Board's source port on board.db, with the shapes the Board reads.
// An epic is a row (status, place, dates, its text without checklist and header lines) and its tasks are rows
// in `position` order; a checklist line is built from the row, `ticked` from the state. No worktree reading.

import { parseEpic, setStatus, setClosed, setArchived, setHeader, epicTemplate } from "./markdown.js";
import { taskParts } from "../domain/task.js";
import { stamp } from "../domain/rules.js";
import { BoardMigration } from "../domain/boardMigration.js";

const FIELDS = ["state", "owner", "type", "rank", "deadline", "created", "updated", "completed", "source", "archived", "blocks", "contact", "agent", "model", "effort"];
const PLACE_ORDER = { open: 0, parked: 1, completed: 2 };
// Done is ticked and open is not; an archived task keeps the tick it had, which its state cannot say.
const ticked = r => r.state === "done" || (r.state === "archived" && Boolean(r.ticked));

export class SqliteBoard {
  /** `boardImport` (BoardImport) is optional: with it, a project added over a folder that has epic files is imported. */
  constructor(boardDb, projectList, boardImport = null) {
    this.boardDb = boardDb;
    this.list = projectList;
    this.files = boardImport;
  }

  projects() { return this.list.projects(); }
  settings() { return this.list.settings(); }
  saveSettings(partial) { this.list.saveSettings(partial); }
  setStarred(projectId, starred) { return this.list.setStarred(projectId, starred); }
  setKind(projectId, kind) { return this.list.setKind(projectId, kind); }
  setMarketed(projectId, marketed) { return this.list.setMarketed(projectId, marketed); }
  setVersions(projectId, on) { return this.list.setVersions(projectId, on); }

  /** Registers the project; a folder with epic files is imported through BoardMigration, any other gets the Bugs (rolling) epic. */
  addProject(input) {
    const project = this.list.addProject(input);
    if (this.files?.hasEpicFiles(project.id)) new BoardMigration(this.files, this, null).import(project.id, { replace: false });
    else this.createEpic(project.id, "Bugs (rolling)", "Active");
    return project;
  }

  /** Puts the project's epics and tasks (loadTasks output, archived included) into the tables, in the order of each epic's lines.
   *  A project that has rows is refused unless `replace`, which clears them first. Returns how many epics and tasks. */
  importProject(projectId, epics, tasks, replace = false) {
    if (!this.projects().some(p => p.id === projectId)) throw new Error(`No project ${projectId}`);
    return this.boardDb.atomic(() => {
      const db = this.boardDb.db;
      // The import knows nothing of versions, so a replaced epic keeps the one it was in.
      const versions = db.prepare("SELECT id, version, fixes FROM epics WHERE project = ? AND version IS NOT NULL").all(projectId);
      if (db.prepare("SELECT 1 FROM epics WHERE project = ?").get(projectId)) {
        if (!replace) throw new Error(`${projectId} already has epics in board.db; use --replace to import over them`);
        db.prepare("DELETE FROM epics WHERE project = ?").run(projectId);
      }
      const add = db.prepare("INSERT INTO epics (project, id, status, place, closed, archived, text, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      for (const e of epics) {
        const place = e.completed ? "completed" : e.parked ? "parked" : "open";
        add.run(projectId, e.id, e.status, place, e.closed ?? null, e.archivedOn ?? null, e.text, e.updated || this.#now());
      }
      const keep = db.prepare("UPDATE epics SET version = ?, fixes = ? WHERE project = ? AND id = ?");
      for (const v of versions) keep.run(v.version, v.fixes, projectId, v.id);
      const byId = new Map(tasks.map(t => [t.id, t]));
      for (const e of epics) for (const line of e.lines) this.writeTask(projectId, byId.get(line.id));
      return { epics: epics.length, tasks: tasks.length };
    });
  }

  /** The epic's text without Status, Closed, Archived and checklist; null when there is no such epic. */
  epicText(projectId, epicId) { return this.#row(projectId, epicId)?.text ?? null; }

  /** Replaces the epic's text and stamps `updated`. */
  writeEpicText(projectId, epicId, text) { this.#change(projectId, epicId, "text = ?", [text]); }

  /** Every epic text, description, done-when and comment in board.db, archived ones too. */
  textUses() {
    for (const p of this.projects()) this.#ensure(p.id);
    const db = this.boardDb.db;
    const rows = (sql, kind, part) => db.prepare(sql).all().map(r => ({ ...r, kind, part }));
    return [
      ...rows("SELECT project, id, text FROM epics", "epic", "text"),
      ...rows("SELECT project, id, description AS text FROM tasks", "task", "description"),
      ...rows("SELECT project, id, done_when AS text FROM tasks", "task", "done-when"),
      ...rows("SELECT project, task AS id, at, who, text FROM comments", "task", "comment"),
    ];
  }

  /** Puts `change(text)` in every such text, in one transaction; `updated` stays. Gives the edits made. */
  replaceText(change) {
    this.textUses();
    return this.boardDb.atomic(() => this.textUses().flatMap(item => {
      const to = change(item.text);
      if (to === item.text) return [];
      this.#setText(item, item.text, to);
      return [{ ...item, from: item.text, to }];
    }));
  }

  /** Undoes replaceText where the text is still what it wrote; gives the edits it left. */
  restoreText(edits) {
    if (!edits.length) return [];
    return this.boardDb.atomic(() => edits.filter(e => !this.#setText(e, e.to, e.from)));
  }

  /** Writes `to` over `from`; false when the text is no longer `from`. */
  #setText(item, from, to) {
    const [table, column, where, keys] = item.kind === "epic" ? ["epics", "text", "id = ?", [item.id]]
      : item.part === "comment" ? ["comments", "text", "task = ? AND at = ? AND who = ?", [item.id, item.at, item.who]]
        : ["tasks", item.part === "description" ? "description" : "done_when", "id = ?", [item.id]];
    return this.boardDb.db.prepare(`UPDATE ${table} SET ${column} = ? WHERE project = ? AND ${where} AND ${column} = ?`)
      .run(to, item.project, ...keys, from).changes > 0;
  }

  load(projectId, { archived }) {
    this.#requireProject(projectId);
    const db = this.boardDb.db;
    const rows = db.prepare("SELECT * FROM tasks WHERE project = ? ORDER BY epic, position").all(projectId);
    const byEpic = new Map(), files = new Map(), archivedIds = new Set();
    for (const r of rows) {
      if (!byEpic.has(r.epic)) byEpic.set(r.epic, []);
      byEpic.get(r.epic).push({ id: r.id, n: taskParts(r.id).n, title: r.title, doneWhen: r.done_when, ticked: ticked(r) });
      if (r.state === "archived") archivedIds.add(r.id);
      if (r.state !== "archived" || archived) files.set(r.id, this.#fields(r));
    }
    if (files.size) this.#addComments(db, projectId, files);
    const epics = db.prepare("SELECT * FROM epics WHERE project = ?").all(projectId)
      .sort((a, b) => PLACE_ORDER[a.place] - PLACE_ORDER[b.place] || a.id.localeCompare(b.id))
      .map(r => this.#epic(r, byEpic.get(r.id) || []));
    return { epics, files, archivedIds };
  }

  /** The epic's whole document, open, parked or completed; null when there is no such epic. */
  epicDocument(projectId, epicId) {
    const row = this.#row(projectId, epicId);
    if (!row) return null;
    const text = this.#document(row);
    const epic = parseEpic(text);
    return epic && { id: epic.id, name: epic.name, status: row.status, completed: row.place === "completed", parked: row.place === "parked", path: null, text, updated: row.updated, created: row.created ?? null, createdEstimated: Boolean(row.created_estimated), deadline: row.deadline ?? null };
  }

  /** Writes the task row and its comments, and the title and done-when of its checklist line, in one transaction. */
  writeTask(projectId, task) {
    this.boardDb.atomic(() => {
      const db = this.boardDb.db;
      const epic = this.#row(projectId, task.epic);
      if (!epic) throw new Error(`No epic ${task.epic} in ${projectId}`);
      const known = db.prepare("SELECT position FROM tasks WHERE project = ? AND id = ?").get(projectId, task.id);
      const position = known ? known.position : this.#nextPosition(projectId, task.epic);
      const values = FIELDS.map(k => task[k] ?? null);
      db.prepare(`INSERT INTO tasks (project, id, epic, position, title, done_when, ${FIELDS.join(", ")}, description, ticked)
          VALUES (?, ?, ?, ?, ?, ?, ${FIELDS.map(() => "?").join(", ")}, ?, ?)
        ON CONFLICT (project, id) DO UPDATE SET epic = excluded.epic, title = excluded.title, done_when = excluded.done_when,
          ${FIELDS.map(k => `${k} = excluded.${k}`).join(", ")}, description = excluded.description, ticked = excluded.ticked`)
        .run(projectId, task.id, task.epic, position, task.title, task.doneWhen || "", ...values, task.description || "", task.ticked ? 1 : 0);
      db.prepare("DELETE FROM comments WHERE project = ? AND task = ?").run(projectId, task.id);
      const add = db.prepare("INSERT INTO comments (project, task, at, who, text) VALUES (?, ?, ?, ?, ?)");
      for (const c of task.comments || []) add.run(projectId, task.id, c.at, c.who, c.text);
    });
  }

  /** Adds the task's row at the end of the epic's list; the Board writes the task's fields right after. */
  addLine(projectId, epicId, line) {
    this.boardDb.atomic(() => {
      if (!this.#row(projectId, epicId)) throw new Error(`No epic file for ${epicId}`);
      this.boardDb.db.prepare("INSERT INTO tasks (project, id, epic, position, title, done_when) VALUES (?, ?, ?, ?, ?, ?)")
        .run(projectId, line.id, epicId, this.#nextPosition(projectId, epicId), line.title, line.doneWhen || "");
    });
  }

  /** The completed epics, with their `Closed:` date (null when none). */
  closedEpics(projectId) {
    this.#requireProject(projectId);
    const { epics } = this.load(projectId, { archived: false });
    return epics.filter(e => e.completed)
      .map(e => ({ id: e.id, name: e.name, status: e.status, closed: e.closed, archivedOn: e.archivedOn, created: e.created ?? null, createdEstimated: !!e.createdEstimated, deadline: e.deadline ?? null, version: e.version, done: e.lines.filter(l => l.ticked).length, total: e.lines.length }));
  }

  /** Sets the epic Done and completed, with its `Closed:` date (and `Archived:` when given). */
  completeEpic(projectId, epicId, closed, archived = null) {
    this.#change(projectId, epicId, "status = 'Done', place = 'completed', closed = ?, archived = ?", [closed, archived]);
  }

  /** Sets or, with a null date, removes the archive date of a completed epic. */
  setEpicArchived(projectId, epicId, date) {
    this.#change(projectId, epicId, "archived = ?", [date]);
  }

  parkEpic(projectId, epicId) {
    this.#change(projectId, epicId, "status = 'Parked', place = 'parked'", []);
  }

  /** Sets the epic Planned and open, with no close or archive date. */
  reopenEpic(projectId, epicId) {
    this.#change(projectId, epicId, "status = 'Planned', place = 'open', closed = NULL, archived = NULL", []);
  }

  /** Sets or, with null, removes the epic's deadline (YYYY-MM-DD). */
  setEpicDeadline(projectId, epicId, date) { this.#change(projectId, epicId, "deadline = ?", [date]); }

  /** Adds, replaces or removes one header line of an open or parked epic; the key Status sets the status column. */
  setEpicHeader(projectId, epicId, key, value) {
    this.boardDb.atomic(() => {
      const row = this.#row(projectId, epicId);
      if (!row || row.place === "completed") throw new Error(`No epic file for ${epicId}`);
      if (key === "Status") this.#change(projectId, epicId, "status = ?", [String(value ?? "").trim() || "Planned"]);
      else this.#change(projectId, epicId, "text = ?", [setHeader(row.text, key, value)]);
    });
  }

  createEpic(projectId, name, status, lines = {}) {
    this.#requireProject(projectId);
    return this.boardDb.atomic(() => {
      const db = this.boardDb.db;
      const { n } = db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(id, 6) AS INTEGER)), 0) AS n FROM epics WHERE project = ?").get(projectId);
      const id = "EPIC-" + String(n + 1).padStart(3, "0");
      const text = epicTemplate(id, name, status, lines).replace(/^Status:.*\n/m, "");
      db.prepare("INSERT INTO epics (project, id, status, place, text, updated, created) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(projectId, id, status, status === "Parked" ? "parked" : "open", text, this.#now(), this.#now());
      return id;
    });
  }

  /** Deletes an epic without tasks. */
  removeEpic(projectId, epicId) {
    this.boardDb.atomic(() => {
      const db = this.boardDb.db;
      if (db.prepare("SELECT 1 FROM tasks WHERE project = ? AND epic = ?").get(projectId, epicId)) throw new Error(`${epicId} has tasks`);
      db.prepare("DELETE FROM epics WHERE project = ? AND id = ?").run(projectId, epicId);
    });
  }

  #change(projectId, epicId, set, args) {
    this.boardDb.atomic(() => {
      if (!this.#row(projectId, epicId)) throw new Error(`No epic file for ${epicId}`);
      this.boardDb.db.prepare(`UPDATE epics SET ${set}, updated = ? WHERE project = ? AND id = ?`).run(...args, this.#now(), projectId, epicId);
    });
  }

  #row(projectId, epicId) {
    this.#ensure(projectId);
    return this.boardDb.db.prepare("SELECT * FROM epics WHERE project = ? AND id = ?").get(projectId, epicId);
  }

  #nextPosition(projectId, epicId) {
    const { n } = this.boardDb.db.prepare("SELECT COALESCE(MAX(position), 0) AS n FROM tasks WHERE project = ? AND epic = ?").get(projectId, epicId);
    return n + 1;
  }

  /** The epic as parseEpic gives it from the file, with the row's status, place and dates. */
  #epic(row, lines) {
    const epic = parseEpic(this.#document(row));
    return { ...epic, status: row.status, closed: row.closed, archivedOn: row.archived, created: row.created, createdEstimated: Boolean(row.created_estimated), deadline: row.deadline, version: row.version, fixes: Boolean(row.fixes), completed: row.place === "completed", parked: row.place === "parked", lines };
  }

  /** The stored text with the Status, Closed and Archived lines put back: on the first header line (Game, Goal, Order, Design...)
   *  above the first section, as the file had them, else under the title. */
  #document(row) {
    const head = row.text.search(/^## /m), lines = row.text.split("\n");
    let at = -1, offset = 0;
    for (let i = 0; i < lines.length && (head < 0 || offset < head); offset += lines[i].length + 1, i++) {
      if (i > 0 && /^[A-Z][\w ]*: /.test(lines[i]) && !/^(In short|Why it exists):/.test(lines[i])) { at = i; break; }
    }
    const text = at < 0 ? setStatus(row.text, row.status) : [...lines.slice(0, at), `Status: ${row.status}`, ...lines.slice(at)].join("\n");
    return setArchived(setClosed(text, row.closed), row.archived);
  }

  /** A task row as parseTaskFile gives it: the fields that are set, the description and an empty comments list. */
  #fields(r) {
    const out = {};
    for (const k of FIELDS) if (r[k] !== null && r[k] !== undefined && r[k] !== "") out[k] = r[k];
    return { ...out, description: r.description, comments: [] };
  }

  #addComments(db, projectId, files) {
    for (const c of db.prepare("SELECT * FROM comments WHERE project = ? ORDER BY rowid").all(projectId)) {
      files.get(c.task)?.comments.push({ at: c.at, who: c.who, text: c.text });
    }
  }

  #now() { return stamp(this.boardDb.now()); }

  #requireProject(projectId) {
    if (!this.projects().some(p => p.id === projectId)) throw new Error(`No project ${projectId}`);
    this.#ensure(projectId);
  }

  /** A registered project with no rows yet and epic files on disk is imported on first use (the move from files, and a project added by hand). */
  #ensure(projectId) {
    if (!this.files || this.#importing || this.#seen.has(projectId)) return;
    if (!this.boardDb.db.prepare("SELECT 1 FROM epics WHERE project = ?").get(projectId) && this.files.hasEpicFiles(projectId)) {
      this.#importing = true;
      try { new BoardMigration(this.files, this, null).import(projectId, { replace: false }); } finally { this.#importing = false; }
    }
    this.#seen.add(projectId);
  }

  #importing = false;
  #seen = new Set();
}
