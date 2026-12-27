// VersionDesk: plans a project's versions, moves them through their states and puts epics in and out (Design.md, Versions).
// It also guards two writes of the other desks: setting an epic Active, and adding a task to a Stabilizing version.
//
// Over the Board's source port (projects, load) and the versions port (SqliteVersions). `act` holds what the Board lends it:
//   reopen(project, epicId), setPlanned(project, epicId), addEpic(project, name) -> epicId, addTask(input) -> task.
// With a project's versions off the guards do nothing, the list is empty and everything else is refused.
//
// A refusal is an error with status 409. When there is something to answer it carries `ask` (fix-or-feature, outsiders, ship)
// and `facts` for the dialog; nothing is written until the answer comes.

import { check, epicIsOpen, tabOf } from "./task.js";
import { stamp, checkDate } from "./rules.js";
import { loadTasks } from "./taskLoader.js";
import { VERSION_STATES, parseNumber, typeOf, compareNumbers, nextMinor, cutFrom, isRunning, holds, stateMove, asks, question, lateWarning, outsiders, shipChecklist, isRolling } from "./versionRules.js";
import { versionView, openTasksOf, featuresAdded, daysLeft } from "./versionView.js";

const refuse = (message, more = {}) => Object.assign(new Error(message), { status: 409, ...more });
const STATE_DATES = { Locked: "locked", Stabilizing: "stabilizing", Released: "released" };

export class VersionDesk {
  constructor(source, store, now, record, act) {
    this.source = source;
    this.store = store;
    this.now = now;
    this.record = record;
    this.act = act;
  }

