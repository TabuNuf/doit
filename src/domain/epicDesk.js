// EpicDesk: the epic writes of the Board (create, header lines, document, close, moves), split out of board.js.
//
// Over the same source port as the Board; the epic calls it uses:
//   createEpic(projectId, name, status, {game, event, brief}) -> epicId (the campaign lines are optional),
//   setEpicHeader(projectId, epicId, key, value) writes (or, empty, removes) one header line: Game, Event or a brief key,
//   epicDocument(projectId, epicId) -> {id, name, status, completed, parked, path, text} | null,
//   completeEpic(projectId, epicId, closed, archived) sets the epic Done, writes its close date (and archive date) and files it as completed,
//   parkEpic(projectId, epicId), reopenEpic(projectId, epicId) (Planned, in Epics/, no Closed/Archived lines),
//   setEpicArchived(projectId, epicId, date|null) on a completed epic,
//   setEpicDeadline(projectId, epicId, date|null),
//   epicText(projectId, epicId) -> the epic's text without Status, Closed, Archived and checklist | null, writeEpicText(projectId, epicId, text).

import { check, epicIsOpen } from "./task.js";
import { EpicMoves, placeOf } from "./epicMoves.js";
import { stamp, checkDate, DEFAULT_KEEP_DAYS } from "./rules.js";
import { loadTasks } from "./taskLoader.js";
import { section, replaceSection, appendToSection } from "./epicText.js";
import { activation } from "./epicLimit.js";

const STATES = ["Planned", "Active", "Parked", "Completed", "Archived"];

export class EpicDesk {
  /** `write(task, what)` writes a task and logs it; `record(ref, what)` logs an epic change. `guard(project, epic)` throws when
   *  a running version keeps the epic from being Active, `stays(project, epic)` when it may not be parked or closed by hand. The Board hands them in. */
  constructor(source, now, record, write, guard = () => {}, stays = () => {}) {
    this.source = source;
    this.now = now;
    this.record = record;
    this.guard = guard;
    this.stays = stays;
    this.moves = new EpicMoves(source, now, write);
  }

  /** `options` is a status, or {status, game, event, brief} for a campaign. */
  add(project, name, options = "Planned") {
    const { status = "Planned", game = null, event = null, brief = {} } = typeof options === "string" ? { status: options } : options;
    if (!name || !name.trim()) throw new Error("An epic needs a name");
    check(["Parked", "Planned", "Active"], status, "status");
    // A campaign (it has a game) is marketing beside the build and is not held by the epic limit.
    if (status === "Active" && !game) {
      this.guard(project, { id: "The new epic", name: name.trim() });
      this.#limit(project, null);
    }
    return this.source.createEpic(project, name.trim(), status, { game, event, brief });
  }

  /** Sets an open epic Planned or Active. Active goes through the epic limit: refused (nothing written) at two epics under way,
   *  set with a warning at one. Returns {status, warning} with warning null or the text to show. */
  setStatus(project, epicId, status) {
    check(["Planned", "Active"], status, "status");
    const { epics } = loadTasks(this.source, project, false);
    const epic = epics.find(e => e.id === epicId);
    if (!epic || !epicIsOpen(epic)) throw new Error(`No open epic ${epicId} in ${project}`);
    const starts = status === "Active" && epic.status !== "Active";
    if (starts) this.guard(project, epic);
    const warning = starts ? this.#limit(project, epicId) : null;
    this.setHeader(project, epicId, "Status", status);
    return { status, warning };
  }

  /** Sets an epic's state (Planned, Active, Parked, Completed, Archived), deadline (YYYY-MM-DD, empty removes) and After (`EPIC-<nnn>`, empty
   *  removes), whichever are given. Everything is checked before the first write, so a refusal writes nothing. Returns {warning} (the epic limit's). */
  setProps(project, epicId, { state, deadline, after } = {}, keepDays = DEFAULT_KEEP_DAYS) {
    const { epics } = loadTasks(this.source, project, true);
    const epic = epics.find(e => e.id === epicId);
    if (!epic) throw new Error(`No epic ${epicId} in ${project}`);
    const today = stamp(this.now()).slice(0, 10);
    const from = placeOf(epic, today, keepDays);
    if (state !== undefined) check(STATES, state, "state");
    const date = deadline === undefined ? undefined : checkDate(deadline, "deadline");
    const link = after === undefined ? undefined : this.#after(project, epicId, after, epics);
    // A closed epic keeps no header line writes, so After waits until it is open again.
    const place = state === undefined ? from : { Completed: "completed", Archived: "archived" }[state] ?? "open";
    if (link !== undefined && (place === "completed" || place === "archived")) throw new Error(`${epicId} is ${place}; reopen it to change After`);
    let warning = null;
    if (state !== undefined) warning = this.#state(project, epic, from, state, keepDays);
    if (date !== undefined) {
      this.source.setEpicDeadline(project, epicId, date);
      this.record(`${project}/${epicId}`, date ? `Deadline: ${date}` : "Deadline removed");
    }
    if (link !== undefined && link !== (epic.after ?? "")) this.setHeader(project, epicId, "Order", link ? `after ${link}` : "");
    return { warning };
  }

