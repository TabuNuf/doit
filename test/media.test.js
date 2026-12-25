// The media library: names, references and adding a file. Every folder is a temp one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cleanName, fileKind, markdownFor, mediaRefs, checkMediaName } from "../src/domain/media.js";
import { defaultLibrary, makeMedia } from "../src/root.js";
import { SettingsFile } from "../src/store/settings.js";
import { MediaFolder } from "../src/store/mediaFolder.js";
import { ChangeWatcher } from "../src/store/changeWatcher.js";
import { setup } from "./helpers.js";

const chunks = async function* (...parts) { for (const p of parts) yield Buffer.from(p); };

function fresh(t) {
  const s = setup();
  t.after(s.cleanup);
  return { ...s, media: makeMedia({ home: s.home }), lib: path.join(s.home, "Library"), settings: new SettingsFile(s.home) };
}

test("names are cleaned, keeping Danish letters and the extension", () => {
  assert.equal(cleanName("Boss fight (v2).mp4"), "Boss-fight-v2.mp4");
  assert.equal(cleanName("blåbærgrød.png".normalize("NFD")), "blåbærgrød.png");
  assert.equal(cleanName("a  --  b.PNG"), "a-b.PNG");
  assert.equal(cleanName(".png"), "file.png");
  assert.equal(cleanName("???.png"), "file.png");
  assert.equal(cleanName(""), "file");
  assert.doesNotMatch(cleanName("../../etc/passwd"), /^\.|\//);
});

test("kinds, Markdown and references", () => {
  assert.deepEqual(["a.JPG", "a.mov", "a.pdf", "a.htm", "a.zip", "a"].map(fileKind), ["picture", "video", "pdf", "html", "other", "other"]);
  assert.equal(markdownFor("media:game/a.png", "a.png"), "![a.png](media:game/a.png)");
  assert.equal(markdownFor("media:game/a.pdf", "a.pdf"), "[a.pdf](media:game/a.pdf)");
  const text = "![x](media:game/a.png) and media:game/b.pdf.\n`media:game/no.png` ``a ` media:game/no2.png``\n\n```\nmedia:game/no3.png\n```\n~~~~\n~~~\nmedia:game/no4.png\n~~~~\nsocial-media:x/y [c](media:game/c.zip)";
  assert.deepEqual(mediaRefs(text).map(r => r.ref), ["media:game/a.png", "media:game/b.pdf", "media:game/c.zip"]);
});

test("checkMediaName refuses paths, hidden names and unknown projects", () => {
  for (const [p, n] of [["game", ".."], ["game", "a/b"], ["game", "a\\b"], ["game", ".x"], ["nope", "a.png"], ["game", ""]]) assert.throws(() => checkMediaName(p, n, ["game"]), n);
});

test("the default library is inside any data folder but the real one", () => {
  assert.equal(defaultLibrary("/tmp/x"), "/tmp/x/Library");
  assert.equal(defaultLibrary(path.join(os.homedir(), "Library", "Application Support", "Doit")), path.join(os.homedir(), "Doit Library"));
});

test("the first add makes the library and writes the key", async t => {
  const s = fresh(t);
  assert.deepEqual(s.media.location(), { folder: s.lib, state: "empty" });
  assert.equal(fs.existsSync(s.lib), false);
  const got = await s.media.add("game", "Boss fight.mp4", chunks("ab", "cd"));
  assert.deepEqual(got, { ref: "media:game/Boss-fight.mp4", name: "Boss-fight.mp4", kind: "video", markdown: "![Boss-fight.mp4](media:game/Boss-fight.mp4)" });
  assert.equal(fs.readFileSync(s.media.locate("game", got.name), "utf8"), "abcd");
  assert.equal(s.settings.read().mediaFolder, s.lib);
  assert.equal(s.settings.read().projects.length, 1);
  assert.deepEqual(s.media.list(), [{ ref: got.ref, name: got.name, kind: "video", size: 4 }]);
});

test("a name in use takes the next number, the same bytes give the existing reference", async t => {
  const s = fresh(t);
  const big = "x".repeat(200000);
  await s.media.add("game", "a.png", chunks(big));
  assert.equal((await s.media.add("game", "a.png", chunks(big.slice(1) + "y"))).name, "a-2.png");
  assert.equal((await s.media.add("game", "a.png", chunks(big))).name, "a.png");
  assert.equal((await s.media.add("game", "a.png", chunks(big.slice(1), "y"))).name, "a-2.png");
  assert.deepEqual(fs.readdirSync(path.join(s.lib, "game")).sort(), ["a-2.png", "a.png"]);
});

test("adds at the same time do not overwrite each other", async t => {
  const s = fresh(t);
  const got = await Promise.all(["1", "2", "3"].map(x => s.media.add("game", "a.txt", chunks(x))));
  assert.deepEqual(got.map(g => fs.readFileSync(s.media.locate("game", g.name), "utf8")), ["1", "2", "3"]);
  assert.equal(new Set(got.map(g => g.name)).size, 3);
});

test("a failed add leaves nothing", async t => {
  const s = fresh(t);
  const broken = async function* () { yield Buffer.from("a"); throw new Error("disk gone"); };
  await assert.rejects(s.media.add("game", "a.png", broken()), /disk gone/);
  assert.equal(fs.existsSync(s.lib), false);
  assert.equal(s.settings.read().mediaFolder, undefined);
  await assert.rejects(s.media.add("nope", "a.png", chunks("a")), /No project nope/);
});

test("an offline library refuses an add and is never made", async t => {
  const s = fresh(t);
  const gone = path.join(s.root, "drive", "Library");
  s.settings.write({ ...s.settings.read(), mediaFolder: gone });
  assert.equal(s.media.location().state, "offline");
  await assert.rejects(s.media.add("game", "a.png", chunks("a")), /Library offline/);
  assert.throws(() => s.media.list("game"), /Library offline/);
  assert.equal(fs.existsSync(path.join(s.root, "drive")), false);
});

test("locate and setLocation stay inside their folders", async t => {
  const s = fresh(t);
  await s.media.add("game", "a.png", chunks("a"));
  assert.throws(() => s.media.locate("game", "../../settings.json"), /slash/);
  fs.symlinkSync(path.join(s.home, "settings.json"), path.join(s.lib, "game", "out.json"));
  assert.throws(() => s.media.locate("game", "out.json"), /inside the library/);
  assert.deepEqual(s.media.list("game").map(f => f.name), ["a.png"]);
  assert.throws(() => s.media.locate("game", "no.png"), e => e.status === 404);
  assert.throws(() => s.media.setLocation(path.join(s.root, "none")), /No folder/);
  const moved = path.join(s.root, "moved");
  fs.renameSync(s.lib, moved);
  assert.deepEqual(s.media.setLocation(moved), { folder: moved, state: "ready" });
  assert.equal(s.media.list("game").length, 1);
});

test("the watcher follows the library and passes over its temp files", async t => {
  const s = fresh(t);
  const one = path.join(s.root, "one"), two = path.join(s.root, "two");
  fs.mkdirSync(one);
  fs.mkdirSync(two);
  s.settings.write({ ...s.settings.read(), mediaFolder: one });
  const watcher = new ChangeWatcher(s.settings, s.home, { debounce: 60, rescan: 100000, media: new MediaFolder(s.settings, s.lib) });
  t.after(() => watcher.close());
  let calls = 0;
  watcher.subscribe(() => calls++);
  const wait = () => new Promise(r => setTimeout(r, 500));
  await wait();
  calls = 0;
  fs.writeFileSync(path.join(one, ".doit-add-1"), "a");
  await wait();
  assert.equal(calls, 0);
  fs.writeFileSync(path.join(one, "a.png"), "a");
  await wait();
  assert.equal(calls, 1);
  s.settings.write({ ...s.settings.read(), mediaFolder: two });
  await wait();
  calls = 0;
  fs.writeFileSync(path.join(two, "b.png"), "b");
  await wait();
  assert.equal(calls, 1);
});
