// Board: the one facade the CLI and the server use. It knows the rules, not the files.
//
// The source it is given (the store's port) provides:
//   projects(), addProject({name, path, docs}), setStarred(projectId, bool) (a star pins it to the page's top bar), setKind(projectId, kind), setMarketed(projectId, bool), setVersions(projectId, bool), settings(), saveSettings(partial),
//   load(projectId, {archived}) -> {epics, files: Map<id, fields>, archivedIds: Set<id>},
//   writeTask(projectId, task), addLine(projectId, epicId, line),
//   closedEpics(projectId) -> [{id, name, status, closed, done, total}] for Epics/Completed/, closed "YYYY-MM-DD" or null;
//   load() epics carry completed, parked, archivedOn, brief, created, createdEstimated, deadline. The epic writes go through EpicDesk (epicDesk.js).
// `subscribe(listener)`: a listener gets a plain fact when a task with a contact is done (the root hands it to Outreach).
// `record(ref, what)` is told every change to a task in words (the activity log); the root hands it in.

import { EFFORTS, parseRef, matchesState } from "./task.js";
import { archiveReason, stamp, checkKind, checkMarketed, checkVersions, DEFAULT_KEEP_DAYS } from "./rules.js";
import { TaskDesk } from "./taskDesk.js";
import { EpicDesk } from "./epicDesk.js";
import { VersionDesk } from "./versionDesk.js";
import { FixesDesk } from "./fixesDesk.js";
import { loadTasks } from "./taskLoader.js";
import { boardView } from "./boardView.js";
import { readCommits } from "./versionCommits.js";

export class Board {
  /** `versions` is the versions port (SqliteVersions); a board without one keeps no versions. `git` reads commits (GitLog). */
  constructor(source, now = () => new Date(), record = () => {}, versions = null, git = null) {
    this.source = source;
    this.git = git;
    this.now = now;
    this.record = record;
    this.tasks = new TaskDesk(source, now, record, (...late) => this.versions.guardTask(...late));
    this.epics = new EpicDesk(source, now, record, (task, what) => this.tasks.write(task, what), (project, epic) => this.versions.guardActive(project, epic), (project, epic) => versions && this.fixes.guardStays(project, epic));
    const reopen = (project, epicId) => this.moveEpic(project, epicId, "open"), addEpic = (project, name) => this.epics.add(project, name, "Planned");
    this.fixes = new FixesDesk(source, versions, record, {
      addEpic, reopen,
      addTask: (input, how) => this.tasks.add(input, how),
      addVersion: (project, number) => this.versions.add(project, { number }),
      log: (project, version, kind, ref, text) => versions.addLog(project, version.id, { at: stamp(this.now()), kind, ref, text }),
      closeEpic: (project, epicId) => this.closeEpic(project, epicId),
      getTask: ref => this.get(ref),
      write: (task, what) => this.tasks.write(task, what),
      archive: (task, reason) => this.tasks.archive(task, reason),
    });
    this.versions = new VersionDesk(source, versions, now, record, {
      reopen, addEpic,
      setPlanned: (project, epicId) => this.epics.setHeader(project, epicId, "Status", "Planned"),
      addTask: input => this.tasks.add(input),
      makeFixes: (project, version) => this.fixes.ensure(project, version),
      renumberFixes: (project, version, number) => this.fixes.renumber(project, version, number),
      dropFixes: (project, version) => this.fixes.drop(project, version),
      releaseFixes: (project, version) => this.fixes.release(project, version),
    });
  }