  #state(project, epic, from, state, keepDays) {
    const id = epic.id, open = from === "open";
    if (state === "Parked" || state === "Completed" || state === "Archived") {
      this.move(project, id, state.toLowerCase(), keepDays);
      return null;
    }
    if (open) return epic.status === state ? null : this.setStatus(project, id, state).warning;
    if (state === "Active") { this.guard(project, epic); this.#limit(project, id); }
    this.move(project, id, "open", keepDays);
    return state === "Active" ? this.setStatus(project, id, "Active").warning : null;
  }

  #after(project, epicId, value, epics) {
    const id = String(value ?? "").trim().toUpperCase();
    if (!id) return "";
    if (!/^EPIC-\d+$/.test(id)) throw new Error("after must be an epic id, EPIC-<nnn>, or empty");
    if (id === epicId) throw new Error(`${epicId} cannot come after itself`);
    if (!epics.some(e => e.id === id)) throw new Error(`No epic ${id} in ${project}`);
    return id;
  }

  /** What setting `epicId` (null: a new epic) Active would meet, read only: {counted, refused, message}. */
  limit(project, epicId = null) {
    const { epics, tasks } = loadTasks(this.source, project, false);
    return activation(epics, tasks, epicId ?? "The new epic");
  }

  /** Throws the refusal when the project has two epics under way besides `epicId`; else the warning text or null. */
  #limit(project, epicId) {
    const { refused, message } = this.limit(project, epicId);
    if (refused) throw Object.assign(new Error(message), { status: 409 });
    return message;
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

  /** The epic's text, or one section of it; the Status, Closed and Archived lines and the checklist are not part of it. */
  text(project, epicId, name = null) {
    const text = this.#stored(project, epicId);
    return name ? section(text, name) : text;
  }

  /** Writes the whole text, or the body of one section. The title line stays and a Status line is refused (the status is set elsewhere). */
  setText(project, epicId, text, name = null) {
    const whole = name ? replaceSection(this.#stored(project, epicId), name, text) : String(text).replace(/\r\n/g, "\n").replace(/\n*$/, "\n");
    this.#writeText(project, epicId, whole, name ? `section ${name} written` : "text written");
  }

  /** Adds one line at the end of a section. */
  appendText(project, epicId, name, line) {
    if (!String(line ?? "").trim()) throw new Error("Nothing to append");
    this.#writeText(project, epicId, appendToSection(this.#stored(project, epicId), name, String(line).trimEnd()), `section ${name} appended`);
  }

  #stored(project, epicId) {
    if (!this.source.epicText) throw new Error("This board keeps no epic text outside the epic file");
    const text = this.source.epicText(project, epicId);
    if (text === null) throw new Error(`No epic ${epicId} in ${project}`);
    return text;
  }

  #writeText(project, epicId, text, what) {
    if (/^Status:/m.test(text)) throw new Error("The text must not hold a Status line; the status is set with the epic's own commands");
    if (!new RegExp(`^# ${epicId}:`, "m").test(text)) throw new Error(`The text must keep its title line "# ${epicId}: <name>"`);
    this.source.writeEpicText(project, epicId, text);
    this.record(`${project}/${epicId}`, what);
  }

  /** Archives the epic's done tasks and completes it; archived also writes its Archived line. Returns how many tasks. */
  close(project, epicId, archived) {
    const loaded = loadTasks(this.source, project, false);
    this.#leaves(project, epicId, loaded.epics);
    return this.moves.close(project, epicId, archived, loaded);
  }

  /** Moves an epic to open, parked, completed or archived. Returns {moved, restoredTasks, archivedTasks}. */
  move(project, epicId, to, keepDays) {
    const loaded = loadTasks(this.source, project, true);
    if (to !== "open") this.#leaves(project, epicId, loaded.epics);
    return this.moves.move(project, epicId, to, loaded, keepDays);
  }

  #leaves(project, epicId, epics) {
    const epic = epics.find(e => e.id === epicId);
    if (epic) this.stays(project, epic);
  }
}
