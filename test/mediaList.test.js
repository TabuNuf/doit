// The Media list, a library file's page and the library's place in the settings.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeServer, makeMedia } from "../src/root.js";
import { markdownFor } from "../src/domain/media.js";
import { setup } from "./helpers.js";

const flush = () => new Promise(r => setTimeout(r, 5));
const answer = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });

/** The page over a fake server; `serve(url, init)` answers each request. */
async function page(t, serve) {
  const els = new Map();
  const el = sel => { if (!els.has(sel)) els.set(sel, { innerHTML: "", value: "", focus() {}, style: { setProperty() {} }, querySelectorAll: () => [], classList: { toggle() {} }, setAttribute() {} }); return els.get(sel); };
  globalThis.document = { querySelector: el, getElementById: id => el("#" + id), documentElement: el("html"), querySelectorAll: () => [] };
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const real = globalThis.fetch;
  globalThis.fetch = serve;
  t.after(() => { delete globalThis.document; delete globalThis.localStorage; globalThis.fetch = real; });
  const state = await import("../web/state.js");
  const { render } = await import("../web/render.js");
  state.S.data = { projects: [{ id: "a", name: "Alpha" }], epics: [], tasks: [], parkedEpics: [], closedEpics: [] };
  Object.assign(state.S.show, { epics: false, docs: true, files: false });
  Object.assign(state.S, { view: "board", project: "all", epic: null, sel: null });
  Object.assign(state.S.docs, { trees: {}, active: false, path: null, doc: null, file: null, open: {}, editing: false });
  Object.assign(state.S.media, { lists: {}, offline: false, open: {}, renaming: false });
  state.setRenderer(render);
  t.after(() => { state.S.docs.file = null; state.S.docs.active = false; state.S.media.renaming = false; state.S.show.epics = true; });
  return { S: state.S, state, render, store, el, panes: () => els.get("#panes").innerHTML };
}

const FILES = [{ ref: "media:a/map.png", name: "map.png", kind: "picture", size: 2048 }, { ref: "media:a/wire.html", name: "wire.html", kind: "html", size: 5 }, { ref: "media:a/pack.zip", name: "pack.zip", kind: "other", size: 9 }];
const USES = [{ project: "a", kind: "doc", path: "Design.md" }, { project: "a", kind: "task", id: "T-001.1", part: "description" }, { project: "a", kind: "task", id: "T-001.1", part: "comment" }, { project: "a", kind: "epic", id: "EPIC-001", part: "text" }];

test("the Media headline is folded at first, keeps its state, and lists files that open in the pane", async t => {
  const p = await page(t, async url => (url.startsWith("/api/media?") ? answer(FILES) : answer([])));
  const docs = await import("../web/docsView.js");
  const { mediaListClick } = await import("../web/mediaList.js");
  await docs.refreshDocs();
  assert.match(p.panes(), /data-drop-library="a"><button class="mediahead part-h" aria-expanded="false" data-lib-fold="a">▸ Media<\/button><\/div>/);
  assert.equal(mediaListClick({ libFold: "a" }), true);
  assert.match(p.panes(), /data-file="media" data-in="a" data-path="wire.html">wire.html/);
  assert.equal(JSON.parse(p.store.get("doit.media.open")).a, true);
});

test("an offline library says so on the headline and the doc trees still load", async t => {
  const p = await page(t, async url => (url.startsWith("/api/media?") ? answer({ error: "Library offline: /x" }, 404) : answer([{ type: "file", name: "Design.md", path: "Design.md" }])));
  await (await import("../web/docsView.js")).refreshDocs();
  assert.match(p.panes(), /data-doc="Design.md"/);
  assert.match(p.panes(), /▸ Media · offline/);
});

test("a library file's page has its size, uses, Copy reference, Rename and Show in Finder", async t => {
  const sent = [];
  const p = await page(t, async (url, init) => {
    if (url.startsWith("/api/media?")) return answer(FILES);
    if (url.startsWith("/api/media/uses")) return answer(USES);
    if (url === "/api/media/rename") { sent.push(JSON.parse(init.body)); return answer({ ref: "media:a/town.png", changed: [{}, {}], left: [] }); }
    return answer({});
  });
  const docs = await import("../web/docsView.js");
  const view = await import("../web/fileView.js");
  docs.openFile({ area: "media", project: "a", path: "map.png" });
  await flush();
  assert.match(p.panes(), /data-lib-copy>Copy reference<\/button><button data-lib-rename>Rename<\/button><button data-reveal="media"/);
  assert.match(p.panes(), /2\.0 KB[\s\S]*Used in[\s\S]*data-doc="Design.md" data-doc-project="a"[\s\S]*data-linked="a\/T-001.1"[\s\S]*data-use-epic="a\/EPIC-001"/);
  assert.equal(p.panes().split('data-linked="a/T-001.1"').length, 2, "one button per task");

  assert.equal(view.fileClick({ libRename: "" }), true);
  assert.match(p.panes(), /id="media-rename"[\s\S]*value="map.png"/);
  assert.equal(p.state.reloadHeld(p.S, null), true);
  view.fileInput({ target: { id: "mr-name", value: "town" } });
  view.fileSubmit({ id: "media-rename" });
  await flush();
  assert.deepEqual(sent, [{ ref: "media:a/map.png", newName: "town" }]);
  assert.equal(p.S.docs.file.path, "town.png");
  assert.equal(p.el("#toast").textContent, "Renamed. 2 places changed");
  assert.equal(p.state.reloadHeld(p.S, null), false);

  // A refused clipboard shows the reference instead.
  view.fileClick({ libCopy: "" });
  await flush();
  assert.equal(p.el("#toast").textContent, "![town.png](media:a/town.png)");
});

