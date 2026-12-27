// ProjectList: the project list and app settings half of the Board's source port, over the settings file.
// Used by SqliteBoard; addProject only registers the project, the caller sets up its epics.

import os from "node:os";
import path from "node:path";

export class ProjectList {
  constructor(settingsFile) {
    this.settingsFile = settingsFile;
  }

  projects() { return this.settingsFile.read().projects; }

  settings() {
    const { projects, ...rest } = this.settingsFile.read();
    return rest;
  }

  saveSettings(partial) {
    this.settingsFile.write({ ...this.settingsFile.read(), ...partial });
  }

  /** Registers a project and returns it; its folder and epics are not touched. */
  addProject({ name, path: folder, docs }) {
    const root = path.resolve(folder.replace(/^~(?=$|\/)/, os.homedir()));
    const data = this.settingsFile.read();
    if (data.projects.some(p => p.path === root && p.docs === docs)) throw new Error(`${root} is already a project`);
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
    let id = base, i = 2;
    while (data.projects.some(p => p.id === id)) id = `${base}-${i++}`;
    const project = { id, name, path: root, docs };
    data.projects.push(project);
    this.settingsFile.write(data);
    return project;
  }

  /** Sets or clears a project's star (pinned to the top bar). */
  setStarred(projectId, starred) {
    return this.#changeProject(projectId, p => { if (starred) p.starred = true; else delete p.starred; });
  }

  /** Sets a project's kind (game, application, podcast), or clears it with "". */
  setKind(projectId, kind) {
    return this.#changeProject(projectId, p => { if (kind) p.kind = kind; else delete p.kind; });
  }

  /** Marks a project marketed (the default, stored as no key) or not marketed (`marketed: false`); its kind stays. */
  setMarketed(projectId, marketed) {
    return this.#changeProject(projectId, p => { if (marketed) delete p.marketed; else p.marketed = false; });
  }

  /** Turns a project's versions on (the default, stored as no key) or off (`versions: false`). */
  setVersions(projectId, on) {
    return this.#changeProject(projectId, p => { if (on) delete p.versions; else p.versions = false; });
  }

  #changeProject(projectId, change) {
    const data = this.settingsFile.read();
    const project = data.projects.find(p => p.id === projectId);
    if (!project) throw new Error(`No project ${projectId}`);
    change(project);
    this.settingsFile.write(data);
    return project;
  }
}
