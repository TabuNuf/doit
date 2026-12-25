// MediaLibrary: the media facade the interfaces use. Names and references are decided here;
// the MediaFolder port does the I/O.
//
// The folder it is given provides root(), state() ("empty" | "ready" | "offline"), setRoot(folder),
// list(project) -> [{name, size}], add(project, name, stream) -> the name used, locate(project, name) -> path.

/** An error the interfaces turn into a status: 400 for a refusal, 404 for a missing file. */
export class MediaError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// The one list of extensions.
export const KINDS = {
  picture: ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"],
  video: ["mp4", "mov", "m4v", "webm"],
  pdf: ["pdf"],
  html: ["html", "htm", "xhtml", "xht"],
};
const LONGEST_STEM = 80;

function split(name) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? [name, ""] : [name.slice(0, dot), name.slice(dot)];
}

export function fileKind(name) {
  const ext = split(String(name))[1].slice(1).toLowerCase();
  return Object.keys(KINDS).find(kind => KINDS[kind].includes(ext)) ?? "other";
}

/** A file name that works inside a Markdown link: letters, digits, `.`, `_` and `-`, never hidden or empty. */
export function cleanName(input) {
  const name = String(input ?? "").normalize("NFC")
    .replace(/[^\p{L}\p{Nd}._-]/gu, "-").replace(/-+/g, "-").replace(/\.+$/, "");
  const [stem, ext] = split(name);
  const plain = name.startsWith(".") ? "" : [...stem.replace(/^-+|-+$/g, "")].slice(0, LONGEST_STEM).join("");
  return (plain || "file") + ext;
}

function checkProject(project, projects) {
  if (!projects.includes(project)) throw new MediaError(`No project ${project}`);
  return project;
}

/** A reference's two parts, refused when they could leave the project's folder. */
export function checkMediaName(project, name, projects) {
  checkProject(project, projects);
  if (typeof name !== "string" || !name) throw new MediaError("A file name is needed");
  if (/[/\\\0]/.test(name)) throw new MediaError(`A file name may not contain a slash: ${name}`);
  if (name.startsWith(".")) throw new MediaError(`A hidden file or ".." cannot be used: ${name}`);
  return { project, name };
}

/** The text with fenced blocks and code spans blanked (a reference there is only an example); every position stays. */
function prose(text) {
  const blank = s => s.replace(/[^\n]/g, " ");
  let fence = null;
  const lines = text.split("\n").map(line => {
    const mark = line.replace(/\r$/, "").match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = null;
      return blank(line);
    }
    if (!mark || (mark[1][0] === "`" && mark[2].includes("`"))) return line;
    fence = mark[1];
    return blank(line);
  });
  // Blocks at the even places, the blank lines between them at the odd ones.
  return lines.join("\n").split(/(\n\s*\n)/)
    .map((block, i) => i % 2 ? block : block.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, blank)).join("");
}

/** Every `media:<project>/<file>` in Markdown, in order; `at` is where `ref` starts in the text. */
export function mediaRefs(text) {
  const found = prose(String(text ?? "")).matchAll(/(?<![\p{L}\p{N}_-])media:([^\s/()<>[\]"'`]+)\/([^\s/()<>[\]"'`]+)/gu);
  return [...found].map(m => {
    const [, project, raw] = m, name = raw.replace(/[.,;:!?*]+$/, "");
    return { project, name, ref: `media:${project}/${name}`, at: m.index };
  }).filter(r => r.name);
}

/** The Markdown that shows a picture or video, or links to any other file. */
export function markdownFor(ref, name) {
  return `${["picture", "video"].includes(fileKind(ref)) ? "!" : ""}[${name}](${ref})`;
}

export class MediaLibrary {
  /** `projects()` gives the known project ids; `texts` (MediaUses) answers who refers to a file, and renames. */
  constructor(folder, projects, texts = null) {
    this.folder = folder;
    this.projects = projects;
    this.texts = texts;
  }

  /** Copies the chunks of `stream` into the library under a cleaned name. */
  async add(project, name, stream) {
    checkProject(project, this.projects());
    this.#online();
    const used = await this.folder.add(project, cleanName(name), stream);
    const ref = `media:${project}/${used}`;
    return { ref, name: used, kind: fileKind(used), markdown: markdownFor(ref, used) };
  }

  /** The files of one project, or of every project. */
  list(project) {
    const ids = project === undefined ? this.projects() : [checkProject(project, this.projects())];
    this.#online();
    return ids.flatMap(id => this.folder.list(id)
      .map(f => ({ ref: `media:${id}/${f.name}`, name: f.name, kind: fileKind(f.name), size: f.size })));
  }

  locate(project, name) {
    checkMediaName(project, name, this.projects());
    return this.folder.locate(project, name);
  }

  location() { return { folder: this.folder.root(), state: this.folder.state() }; }

  setLocation(folder) {
    this.folder.setRoot(folder);
    return this.location();
  }

  /** The places that refer to a file. */
  uses(ref) { return this.#texts().uses(ref); }

  /** A new name for a file, written into every reference. */
  rename(ref, newName) { return this.#texts().rename(ref, newName); }

  /** References with no file and files nothing refers to, of one project or of all. */
  check(project) {
    if (project !== undefined) checkProject(project, this.projects());
    return this.#texts().check(project);
  }

  /** The library's place and state, and with a readable library the counts of its references and files. */
  summary() {
    const at = this.location();
    if (at.state === "offline" || !this.texts) return at;
    const { missing, unused, found, skipped } = this.check();
    return { ...at, found, missing: missing.length, unused: unused.length, skipped };
  }

  #texts() {
    if (!this.texts) throw new MediaError("Media references are not available here");
    this.#online();
    return this.texts;
  }

  #online() {
    if (this.folder.state() === "offline") throw new MediaError(`Library offline: ${this.folder.root()}`, 404);
  }
}
