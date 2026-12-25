// Serving, receiving and opening files: ranges, what is refused, and HTML kept away from Doit's origin.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { makeServer, makeMedia } from "../src/root.js";
import { byteRange } from "../src/server/fileRoutes.js";
import { FileOpener } from "../src/store/fileOpener.js";
import { setup } from "./helpers.js";

/** A running server over one project, with a docs folder and a library that hold a file or two; `runs` is what was opened. */
async function served(t) {
  const s = setup(); t.after(s.cleanup);
  const docs = path.join(s.game, "GameDocs"), lib = path.join(s.home, "Library", "game"), runs = [];
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const media = makeMedia({ home: s.home });
  await media.add("game", "clip.mp4", [Buffer.from("0123456789")]);
  put(path.join(docs, "Images", "æ map%.png"), "png");
  put(path.join(docs, "wire.html"), "<script>1</script>");
  put(path.join(docs, "art.svg"), "<svg/>");
  put(path.join(docs, "run.command"), "echo");
  put(path.join(docs, ".secret.png"), "no");
  put(path.join(s.game, "outside.png"), "no");
  const server = makeServer({ home: s.home, now: () => s.clock.t, opener: new FileOpener(async (p, a) => { runs.push([p, ...a]); }) });
  const port = await server.listen(0);
  t.after(() => server.close());
  const url = `http://127.0.0.1:${port}`;
  const post = (p, body, headers = {}) => fetch(url + p, { method: "POST", headers, body: typeof body === "object" && !Buffer.isBuffer(body) ? JSON.stringify(body) : body });
  /** A request with a path or headers fetch would not send as written. */
  const raw = (p, headers = {}, method = "GET") => new Promise((resolve, reject) => {
    const req = http.request({ port, host: "127.0.0.1", path: p, headers, method }, res => { let text = ""; res.on("data", c => { text += c; }); res.on("end", () => resolve({ status: res.statusCode, text })); });
    req.on("error", reject); req.end();
  });
  return { ...s, docs, lib, runs, url, port, post, raw, put, get: (p, headers) => fetch(url + p, { headers }) };
}

test("a byte range is read, refused outside the file, and ignored when it is not one range", () => {
  assert.deepEqual(byteRange("bytes=2-5", 10), { start: 2, end: 5 });
  assert.deepEqual(byteRange("bytes=2-", 10), { start: 2, end: 9 });
  assert.deepEqual(byteRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.deepEqual(byteRange("bytes=0-99", 10), { start: 0, end: 9 });
  assert.equal(byteRange("bytes=10-", 10), null);
  assert.equal(byteRange("bytes=-0", 10), null);
  assert.equal(byteRange("bytes=0-", 0), null);
  for (const h of [undefined, "bytes=-", "bytes=5-2", "bytes=0-1,4-5", "lines=1-2"]) assert.equal(byteRange(h, 10), undefined, h);
});

test("a video is served whole and by range", async t => {
  const s = await served(t);
  const whole = await s.get("/files/media/game/clip.mp4");
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-type"), "video/mp4");
  assert.equal(whole.headers.get("accept-ranges"), "bytes");
  assert.equal(whole.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await whole.text(), "0123456789");
  const part = await s.get("/files/media/game/clip.mp4", { Range: "bytes=4-6" });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 4-6/10");
  assert.equal(await part.text(), "456");
  const past = await s.get("/files/media/game/clip.mp4", { Range: "bytes=50-" });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get("content-range"), "bytes */10");
});

test("a docs file is served under its own name, an empty file too", async t => {
  const s = await served(t);
  const r = await s.get(`/files/docs/game/Images/${encodeURIComponent("æ map%.png")}`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "png");
  s.put(path.join(s.docs, "empty.png"), "");
  const empty = await s.get("/files/docs/game/empty.png");
  assert.equal(empty.status, 200);
  assert.equal(await empty.text(), "");
});

test("HTML is never served, not through a link or in capitals either; SVG is boxed in and unknown types are plain bytes", async t => {
  const s = await served(t);
  fs.symlinkSync(path.join(s.docs, "wire.html"), path.join(s.docs, "fake.png"));
  for (const n of ["a.HTM", "a.xhtml"]) s.put(path.join(s.docs, n), "<script>1</script>");
  for (const p of ["wire.html", "fake.png", "a.HTM", "a.xhtml"]) assert.equal((await s.get(`/files/docs/game/${p}`)).status, 403, p);
  const svg = await s.get("/files/docs/game/art.svg");
  assert.equal(svg.headers.get("content-security-policy"), "sandbox");
  assert.equal((await s.get("/files/docs/game/run.command")).headers.get("content-type"), "application/octet-stream");
});

