// EpicDesk: the epic writes of the Board (create, header lines, document, close, moves), split out of board.js.
//
// Over the same source port as the Board; the epic calls it uses:
//   createEpic(projectId, name, status, {game, event, brief}) -> epicId (the campaign lines are optional),
//   setEpicHeader(projectId, epicId, key, value) writes (or, empty, removes) one header line: Game, Event or a brief key,
//   epicDocument(projectId, epicId) -> {id, name, status, completed, parked, path, text} | null,
//   completeEpic(projectId, epicId, closed, archived) sets the epic Done, writes its close date (and archive date) and files it as completed,
//   parkEpic(projectId, epicId), reopenEpic(projectId, epicId) (Planned, in Epics/, no Closed/Archived lines),
//   setEpicArchived(projectId, epicId, date|null) on a completed epic.

import { check, epicIsOpen } from "./task.js";
import { EpicMoves } from "./epicMoves.js";
import { loadTasks } from "./taskLoader.js";

export class EpicDesk {
  /** `write(task, what)` writes a task and logs it; `record(ref, what)` logs an epic change. The Board hands both in. */
  constructor(source, now, record, write) {
    this.source = source;
    this.record = record;
    this.moves = new EpicMoves(source, now, write);
  }

  /** `options` is a status, or {status, game, event, brief} for a campaign. */
  add(project, name, options = "Planned") {
    const { status = "Planned", game = null, event = null, brief = {} } = typeof options === "string" ? { status: options } : options;
    if (!name || !name.trim()) throw new Error("An epic needs a name");
    check(["Parked", "Planned", "Active"], status, "status");
    return this.source.createEpic(project, name.trim(), status, { game, event, brief });
  }

  /** Writes one header line of an open epic (key as written in the file: Game, Event, Occasion, ...) and logs it. */
  setHeader(project, epicId, key, value) {
    this.source.setEpicHeader(project, epicId, key, value);
    this.record(`${project}/${epicId}`, value ? `${key}: ${value}` : `${key} removed`);
  }

  /** One epic's document as text, for reading. Any epic, parked and completed ones too.
   *  `open` says whether Close epic applies; `path` is the file inside the docs folder. A completed epic also carries its own `tasks`, archived ones included: the board view leaves those out (T-022.28). */
  document(project, epicId) {
    const doc = this.source.epicDocument(project, epicId);
    if (!doc) throw new Error(`No epic ${epicId} in ${project}`);
    const out = { project, ...doc, open: epicIsOpen(doc) };
    if (!doc.completed) return out;
    return { ...out, tasks: loadTasks(this.source, project, true).tasks.filter(t => t.epic === epicId) };
  }

  /** Archives the epic's done tasks and completes it; archived also writes its Archived line. Returns how many tasks. */
  close(project, epicId, archived) {
    return this.moves.close(project, epicId, archived, loadTasks(this.source, project, false));
  }

  /** Moves an epic to open, parked, completed or archived. Returns {moved, restoredTasks, archivedTasks}. */
  move(project, epicId, to, keepDays) {
    return this.moves.move(project, epicId, to, loadTasks(this.source, project, true), keepDays);
  }
}
