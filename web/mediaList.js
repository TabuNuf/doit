// A project's Media list in the left pane: the files of its library folder, under the doc tree. It is folded at
// first, kept per browser, and a file dropped on it is added (mediaDrop.js).

import { S, esc, api, redraw, toast } from "./state.js";

const KEY = "doit.media.open";
try { S.media.open = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { /* storage off or unreadable */ }

/** Loads the lists; a library that is offline is a fact to show, so the doc trees are never held up by it. */
export async function refreshMedia(projects) {
  let offline = false, failed = "";
  for (const p of projects) {
    try {
      const files = await api("GET", `/api/media?project=${encodeURIComponent(p.id)}`);
      S.media.lists[p.id] = Array.isArray(files) ? files : [];
    } catch (e) {
      if (e.message.startsWith("Library offline")) offline = true; else failed = e.message;
      S.media.lists[p.id] = [];
    }
  }
  S.media.offline = offline;
  if (failed) toast(failed);
}

/** The headline and, when unfolded, the files of one project. */
export function mediaSection(p) {
  const M = S.media, D = S.docs, open = Boolean(M.open[p.id]), id = esc(p.id);
  const on = f => D.active && D.file?.area === "media" && D.file.project === p.id && D.file.path === f.name;
  const rows = (M.lists[p.id] || []).map(f => `<button class="tnode file" style="padding-left:8px" aria-pressed="${on(f)}" data-file="media" data-in="${id}" data-path="${esc(f.name)}">${esc(f.name)}</button>`).join("");
  const body = M.offline ? `<div class="empty">Library offline. Connect its drive, or set its place in a project's settings.</div>`
    : rows || `<div class="empty">No files. Drop files here to add them.</div>`;
  return `<div data-drop-library="${id}"><button class="mediahead part-h" aria-expanded="${open}" data-lib-fold="${id}">${open ? "▾" : "▸"} Media${M.offline ? " · offline" : ""}</button>${open ? `<div class="tree" aria-label="Media of ${esc(p.name)}">${body}</div>` : ""}</div>`;
}

/** Folds or unfolds a project's list; true when the click was on its headline. */
export function mediaListClick(d) {
  if (!d.libFold) return false;
  S.media.open[d.libFold] = !S.media.open[d.libFold];
  try { localStorage.setItem(KEY, JSON.stringify(S.media.open)); } catch { /* storage off */ }
  redraw();
  return true;
}