test("HTML and other files have a page too, and a file that is gone shows the missing box for every kind", async t => {
  let gone = false;
  const p = await page(t, async url => {
    if (url.startsWith("/files/")) return gone ? answer({ error: "Missing from the library: a/x" }, 404) : answer({}, url.endsWith(".html") ? 403 : 206);
    return answer(url.startsWith("/api/media?") ? FILES : []);
  });
  const docs = await import("../web/docsView.js");
  docs.openFile({ area: "media", project: "a", path: "wire.html" });
  await flush();
  assert.match(p.panes(), /data-open="media"[^>]*>Open in browser/);
  docs.openFile({ area: "media", project: "a", path: "pack.zip" });
  await flush();
  assert.match(p.panes(), /pack.zip cannot be shown here/);
  assert.match(p.panes(), /Nothing refers to it/);
  gone = true;
  for (const file of ["a.pdf", "pack.zip", "map.png"]) {
    docs.openFile({ area: "media", project: "a", path: file });
    await flush();
    assert.match(p.panes(), /media-missing[\s\S]*Missing from the library/, file);
    assert.doesNotMatch(p.panes(), /<iframe|data-lib-rename|Show in Finder/, file);
  }
});

test("Copy reference writes the Markdown the library writes, and encodes a name that would break the link", async () => {
  const { markdownOf } = await import("../web/fileView.js");
  for (const name of ["a.png", "a.mp4", "a.pdf", "a.zip"]) assert.equal(markdownOf({ project: "a", path: name }), markdownFor(`media:a/${name}`, name), name);
  assert.equal(markdownOf({ project: "a", path: "my (1).png" }), "![my (1).png](media:a/my%20%281%29.png)");
});

test("a file dropped on a project's Media list is added without a reference", async t => {
  const sent = [];
  const p = await page(t, async url => { if (url.startsWith("/api/media/a?")) sent.push(url); return answer(url.startsWith("/api/media?") ? FILES : {}); });
  const drop = await import("../web/mediaDrop.js");
  const list = { closest: sel => (sel === "[data-drop-library]" ? { dataset: { dropLibrary: "a" } } : null) };
  const ev = { target: list, preventDefault() {}, dataTransfer: { types: ["Files"], items: [], files: [{ name: "x y.png" }] } };
  drop.fileDrag(ev);
  assert.equal(ev.dataTransfer.dropEffect, "copy");
  await drop.fileDrop(ev);
  assert.deepEqual(sent, ["/api/media/a?name=x%20y.png"]);
  assert.match(p.el("#toast").textContent, /Added 1 file to Media of Alpha/);
});

test("the settings page shows the library's place and counts, and the location routes move it", async t => {
  const s = setup();
  t.after(s.cleanup);
  const media = makeMedia({ home: s.home });
  await media.add("game", "a.png", [Buffer.from("a")]);
  s.board.comment("game/T-014.2", "ai", "media:game/a.png and media:game/gone.png");
  const server = makeServer({ home: s.home, now: () => s.clock.t });
  const url = `http://127.0.0.1:${await server.listen(0)}`;
  t.after(() => server.close());
  const call = async (method, body) => (await fetch(`${url}/api/media/location`, { method, body: body && JSON.stringify(body) })).json();
  const lib = path.join(s.home, "Library");
  assert.deepEqual(await call("GET"), { folder: lib, state: "ready", found: 1, missing: 1, unused: 0, skipped: [] });

  const { settingsPanes, settingsSubmit } = await import("../web/projectSettings.js");
  const html = settingsPanes({ id: "game", name: "Game" }, undefined, "", await call("GET"));
  assert.match(html, /Media library[\s\S]*Shared by all projects[\s\S]*1 missing, 0 unused[\s\S]*id="ps-library"[\s\S]*aria-label="Marketing profile"/);
  assert.equal(typeof settingsSubmit, "function");

  const moved = path.join(s.root, "moved");
  fs.renameSync(lib, moved);
  assert.equal((await call("GET")).state, "offline");
  assert.match((await call("PUT", { folder: path.join(s.root, "none") })).error, /No folder/);
  for (const folder of ["", "moved"]) assert.match((await call("PUT", { folder })).error, /whole path/);
  assert.deepEqual(await call("PUT", { folder: moved }), { folder: moved, state: "ready", found: 1, missing: 1, unused: 0, skipped: [] });
});

test("a link to an archived task opens it on the Archive tab, another stays on Open", async t => {
  const { S, openOnBoard, setRenderer } = await import("../web/state.js");
  const asked = [], task = { project: "a", id: "T-1.1" };
  globalThis.fetch = async url => { asked.push(url); return { ok: true, json: async () => ({ projects: [{ id: "a" }], tasks: url.includes("archived=1") ? [task, { project: "a", id: "T-1.2" }] : [task] }) }; };
  t.after(() => { delete globalThis.fetch; });
  S.project = "a";
  setRenderer(() => {});
  await openOnBoard("a/T-1.1");
  assert.deepEqual([S.tab, asked.length], ["open", 1]);
  await openOnBoard("a/T-1.2");
  assert.deepEqual([S.tab, S.sel, asked.length], ["archived", "a/T-1.2", 3]);
});
