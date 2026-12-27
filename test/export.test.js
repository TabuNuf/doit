// doit export: two projects as plain files, every link pointing at a file in the result. Temp folders only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeCli, makeMedia, makeBoardDb, makeBoard } from "../src/root.js";
import { relativeLink } from "../src/domain/boardExport.js";
import { ExportFolder } from "../src/store/exportFolder.js";
import { setup } from "./helpers.js";

const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

async function fresh(t) {
  const s = setup();
  t.after(s.cleanup);
  const store = makeBoardDb({ home: s.home, now: () => s.clock.t });
  const board = makeBoard({ home: s.home, now: () => s.clock.t, store });
  board.addProject({ name: "Two", path: path.join(s.root, "two"), docs: "Docs" });
  fs.mkdirSync(path.join(s.root, "two", "Docs"), { recursive: true });
  const media = makeMedia({ home: s.home, source: store.source });
  await media.add("game", "a.png", [Buffer.from("a")]);
  await media.add("two", "clip.mp4", [Buffer.from("v")]);
  fs.writeFileSync(path.join(s.home, "Library", "game", "my (1).png"), "m");
  const docs = path.join(s.game, "GameDocs");
  put(path.join(docs, "Sub", "Design.md"), "![a](media:game/a.png) [v](media:two/clip.mp4) ![m](media:game/my%20%281%29.png) [next](../Plain.md)\n\n`media:game/a.png`\n");
  put(path.join(docs, "Plain.md"), "plain\n");
  put(path.join(docs, "wire.html"), "<a href=\"media:game/a.png\">x</a>");
  put(path.join(docs, ".hidden", "x.md"), "x");
  put(path.join(s.root, "secret.txt"), "s");
  fs.symlinkSync(path.join(s.root, "secret.txt"), path.join(docs, "out.txt"));
  fs.symlinkSync(path.join(docs, "Plain.md"), path.join(docs, "same.md"));
  fs.symlinkSync(docs, path.join(docs, "Sub", "loop"));
  store.source.writeEpicText("game", "EPIC-014", "# EPIC-014: Online lobby\n\nSee ![a](media:game/a.png).\n\n## Tasks\n\n## Notes\n");
  board.update("game/T-014.2", { description: "![a](media:game/a.png)", doneWhen: "media:game/a.png shows" });
  board.comment("game/T-014.3", "ai", "look: [clip](media:two/clip.mp4)");
  const run = (...argv) => {
    let out = "", err = "";
    const code = makeCli({ home: s.home, out: { write: x => { out += x; } }, err: { write: x => { err += x; } } }).run(["export", ...argv]);
    return { code, out, err };
  };
  return { ...s, store, board, docs, run, to: path.join(s.root, "out") };
}

