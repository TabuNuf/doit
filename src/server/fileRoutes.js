// FileRoutes: the requests that are not JSON in and JSON out. GET /files/... streams a file of a docs folder or the
// library; POST /api/media/<project>?name= takes a file's bytes. HTML is never served: from this origin it could use the API.

import fs from "node:fs";
import path from "node:path";
import { MediaError } from "../domain/media.js";

// Only types a browser shows without running them. Anything else goes out as plain bytes.
const TYPES = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".avif": "image/avif", ".bmp": "image/bmp", ".svg": "image/svg+xml", ".pdf": "application/pdf",
  // A .mov is the same container as .mp4, and Chromium plays it only under that name.
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/mp4", ".webm": "video/webm",
};

/** The JSON rows: the list, who refers to a file, rename, open an HTML file in the browser and show any file in Finder. */
export function mediaRoutes(library, desk) {
  return [
    ["GET", /^\/api\/media\/location$/, () => library.summary()],
    ["PUT", /^\/api\/media\/location$/, (q, b) => {
      // The server's own working folder means nothing to the page.
      const folder = String(b.folder ?? "").trim();
      if (!/^(\/|~(\/|$))/.test(folder)) throw new MediaError("Write the folder's whole path, from / or ~");
      library.setLocation(folder);
      return library.summary();
    }],
    ["GET", /^\/api\/media$/, q => library.list(q.get("project") ?? undefined)],
    ["GET", /^\/api\/media\/uses$/, q => library.uses(q.get("ref"))],
    ["POST", /^\/api\/media\/rename$/, (q, b) => library.rename(b.ref, b.newName)],
    ["POST", /^\/api\/media\/open$/, async (q, b) => { await desk.open(b); return {}; }],
    ["POST", /^\/api\/media\/reveal$/, async (q, b) => { await desk.reveal(b); return {}; }],
  ];
}

export class FileRoutes {
  constructor(library, desk) {
    this.library = library;
    this.desk = desk;
  }

  /** True for a request this class answers. The `name` tells an upload from the JSON rows, whatever the project is called. */
  handles(method, url) {
    return url.pathname.startsWith("/files/") || (method === "POST" && /^\/api\/media\/[^/]+$/.test(url.pathname) && url.searchParams.has("name"));
  }

  /** The caller has checked that the request comes from this machine's own page. */
  async handle(req, res, url) {
    try {
      if (!url.pathname.startsWith("/files/")) return await this.#upload(req, res, url);
      if (req.method !== "GET") return fail(res, 405, "Method not allowed");
      await this.#send(req, res, url);
    } catch (e) {
      // An upload cut short, or a refusal before the body was read: let the rest pass, so the answer arrives.
      req.resume();
      fail(res, e.status || (e instanceof URIError ? 400 : e.code ? 500 : 400), e.message);
    }
  }

  async #upload(req, res, url) {
    const project = decodeURIComponent(url.pathname.split("/")[3]);
    const added = await this.library.add(project, url.searchParams.get("name"), req.iterator({ destroyOnReturn: false }));
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(added));
  }

  async #send(req, res, url) {
    const [, , area, project, ...rest] = decodeURIComponent(url.pathname).split("/");
    const { file, kind } = this.desk.resolve({ area, project, path: rest.join("/") });
    if (kind === "html") return fail(res, 403, "An HTML file is opened in the browser, never served");
    const handle = await fs.promises.open(file);
    try {
      const { size } = await handle.stat();
      const ext = path.extname(file).toLowerCase();
      const headers = {
        "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": "no-store", "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
        ...(ext === ".svg" ? { "Content-Security-Policy": "sandbox" } : {}),
      };
      const range = byteRange(req.headers.range, size);
      if (range === null) { res.writeHead(416, { ...headers, "Content-Range": `bytes */${size}` }); return res.end(); }
      const { start, end } = range ?? { start: 0, end: size - 1 };
      if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
      res.writeHead(range ? 206 : 200, { ...headers, "Content-Length": end - start + 1 });
      if (!size) return res.end();
      await copy(handle.createReadStream({ start, end, autoClose: false }), res);
    } finally {
      await handle.close();
    }
  }
}

/** `{start, end}` for one range, undefined to send the whole file (none asked, or a form not supported), null when it lies outside. */
export function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return undefined;
  if (!m[1]) return Number(m[2]) && size ? { start: Math.max(0, size - Number(m[2])), end: size - 1 } : null;
  const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[2] && Number(m[2]) < start) return undefined;
  return start < size ? { start, end } : null;
}

/** Done when the file is sent, or when the page stopped listening (a video that was closed or moved to another place). */
function copy(from, res) {
  return new Promise(resolve => {
    from.on("error", () => res.destroy());
    res.on("close", () => { from.destroy(); resolve(); });
    from.pipe(res);
  });
}

function fail(res, status, message) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify({ error: message }));
}
