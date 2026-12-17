// BoardImport: the read side of the board's old files (epic files, task files, the task archive), kept for
// import, check and `project add`. Reads the main checkout only, with its own folder scan; never writes.
// `load` gives what FileSource.load gave, each epic also carrying `text` (the file without its checklist
// and its Status, Closed and Archived lines) and `updated` (the file's modified time).

import fs from "node:fs";
import path from "node:path";
import { parseEpic, parseTaskFile } from "./markdown.js";
import { stamp } from "../domain/rules.js";

const EPIC_FILE = /^EPIC-\d+.*\.md$/;
const CHECKLIST = /^- \[[ xX]\] (T-\d+\.\d+) .*$/;

export class BoardImport {
  constructor(settingsFile) {
    this.settingsFile = settingsFile;
  }

  /** True when the project's Epics folder (or its Parked or Completed folder) holds an epic file. */
  hasEpicFiles(projectId) {
    return this.#epicFiles(this.#dirs(projectId)).length > 0;
  }

  load(projectId, { archived }) {
    const dirs = this.#dirs(projectId);
    const epics = [];
    for (const { file, completed, parked } of this.#epicFiles(dirs)) {
      const text = fs.readFileSync(file, "utf8");
      const epic = parseEpic(text);
      if (epic) epics.push({ ...epic, lines: firstOfEach(epic.lines), completed, parked, text: bodyOf(text), updated: stamp(fs.statSync(file).mtime) });
    }
    const files = new Map(), archivedIds = new Set();
    for (const id of names(dirs.tasks)) files.set(id, parseTaskFile(fs.readFileSync(path.join(dirs.tasks, id + ".md"), "utf8")));
    for (const id of names(dirs.archive)) {
      archivedIds.add(id);
      if (archived) files.set(id, parseTaskFile(fs.readFileSync(path.join(dirs.archive, id + ".md"), "utf8")));
    }
    return { epics, files, archivedIds };
  }

  #dirs(projectId) {
    const p = this.settingsFile.read().projects.find(x => x.id === projectId);
    if (!p) throw new Error(`No project ${projectId}`);
    const docs = path.join(p.path, p.docs);
    return { epics: path.join(docs, "Epics"), tasks: path.join(docs, "Epics", "Tasks"), archive: path.join(docs, "Archive", "Tasks") };
  }

  /** Epic files in Epics/, Parked/ and Completed/; a sibling .notes.md and any file of another name is skipped. */
  #epicFiles(dirs) {
    const out = [];
    const scan = (dir, completed, parked) => {
      for (const n of listDir(dir)) if (EPIC_FILE.test(n) && !n.endsWith(".notes.md")) out.push({ file: path.join(dir, n), completed, parked });
    };
    scan(dirs.epics, false, false);
    scan(path.join(dirs.epics, "Parked"), false, true);
    scan(path.join(dirs.epics, "Completed"), true, false);
    return out;
  }
}

/** The epic text as the database keeps it: no checklist lines (the tasks are rows) and no Status, Closed or Archived line. */
function bodyOf(text) {
  const seen = new Set();
  // A second line with the same task id is kept as text: it is a note, and the task is the first line.
  let out = text.split("\n").filter(r => {
    const id = CHECKLIST.exec(r)?.[1];
    if (!id || seen.has(id)) return true;
    seen.add(id);
    return false;
  }).join("\n");
  for (const key of ["Status", "Closed", "Archived"]) out = out.replace(new RegExp(`^${key}:.*\\n?`, "m"), "");
  return out.replace(/(^## Tasks\n)([\s\S]*?)(?=^## |(?![\s\S]))/m, (m, head, body) => head + (body.trim() ? body : "\n"));
}

/** One line per task id: the first, as the board has always shown it. */
function firstOfEach(lines) {
  const seen = new Set();
  return lines.filter(l => !seen.has(l.id) && seen.add(l.id));
}

function listDir(dir) {
  try { return fs.readdirSync(dir).sort(); } catch { return []; }
}

function names(dir) {
  return listDir(dir).filter(n => /^T-\d+\.\d+\.md$/.test(n)).map(n => n.slice(0, -3));
}
