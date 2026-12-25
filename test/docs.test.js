import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { HttpServer } from "../src/server/server.js";
import { makeDocs } from "../src/root.js";
import { checkDocPath } from "../src/domain/docs.js";
import { setup } from "./helpers.js";

/** A project with a few documents, the library and a running server. */
async function docsSetup(t) {
  const s = setup(); t.after(s.cleanup);
  const dir = path.join(s.game, "GameDocs");
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  put("Design.md", "# Design\n\nText.\n");
  put("Specs/Net.md", "# Net\n");
  put("Specs/notes.txt", "not a document");
  put("Archive/Old.md", "# Old\n");
  put("Standard/Core.md", "# Core\n");
  put(".hidden/x.md", "# hidden\n");
  const docs = makeDocs({ home: s.home, board: s.board });
  const server = new HttpServer(s.board, path.join(import.meta.dirname, "..", "web"), null, docs);
  const port = await server.listen(0);
  t.after(() => server.close());
  const api = async (p, init) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, init); return { status: r.status, body: await r.json() }; };
  const send = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ...s, dir, docs, api, send, file: p => `/api/docs/file?project=game&path=${encodeURIComponent(p)}` };
}

test("a document is read through the library and the API", async t => {
  const s = await docsSetup(t);
  const doc = s.docs.read("game", "Design.md");
  assert.equal(doc.path, "Design.md");
  assert.equal(doc.text, "# Design\n\nText.\n");
  assert.equal(doc.lastChange, null);
  const r = await s.api(s.file("Specs/Net.md"));
  assert.equal(r.status, 200);
  assert.equal(r.body.text, "# Net\n");
  assert.equal((await s.api(s.file("Missing.md"))).status, 404);
  assert.equal((await s.api(s.file("NoFolder/Missing.md"))).status, 404);
});

test("paths outside the docs folder or not Markdown are refused", async t => {
  const s = await docsSetup(t);
  for (const bad of ["../x.md", "/etc/x.md", "a/../../x.md", ".git/x.md", "x.txt", "", "C:\\x.md", "a\\b.md", "Specs/.x.md"]) {
    assert.throws(() => checkDocPath(bad), undefined, bad);
    assert.equal((await s.api(s.file(bad))).status, 400, bad);
  }
  assert.equal(checkDocPath("Specs//Net.md"), "Specs/Net.md");
});

test("the tree leaves out Archive, Standard and hidden folders", async t => {
  const s = await docsSetup(t);
  const { status, body } = await s.api("/api/docs/tree?project=game");
  assert.equal(status, 200);
  assert.deepEqual(body.map(n => n.name), ["Epics", "Specs", "Design.md"]);
  const epics = body[0];
  assert.deepEqual(epics.children.map(n => n.name), ["Completed", "Parked", "EPIC-009-bugs.md", "EPIC-014-online-lobby.md"]);
  assert.deepEqual(body[1].children.map(n => n.path), ["Specs/Net.md"]);
});

