// Files in rendered Markdown: which address is a file, the picture, video or link it becomes, the box for one that
// fails to load, and the clicks that open a file or show it in Finder. A file is {area: "docs" | "media", project, path}.

import { esc, api, toast } from "./state.js";

// The web side's copy of the list in src/domain/media.js, which web/ cannot import; a test keeps the two alike.
export const KINDS = {
  picture: ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"],
  video: ["mp4", "mov", "m4v", "webm"],
  pdf: ["pdf"],
  html: ["html", "htm", "xhtml", "xht"],
};

export function kindOf(name) {
  const dot = name.lastIndexOf(".");
  const ext = dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
  return Object.keys(KINDS).find(kind => KINDS[kind].includes(ext)) ?? "other";
}

/** Where the server serves a file. */
export const fileUrl = ({ area, project, path }) => `/files/${area}/${[project, ...path.split("/")].map(encodeURIComponent).join("/")}`;

const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

/** What an address points at: a file, `{doc, project}` for another document, or null when it stays text.
 *  `ctx = {project, dir}` is the document's place; without it only `media:` points anywhere. */
export function resolveRef(address, ctx) {
  const media = /^media:([^/\\]+)\/([^/\\]+)$/.exec(address);
  if (media) {
    // A name may be written percent-encoded, as `doit media check` reads it.
    const [, project, raw] = media, name = decode(raw);
    return project.startsWith(".") || name.startsWith(".") || /[/\\]/.test(name) ? null : { area: "media", project, path: name };
  }
  if (ctx?.dir === undefined || /^([a-z][a-z0-9+.-]*:|[/#\\])/i.test(address)) return null;
  const raw = address.split("#")[0].split("/").map(decode);
  const parts = ctx.dir ? ctx.dir.split("/") : [];
  for (const part of raw) {
    if (part === "..") { if (!parts.length) return null; parts.pop(); }
    else if (/[/\\]/.test(part) || (part.startsWith(".") && part !== ".")) return null;
    else if (part && part !== ".") parts.push(part);
  }
  // A folder or a name without an extension is not a file to show.
  if (!/[^/]\.[a-z0-9]*[a-z][a-z0-9]*$/i.test(raw.at(-1))) return null;
  const path = parts.join("/");
  return path.endsWith(".md") ? { doc: path, project: ctx.project } : { area: "docs", project: ctx.project, path };
}

const place = f => `data-in="${esc(f.project)}" data-path="${esc(f.path)}"`;
const link = (attrs, label) => `<button type="button" class="mdlink" ${attrs}>${label}</button>`;

/** The HTML of one reference. `label` is HTML already, `alt` is escaped plain text; `shown` is true for `![...]`. */
export function refHtml(target, { shown, label, alt }) {
  if (target.doc) return link(`data-doc="${esc(target.doc)}" data-doc-project="${esc(target.project)}"`, label || esc(target.doc));
  const kind = kindOf(target.path), name = esc(target.path.split("/").pop());
  const attrs = `data-media="${target.area}" ${place(target)} src="${esc(fileUrl(target))}"`;
  if (shown && kind === "picture") return `<img ${attrs} loading="lazy" alt="${alt}">`;
  if (shown && kind === "video") return `<video ${attrs} controls preload="metadata" aria-label="${alt || name}"></video>`;
  const act = kind === "pdf" ? "file" : kind === "html" ? "open" : "reveal";
  return link(`data-${act}="${target.area}" ${place(target)}`, label || name);
}

/** The box that stands where a picture or video failed, from the answer the file's address gave. */
export function missingBox(file, status, error = "") {
  const there = status === 200 || status === 206;
  const why = there ? "Cannot be shown here" : error.startsWith("Library offline") ? "Library offline"
    : file.area === "docs" ? "Missing from the docs folder" : "Missing from the library";
  const show = there ? ` ${link(`data-reveal="${file.area}" ${place(file)}`, "Show in Finder")}` : "";
  return `<span class="media-missing"><b>${esc(file.path.split("/").pop())}</b> <span>${why}</span>${show}</span>`;
}

/** For the capturing `error` listener: asks why a picture or video of ours did not load and puts the box in its place. */
export async function mediaError(ev) {
  const el = ev.target, d = el?.dataset;
  if (!d?.media) return;
  let res, error = "";
  try {
    res = await fetch(el.getAttribute("src"), { headers: { Range: "bytes=0-0" } });
    if (!res.ok) error = (await res.json().catch(() => ({}))).error || "";
  } catch { return; }
  // A redraw may have replaced the element meanwhile; the new one fails on its own.
  if (el.isConnected === false) return;
  const holder = document.createElement("template");
  holder.innerHTML = missingBox({ area: d.media, project: d.in, path: d.path }, res.status, error);
  const box = holder.content.firstChild;
  if (!res.ok) failed.set(box, el);
  el.replaceWith(box);
}

// The picture or video each missing-file box stands for.
const failed = new WeakMap();

/** Asks again for the files that were missing, since a redraw keeps their boxes; one that is there now shows. */
export function retryMissing(root) {
  for (const box of root.querySelectorAll(".media-missing")) {
    const el = failed.get(box);
    if (!el) continue;
    fetch(el.getAttribute("src"), { headers: { Range: "bytes=0-0" } }).then(async res => {
      const said = res.ok ? "" : (await res.json()).error || "";
      const offline = box.textContent.includes("Library offline");
      if (box.isConnected && (res.ok || offline !== said.startsWith("Library offline"))) box.replaceWith(el.cloneNode(true));
    }).catch(() => { /* the server is away; the next redraw asks again */ });
  }
}

/** Handles a click that opens a file in the browser or shows it in Finder; true when it was one. */
export function mediaClick(d) {
  const act = ["open", "reveal"].find(k => d[k] === "docs" || d[k] === "media");
  if (!act) return false;
  const file = { area: d[act], project: d.in, path: d.path };
  api("POST", `/api/media/${act === "open" ? "open" : "reveal"}`, file).catch(e => toast(e.message));
  return true;
}
