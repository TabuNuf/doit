// MediaCli: `doit media add|list|location`, over the MediaLibrary. `openFile(path)` gives the file's stream.

const USAGE = "Usage: doit media add <project> <file> [--name <name>] | doit media list [<project>] | doit media location [<folder>]";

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

  #location(folder) {
    if (folder === undefined) {
      const at = this.library.location();
      return this.print(`${at.folder}  (${at.state})`);
    }
    const at = this.library.setLocation(folder);
    const n = this.library.list().length;
    this.print(`Library is now ${at.folder}: ${n} ${n === 1 ? "file" : "files"} listed`);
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
