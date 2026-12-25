// One file of a docs folder or the library, alone in the document pane: its head and what shows of it.

import { esc } from "./state.js";
import { kindOf, fileUrl } from "./mediaView.js";

/** The path and Show in Finder, for every file. */
export function fileHead(file) {
  const where = file.area === "media" ? `media:${file.project}/${file.path}` : file.path;
  return `<span class="mono doc-path">${esc(where)}</span><button data-reveal="${file.area}" data-in="${esc(file.project)}" data-path="${esc(file.path)}">Show in Finder</button>`;
}

export function fileBody(file) {
  const kind = kindOf(file.path), name = esc(file.path.split("/").pop()), url = esc(fileUrl(file));
  const ours = `data-media="${file.area}" data-in="${esc(file.project)}" data-path="${esc(file.path)}" src="${url}"`;
  if (kind === "picture") return `<div class="file-view"><img ${ours} alt="${name}"></div>`;
  if (kind === "video") return `<div class="file-view"><video ${ours} controls preload="metadata" aria-label="${name}"></video></div>`;
  if (kind === "pdf") return `<iframe class="file-pdf" src="${url}" title="${name}"></iframe>`;
  return `<div class="empty">${name} cannot be shown here.</div>`;
}
