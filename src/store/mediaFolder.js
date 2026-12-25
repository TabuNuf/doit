// MediaFolder: the MediaLibrary's port on disk. One folder per project id, at the place the
// `mediaFolder` setting names, else the default the root gives.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MediaError } from "../domain/media.js";

/** Start of the name of a file still being copied in; watchers pass these over. */
export const TEMP_PREFIX = ".doit-add-";
const CHUNK = 64 * 1024;
let adds = 0;

const isFolder = dir => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };

export class MediaFolder {
  constructor(settingsFile, defaultRoot) {
    this.settingsFile = settingsFile;
    this.defaultRoot = defaultRoot;
  }

  root() { return this.settingsFile.read().mediaFolder || this.defaultRoot; }

  state() {
    if (isFolder(this.root())) return "ready";
    return this.settingsFile.read().mediaFolder ? "offline" : "empty";
  }

  /** Points the library at an existing folder; nothing is moved. */
  setRoot(folder) {
    if (!String(folder).trim()) throw new MediaError("A folder is needed");
    const dir = path.resolve(String(folder).replace(/^~(?=\/|$)/, os.homedir()));
    if (!isFolder(dir)) throw new MediaError(`No folder ${dir}`);
    this.settingsFile.write({ ...this.settingsFile.read(), mediaFolder: dir });
  }

  list(project) {
    const dir = path.join(this.root(), project);
    if (!isFolder(dir)) return [];
    const out = [];
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(".")) continue;
      try { out.push({ name, size: fs.statSync(this.locate(project, name)).size }); } catch { /* a folder, or a link out of the library */ }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  }

  /** The file's path, followed through links and checked to stay inside the library. */
  locate(project, name) {
    const state = this.state();
    if (state === "offline") throw new MediaError(`Library offline: ${this.root()}`, 404);
    const file = path.join(this.root(), project, name);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new MediaError(`Missing from the library: ${project}/${name}`, 404);
    this.#checkInside(file);
    return file;
  }

  /** Gives a file a new name, never over another; a change of case alone is a rename too. */
  rename(project, from, to) {
    const dir = path.join(this.root(), project);
    this.#checkInside(dir);
    const source = path.join(dir, from), target = path.join(dir, to);
    const inUse = () => new MediaError(`The name is in use: ${to}`);
    const was = fs.lstatSync(source), there = fs.lstatSync(target, { throwIfNoEntry: false });
    if (there) {
      // The disk may ignore case, so the target can be the file itself under its old name.
      const same = there.ino === was.ino && there.dev === was.dev && !fs.readdirSync(dir).includes(to);
      if (!same) throw inUse();
      fs.renameSync(source, target);
    } else if (was.isSymbolicLink()) fs.renameSync(source, target);
    else if (!this.#take(source, target)) throw inUse();
  }

  /** Copies the chunks into a temp file, then gives it a free name; a failure leaves nothing. */
  async add(project, name, stream) {
    const state = this.state(), root = this.root();
    if (state === "offline") throw new MediaError(`Library offline: ${root}`, 404);
    const made = [];
    if (state === "empty") { fs.mkdirSync(root, { recursive: true }); made.push(root); }
    const dir = path.join(root, project);
    const tmp = path.join(dir, `${TEMP_PREFIX}${process.pid}-${Date.now()}-${++adds}`);
    try {
      // Not recursive: a library that vanished meanwhile is never made again.
      try { fs.mkdirSync(dir); made.push(dir); } catch (e) { if (e.code !== "EEXIST") throw e; }
      this.#checkInside(dir);
      const handle = await fs.promises.open(tmp, "wx");
      try { for await (const chunk of stream) await handle.writeFile(chunk); } finally { await handle.close(); }
      const used = await this.#claim(tmp, dir, name);
      const settings = this.settingsFile.read();
      if (!settings.mediaFolder) this.settingsFile.write({ ...settings, mediaFolder: root });
      return used;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      for (const d of made.reverse()) try { fs.rmdirSync(d); } catch { /* not empty */ }
      throw e;
    }
  }

  #checkInside(file) {
    if (!fs.realpathSync(file).startsWith(fs.realpathSync(this.root()) + path.sep)) throw new MediaError(`Path must be inside the library: ${file}`);
  }

  /** Moves `tmp` to `name`, `name-2` and so on, never over a file; the same bytes keep the file there is. */
  async #claim(tmp, dir, name) {
    const ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? name : `${stem}-${n}${ext}`;
      const target = path.join(dir, candidate);
      if (this.#take(tmp, target)) return candidate;
      if (await sameBytes(tmp, target)) {
        fs.rmSync(tmp);
        // The disk may ignore case: the reference uses the name as it is written there.
        const names = fs.readdirSync(dir);
        return names.includes(candidate) ? candidate : names.find(f => f.toLowerCase() === candidate.toLowerCase()) ?? candidate;
      }
    }
  }

  #take(tmp, target) {
    try {
      fs.linkSync(tmp, target);
      fs.rmSync(tmp);
      return true;
    } catch (e) {
      if (e.code === "EEXIST") return false;
    }
    // A disk without hard links: claim the name with an empty file, then rename over it.
    try { fs.closeSync(fs.openSync(target, "wx")); } catch (e) { if (e.code === "EEXIST") return false; throw e; }
    try { fs.renameSync(tmp, target); } catch (e) { fs.rmSync(target, { force: true }); throw e; }
    return true;
  }
}

/** Compares two files a chunk at a time, since videos do not fit in memory. */
async function sameBytes(a, b) {
  const [sa, sb] = [fs.statSync(a), fs.statSync(b)];
  if (!sb.isFile() || sa.size !== sb.size) return false;
  const one = await fs.promises.open(a), two = await fs.promises.open(b);
  try {
    const x = Buffer.alloc(CHUNK), y = Buffer.alloc(CHUNK);
    for (let at = 0; at < sa.size; at += CHUNK) {
      const n = await fill(one, x, at), m = await fill(two, y, at);
      if (n !== m || !x.subarray(0, n).equals(y.subarray(0, m))) return false;
    }
    return true;
  } finally {
    await one.close();
    await two.close();
  }
}

async function fill(handle, buffer, at) {
  let got = 0;
  while (got < buffer.length) {
    const { bytesRead } = await handle.read(buffer, got, buffer.length - got, at + got);
    if (!bytesRead) break;
    got += bytesRead;
  }
  return got;
}
