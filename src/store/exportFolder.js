// ExportFolder: BoardExport's port on disk. Lists the files of a docs folder and writes the export: all of it into a
// temp folder beside the target, then renamed, so a failure leaves nothing.

import fs from "node:fs";
import path from "node:path";
import { MediaError } from "../domain/media.js";

const inside = (file, folder) => file === folder || file.startsWith(folder.endsWith(path.sep) ? folder : folder + path.sep);

/** The real path, also of a place that does not exist yet: the part that does, followed, plus the rest. */
function real(file) {
  const rest = [];
  for (let at = path.resolve(file); ; at = path.dirname(at)) {
    try { return path.join(fs.realpathSync.native(at), ...rest); } catch { /* not there yet */ }
    if (path.dirname(at) === at) return path.resolve(file);
    rest.unshift(path.basename(at));
  }
}

export class ExportFolder {
  /** `protectedFolders()` gives the folders the target may not be in or hold. */
  constructor(protectedFolders) { this.protectedFolders = protectedFolders; }

  /** The target's real path; refused unless it is new or empty, and clear of Doit's and the projects' folders. */
  check(target) {
    if (!String(target ?? "").trim()) throw new MediaError("A folder to export to is needed");
    const dest = real(target);
    for (const folder of this.protectedFolders()) {
      // Compared without case: the Mac's disk ignores it, and part of either path may not exist yet.
      const a = dest.toLowerCase(), b = real(folder).toLowerCase();
      if (inside(a, b)) throw new MediaError(`Export elsewhere: ${dest} is inside ${folder}`);
      if (inside(b, a)) throw new MediaError(`Export elsewhere: ${dest} holds ${folder}`);
    }
    const there = fs.statSync(dest, { throwIfNoEntry: false });
    if (there && (!there.isDirectory() || fs.readdirSync(dest).some(n => n !== ".DS_Store"))) throw new MediaError(`The folder must be new or empty: ${dest}`);
    if (!there && !fs.statSync(path.dirname(dest), { throwIfNoEntry: false })?.isDirectory()) throw new MediaError(`No folder ${path.dirname(dest)}`);
    return dest;
  }

  /** Every file of a project's docs folder but hidden ones; null when the folder is not there. A link is followed only
   *  to what lies inside the folder, the others are `leftOut`. */
  docsFiles(project) {
    const root = path.join(project.path, project.docs);
    if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) return null;
    const top = fs.realpathSync(root), files = [], leftOut = [];
    const walk = (rel, dir, above) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (e.name.startsWith(".")) continue;
        const p = rel ? `${rel}/${e.name}` : e.name;
        let file = path.join(dir, e.name), kind = e;
        if (e.isSymbolicLink()) {
          try { file = fs.realpathSync(file); kind = fs.statSync(file); } catch { leftOut.push(p); continue; }
          const hidden = path.relative(top, file).split(path.sep).some(s => s.startsWith("."));
          // A link to a folder it lies in would never end.
          if (!inside(file, top) || hidden || above.has(file)) { leftOut.push(p); continue; }
        }
        if (kind.isDirectory()) walk(p, file, new Set([...above, file]));
        else if (kind.isFile()) files.push({ path: p, file });
      }
    };
    walk("", top, new Set([top]));
    return { files, leftOut };
  }

  read(file) { return fs.readFileSync(file, "utf8"); }

  write(dest, { texts, copies }) {
    const tmp = fs.mkdtempSync(path.join(path.dirname(dest), ".doit-export-"));
    const place = to => {
      const file = path.join(tmp, to);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      return file;
    };
    try {
      for (const { to, text } of texts) fs.writeFileSync(place(to), text, { flag: "wx" });
      for (const { to, from } of copies) fs.copyFileSync(from, place(to), fs.constants.COPYFILE_FICLONE | fs.constants.COPYFILE_EXCL);
      fs.chmodSync(tmp, 0o755);
      fs.rmSync(path.join(dest, ".DS_Store"), { force: true });
      // Takes the place of an empty folder; one filled meanwhile makes it fail.
      fs.renameSync(tmp, dest);
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      throw e;
    }
  }
}
