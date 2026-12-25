// doit media add, list and location, over a temp data folder.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeCli } from "../src/root.js";
import { setup } from "./helpers.js";

function fresh(t) {
  const s = setup();
  t.after(s.cleanup);
  const run = async (...argv) => {
    let out = "", err = "";
    const cli = makeCli({ home: s.home, out: { write: x => { out += x; } }, err: { write: x => { err += x; } } });
    const code = await cli.run(argv);
    return { code, out, err };
  };
  const file = (name, text) => {
    const p = path.join(s.root, name);
    fs.writeFileSync(p, text);
    return p;
  };
  return { ...s, run, file, lib: path.join(s.home, "Library") };
}

test("media add prints the reference as Markdown", async t => {
  const s = fresh(t);
  const shot = s.file("Boss fight.png", "picture");
  assert.deepEqual(await s.run("media", "add", "game", shot), { code: 0, out: "![Boss-fight.png](media:game/Boss-fight.png)\n", err: "" });
  assert.equal((await s.run("media", "add", "game", shot, "--name", "the end")).out, "![the-end.png](media:game/the-end.png)\n");
  assert.equal((await s.run("media", "add", "game", s.file("notes.txt", "n"))).out, "[notes.txt](media:game/notes.txt)\n");
  assert.equal(fs.readFileSync(shot, "utf8"), "picture");
});

test("media list gives reference, type and size", async t => {
  const s = fresh(t);
  assert.equal((await s.run("media", "list")).out, "No files.\n");
  await s.run("media", "add", "game", s.file("a.mp4", "x".repeat(2048)));
  assert.equal((await s.run("media", "list", "game")).out, "media:game/a.mp4  video  2.0 KB\n");
});

test("media location prints the folder and takes an existing one", async t => {
  const s = fresh(t);
  assert.equal((await s.run("media", "location")).out, `${s.lib}  (empty)\n`);
  await s.run("media", "add", "game", s.file("a.png", "a"));
  const moved = path.join(s.root, "moved");
  fs.renameSync(s.lib, moved);
  assert.equal((await s.run("media", "location")).out, `${s.lib}  (offline)\n`);
  assert.equal((await s.run("media", "list")).code, 1);
  assert.equal((await s.run("media", "location", path.join(s.root, "none"))).code, 1);
  assert.equal((await s.run("media", "location", moved)).out, `Library is now ${moved}: 1 file listed, 0 referenced files found, 0 missing\n`);
});

test("a refusal prints the message and exits 1", async t => {
  const s = fresh(t);
  for (const [argv, message] of [
    [["add", "game", path.join(s.root, "none.png")], /No file/],
    [["add", "game", s.root], /Not a file/],
    [["add", "nope", s.file("a.png", "a")], /No project nope/],
    [["add", "game"], /Missing file/],
    [["list", "nope"], /No project/],
    [["move"], /Usage/],
  ]) {
    const got = await s.run("media", ...argv);
    assert.equal(got.code, 1, argv.join(" "));
    assert.match(got.err, message);
  }
  assert.equal(fs.existsSync(s.lib), false);
});

test("help lists the media commands", async t => {
  const out = (await fresh(t).run("help")).out;
  for (const c of ["media add", "media list", "media location"]) assert.match(out, new RegExp(`doit ${c}`));
});
