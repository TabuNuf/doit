// MediaUses: who refers to a file of the library, and the rename that keeps every reference right.
// Its ports: `docs` with search() -> {files: [{project, path, text, standard}], skipped}, read and write;
// `board` with textUses(), replaceText(change) -> edits and restoreText(edits) -> the edits left as they are.

import { MediaError, mediaRefs, cleanName, checkMediaName } from "./media.js";

const nfc = s => s.normalize("NFC");
const decoded = s => { try { return decodeURIComponent(s); } catch { return s; } };
const extension = name => (name.lastIndexOf(".") < 0 ? "" : name.slice(name.lastIndexOf(".")));

/** The file in `names` a written name means: itself or percent-decoded, and only when neither is there, in another case. */
export function resolveName(names, written) {
  const forms = [nfc(written), nfc(decoded(written))];
  for (const fold of [s => s, s => s.toLowerCase()]) {
    for (const form of forms) {
      const hit = names.find(n => fold(nfc(n)) === fold(form));
      if (hit !== undefined) return hit;
    }
  }
}

/** The references in a text that `wanted` picks. */
export const findRefs = (text, wanted) => mediaRefs(text).filter(wanted);

/** The text with each picked reference written as `to`. */
export function replaceRefs(text, wanted, to) {
  return findRefs(text, wanted).reverse().reduce((out, r) => out.slice(0, r.at) + to + out.slice(r.at + r.ref.length), text);
}

/** A place as one line. */
export function placeLine({ project, kind, path, id, part, at }) {
  if (kind === "doc") return `${project} doc ${path}`;
  return `${project} ${kind} ${id}${part === "text" ? "" : ` ${part}`}${at ? ` ${at}` : ""}`;
}

const placeOf = t => (t.path !== undefined ? { project: t.project, kind: "doc", path: t.path }
  : { project: t.project, kind: t.kind, id: t.id, part: t.part, ...(t.at ? { at: t.at } : {}) });

/** One of each place. */
const distinct = places => [...new Map(places.map(p => [placeLine(p), p])).values()];

export class MediaUses {
  /** `folder` is the library's port and `projects()` the known ids. */
  constructor(folder, projects, docs, board) {
    this.folder = folder;
    this.projects = projects;
    this.docs = docs;
    this.board = board;
  }

  uses(ref) {
    const { project, name } = this.#parse(ref);
    const names = this.#names(project);
    const file = resolveName(names, name);
    const same = written => (file !== undefined ? resolveName(names, written) === file
      : resolveName(names, written) === undefined && resolveName([name], written) !== undefined);
    const wanted = r => r.project === project && same(r.name);
    return distinct(this.#texts().texts.filter(t => findRefs(t.text, wanted).length).map(placeOf));
  }

  /** `found` counts the files referred to; `skipped` names the projects whose docs folder is not there. */
  check(only) {
    const lists = new Map(this.projects().map(id => [id, this.folder.list(id)]));
    const used = new Set(), missing = new Map();
    const { texts, skipped } = this.#texts();
    for (const t of texts) {
      for (const r of mediaRefs(t.text)) {
        if (only !== undefined && r.project !== only) continue;
        const file = lists.has(r.project) ? resolveName(lists.get(r.project).map(f => f.name), r.name) : undefined;
        if (file !== undefined) { used.add(`media:${r.project}/${file}`); continue; }
        const ref = `media:${r.project}/${nfc(decoded(r.name))}`;
        if (!missing.has(ref)) missing.set(ref, []);
        missing.get(ref).push(placeOf(t));
      }
    }
    const unused = (only === undefined ? [...lists.keys()] : [only])
      .flatMap(id => lists.get(id).map(f => ({ ref: `media:${id}/${f.name}`, size: f.size })))
      .filter(f => !used.has(f.ref));
    return { missing: [...missing].map(([ref, places]) => ({ ref, places: distinct(places) })), unused, found: used.size, skipped };
  }

  /** board.db first (one transaction), then the documents, then the file; a failure puts back what was changed. */
  rename(ref, newName) {
    const { project, name } = this.#parse(ref);
    const names = this.#names(project);
    const from = resolveName(names, name);
    if (from === undefined) throw new MediaError(`Missing from the library: ${project}/${name}`, 404);
    const to = newNameFor(from, newName, names);
    const result = { ref: `media:${project}/${to}`, from: `media:${project}/${from}`, changed: [], left: [], skipped: [] };
    if (to === from) return result;
    const wanted = r => r.project === project && resolveName(names, r.name) === from;
    const swap = text => replaceRefs(text, wanted, result.ref);
    const { files, skipped } = this.docs.search();
    result.skipped = skipped;
    const written = [];
    let edits = [];
    try {
      edits = this.board.replaceText(swap);
      result.changed.push(...distinct(edits.map(placeOf)));
      for (const f of files) {
        if (!findRefs(f.text, wanted).length) continue;
        if (f.standard) { result.left.push(placeOf(f)); continue; }
        // Read again: the file may have been saved since the search.
        const before = this.docs.read(f.project, f.path);
        if (before === null || swap(before) === before) continue;
        this.docs.write(f.project, f.path, swap(before));
        written.push({ file: f, before, after: swap(before) });
        result.changed.push(placeOf(f));
      }
      this.folder.rename(project, from, to);
    } catch (e) {
      const stuck = this.#undo(written, edits);
      throw new MediaError(`Rename failed: ${e.message}. ${stuck.length ? `Put back all but ${stuck.join(", ")}` : "Everything was put back"}`, e.status);
    }
    return result;
  }

  /** Puts back what still holds what was written here; gives the places that could not be. */
  #undo(written, edits) {
    const stuck = [];
    for (const { file, before, after } of written.reverse()) {
      try {
        if (this.docs.read(file.project, file.path) !== after) throw new Error("changed since");
        this.docs.write(file.project, file.path, before);
      } catch { stuck.push(placeLine(placeOf(file))); }
    }
    try { stuck.push(...this.board.restoreText(edits).map(e => placeLine(placeOf(e)))); }
    catch { stuck.push(...edits.map(e => placeLine(placeOf(e)))); }
    return stuck;
  }

  #parse(ref) {
    const m = /^(?:media:)?([^/]+)\/(.+)$/.exec(String(ref ?? ""));
    if (!m) throw new MediaError("A file is named as <project>/<file>");
    return checkMediaName(m[1], m[2], this.projects());
  }

  #names(project) { return this.folder.list(project).map(f => f.name); }

  #texts() {
    const { files, skipped } = this.docs.search();
    return { texts: [...this.board.textUses(), ...files], skipped };
  }
}

/** The cleaned new name with the file's own extension, refused when another file has it. */
function newNameFor(from, wanted, names) {
  if (!String(wanted ?? "").trim()) throw new MediaError("A new name is needed");
  const clean = cleanName(String(wanted).trim()), own = extension(from), given = extension(clean);
  if (given && given.toLowerCase() !== own.toLowerCase()) throw new MediaError(`The extension stays ${own || "empty"}: ${clean}`);
  const to = clean.slice(0, clean.length - given.length) + own;
  if (names.some(n => n !== from && nfc(n).toLowerCase() === to.toLowerCase())) throw new MediaError(`The name is in use: ${to}`);
  return to;
}
