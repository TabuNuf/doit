// MediaCli: `doit media add|list|rename|check|location`, over the MediaLibrary. `openFile(path)` gives the file's stream.

import { placeLine } from "../domain/mediaUses.js";

const USAGE = "Usage: doit media add <project> <file> [--name <name>] | doit media list [<project>] | doit media rename <project>/<file> <name> | doit media check [<project>] | doit media location [<folder>]";

export class MediaCli {
  constructor(library, print, openFile) {
    this.library = library;
    this.print = print;
    this.openFile = openFile;
  }

  /** `add` returns a promise; the rest are done at once. */
  media(pos, flags) {
    if (!this.library) throw new Error("Media is not available here");
    const [sub, arg, file] = pos;
    if (sub === "add") return this.#add(need(arg, "project"), need(file, "file"), flags.name);
    if (sub === "list") return this.#list(arg);
    if (sub === "rename") return this.#rename(need(arg, "<project>/<file>"), need(file, "new name"));
    if (sub === "check") return this.#check(arg);
    if (sub === "location") return this.#location(arg);
    throw new Error(USAGE);
  }

  async #add(project, file, wanted) {
    const own = file.split("/").pop();
    const ext = own.lastIndexOf(".") > 0 ? own.slice(own.lastIndexOf(".")) : "";
    // A --name without an extension keeps the file's, so its kind is not lost.
    const name = !wanted ? own : wanted.toLowerCase().endsWith(ext.toLowerCase()) ? wanted : wanted + ext;
    const stream = this.openFile(file);
    try {
      this.print((await this.library.add(project, name, stream)).markdown);
    } finally {
      stream.destroy();
    }
  }

  #list(project) {
    const files = this.library.list(project);
    if (!files.length) return this.print("No files.");
    for (const f of files) this.print(`${f.ref}  ${f.kind}  ${size(f.size)}`);
  }

  #rename(ref, name) {
    const done = this.library.rename(ref, name);
    this.print(`${done.from} is now ${done.ref}`);
    for (const p of done.changed) this.print(`  changed ${placeLine(p)}`);
    for (const p of done.left) this.print(`  left ${placeLine(p)} (Standard/ is never written)`);
    this.#notSearched(done.skipped);
  }

  #check(project) {
    const { missing, unused, skipped } = this.library.check(project);
    for (const m of missing) {
      this.print(`missing ${m.ref}`);
      for (const p of m.places) this.print(`  in ${placeLine(p)}`);
    }
    for (const f of unused) this.print(`unused ${f.ref}  ${size(f.size)}`);
    this.#notSearched(skipped);
    if (!missing.length && !unused.length) this.print("Nothing missing or unused.");
    if (missing.length) throw new Error(`${missing.length} missing ${missing.length === 1 ? "file" : "files"}`);
  }

  #notSearched(projects) {
    for (const id of projects) this.print(`not searched: the docs folder of ${id} is not there`);
  }

  #location(folder) {
    if (folder === undefined) {
      const at = this.library.location();
      return this.print(`${at.folder}  (${at.state})`);
    }
    const at = this.library.setLocation(folder);
    const n = this.library.list().length, { found, missing } = this.library.summary();
    const refs = found === undefined ? "" : `, ${found} referenced ${found === 1 ? "file" : "files"} found, ${missing} missing`;
    this.print(`Library is now ${at.folder}: ${n} ${n === 1 ? "file" : "files"} listed${refs}`);
  }
}

function size(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  let n = bytes / 1024, unit = "KB";
  for (const next of ["MB", "GB"]) if (n >= 1024) { n /= 1024; unit = next; }
  return `${n.toFixed(1)} ${unit}`;
}

function need(v, what) {
  if (v === undefined || v === "") throw new Error(`Missing ${what}`);
  return v;
}
