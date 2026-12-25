// Who refers to a file, what is missing or unused, and the rename that changes every reference. Temp folders only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { findRefs, replaceRefs, resolveName } from "../src/domain/mediaUses.js";
import { makeBoardDb, makeBoard, makeCli, makeMedia, makeServer } from "../src/root.js";
import { setup, addProfiles } from "./helpers.js";

const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

/** A project with documents, board texts and two library files that refer to and are referred to. */
async function fresh(t) {
  const s = setup();
  t.after(s.cleanup);
  const store = makeBoardDb({ home: s.home, now: () => s.clock.t });
  const board = makeBoard({ home: s.home, now: () => s.clock.t, store });
  const media = makeMedia({ home: s.home, source: store.source });
  await media.add("game", "a.png", [Buffer.from("a")]);
  await media.add("game", "aa.png", [Buffer.from("aa")]);
  const docs = path.join(s.game, "GameDocs"), lib = path.join(s.home, "Library", "game");
  const doc = rel => path.join(docs, rel);
  put(doc("Design.md"), "![x](media:game/a.png) and media:game/aa.png, media:game/a.png.bak.\n\n`media:game/a.png`\n\n```\n![x](media:game/a.png)\n```\n");
  put(doc("Archive/old.md"), "[old](media:game/A.PNG)\n");
  put(doc("Standard/Core/std.md"), "media:game/a.png\n");
  put(doc("node_modules/x.md"), "media:game/a.png\n");
  put(doc(".hidden/x.md"), "media:game/a.png\n");
  put(path.join(s.root, "outside", "o.md"), "media:game/a.png\n");
  fs.symlinkSync(path.join(s.root, "outside"), doc("Linked"));
  store.source.writeEpicText("game", "EPIC-014", "# EPIC-014: Online lobby\n\nSee ![a](media:game/a.png).\n\n## Findings\n");
  board.update("game/T-014.2", { description: "![a](media:game/a%2Epng)", doneWhen: "media:game/a.png shows" });
  board.comment("game/T-014.3", "ai", "look: media:game/a.png");
  const read = rel => fs.readFileSync(doc(rel), "utf8");
  return { ...s, store, board, media, docs, doc, lib, read, files: () => fs.readdirSync(lib).sort() };
}

const updatedAll = s => s.store.db.db.prepare("SELECT updated FROM epics UNION ALL SELECT updated FROM tasks").all();

test("references are found and replaced by place, outside code only", () => {
  const text = "`media:p/a.png` media:p/a.png, media:p/aa.png media:p/a.png.bak\r\n```\r\nmedia:p/a.png\r\n```\r\n(media:p/a.png)";
  const wanted = r => r.ref === "media:p/a.png";
  assert.equal(findRefs(text, wanted).length, 2);
  assert.equal(replaceRefs(text, wanted, "media:p/b.png"), "`media:p/a.png` media:p/b.png, media:p/aa.png media:p/a.png.bak\r\n```\r\nmedia:p/a.png\r\n```\r\n(media:p/b.png)");
});

test("a name is matched decoded and composed, another case only when none is exact", () => {
  assert.equal(resolveName(["blå.png"], "blå.png".normalize("NFD")), "blå.png");
  assert.equal(resolveName(["blå.png".normalize("NFD")], "bl%C3%A5.png"), "blå.png".normalize("NFD"));
  assert.equal(resolveName(["a.png", "A.png"], "A.png"), "A.png");
  assert.equal(resolveName(["a.png"], "A.PNG"), "a.png");
  assert.equal(resolveName(["a.png"], "b.png"), undefined);
});

test("uses lists documents, epic text, descriptions, done-whens and comments", async t => {
  const s = await fresh(t);
  const got = s.media.uses("media:game/a.png").map(p => `${p.kind} ${p.path ?? p.id} ${p.part ?? ""}`.trim()).sort();
  assert.deepEqual(got, ["doc Archive/old.md", "doc Design.md", "doc Standard/Core/std.md", "epic EPIC-014 text",
    "task T-014.2 description", "task T-014.2 done-when", "task T-014.3 comment"]);
  assert.deepEqual(s.media.uses("game/aa.png").map(p => p.path), ["Design.md"]);
});

test("check lists missing and unused files", async t => {
  const s = await fresh(t);
  await s.media.add("game", "spare.pdf", [Buffer.from("s")]);
  put(s.doc("Gone.md"), "media:game/gone.png and media:nope/x.png\n");
  const all = s.media.check();
  assert.deepEqual(all.missing.map(m => m.ref).sort(), ["media:game/a.png.bak", "media:game/gone.png", "media:nope/x.png"]);
  assert.deepEqual(all.missing.find(m => m.ref === "media:nope/x.png").places, [{ project: "game", kind: "doc", path: "Gone.md" }]);
  assert.deepEqual(all.unused, [{ ref: "media:game/spare.pdf", size: 1 }]);
  assert.equal(all.found, 2);
  assert.deepEqual(s.media.check("game").missing.map(m => m.ref).sort(), ["media:game/a.png.bak", "media:game/gone.png"]);
  assert.throws(() => s.media.check("nope"), /No project/);
});

