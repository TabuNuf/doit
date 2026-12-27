// TaskDesk: the task reads and writes of the Board (get, add, edit, move, comment, archive), split out of board.js.
//
// Over the same source port as the Board; it uses writeTask and addLine, and loadTasks for reading.
// `record(ref, what)` is told every change to a task in words. The Board has checked that the project exists.

import { STATES, OWNERS, TYPES, tabOf, sectionOf, parseRef, taskId, makeTask, check, checkContact, checkAssignment, oneLine } from "./task.js";
import { applyChanges } from "./taskEdit.js";
import { stamp } from "./rules.js";
import { TaskMover } from "./mover.js";
import { describeChanges } from "./activity.js";
import { loadTasks } from "./taskLoader.js";
import { DoneNotifier } from "./doneNotifier.js";

export class TaskDesk {
  /** `guard(project, epic, task, answer)` asks about a task that comes late to a version, and returns what logs it once it is written. */
  constructor(source, now, record, guard = () => () => {}) {
    this.source = source;
    this.now = now;
    this.record = record;
    this.guard = guard;
    this.done = new DoneNotifier((fact, e) => record(fact.ref, `done follow-up failed: ${e.message}`));
    this.mover = new TaskMover();
  }

  subscribe(listener) { return this.done.subscribe(listener); }

  get(ref) {
    const { project, id } = parseRef(ref);
    const task = loadTasks(this.source, project, true).tasks.find(t => t.id === id);
    if (!task) throw new Error(`No task ${ref}`);
    return task;
  }

  /** `ask: false` is for a task only moved on, such as a carried fix; no input can set it. */
  add({ project, epic, title, owner = "ai", type = "task", doneWhen = "", deadline = null, state = "todo", description = "", source = null, contact = null, agent = null, model = null, effort = null, fix = false, reason = "" }, { ask = true } = {}) {
    const contactId = checkContact(contact), assign = checkAssignment({ agent, model, effort });
    if (!title || !title.trim()) throw new Error("A task needs a title");
    check(OWNERS, owner, "owner"); check(TYPES, type, "type"); check(STATES, state, "state");
    const loaded = loadTasks(this.source, project, true);
    const e = loaded.epics.find(x => x.id === epic && !x.completed);
    if (!e) throw new Error(`No open epic ${epic} in ${project}`);
    const logLate = ask ? this.guard(project, e, { title, type, owner }, { fix, reason }) : () => {};
    const n = Math.max(0, ...e.lines.map(l => l.n)) + 1;
    const id = taskId(epic, n);
    const line = { id, n, title: oneLine(title), doneWhen: oneLine(doneWhen), ticked: false };
    this.source.addLine(project, epic, line);
    const ranks = loaded.tasks.filter(t => tabOf(t.state) === "open" && sectionOf(t.state) === sectionOf(state)).map(t => t.rank);
    const now = stamp(this.now());
    const task = makeTask(project, e, line, {
      state, owner, type, deadline: deadline || null, description, source, contact: contactId, ...assign,
      rank: (ranks.length ? Math.max(...ranks) : 0) + 1000, created: now, updated: now,
    });
    this.write(task, `added (${owner}, ${state})`);
    logLate(id);
    return task;
  }

  update(ref, changes) {
    const task = this.get(ref);
    const before = { ...task };
    const now = stamp(this.now());
    applyChanges(task, changes, now);
    task.updated = now;
    task.created ||= now;
    this.write(task, describeChanges(before, task));
    if (task.state === "done" && before.state !== "done") this.done.announce(task, now);
    return task;
  }

  /** Moves a task into a section of the Open tab; TaskMover decides the rank and state. */
  move(ref, placement = {}) {
    const task = this.get(ref);
    return this.update(ref, this.mover.plan(task, loadTasks(this.source, task.project, false).tasks, placement));
  }

  comment(ref, who, text) {
    check(OWNERS, who, "author");
    if (!text || !String(text).trim()) throw new Error("A comment needs text");
    const task = this.get(ref);
    const now = stamp(this.now());
    task.comments = [...task.comments, { at: now, who, text: String(text).trim() }];
    task.updated = now;
    task.created ||= now;
    this.write(task, `comment by ${who}`);
    return task;
  }

  archive(task, reason) {
    task.state = "archived";
    task.archived = reason;
    this.write(task, `archived: ${reason}`);
  }

  /** Writes the task and tells the activity log what changed, when anything did. */
  write(task, what) {
    this.source.writeTask(task.project, task);
    if (what) this.record(`${task.project}/${task.id}`, what);
  }
}
