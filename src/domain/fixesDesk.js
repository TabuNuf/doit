// FixesDesk: every version's epic for its quick fixes, `Fixes for <number>` (Design.md, Versions, The Fixes epic).
//
// Over the Board's source port (projects, load, epicText, writeEpicText, removeEpic) and the versions port. The flag `fixes` marks the epic, never its name.
// `act` holds what the Board lends it: addEpic(project, name) -> epicId, reopen(project, epicId).

import { epicIsOpen } from "./task.js";
import { refuse } from "./versionLookup.js";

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
    if (!epic.fixes || this.source.projects().find(p => p.id === project)?.versions === false) return;
    const v = this.store.all(project).find(x => x.id === epic.version);
    if (v && v.state !== "Released") throw refuse(`${epic.id} holds the fixes of ${v.number}; it stays open until ${v.number} is released`);
  }

  #of(project, version) {
    return this.source.load(project, { archived: false }).epics.find(e => e.fixes && e.version === version.id) ?? null;
  }
}
