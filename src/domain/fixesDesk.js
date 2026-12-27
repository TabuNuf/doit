// FixesDesk: every version's epic for its quick fixes, `Fixes for <number>` (Design.md, Versions, The Fixes epic).
//
// Over the Board's source port (projects, load, epicText, writeEpicText, removeEpic) and the versions port. The flag `fixes` marks the epic, never its name.
// `act` holds what the Board lends it: addEpic(project, name) -> epicId, reopen(project, epicId),
//   addTask(input, {ask}) -> task, getTask(ref) -> task, write(task, what) and archive(task, reason),
//   addVersion(project, number), log(project, version, kind, ref, text) and closeEpic(project, epicId).

import { epicIsOpen, tabOf } from "./task.js";
import { isRunning, isRolling, cutFrom, compareNumbers } from "./versionRules.js";
import { refuse, unreleased, freeMinor } from "./versionLookup.js";
import { loadTasks } from "./taskLoader.js";

const nameOf = number => `Fixes for ${number}`;
const goalOf = number => `In short: The quick fixes that go out in ${number}.`;

export class FixesDesk {
  constructor(source, store, record, act) {
    this.source = source;
    this.store = store;
    this.record = record;
    this.act = act;
  }

  /** The id of the version's open Fixes epic, made or opened again when it is not there. */
  ensure(project, version) {
    const epic = this.#of(project, version);
    if (epic && epicIsOpen(epic)) return epic.id;
    return this.store.atomic(() => {
      if (epic) { this.act.reopen(project, epic.id); return epic.id; }
      const id = this.act.addEpic(project, nameOf(version.number));
      this.store.setEpicVersion(project, id, version.id);
      this.store.setFixes(project, id, true);
      this.source.writeEpicText(project, id, `# ${id}: ${nameOf(version.number)}\n\n${goalOf(version.number)}\nWhy it exists: Every version has one, so each quick fix is a task that names its version. Doit made it with the version.\n\n## Notes\n`);
      return id;
    });
  }

  /** Makes the Fixes epic of every unreleased version that has none. */
  fill(project) {
    for (const v of this.store.all(project)) if (v.state !== "Released") this.ensure(project, v);
  }

  /** Follows a version to its new number; a name changed by hand is left. */
  renumber(project, version, number) {
    const epic = this.#of(project, version);
    if (!epic) return;
    const text = this.source.epicText(project, epic.id);
    this.source.writeEpicText(project, epic.id, text
      .replace(`# ${epic.id}: ${nameOf(version.number)}\n`, `# ${epic.id}: ${nameOf(number)}\n`)
      .replace(goalOf(version.number), goalOf(number)));
  }

  /** For a version about to be removed: deletes an empty Fixes epic; one with tasks becomes an ordinary epic. */
  drop(project, version) {
    const epic = this.#of(project, version);
    if (!epic) return;
    if (epic.lines.length) return this.store.setFixes(project, epic.id, false);
    this.source.removeEpic(project, epic.id);
    this.record(`${project}/${epic.id}`, "removed with its version");
  }

