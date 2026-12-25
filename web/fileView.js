// One file of a docs folder or the library, alone in the document pane: its head and what shows of it. A library
// file also shows its size and what uses it, and can be copied as a reference or renamed.

import { S, $, esc, api, toast, redraw } from "./state.js";
import { kindOf, fileUrl, missingBox } from "./mediaView.js";
import { refreshMedia } from "./mediaList.js";

/** What a file's page needs from the server: whether it is there, and for a library file its size and uses. */
export async function loadFile(file) {
  try {
    const res = await fetch(fileUrl(file), { headers: { Range: "bytes=0-0" } });
    // HTML is never served (403) and an empty file has no first byte (416): both are there.
    const there = res.ok || res.status === 403 || res.status === 416;
    file.gone = there ? null : { status: res.status, error: (await res.json().catch(() => ({}))).error || "" };
    if (file.area !== "media" || file.gone) return;
    const list = S.media.lists[file.project];
    if (!list?.some(f => f.name === file.path)) await refreshMedia([{ id: file.project }]);
    file.size = S.media.lists[file.project]?.find(f => f.name === file.path)?.size;
    const uses = await api("GET", `/api/media/uses?ref=${encodeURIComponent(`media:${file.project}/${file.path}`)}`);
    file.uses = Array.isArray(uses) ? uses : null;
  } catch { /* the server is away; the next redraw asks again */ }
}

const at = f => `data-in="${esc(f.project)}" data-path="${esc(f.path)}"`;

/** The path and the file's buttons. A file that is gone has none. */
export function fileHead(file) {
  const media = file.area === "media";
  const where = media ? `media:${file.project}/${file.path}` : file.path;
  const path = `<span class="mono doc-path">${esc(where)}</span>`;
  if (file.gone) return path;
  const own = media ? `<button data-lib-copy>Copy reference</button><button data-lib-rename>Rename</button>` : "";
  return `${path}${own}<button data-reveal="${file.area}" ${at(file)}>Show in Finder</button>`;
}

export function sizeText(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  let n = bytes / 1024, unit = "KB";
  for (const next of ["MB", "GB"]) if (n >= 1024) { n /= 1024; unit = next; }
  return `${n.toFixed(1)} ${unit}`;
}

/** One button per document, task or epic that refers to the file; it opens it. */
function usedIn(uses) {
  if (!uses) return `<div class="muted">Loading…</div>`;
  const places = new Map(uses.map(u => [`${u.project} ${u.kind} ${u.path ?? u.id}`, u]));
  if (!places.size) return `<div class="muted">Nothing refers to it.</div>`;
  return [...places.values()].map(u => {
    const key = esc(`${u.project}/${u.id}`), project = esc(u.project);
    const open = u.kind === "doc" ? `data-doc="${esc(u.path)}" data-doc-project="${project}"` : u.kind === "epic" ? `data-use-epic="${key}"` : `data-linked="${key}"`;
    return `<button class="linked-card" ${open}><span class="mono muted">${project} ${u.kind}</span> ${esc(u.path ?? u.id)}</button>`;
  }).join("");
}

function renameForm(file) {
  return `<form class="form" id="media-rename" aria-label="Rename ${esc(file.path)}"><label for="mr-name">New name<input id="mr-name" value="${esc(S.media.draft)}"></label>
    <button type="submit">Rename</button><button type="button" data-lib-cancel>Cancel</button></form>`;
}

function info(file) {
  if (file.area !== "media") return "";
  return `<div class="file-info">${S.media.renaming ? renameForm(file) : ""}${file.size === undefined ? "" : `<div class="muted">${sizeText(file.size)}</div>`}<div class="sect">Used in</div>${usedIn(file.uses)}</div>`;
}

function view(file) {
  const kind = kindOf(file.path), name = esc(file.path.split("/").pop()), url = esc(fileUrl(file));
  const ours = `data-media="${file.area}" ${at(file)} src="${url}"`;
  if (kind === "picture") return `<div class="file-view"><img ${ours} alt="${name}"></div>`;
  if (kind === "video") return `<div class="file-view"><video ${ours} controls preload="metadata" aria-label="${name}"></video></div>`;
  if (kind === "pdf") return `<iframe class="file-pdf" src="${url}" title="${name}"></iframe>`;
  if (kind === "html") return `<div class="empty"><button data-open="${file.area}" ${at(file)}>Open in browser</button></div>`;
  return `<div class="empty">${name} cannot be shown here.</div>`;
}

export function fileBody(file) {
  if (file.gone) return `<div class="file-view">${missingBox(file, file.gone.status, file.gone.error)}</div>`;
  return info(file) + view(file);
}

/** The reference as Markdown, as src/domain/media.js writes it; a name that would break a link is percent-encoded. */
export function markdownOf({ project, path }) {
  const safe = path.replace(/[\s()<>[\]"'`%]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
  return `${["picture", "video"].includes(kindOf(path)) ? "!" : ""}[${path}](media:${project}/${safe})`;
}

/** Copy reference, Rename and Cancel; true when the click was one. */
export function fileClick(d) {
  const file = S.docs.file;
  if ("libCopy" in d) {
    const text = markdownOf(file);
    // The clipboard may be refused; the reference is then shown to copy by hand.
    Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => toast(`Copied ${text}`), () => toast(text));
    return true;
  }
  if ("libRename" in d) {
    S.media.renaming = true; S.media.draft = file.path;
    redraw();
    $("#mr-name")?.focus();
    return true;
  }
  if ("libCancel" in d) { S.media.renaming = false; redraw(); return true; }
  return false;
}

/** Keeps the typed name through a redraw. */
export function fileInput(ev) {
  if (ev.target.id !== "mr-name") return false;
  S.media.draft = ev.target.value;
  return true;
}

/** The rename form; true when the form was this one. */
export function fileSubmit(form) {
  if (form.id !== "media-rename") return false;
  rename(S.docs.file, S.media.draft);
  return true;
}

async function rename(file, newName) {
  try {
    const done = await api("POST", "/api/media/rename", { ref: `media:${file.project}/${file.path}`, newName });
    S.media.renaming = false;
    file.path = done.ref.slice(done.ref.indexOf("/") + 1);
    await refreshMedia([{ id: file.project }]);
    await loadFile(file);
    const n = done.changed.length, left = done.left.length;
    toast(`Renamed. ${n} ${n === 1 ? "place" : "places"} changed${left ? `, ${left} left in Standard/` : ""}`);
    redraw();
  } catch (e) { toast(e.message); }
}
