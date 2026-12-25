// BoardExport: everything of the projects as plain files with relative links, so nothing stays locked in Doit.
// It only reads the board's source port and the MediaLibrary; the folder port reads the docs and writes the target:
// check(target) -> the folder, docsFiles(project) -> {files: [{path, file}], leftOut} or null, read(file), write(folder, {texts, copies}).

import { MediaError, mediaRefs } from "./media.js";
import { resolveName, placeLine } from "./mediaUses.js";
import { loadTasks } from "./taskLoader.js";

const FIELDS = ["state", "owner", "type", "rank", "deadline", "created", "updated", "completed", "archived", "blocks", "contact", "agent", "model", "effort", "source"];

const encoded = c => (encodeURIComponent(c) === c ? `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}` : encodeURIComponent(c));

/** The Markdown link from one exported file to another, both paths from the export's top. */
export function relativeLink(from, to) {
  const here = from.split("/").slice(0, -1), there = to.split("/");
  let same = 0;
  while (same < here.length && here[same] === there[same]) same++;
  return [...here.slice(same).map(() => ".."), ...there.slice(same)].map(s => s.replace(/[\s()<>[\]"'`%#?\\]/g, encoded)).join("/");
}

/** A path no other output has, also on a disk that ignores case: `name`, `name-2` and so on. */
function free(taken, wanted) {
  const slash = wanted.lastIndexOf("/"), dot = wanted.lastIndexOf(".");
  const at = dot > slash + 1 ? dot : wanted.length;
  let path = wanted;
  for (let n = 2; taken.has(path.normalize("NFC").toLowerCase()); n++) path = `${wanted.slice(0, at)}-${n}${wanted.slice(at)}`;
  taken.add(path.normalize("NFC").toLowerCase());
  return path;
}

const headed = (label, value) => (value ? `${label}: ${value}\n` : "");
const title = s => s.replace(/[\\[\]]/g, "\\$&");

export class BoardExport {
  constructor(source, library, folder) {
    this.source = source;
    this.library = library;
    this.folder = folder;
  }

  /** Writes one project or all of them into `target`; gives what was written and what is missing. */
  export(target, { project } = {}) {
    const all = this.source.projects();
    const chosen = project === undefined ? all : all.filter(p => p.id === project);
    if (project !== undefined && !chosen.length) throw new MediaError(`No project ${project}`);
    const at = this.library.location();
    if (at.state === "offline") throw new MediaError(`Library offline: ${at.folder}. Nothing was written`);
    const folder = this.folder.check(target);
    const run = { texts: [], copies: [], missing: new Map(), leftOut: [], skipped: [], projects: [], ids: new Set(all.map(p => p.id)), dirs: new Map(), lists: new Map(), media: new Map(), taken: new Set() };
    for (const p of chosen) this.#dir(run, p.id);
    for (const p of chosen) this.#project(run, p);
    this.folder.write(folder, { texts: run.texts, copies: run.copies });
    return { folder, projects: run.projects, missing: [...run.missing.values()], leftOut: run.leftOut, skipped: run.skipped };
  }

  #project(run, project) {
    const id = project.id, dir = this.#dir(run, id);
    const count = { id, docs: 0, epics: 0, tasks: 0, media: 0 };
    run.projects.push(count);
    for (const name of this.#list(run, id)) this.#media(run, id, name);
    count.media = this.#list(run, id).length;

    const docs = this.folder.docsFiles(project);
    if (!docs) run.skipped.push(id);
    else {
      run.leftOut.push(...docs.leftOut.map(path => ({ project: id, path })));
      for (const f of docs.files) {
        const to = `${dir}/Docs/${f.path}`;
        count.docs++;
        if (f.path.toLowerCase().endsWith(".md")) {
          const text = this.folder.read(f.file), out = this.#rewrite(run, text, to, { project: id, kind: "doc", path: f.path });
          // An unchanged document is copied, so its bytes stay as they are.
          if (out !== text) { run.texts.push({ to, text: out }); continue; }
        }
        run.copies.push({ to, from: f.file });
      }
    }

    const { epics, tasks } = loadTasks(this.source, id, true);
    for (const epic of epics) this.#epic(run, id, dir, epic, tasks.filter(t => t.epic === epic.id));
    for (const task of tasks) this.#task(run, id, dir, task, epics.find(e => e.id === task.epic));
    count.epics = epics.length;
    count.tasks = tasks.length;
  }

  #epic(run, project, dir, epic, tasks) {
    const to = `${dir}/Epics/${epic.id}.md`;
    const text = this.#rewrite(run, this.source.epicText(project, epic.id), to, { project, kind: "epic", id: epic.id, part: "text" });
    const place = epic.completed ? "completed" : epic.parked ? "parked" : "open";
    const header = headed("Status", epic.status) + headed("Place", place) + headed("Created", epic.created) + headed("Deadline", epic.deadline) + headed("Closed", epic.closed) + headed("Archived", epic.archivedOn);
    const [first, ...rest] = text.split("\n");
    let body = `${first}\n\n${header.replace(/\n(?=.)/g, "  \n")}\n${rest.join("\n").trim()}\n`;
    const list = tasks.map(t => `- [${t.ticked ? "x" : " "}] [${t.id} ${title(t.title)}](../Tasks/${t.id}.md)`).join("\n");
    const heading = /^## Tasks[ \t]*$/m.exec(body);
    if (!heading) body += `\n## Tasks\n\n${list}\n`;
    else if (list) body = `${body.slice(0, heading.index + heading[0].length)}\n\n${list}${body.slice(heading.index + heading[0].length)}`;
    run.texts.push({ to, text: body });
  }

  #task(run, project, dir, task, epic) {
    const to = `${dir}/Tasks/${task.id}.md`;
    const part = (text, name, at) => this.#rewrite(run, text, to, { project, kind: "task", id: task.id, part: name, at });
    const fields = FIELDS.map(k => (task[k] === null || task[k] === undefined || task[k] === "" ? "" : `- ${k[0].toUpperCase()}${k.slice(1)}: ${task[k]}\n`)).join("");
    const section = (name, text) => (text ? `\n## ${name}\n\n${text.trim()}\n` : "");
    const comments = task.comments.map(c => `### ${c.at} · ${c.who}\n\n${part(c.text, "comment", c.at).trim()}`).join("\n\n");
    run.texts.push({
      to,
      text: `# ${task.id}: ${task.title}\n\n- Epic: [${epic.id} ${title(epic.name)}](../Epics/${epic.id}.md)\n${fields}`
        + section("Description", part(task.description, "description")) + section("Done when", part(task.doneWhen, "done-when")) + section("Comments", comments),
    });
  }

  /** Every `media:` reference as a relative link from `to`; one with no file stays and is listed. */
  #rewrite(run, text, to, place) {
    let out = String(text ?? "");
    for (const r of mediaRefs(out).reverse()) {
      const name = run.ids.has(r.project) ? resolveName(this.#list(run, r.project), r.name) : undefined;
      if (name === undefined) { run.missing.set(`${r.ref} ${placeLine(place)}`, { ref: r.ref, place }); continue; }
      out = out.slice(0, r.at) + relativeLink(to, this.#media(run, r.project, name)) + out.slice(r.at + r.ref.length);
    }
    return out;
  }

  /** Where a library file goes, under its own project's folder; it is copied once. */
  #media(run, project, name) {
    const key = `${project}/${name}`;
    if (!run.media.has(key)) {
      const to = free(run.taken, `${this.#dir(run, project)}/Media/${name}`);
      run.media.set(key, to);
      run.copies.push({ to, from: this.library.locate(project, name) });
    }
    return run.media.get(key);
  }

  #dir(run, id) {
    if (!run.dirs.has(id)) run.dirs.set(id, free(run.taken, id));
    return run.dirs.get(id);
  }

  #list(run, id) {
    if (!run.lists.has(id)) run.lists.set(id, this.library.list(id).map(f => f.name));
    return run.lists.get(id);
  }
}