  /** Throws when `epic` is an unreleased version's Fixes epic, which is not parked or closed by hand. Nothing is held while versions are off. */
  guardStays(project, epic) {
    if (!epic.fixes || !this.#on(project)) return;
    const v = this.store.all(project).find(x => x.id === epic.version);
    if (v && v.state !== "Released") throw refuse(`${epic.id} holds the fixes of ${v.number}; it stays open until ${v.number} is released`);
  }

  /** Files a quick fix, or moves the open task `from`, into the version it picks or else the rolling bug epic. Returns {task, epic, number, branch}. */
  file(project, { title, version, from, type, description, fix = false, reason = "" }) {
    const named = String(title ?? "").trim();
    if (Boolean(named) === Boolean(from)) throw new Error("Give a title or --from <T-id>, one of the two");
    if (from && (type !== undefined || description !== undefined)) throw new Error("--from moves the task as it is; it takes no --type or --description");
    const old = from ? this.#movable(project, from) : null;
    const write = () => {
      const v = this.#pick(project, version);
      const epic = v ? this.ensure(project, v) : this.#rolling(project);
      if (old?.epic === epic) throw refuse(`${old.id} is already in ${epic}`);
      const task = old ? this.#move(project, old, epic, { fix, reason })
        : this.act.addTask({ project, epic, title: named, type: type ?? "bug", description: description ?? "", fix, reason });
      return { task, epic, number: v?.number ?? null, branch: v ? cutFrom(v.number) : "main" };
    };
    // One transaction, so a refused question leaves nothing behind.
    return this.store ? this.store.atomic(write) : write();
  }

  /** For a version just Released: moves its open fixes to the next unreleased version above, made when there is none, then closes its Fixes epic. */
  release(project, version) {
    const epic = this.#of(project, version);
    if (!epic || epic.completed) return;
    const open = loadTasks(this.source, project, false).tasks.filter(t => t.epic === epic.id && tabOf(t.state) === "open");
    if (open.length) this.#carry(project, version, open);
    this.act.closeEpic(project, epic.id);
  }

  /** A carried fix is still a fix, so nothing is asked; each move is logged on both versions. */
  #carry(project, from, tasks) {
    const above = () => this.store.all(project).find(v => v.state !== "Released" && compareNumbers(v.number, from.number) > 0);
    if (!above()) this.act.addVersion(project, freeMinor(this.store.all(project), from));
    const to = above(), epic = this.ensure(project, to);
    for (const { id } of tasks) {
      // Read again: an earlier move may have repointed what this task blocks.
      const task = this.#move(project, this.act.getTask(`${project}/${id}`), epic, {}, { ask: false });
      this.act.log(project, from, "left", id, `${task.title} moved to ${to.number} as ${task.id}`);
      this.act.log(project, to, "fix", task.id, `${task.title} came from ${from.number}`);
    }
  }

  /** The version a fix goes to: the one named, the one that runs, or the lowest unreleased; null for the rolling bug epic. */
  #pick(project, number) {
    if (number) return unreleased(this.store.all(project), number);
    if (!this.#on(project)) return null;
    const open = this.store.all(project).filter(v => v.state !== "Released"), running = open.filter(isRunning);
    if (running.length > 1) throw refuse(`${running.map(v => `${v.number} is ${v.state}`).join(" and ")}: say which with --version`);
    return running[0] ?? open[0] ?? null;
  }

  #rolling(project) {
    const epic = this.source.load(project, { archived: false }).epics.find(e => isRolling(e) && epicIsOpen(e));
    if (!epic) throw refuse(`${project} has no unreleased version to take the fix and no open rolling bug epic`);
    return epic.id;
  }

  #movable(project, from) {
    const task = this.act.getTask(from.includes("/") ? from : `${project}/${from}`);
    if (task.project !== project) throw new Error(`${from} is not a task of ${project}`);
    if (tabOf(task.state) !== "open") throw refuse(`${task.id} is ${task.state}; only an open task moves`);
    return task;
  }

  /** Adds the task again in `epic`, points what named it at the new id and archives the old one. */
  #move(project, old, epic, answer, how) {
    const { title, doneWhen, type, owner, description, deadline, state, agent, model, effort, contact, source } = old;
    const task = this.act.addTask({ project, epic, title, doneWhen, type, owner, description, deadline, state, agent, model, effort, contact, source, ...answer }, how);
    Object.assign(task, { comments: old.comments, blocks: old.blocks });
    this.act.write(task, null);
    for (const t of loadTasks(this.source, project, false).tasks) {
      if (t.blocks === old.id && tabOf(t.state) === "open") this.act.write({ ...t, blocks: task.id }, `blocks ${task.id}`);
    }
    this.act.archive(old, `moved to ${task.id}`);
    return task;
  }

  #on(project) { return Boolean(this.store) && this.source.projects().find(p => p.id === project)?.versions !== false; }

  #of(project, version) {
    return this.source.load(project, { archived: false }).epics.find(e => e.fixes && e.version === version.id) ?? null;
  }
}