/** Every Markdown link of the export, as `[file, the path it points at]`. */
const links = top => walk(top).filter(f => f.endsWith(".md")).flatMap(f => [...fs.readFileSync(f, "utf8").replace(/`[^`]*`/g, "").matchAll(/\]\(([^)\s]+)\)/g)]
  .map(m => [f, path.resolve(path.dirname(f), decodeURIComponent(m[1]))]));

test("a relative link climbs out of its folder and encodes what would break it", () => {
  assert.equal(relativeLink("p/Docs/Sub/a.md", "p/Media/my (1).png"), "../../Media/my%20%281%29.png");
  assert.equal(relativeLink("p/Tasks/T.md", "q/Media/blå.png"), "../../q/Media/blå.png");
});

test("two projects are exported and every link points at a file in the result", async t => {
  const s = await fresh(t);
  const before = fs.readFileSync(path.join(s.docs, "Sub", "Design.md"), "utf8");
  const got = s.run(s.to);
  assert.equal(got.code, 0, got.err + got.out);
  assert.match(got.out, /game: \d+ docs files, \d+ epics, \d+ tasks, 2 media files\ntwo: 0 docs files, 1 epic, 0 tasks, 1 media file\n/);
  assert.match(got.out, /left out game doc Sub\/loop \(/);
  assert.match(got.out, /left out game doc out\.txt/);
  assert.match(got.out, /Marketing contacts and mail are not included\./);

  const found = links(s.to);
  assert.ok(found.length > 8);
  for (const [from, to] of found) assert.ok(to.startsWith(fs.realpathSync(s.to)) || to.startsWith(s.to), `${from}: ${to}`);
  for (const [from, to] of found) assert.ok(fs.statSync(to, { throwIfNoEntry: false })?.isFile(), `${from}: ${to}`);

  const read = rel => fs.readFileSync(path.join(s.to, rel), "utf8");
  assert.equal(read("game/Docs/Sub/Design.md"), "![a](../../Media/a.png) [v](../../../two/Media/clip.mp4) ![m](../../Media/my%20%281%29.png) [next](../Plain.md)\n\n`media:game/a.png`\n");
  assert.equal(read("game/Docs/same.md"), "plain\n");
  assert.match(read("game/Docs/wire.html"), /media:game\/a\.png/);
  assert.match(read("game/Epics/EPIC-014.md"), /Status: Active {2}\nPlace: open[\s\S]*!\[a\]\(\.\.\/Media\/a\.png\)[\s\S]*## Tasks\n\n- \[x\] \[T-014\.1 /);
  assert.match(read("game/Tasks/T-014.2.md"), /Epic: \[EPIC-014 Online lobby\]\(\.\.\/Epics\/EPIC-014\.md\)[\s\S]*## Done when\n\n\.\.\/Media\/a\.png shows/);
  assert.ok(fs.existsSync(path.join(s.to, "game", "Epics", "EPIC-013.md")));
  assert.ok(fs.existsSync(path.join(s.to, "game", "Tasks", "T-013.1.md")), "archived tasks too");
  for (const rel of ["game/Docs/out.txt", "game/Docs/.hidden", "game/Docs/Sub/loop"]) assert.ok(!fs.existsSync(path.join(s.to, rel)), rel);
  assert.equal(fs.readFileSync(path.join(s.docs, "Sub", "Design.md"), "utf8"), before);
  assert.ok(!fs.existsSync(path.join(s.home, "marketing.db")));
  assert.deepEqual(fs.readdirSync(s.root).filter(n => n.startsWith(".doit-export")), []);
});

test("versions.md holds a released and a running version with links that resolve, and the export writes nothing to the board", async t => {
  const s = await fresh(t);
  s.board.addVersion("game", { number: "1.1.0", goal: "Ship ![a](media:game/a.png)", target: "2027-01-31" });
  s.board.addVersion("game", { number: "1.0.0" });
  s.board.joinVersion("game", "1.0.0", "EPIC-013");
  s.board.joinVersion("game", "1.1.0", "EPIC-014");
  s.board.setEpicStatus("game", "EPIC-014", "Planned");
  for (const [number, to] of [["1.0.0", "Locked"], ["1.0.0", "Stabilizing"], ["1.0.0", "Released"], ["1.1.0", "Locked"]])
    s.board.setVersionState("game", number, to, { reason: "as is", wait: [], join: [] });
  const state = () => JSON.stringify([s.board.listVersions("game"), s.board.list({ project: "game", state: "archived" })]);
  const before = state();
  s.board.setProjectVersions("two", false);
  const got = s.run(s.to);
  assert.equal(got.code, 0, got.err + got.out);
  assert.equal(state(), before);
  const text = fs.readFileSync(path.join(s.to, "game", "versions.md"), "utf8");
  assert.match(text, /## 1\.0\.0\n\n- State: Released\n[^]*- Released: [^]*- Shipped around: as is\n[^]*\[EPIC-013 [^\]]*\]\(Epics\/EPIC-013\.md\)[^]*## 1\.1\.0\n\n- State: Locked\n- Goal: Ship !\[a\]\(Media\/a\.png\)\n- Target: 2027-01-31\n[^]*\(Epics\/EPIC-014\.md\)/);
  const log = text.split("## 1.0.0")[1].split("## 1.1.0")[0];
  assert.ok(log.indexOf("state · Locked") < log.indexOf("state · Released"), "oldest first");
  for (const [from, to] of links(s.to)) assert.ok(fs.statSync(to, { throwIfNoEntry: false })?.isFile(), `${from}: ${to}`);
  assert.ok(!fs.existsSync(path.join(s.to, "two", "versions.md")));
});

test("a project with versions turned off still takes them along", async t => {
  const s = await fresh(t);
  s.board.addVersion("game", { number: "1.0.0" });
  s.board.setProjectVersions("game", false);
  assert.equal(s.run(s.to).code, 0);
  assert.match(fs.readFileSync(path.join(s.to, "game", "versions.md"), "utf8"), /## 1\.0\.0/);
});

test("one project takes another's referred file along; a missing one is listed and exits 1", async t => {
  const s = await fresh(t);
  put(path.join(s.docs, "Gone.md"), "![g](media:game/gone.png)\n");
  fs.mkdirSync(s.to);
  const got = s.run(s.to, "--project", "game");
  assert.equal(got.code, 1);
  assert.match(got.out, /missing media:game\/gone\.png in game doc Gone\.md/);
  assert.match(got.err, /1 missing file/);
  assert.ok(fs.existsSync(path.join(s.to, "two", "Media", "clip.mp4")));
  assert.ok(!fs.existsSync(path.join(s.to, "two", "Epics")));
  assert.match(fs.readFileSync(path.join(s.to, "game", "Docs", "Gone.md"), "utf8"), /media:game\/gone\.png/);
});

test("a target that is used, or in or around Doit's and the projects' folders, is refused; offline writes nothing", async t => {
  const s = await fresh(t);
  put(path.join(s.root, "full", "x"), "x");
  fs.symlinkSync(s.docs, path.join(s.root, "alias"));
  for (const [target, why] of [[path.join(s.root, "full"), /new or empty/], [path.join(s.game, "out"), /inside/], [path.join(s.root, "alias", "out"), /inside/],
    [path.join(s.home, "out"), /inside/], [path.join(s.home, "Library", "out"), /inside/], [s.root, /holds/], [path.join(s.root, "none", "out"), /No folder/]]) {
    const got = s.run(target);
    assert.equal(got.code, 1, target);
    assert.match(got.err, why, target);
  }
  assert.match(s.run(s.to, "--project", "nope").err, /No project nope/);
  fs.renameSync(path.join(s.home, "Library"), path.join(s.root, "away"));
  assert.match(s.run(s.to).err, /Library offline/);
  assert.ok(!fs.existsSync(s.to));
});

test("a write that fails leaves neither the temp folder nor the target", async t => {
  const s = await fresh(t);
  const folder = new ExportFolder(() => []);
  assert.throws(() => folder.write(s.to, { texts: [{ to: "a.md", text: "a" }], copies: [{ to: "b", from: path.join(s.root, "none") }] }), /ENOENT/);
  assert.ok(!fs.existsSync(s.to));
  assert.deepEqual(fs.readdirSync(s.root).filter(n => n.startsWith(".doit-export")), []);
});

test("project ids and files that differ only in case do not overwrite each other", async t => {
  const { BoardExport } = await import("../src/domain/boardExport.js");
  let written;
  const source = { projects: () => [{ id: "p" }, { id: "P" }], load: () => ({ epics: [], files: new Map(), archivedIds: new Set() }), epicText: () => "" };
  const library = { location: () => ({ state: "ready" }), list: () => [{ name: "a.png" }, { name: "A.png" }], locate: (p, n) => `/${p}/${n}` };
  new BoardExport(source, library, { check: f => f, docsFiles: () => ({ files: [], leftOut: [] }), write: (f, plan) => { written = plan.copies.map(c => c.to); } }).export("x");
  assert.deepEqual(written, ["p/Media/a.png", "p/Media/A-2.png", "P-2/Media/a.png", "P-2/Media/A-2.png"]);
});