test("paths outside, hidden files and unknown places are refused", async t => {
  const s = await served(t);
  fs.symlinkSync(path.join(s.game, "outside.png"), path.join(s.docs, "out.png"));
  fs.symlinkSync(path.join(s.game, "outside.png"), path.join(s.lib, "out.png"));
  for (const p of ["docs/game/..%2Foutside.png", "docs/game/.secret.png", "docs/game/out.png", "media/game/out.png", "media/game/..%2F..%2Fsettings.json", "media/nope/a.png", "docs/nope/a.png", "other/game/a.png", "docs/game/", "docs/game/Images"]) {
    const r = await s.raw(`/files/${p}`);
    assert.ok(r.status === 400 || r.status === 404, `${p}: ${r.status}`);
  }
  assert.equal((await s.raw("/files/media/game/none.png")).status, 404);
  assert.equal((await s.raw("/files/media/game/clip.mp4", {}, "PUT")).status, 405);
});

test("a foreign Host and a write from another origin are refused", async t => {
  const s = await served(t);
  assert.equal((await s.raw("/files/media/game/clip.mp4", { Host: "evil.example" })).status, 403);
  for (const Origin of ["null", "https://evil.example"]) {
    assert.equal((await s.post("/api/media/game?name=x.png", "x", { Origin })).status, 403);
    assert.equal((await s.post("/api/media/open", { area: "docs", project: "game", path: "wire.html" }, { Origin })).status, 403);
  }
  assert.deepEqual(s.runs, []);
  assert.deepEqual(fs.readdirSync(s.lib), ["clip.mp4"]);
});

test("an upload over 1 MB lands in the library and gives its reference", async t => {
  const s = await served(t);
  const big = Buffer.alloc(3 * 1024 * 1024, 7);
  const r = await s.post(`/api/media/game?name=${encodeURIComponent("Boss fight.mov")}`, big);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).markdown, "![Boss-fight.mov](media:game/Boss-fight.mov)");
  assert.ok(fs.readFileSync(path.join(s.lib, "Boss-fight.mov")).equals(big));
  const refused = await s.post("/api/media/nope?name=a.png", big);
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).error, /No project nope/);
});

test("an upload cut short leaves nothing", async t => {
  const s = await served(t);
  await new Promise(resolve => {
    const req = http.request({ port: s.port, host: "127.0.0.1", path: "/api/media/game?name=half.mp4", method: "POST", headers: { "Content-Length": 1000 } });
    req.on("error", resolve);
    req.write("half", () => setTimeout(() => req.destroy(new Error("cut")), 50));
  });
  for (let i = 0; i < 40 && fs.readdirSync(s.lib).length > 1; i++) await new Promise(r => setTimeout(r, 25));
  assert.deepEqual(fs.readdirSync(s.lib), ["clip.mp4"]);
});

test("only an HTML file is opened; any file is shown in Finder", async t => {
  const s = await served(t);
  fs.symlinkSync(path.join(s.docs, "run.command"), path.join(s.docs, "trick.html"));
  const real = p => fs.realpathSync(path.join(s.docs, p));
  const open = p => s.post("/api/media/open", { area: "docs", project: "game", path: p });
  assert.equal((await open("wire.html")).status, 200);
  for (const p of ["run.command", "trick.html", "art.svg", "../outside.png", "none.html"]) assert.notEqual((await open(p)).status, 200, p);
  assert.equal((await s.post("/api/media/reveal", { area: "media", project: "game", path: "clip.mp4" })).status, 200);
  assert.deepEqual(s.runs, [["/usr/bin/open", real("wire.html")], ["/usr/bin/open", "-R", fs.realpathSync(path.join(s.lib, "clip.mp4"))]]);
  assert.equal((await s.post("/api/media/open", {})).status, 400);
});

test("a broken address is refused and the server goes on", async t => {
  const s = await served(t);
  for (const p of ["/files/docs/game/%E0%A4%A", "/api/%E0%A4%A", "//"]) assert.equal((await s.raw(p)).status, 400, p);
  assert.equal((await s.get("/api/version")).status, 200);
});