test("lastChange reads author and date from git, and is null outside git", async t => {
  const s = await docsSetup(t);
  const git = (...a) => execFileSync("git", ["-c", "user.name=Tabu", "-c", "user.email=t@x", ...a], { cwd: s.game, stdio: "ignore" });
  git("init", "-q"); git("add", "GameDocs/Design.md"); git("commit", "-q", "-m", "x");
  const change = s.docs.read("game", "Design.md").lastChange;
  assert.equal(change.author, "Tabu");
  assert.match(change.date, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(s.docs.read("game", "Specs/Net.md").lastChange, null);
});

test("a document saved through the API changes the file on disk, and a refused path is not written", async t => {
  const s = await docsSetup(t);
  const r = await s.api(s.file("Design.md"), s.send("PUT", { text: "# Changed\n" }));
  assert.equal(r.status, 200);
  assert.equal(r.body.text, "# Changed\n");
  assert.equal(fs.readFileSync(path.join(s.dir, "Design.md"), "utf8"), "# Changed\n");
  assert.equal((await s.api(s.file("Specs/New.md"), s.send("PUT", { text: "# New\n" }))).status, 200);
  assert.equal(fs.readFileSync(path.join(s.dir, "Specs", "New.md"), "utf8"), "# New\n");
  for (const bad of ["../escape.md", "/tmp/escape.md", "a/../../escape.md", ".git/x.md", "x.txt"]) {
    assert.equal((await s.api(s.file(bad), s.send("PUT", { text: "no" }))).status, 400, bad);
  }
  assert.equal((await s.api(s.file("NoFolder/x.md"), s.send("PUT", { text: "no" }))).status, 400);
  assert.equal((await s.api(s.file("Design.md"), s.send("PUT", {}))).status, 400);
  assert.ok(!fs.existsSync(path.join(s.game, "escape.md")) && !fs.existsSync(path.join(s.dir, "x.txt")) && !fs.existsSync(path.join(s.dir, "NoFolder")));
});

test("Linked lists open tasks that name the document, not other documents, not done tasks", async t => {
  const s = await docsSetup(t);
  s.board.update("game/T-014.2", { description: "Follow Design.md for the host rules." });
  s.board.update("game/T-014.3", { description: "See Other.md." });
  s.board.addTask({ project: "game", epic: "EPIC-014", title: "Cites in done-when", doneWhen: "matches Design.md" });
  s.board.update("game/T-014.1", { description: "Written up in Design.md" });
  const ids = p => s.api(`/api/docs/linked?project=game&path=${encodeURIComponent(p)}`).then(r => r.body.map(x => x.id));
  assert.deepEqual((await ids("Design.md")).sort(), ["T-014.2", "T-014.4"]);
  assert.deepEqual(await ids("Other.md"), ["T-014.3"]);
  assert.deepEqual(await ids("Specs/Net.md"), []);
  assert.equal((await s.api("/api/docs/linked?project=game&path=..%2Fx.md")).status, 400);
});

test("Linked leaves out a hidden task of a parked epic, and shows it when the epic is open (Design.md, Epics)", async t => {
  const s = await docsSetup(t);
  const k = s.board.addTask({ project: "game", epic: "EPIC-016", title: "Parked work", description: "Follow Design.md" });
  const ids = () => s.api("/api/docs/linked?project=game&path=Design.md").then(r => r.body.map(x => x.id));
  assert.equal(s.board.view({ project: "game" }).parkedEpics.some(e => e.id === "EPIC-016"), true);
  assert.equal((await ids()).includes(k.id), false);
  s.board.moveEpic("game", "EPIC-016", "open");
  assert.equal((await ids()).includes(k.id), true);
});

test("the tree orders numbered names as numbers: 0.8, 0.9, 0.10, 0.11", async t => {
  const s = await docsSetup(t);
  for (const v of ["0.10", "0.11", "0.8", "0.9"]) { fs.mkdirSync(path.join(s.dir, "Releases", v), { recursive: true }); fs.writeFileSync(path.join(s.dir, "Releases", v, "notes.md"), "# Notes\n"); }
  const { body } = await s.api("/api/docs/tree?project=game");
  assert.deepEqual(body.find(n => n.name === "Releases").children.map(n => n.name), ["0.8", "0.9", "0.10", "0.11"]);
});

test("the tree adds pictures, videos, PDFs and HTML files only when asked for, with their kind", async t => {
  const s = await docsSetup(t);
  const put = rel => { fs.mkdirSync(path.dirname(path.join(s.dir, rel)), { recursive: true }); fs.writeFileSync(path.join(s.dir, rel), "x"); };
  for (const rel of ["Images/map.PNG", "Images/run.command", "Specs/clip.mp4", "plan.pdf", "wire.html", "Archive/a.png", "Standard/b.png", ".h/c.png", "Tools/x.py"]) put(rel);
  const plain = (await s.api("/api/docs/tree?project=game")).body;
  assert.deepEqual(plain.map(n => n.name), ["Epics", "Specs", "Design.md"]);
  assert.ok(!JSON.stringify(plain).includes("kind"));
  const all = (await s.api("/api/docs/tree?project=game&files=1")).body;
  assert.deepEqual(all.map(n => n.name), ["Epics", "Images", "Specs", "Design.md", "plan.pdf", "wire.html"]);
  assert.deepEqual(all[1].children, [{ type: "file", name: "map.PNG", path: "Images/map.PNG", kind: "picture" }]);
  assert.deepEqual(all[2].children.map(n => [n.name, n.kind]), [["clip.mp4", "video"], ["Net.md", undefined]]);
  assert.deepEqual(all.slice(3).map(n => n.kind), [undefined, "pdf", "html"]);
});