test("check of one project counts uses in every project, and a shared docs folder is read once", async t => {
  const s = await fresh(t);
  const other = addProfiles(s);
  put(path.join(other, "use.md"), "media:game/spare.pdf\n");
  await s.media.add("game", "spare.pdf", [Buffer.from("s")]);
  s.board.addProject({ name: "Twin", path: s.docs, docs: "." });
  assert.deepEqual(s.media.check("game").unused, []);
  assert.equal(s.media.uses("game/aa.png").length, 1);
  assert.equal(s.media.rename("game/aa.png", "b").changed.length, 1);
});

test("a rename changes documents and board texts, leaves Standard/, code and updated dates", async t => {
  const s = await fresh(t);
  const before = updatedAll(s);
  s.clock.t = new Date("2026-12-01T09:00:00");
  const got = s.media.rename("media:game/a.png", "Boss fight");
  assert.equal(got.ref, "media:game/Boss-fight.png");
  assert.deepEqual(s.files(), ["Boss-fight.png", "aa.png"]);
  assert.equal(s.read("Design.md"), "![x](media:game/Boss-fight.png) and media:game/aa.png, media:game/a.png.bak.\n\n`media:game/a.png`\n\n```\n![x](media:game/a.png)\n```\n");
  assert.equal(s.read("Archive/old.md"), "[old](media:game/Boss-fight.png)\n");
  for (const rel of ["Standard/Core/std.md", "node_modules/x.md", ".hidden/x.md"]) assert.equal(s.read(rel), "media:game/a.png\n", rel);
  assert.equal(fs.readFileSync(path.join(s.root, "outside", "o.md"), "utf8"), "media:game/a.png\n");
  assert.deepEqual(got.left.map(p => p.path), ["Standard/Core/std.md"]);
  assert.equal(got.changed.length, 6);
  assert.match(s.board.epicDocument("game", "EPIC-014").text, /media:game\/Boss-fight\.png/);
  const task = s.board.get("game/T-014.2");
  assert.equal(task.description, "![a](media:game/Boss-fight.png)");
  assert.equal(task.doneWhen, "media:game/Boss-fight.png shows");
  assert.equal(s.board.get("game/T-014.3").comments[0].text, "look: media:game/Boss-fight.png");
  assert.deepEqual(updatedAll(s), before);
  assert.ok(s.store.db.backupFiles().includes("board-2026-12-01.db"));
});

test("a rename keeps the extension, refuses a name in use and can change case alone", async t => {
  const s = await fresh(t);
  assert.throws(() => s.media.rename("game/a.png", "aa"), /in use/);
  assert.throws(() => s.media.rename("game/a.png", "AA.png"), /in use/);
  assert.throws(() => s.media.rename("game/a.png", "a.jpg"), /extension/);
  assert.throws(() => s.media.rename("game/a.png", "  "), /new name/);
  assert.throws(() => s.media.rename("game/none.png", "b"), /Missing/);
  assert.equal(s.media.rename("game/a.png", "A.PNG").ref, "media:game/A.png");
  assert.deepEqual(s.files(), ["A.png", "aa.png"]);
  assert.match(s.read("Design.md"), /media:game\/A\.png\) and/);
});

test("a failed rename puts back the documents, board.db and the file", async t => {
  const s = await fresh(t);
  const texts = () => [s.read("Design.md"), s.read("Archive/old.md"), s.board.get("game/T-014.2").description, s.board.get("game/T-014.3").comments[0].text];
  const before = texts();
  // A folder in the way of the new name fails the last step, the file.
  fs.mkdirSync(path.join(s.lib, "taken.png"));
  assert.throws(() => s.media.rename("game/a.png", "taken"), /in use.*Everything was put back/);
  assert.deepEqual(texts(), before);
  assert.deepEqual(s.files(), ["a.png", "aa.png", "taken.png"]);
});

test("media rename and check on the command line", async t => {
  const s = await fresh(t);
  const run = argv => {
    let out = "", err = "";
    const code = makeCli({ home: s.home, out: { write: x => { out += x; } }, err: { write: x => { err += x; } } }).run(argv);
    return { code, out, err };
  };
  const bad = run(["media", "check"]);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /missing media:game\/a\.png\.bak\n {2}in game doc Design\.md\n/);
  assert.match(bad.err, /1 missing file/);
  const done = run(["media", "rename", "game/a.png", "boss"]);
  assert.match(done.out, /^media:game\/a\.png is now media:game\/boss\.png\n/);
  assert.match(done.out, /changed game task T-014\.2 done-when\n/);
  assert.match(done.out, /left game doc Standard\/Core\/std\.md/);
  fs.renameSync(path.join(s.home, "Library"), path.join(s.root, "away"));
  const off = run(["media", "check"]);
  assert.equal(off.code, 1);
  assert.match(off.err, /Library offline/);
  assert.equal(off.out, "");
});

test("the list, uses and rename routes", async t => {
  const s = await fresh(t);
  const server = makeServer({ home: s.home, now: () => s.clock.t });
  const url = `http://127.0.0.1:${await server.listen(0)}`;
  t.after(() => server.close());
  const json = async (p, body) => (await fetch(url + p, body && { method: "POST", body: JSON.stringify(body) })).json();
  assert.deepEqual((await json("/api/media?project=game")).map(f => f.name), ["a.png", "aa.png"]);
  assert.equal((await json("/api/media/uses?ref=media%3Agame%2Faa.png")).length, 1);
  assert.equal((await json("/api/media/rename", { ref: "media:game/aa.png", newName: "c" })).ref, "media:game/c.png");
  assert.match((await json("/api/media/rename", { ref: "media:game/c.png", newName: "a" })).error, /in use/);
});