  /** Every version of the project as an interface shows it, by number. `loaded` spares a caller that has the epics and tasks a second read. */
  list(project, loaded = null) {
    if (!this.#on(project)) return [];
    const all = this.#load(project, loaded);
    return all.versions.map(v => versionView(v, all, this.store.log(project, v.id), this.#today(), this.#next(all.versions, v)?.number ?? this.#freeMinor(all.versions, v)));
  }

  /** Refused while the project's versions are off. */
  requireOn(project) {
    if (this.store && !this.#on(project)) throw refuse(`Versions are off for ${project}. Turn them on with: doit project set ${project} versions=yes`);
  }

  /** Versions cannot be turned off while one is running. */
  checkOff(project) {
    const v = this.store?.all(project).find(isRunning);
    if (v) throw refuse(`${v.number} is ${v.state}; versions cannot be turned off while it runs`);
  }

  show(project, number) {
    const id = this.#find(this.#versions(project), number).id;
    return this.list(project).find(v => v.id === id);
  }

  add(project, { number, goal = "", target = null }) {
    const versions = this.#versions(project), n = this.#free(versions, number);
    // A patch is only fixes, so it starts in Stabilizing unless another patch runs.
    const starts = typeOf(n) === "patch" && !versions.some(v => isRunning(v) && typeOf(v.number) === "patch");
    const fields = { number: n, goal: String(goal ?? "").trim(), target: checkDate(target, "target"), state: starts ? "Stabilizing" : "Planned", created: stamp(this.now()) };
    this.store.atomic(() => {
      const id = this.store.insert(project, fields);
      if (!starts) return;
      this.store.update(project, id, { stabilizing: this.#today() });
      this.#log(project, { id }, "state", "Stabilizing", "Stabilizing");
    });
    this.record(`${project}/${n}`, "version added");
    return this.show(project, n);
  }

  /** Changes number, goal or target, whichever are given. */
  set(project, number, { number: to, goal, target }) {
    const versions = this.#versions(project), v = this.#unreleased(versions, number), fields = {};
    if (to !== undefined && parseNumber(to) !== v.number) {
      fields.number = this.#free(versions, to);
      const patch = n => typeOf(n) === "patch";
      if (isRunning(v) && patch(fields.number) !== patch(v.number)) throw refuse(`${v.number} is ${v.state}; a patch and a minor or major follow different rules, so it cannot become ${fields.number}`);
    }
    if (goal !== undefined) fields.goal = String(goal ?? "").trim();
    if (target !== undefined) fields.target = checkDate(target, "target");
    if (Object.keys(fields).length) {
      this.store.update(project, v.id, fields);
      this.record(`${project}/${v.number}`, Object.entries(fields).map(([k, x]) => x ? `${k}: ${x}` : `${k} removed`).join(", "));
    }
    return this.show(project, fields.number ?? v.number);
  }

  /** Removes a Planned version; its epics stay, in no version. */
  remove(project, number) {
    const v = this.#find(this.#versions(project), number);
    if (v.state !== "Planned") throw refuse(`${v.number} is ${v.state}; only a Planned version can be removed`);
    this.store.remove(project, v.id);
    this.record(`${project}/${v.number}`, "version removed");
  }

  /** Puts an epic in a version, out of the one it was in; a parked or closed epic is opened again first.
   *  `fix` or a `reason` answers the question a running version or a patch asks. Returns {number, planned}: planned when the epic went back to Planned. */
  join(project, number, epicId, { fix = false, reason = "" } = {}) {
    const all = this.#load(project), v = this.#unreleased(all.versions, number), epic = this.#epic(all, project, epicId);
    const from = all.versions.find(x => x.id === epic.version) ?? null, open = epicIsOpen(epic);
    if (from?.state === "Released") throw refuse(`${epicId} went out with ${from.number}, which no longer changes`);
    if (from === v && open) throw refuse(`${epicId} is already in ${v.number}`);
    const asked = from !== v && asks(v, { kind: "epic", epic });
    const adds = all.tasks.filter(t => t.epic === epicId && tabOf(t.state) === "open").length;
    if (asked) this.#answered(all, v, project, { ref: epicId, name: epic.name, adds }, fix, reason);
    let planned = false;
    this.store.atomic(() => {
      if (!open) this.act.reopen(project, epicId);
      if (from !== v) this.#place(project, epic, from, v);
      if (asked || (isRunning(v) && from !== v)) this.#log(project, v, !asked || fix ? "fix" : "feature", epicId, !asked || fix ? `${epic.name} joined as a fix` : `${epic.name} joined: ${reason.trim()}`);
      planned = open && this.#settle(project, epic, v, all.versions);
    });
    this.record(`${project}/${epicId}`, `joined ${v.number}`);
    return { number: v.number, planned };
  }

  /** Takes an epic out of its version, into none. Returns {planned}. */
  leave(project, number, epicId) {
    const all = this.#load(project), v = this.#unreleased(all.versions, number), epic = this.#epic(all, project, epicId);
    if (epic.version !== v.id) throw refuse(`${epicId} is not in ${v.number}`);
    let planned = false;
    this.store.atomic(() => {
      this.#place(project, epic, v, null);
      planned = this.#settle(project, epic, null, all.versions);
    });
    this.record(`${project}/${epicId}`, `left ${v.number}`);
    return { planned };
  }

  /** Puts an epic in the version `number`, or with an empty one in none: the epic's Version field. Returns {warning}. */
  place(project, epicId, number, answer) {
    const all = this.#load(project), from = all.versions.find(v => v.id === this.#epic(all, project, epicId).version);
    const to = String(number ?? "").trim() && parseNumber(number);
    if (to === (from?.number ?? "")) return { warning: null };
    const { planned } = to ? this.join(project, to, epicId, answer) : this.leave(project, from.number, epicId);
    return { warning: planned ? `${epicId} is back to Planned: it is in no version that runs.` : null };
  }

  /** Moves a version to a state. A lock needs every outsider in `join` or `wait`; a step back needs a reason, and so does a
   *  release with unmet checks. Returns {number, state, openFeatures, merge}: merge names the branch a released patch leaves to merge. */
  setState(project, number, to, { join = [], wait = [], reason = "" } = {}) {
    check(VERSION_STATES, to, "state");
    const all = this.#load(project), v = this.#find(all.versions, number), why = String(reason ?? "").trim();
    const { back } = stateMove(v, to, all.versions.filter(x => x !== v), why);
    const out = to === "Locked" && !back ? this.#outsidersAnswered(all, v, join, wait) : [];
    const around = to === "Released" ? this.#shipped(all, v, why) : null;
    const fields = { state: to };
    if (back) for (const s of VERSION_STATES.slice(VERSION_STATES.indexOf(to) + 1)) if (STATE_DATES[s]) fields[STATE_DATES[s]] = null;
    if (!back && STATE_DATES[to]) fields[STATE_DATES[to]] = this.#today();
    if (around) fields.around = around;
    this.store.atomic(() => {
      this.store.update(project, v.id, fields);
      for (const e of out) {
        if (join.includes(e.id)) this.#place(project, e, all.versions.find(x => x.id === e.version) ?? null, v);
        else if (e.status === "Active") this.act.setPlanned(project, e.id);
      }
      this.#log(project, v, back ? "back" : "state", to, back ? `Back to ${to}: ${why}` : `${to}`);
      if (around) this.#log(project, v, "around", to, `Shipped around: ${around}`);
    });
    this.record(`${project}/${v.number}`, `state ${v.state} → ${to}${why ? `: ${why}` : ""}`);
    const openFeatures = openTasksOf(v, all.epics, all.tasks).filter(t => t.type === "task").map(t => t.id);
    return { number: v.number, state: to, openFeatures, merge: to === "Released" && typeOf(v.number) === "patch" ? cutFrom(v.number) : null };
  }

  /** Puts a refused idea in the next version, made when there is none: an epic joins it, a task goes in its epic "Ideas from <number>". */
  later(project, number, { epic = null, task = null }) {
    const all = this.#load(project), v = this.#unreleased(all.versions, number);
    if (epic) this.#epic(all, project, epic);
    if (!epic && !task?.title?.trim()) throw new Error("later needs an epic or a task with a title");
    const known = this.#next(all.versions, v), to = known?.number ?? this.#freeMinor(all.versions, v);
    return this.store.atomic(() => {
      if (!known) this.add(project, { number: to });
      if (epic) { this.join(project, to, epic); return { number: to, epic, task: null }; }
      const name = `Ideas from ${v.number}`, now = this.#load(project), next = this.#find(now.versions, to);
      let home = now.epics.find(e => e.version === next.id && e.name === name && epicIsOpen(e))?.id;
      if (!home) {
        home = this.act.addEpic(project, name);
        this.store.setEpicVersion(project, home, next.id);
      }
      const { fix, reason, ...input } = task;
      return { number: to, epic: home, task: this.act.addTask({ ...input, project, epic: home }).id };
    });
  }

  /** Throws when `epic` ({id, name, game, version}) may not be set Active because a minor or major it is not in runs. */
  guardActive(project, epic) {
    if (!this.#on(project) || exempt(epic)) return;
    const versions = this.store.all(project), holder = versions.find(holds);
    if (!holder || versions.some(v => v.id === epic.version && isRunning(v))) return;
    throw refuse(`${epic.id} is not set Active: ${holder.number} is ${holder.state}, and it is not in it. Let it join ${holder.number}, or wait for the release.`);
  }

  /** Asks about a task about to be added to a Stabilizing version or a patch; a campaign's tasks are marketing and pass. Returns log(taskId), to call once the task is written. */
  guardTask(project, epic, task, { fix = false, reason = "" } = {}) {
    const v = this.#on(project) && epic.version && !epic.game ? this.store.all(project).find(x => x.id === epic.version) : null;
    if (!v || v.state === "Released" || !asks(v, { kind: "task", epic, task })) return () => {};
    this.#answered(this.#load(project), v, project, { ref: epic.id, name: task.title, adds: 1 }, fix, reason);
    return id => this.#log(project, v, fix ? "fix" : "feature", id, fix ? `${task.title} added as a fix` : `${task.title} added: ${reason.trim()}`);
  }

  /** Passes when the question has an answer; else throws it with the warning a feature gets. */
  #answered(all, v, project, what, fix, reason) {
    if (fix || String(reason ?? "").trim()) return;
    const next = this.#next(all.versions, v)?.number ?? this.#freeMinor(all.versions, v);
    const warning = lateWarning({ number: v.number, ...what, daysLeft: daysLeft(v, this.#today()), tasksLeft: openTasksOf(v, all.epics, all.tasks).length, added: featuresAdded(this.store.log(project, v.id)), next, locked: isRunning(v) });
    const asked = question({ number: v.number, state: v.state, name: what.name });
    throw refuse(`${asked}\n${warning.title}. ${warning.text}`, { ask: "fix-or-feature", facts: { number: v.number, state: v.state, next, ref: what.ref, name: what.name, question: asked, ...warning } });
  }

  #outsidersAnswered(all, v, join, wait) {
    const out = outsiders(all.epics, all.tasks, all.versions, v.id), ids = new Set(out.map(e => e.id));
    const stray = [...join, ...wait].find(id => !ids.has(id));
    if (stray) throw refuse(`${stray} is not an Active epic outside ${v.number}`);
    const both = join.find(id => wait.includes(id));
    if (both) throw refuse(`${both} cannot both join and wait`);
    const left = out.filter(e => !join.includes(e.id) && !wait.includes(e.id));
    if (left.length) throw refuse(`Before ${v.number} is locked, each of these joins it or waits: ${left.map(e => `${e.id} ${e.name}`).join("; ")}`, { ask: "outsiders", facts: { number: v.number, outsiders: out } });
    return out.map(o => all.epics.find(e => e.id === o.id));
  }

  /** The reason to ship around unmet checks, or null when all are met; refused without one. */
  #shipped(all, v, why) {
    const list = shipChecklist(v, all.epics, all.tasks, all.versions), unmet = list.filter(c => !c.ok);
    if (!unmet.length) return null;
    if (!why) throw refuse(`${v.number} is not ready to ship: ${unmet.map(c => c.label).join("; ")}. Releasing it anyway needs a reason.`, { ask: "ship", facts: { number: v.number, checklist: list } });
    return why;
  }

  /** Writes which version the epic is in, and logs its leaving a running one. */
  #place(project, epic, from, to) {
    this.store.setEpicVersion(project, epic.id, to?.id ?? null);
    if (from && isRunning(from)) this.#log(project, from, "left", epic.id, to ? `${epic.name} moved to ${to.number}` : `${epic.name} left`);
  }

  /** An Active epic that ends in no running version while a minor or major runs goes back to Planned. */
  #settle(project, epic, version, versions) {
    if (epic.status !== "Active" || exempt(epic) || (version && isRunning(version)) || !versions.some(holds)) return false;
    this.act.setPlanned(project, epic.id);
    return true;
  }

  #log(project, v, kind, ref, text) { this.store.addLog(project, v.id, { at: stamp(this.now()), kind, ref, text }); }

  /** The lowest Planned minor or major above `v`, or null: a patch takes no features. */
  #next(versions, v) {
    return versions.filter(x => x.state === "Planned" && typeOf(x.number) !== "patch" && compareNumbers(x.number, v.number) > 0)
      .sort((a, b) => compareNumbers(a.number, b.number))[0] ?? null;
  }

  #freeMinor(versions, v) {
    let n = nextMinor(v.number);
    while (versions.some(x => x.number === n)) n = nextMinor(n);
    return n;
  }

  #free(versions, number) {
    const n = parseNumber(number);
    if (versions.some(v => v.number === n)) throw refuse(`There is already a version ${n}`);
    return n;
  }

  #find(versions, number) {
    const n = parseNumber(number), v = versions.find(x => x.number === n);
    if (!v) throw new Error(`No version ${n}`);
    return v;
  }

  #unreleased(versions, number) {
    const v = this.#find(versions, number);
    if (v.state === "Released") throw refuse(`${v.number} is Released and no longer changes`);
    return v;
  }

  #epic(all, project, epicId) {
    const epic = all.epics.find(e => e.id === epicId);
    if (!epic) throw new Error(`No epic ${epicId} in ${project}`);
    return epic;
  }

  #versions(project) {
    if (!this.store) throw new Error("This board keeps no versions");
    this.requireOn(project);
    return this.store.all(project);
  }

  #load(project, loaded = null) {
    const { epics, tasks } = loaded ?? loadTasks(this.source, project, false);
    return { versions: this.#versions(project), epics, tasks };
  }

  #on(project) { return Boolean(this.store) && this.source.projects().find(p => p.id === project)?.versions !== false; }
  #today() { return stamp(this.now()).slice(0, 10); }
}

/** Campaigns and the rolling bug epic run beside any version. */
const exempt = epic => Boolean(epic.game) || isRolling(epic);
