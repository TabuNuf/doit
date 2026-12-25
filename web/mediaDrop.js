// Dropping or pasting a file into a text box: a marker goes in at the cursor, the file is copied into the library,
// and the reference takes the marker's place. A save waits for `uploadsDone`, so a marker is never stored.

import { S, $, upload, toast, proj, redraw } from "./state.js";
import { refreshMedia } from "./mediaList.js";

const BOXES = ["doc-text", "epic-text", "desc"];
const running = new Set(), marks = new Set();

export const uploading = () => running.size > 0;
export async function uploadsDone() { while (running.size) await Promise.allSettled([...running]); }

/** The project of what the box holds. */
const projectOf = box => (box.id === "doc-text" ? S.docs.project
  : (box.id === "epic-text" ? S.epicEdit?.key : S.descEdit || S.sel)?.split("/")[0]);
const boxAt = target => (BOXES.includes(target?.id) ? target : null);
// A project's Media headline and list take files too; a text node under the pointer counts as its element.
const listAt = target => (target?.closest ? target : target?.parentElement)?.closest?.("[data-drop-library]") ?? null;

/** Where `mark` stands and how much goes with it; a line that loses its marker for nothing goes too. */
function spot(text, mark, ref) {
  let start = text.indexOf(mark);
  if (start < 0) return null;
  let end = start + mark.length;
  if (ref === null && (!start || text[start - 1] === "\n") && (end === text.length || text[end] === "\n")) {
    if (end < text.length) end++; else if (start) start--;
  }
  return [start, end];
}

/** Puts the reference (or nothing) where the marker is: in the box, in the one redrawn in its place, and in the drafts. */
function put(box, mark, ref) {
  for (const el of new Set([box, $(`#${box.id}`)])) {
    const at = el && spot(el.value, mark, ref);
    if (!at) continue;
    const behind = el.selectionStart === at[1] && el.selectionEnd === at[1];
    el.setRangeText(ref ?? "", ...at, behind ? "end" : "preserve");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // A box that is not on the page any more gets no input event.
  for (const holder of [S.docs, S.epicEdit]) {
    const at = holder?.draft && spot(holder.draft, mark, ref);
    if (at) holder.draft = holder.draft.slice(0, at[0]) + (ref ?? "") + holder.draft.slice(at[1]);
  }
}

function markFor(name, text) {
  let mark = `[uploading ${name}...]`;
  for (let n = 2; marks.has(mark) || text.includes(mark); n++) mark = `[uploading ${name} (${n})...]`;
  marks.add(mark);
  return mark;
}

/** Writes one line per file `{name, blob}` at the cursor and uploads them one after another. */
export function addFiles(box, files) {
  const project = projectOf(box);
  const jobs = files.map(f => ({ ...f, mark: markFor(f.name, box.value) }));
  box.setRangeText(jobs.map(j => j.mark).join("\n"), box.selectionStart, box.selectionEnd, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.focus();
  const work = (async () => {
    for (const { name, blob, mark } of jobs) {
      try { put(box, mark, (await upload(project, name, blob)).markdown); }
      catch (e) { put(box, mark, null); toast(`${name}: ${e.message}`); }
      marks.delete(mark);
    }
  })();
  return track(work);
}

function track(work) {
  running.add(work);
  work.finally(() => running.delete(work));
  return work;
}

/** Adds files `{name, blob}` to a project's library without writing a reference. */
export function addToLibrary(project, files) {
  return track((async () => {
    let added = 0;
    const refused = [];
    for (const { name, blob } of files) {
      try { await upload(project, name, blob); added++; }
      catch (e) { refused.push(`${name}: ${e.message}`); }
    }
    toast(refused.length ? refused.join(". ") : `Added ${added} ${added === 1 ? "file" : "files"} to Media of ${proj(project).name}`);
    await refreshMedia([{ id: project }]);
    redraw();
  })());
}

// Task and epic drags carry no files and are left to their own handlers.
const carriesFiles = ev => Boolean(ev.dataTransfer?.types.includes("Files"));

/** Every file drag is cancelled, so a drop outside a text box never makes the window leave the page. */
export function fileDrag(ev) {
  if (!carriesFiles(ev)) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = boxAt(ev.target) || listAt(ev.target) ? "copy" : "none";
}

export function fileDrop(ev) {
  if (!carriesFiles(ev)) return;
  ev.preventDefault();
  const box = boxAt(ev.target), list = box ? null : listAt(ev.target);
  if (!box && !list) return;
  // A folder has no bytes to read; it must be asked for now, while the drop's items still exist.
  const folder = [...ev.dataTransfer.items].filter(i => i.kind === "file").map(i => Boolean(i.webkitGetAsEntry?.()?.isDirectory));
  const files = [...ev.dataTransfer.files].filter((f, i) => !folder[i]);
  if (folder.includes(true)) toast("A folder cannot be added. Drop the files in it.");
  if (!files.length) return;
  const named = files.map(f => ({ name: f.name, blob: f }));
  return box ? addFiles(box, named) : addToLibrary(list.dataset.dropLibrary, named);
}

export function pasteName(now) {
  const two = n => String(n).padStart(2, "0");
  return `pasted-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.png`;
}

/** A clipboard that holds a picture and no text; anything with text pastes as usual. */
export function filePaste(ev) {
  const box = boxAt(ev.target), data = ev.clipboardData;
  if (!box || !data || data.getData("text/plain")) return;
  const picture = [...data.files].find(f => f.type.startsWith("image/"));
  if (!picture) return;
  ev.preventDefault();
  return addFiles(box, [{ name: pasteName(new Date()), blob: picture }]);
}