  projects() { return this.source.projects(); }
  starProject(id, starred) { this.#requireProject(id); return this.source.setStarred(id, Boolean(starred)); }
  setProjectMarketed(id, marketed) { this.#requireProject(id); return this.source.setMarketed(id, checkMarketed(marketed)); }
  /** Turning versions off is refused while one is running; nothing of them is deleted. */
  setProjectVersions(id, on) {
    this.#requireProject(id);
    const value = checkVersions(on);
    if (!value) this.versions.checkOff(id);
    const project = this.source.setVersions(id, value);
    if (value) this.fillFixes([id]);
    return project;
  }
  /** Gives every unreleased version its Fixes epic, in projects that use versions; the server runs it at start. */
  fillFixes(ids = this.projects().map(p => p.id)) {
    if (!this.versions.store) return;
    for (const p of this.projects()) if (ids.includes(p.id) && p.versions !== false) this.fixes.fill(p.id);
  }
  setProjectKind(id, kind) { this.#requireProject(id); return this.source.setKind(id, checkKind(kind)); }

  /** Calls the listener with a plain fact when a task with a contact is done; returns the unsubscribe. */
  subscribe(listener) { return this.tasks.subscribe(listener); }
  settings() { return { keepCompletedDays: DEFAULT_KEEP_DAYS, ...this.source.settings() }; }

  setKeepDays(days) {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 90) throw new Error("Keep days must be a whole number from 1 to 90");
    this.source.saveSettings({ keepCompletedDays: n });
  }

  addProject(input) {
    if (!input.name || !input.name.trim()) throw new Error("A project needs a name");
    if (!input.path || !input.path.trim()) throw new Error("A project needs a folder");
    return this.source.addProject({ name: input.name.trim(), path: input.path.trim(), docs: (input.docs || "Docs").trim() });
  }

  /** Archives what is past its deadline or past the completed retention. Returns how many. */
  sweep(projectIds) { return this.sweepTasks(projectIds).length; }
  /** The sweep, returning the refs it archived. */
  sweepTasks(projectIds = this.projects().map(p => p.id)) {
    const today = stamp(this.now()).slice(0, 10);
    const keep = this.settings().keepCompletedDays;
    const swept = [];
    for (const id of projectIds) {
      for (const task of this.#load(id, false).tasks) {
        const reason = archiveReason(task, today, keep);
        if (!reason) continue;
        this.tasks.archive(task, reason);
        swept.push(`${id}/${task.id}`);
      }
    }
    return swept;
  }

  /** One epic's document as text, for reading. Any epic, parked and completed ones too. */
  epicDocument(project, epicId) { this.#requireProject(project); return this.epics.document(project, epicId); }
  /** An epic's text (or one section of it), written whole, by section or appended to (EpicDesk). */
  epicText(project, epicId, name) { this.#requireProject(project); return this.epics.text(project, epicId, name); }
  setEpicText(project, epicId, text, name) { this.#requireProject(project); this.epics.setText(project, epicId, text, name); }
  appendEpicText(project, epicId, name, line) { this.#requireProject(project); this.epics.appendText(project, epicId, name, line); }

  /** Archives the epic's done tasks and completes it; archived also writes its Archived line. Returns how many tasks. */
  closeEpic(project, epicId, archived = false) { this.#requireProject(project); return this.epics.close(project, epicId, archived); }
  /** Moves an epic to open, parked, completed or archived. Returns {moved, restoredTasks, archivedTasks}. */
  moveEpic(project, epicId, to) { this.#requireProject(project); return this.epics.move(project, epicId, to, this.settings().keepCompletedDays); }

  /** Everything the board page shows for one project or "all", with each project's page facts in `pages` and versions in `versions`. */
  view({ project = "all", archived = false, hidden = false } = {}) {
    const ids = this.#projectIds(project);
    this.sweep(ids);
    const today = stamp(this.now()).slice(0, 10), keep = this.settings().keepCompletedDays;
    const versionsOf = this.versions.store && ((id, loaded) => this.versions.list(id, loaded));
    const shown = boardView({ ids, source: this.source, load: (id, a) => this.#load(id, a), versionsOf, today, keep, archived, hidden });
    return { projects: this.projects(), settings: this.settings(), efforts: EFFORTS, ...shown };
  }

  /** Tasks matching a filter. state: open (default), active, backlog, done, archived or a single state. */
  list({ project = "all", epic, state = "open", owner } = {}) {
    const archived = state === "archived";
    const { tasks } = this.view({ project, archived, hidden: Boolean(epic) });
    return tasks.filter(t =>
      (!epic || t.epic === epic) &&
      (!owner || t.owner === owner) &&
      matchesState(t.state, state));
  }

  get(ref) { return this.tasks.get(this.#ref(ref)); }

  /** Files a quick fix, or moves a task, into a version's Fixes epic or the rolling bug epic (FixesDesk.file). */
  addFix(project, what) {
    this.#requireProject(project);
    if (what.version) this.versions.requireOn(project);
    return this.fixes.file(project, what);
  }

  /** Task writes (TaskDesk): each returns the task as written. */
  addTask(input) { this.#requireProject(input.project); return this.tasks.add(input); }
  update(ref, changes) { return this.tasks.update(this.#ref(ref), changes); }
  /** Moves a task into a section of the Open tab; TaskMover decides the rank and state. */
  move(ref, placement = {}) { return this.tasks.move(this.#ref(ref), placement); }
  comment(ref, who, text) { return this.tasks.comment(this.#ref(ref), who, text); }

  /** `options` is a status, or {status, game, event, brief} for a campaign (EpicDesk.add). */
  addEpic(project, name, options) { this.#requireProject(project); return this.epics.add(project, name, options); }
  /** setEpicProps: state, deadline and After, each optional, or version (a number, empty for none) alone; returns {warning}. setEpicStatus: Planned or Active for an open epic, Active held by the epic limit ({status, warning}); epicLimit reads what Active would meet (EpicDesk). */
  setEpicStatus(project, epicId, status) { this.#requireProject(project); return this.epics.setStatus(project, epicId, status); }
  setEpicProps(project, epicId, { version, fix, reason, ...props }) {
    this.#requireProject(project);
    if (version === undefined) return this.epics.setProps(project, epicId, props, this.settings().keepCompletedDays);
    // Set on its own, so a question about the version leaves nothing else half written.
    if (Object.keys(props).length) throw new Error("Set version on its own, apart from the other fields");
    return this.versions.place(project, epicId, version, { fix, reason });
  }
  epicLimit(project, epicId = null) { this.#requireProject(project); return this.epics.limit(project, epicId); }
  /** Writes one header line of an open epic and logs it (EpicDesk.setHeader). */
  setEpicHeader(project, epicId, key, value) { this.#requireProject(project); this.epics.setHeader(project, epicId, key, value); }

  /** The ref, once its project is known. */
  #ref(ref) { this.#requireProject(parseRef(ref).project); return ref; }

  /** Versions (VersionDesk): each checks the project, then passes on. A question or refusal is an error with status 409. */
  listVersions(project) { this.#versions(project).requireOn(project); return this.versions.list(project); }
  showVersion(project, number) { return this.#versions(project).show(project, number); }
  addVersion(project, fields) { return this.#versions(project).add(project, fields); }
  setVersion(project, number, fields) { return this.#versions(project).set(project, number, fields); }
  removeVersion(project, number) { this.#versions(project).remove(project, number); }
  joinVersion(project, number, epicId, answer) { return this.#versions(project).join(project, number, epicId, answer); }
  leaveVersion(project, number, epicId) { return this.#versions(project).leave(project, number, epicId); }
  setVersionState(project, number, to, options) { return this.#versions(project).setState(project, number, to, options); }
  laterVersion(project, number, what) { return this.#versions(project).later(project, number, what); }
  versionCommits(project, number) { return readCommits(this.git, this.showVersion(project, number), this.projects().find(p => p.id === project), () => this.#load(project, false).epics); }

  #versions(project) { this.#requireProject(project); return this.versions; }

  #load(projectId, archived) { return loadTasks(this.source, projectId, archived); }

  #projectIds(project) {
    if (project === "all") return this.projects().map(p => p.id);
    this.#requireProject(project);
    return [project];
  }

  #requireProject(id) {
    if (!this.projects().some(p => p.id === id)) throw new Error(`No project ${id}`);
  }
}
