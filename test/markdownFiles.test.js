// Files in rendered Markdown: each kind, relative links, what stays text, injection, and the missing-file box.
import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown, inline } from "../web/markdown.js";
import { KINDS, kindOf, resolveRef, missingBox, mediaError, mediaClick } from "../web/mediaView.js";
import { KINDS as SERVER_KINDS, fileKind } from "../src/domain/media.js";

const ctx = { project: "game", dir: "Design/Specs" };

test("the page's list of kinds is the server's", () => {
  assert.deepEqual(KINDS, SERVER_KINDS);
  for (const name of [...Object.values(SERVER_KINDS).flat().map(x => `a.${x.toUpperCase()}`), "a", "a.zip", ".png"]) assert.equal(kindOf(name), fileKind(name), name);
});

test("a picture and a video show, other files are links that open, reveal or show a PDF", () => {
  const img = inline("![Boss](media:game/boss.png)");
  assert.match(img, /^<img data-media="media" data-in="game" data-path="boss.png" src="\/files\/media\/game\/boss.png" loading="lazy" alt="Boss">$/);
  assert.match(inline("![Fight](media:game/f.mp4)"), /^<video [^>]*src="\/files\/media\/game\/f.mp4" controls preload="metadata" aria-label="Fight"><\/video>$/);
  assert.match(inline("[Plan](media:game/p.pdf)"), /data-file="media" data-in="game" data-path="p.pdf">Plan<\/button>/);
  assert.match(inline("![Wire](media:game/w.html)"), /data-open="media"[^>]*>Wire</);
  assert.match(inline("[**All** of it](media:game/a.zip)"), /data-reveal="media"[^>]*><strong>All<\/strong> of it</);
  assert.match(inline("[Still](media:game/s.png)."), /data-reveal="media"[^>]*>Still<\/button>\.$/);
  assert.match(renderMarkdown("| a |\n|---|\n| ![x](media:game/x.png) |\n\n- [ ] ![y](media:game/y.png)"), /<td><img [\s\S]*<li class="check">.*<img /);
});

test("relative links resolve against the document's folder, only with a context", () => {
  assert.match(inline("![M](Images/my%20map.png)", ctx), /data-media="docs" data-in="game" data-path="Design\/Specs\/Images\/my map.png" src="\/files\/docs\/game\/Design\/Specs\/Images\/my%20map.png"/);
  assert.match(inline("![M](<Images/my map (2).png>)", ctx), /data-path="Design\/Specs\/Images\/my map \(2\).png"/);
  assert.match(renderMarkdown("a\n![M](../Images/m.png)", ctx), /data-path="Design\/Images\/m.png"/);
  assert.match(inline("[Net](../Net.md#ports)", ctx), /data-doc="Design\/Net.md" data-doc-project="game">Net</);
  assert.deepEqual(resolveRef("../../x.png", ctx), { area: "docs", project: "game", path: "x.png" });
  for (const bad of ["../../../x.png", "%2E%2E/%2E%2E/%2E%2E/x.png", "..%2Fx.png", "/etc/x.png", "#top", "Folder", "Folder/", "Releases/0.8", ".git/x.png", "file:x.png", "a\\b.png"]) {
    assert.equal(resolveRef(bad, ctx), null, bad);
    assert.doesNotMatch(inline(`![x](${bad})`, ctx), /<img|<button/, bad);
  }
  assert.equal(inline("![M](Images/m.png)"), "![M](Images/m.png)");
  assert.equal(inline("[n](Net.md)"), "[n](Net.md)");
});

test("references in code stay as written, and the http link rule too", () => {
  assert.equal(inline("`![x](media:game/x.png) **b** [a](https://a.b)`"), "<code>![x](media:game/x.png) **b** [a](https://a.b)</code>");
  assert.equal(inline("**a `b` c**"), "<strong>a <code>b</code> c</strong>");
  assert.doesNotMatch(renderMarkdown("```\n![x](media:game/x.png)\n```"), /<img/);
  assert.match(inline("[`code`](https://a.b/c)"), /<a href="https:\/\/a.b\/c"[^>]*><code>code<\/code><\/a>/);
  assert.match(inline("![`a` b](media:game/x.png)"), /alt="a b">$/);
});

test("alt text and addresses cannot break out of an attribute", () => {
  const out = renderMarkdown('![" onerror="alert(1)](media:game/x.png) ![a](<a" onerror="b.png>) [<img src=x>](media:game/"x".zip)', ctx);
  assert.doesNotMatch(out, /" onerror=|<img src=x>/);
  assert.match(out, /alt="&quot; onerror=&quot;alert\(1\)"/);
  const bold = inline("![**a**](media:game/**x**.png)");
  assert.match(bold, /data-path="\*\*x\*\*.png"[^>]*alt="\*\*a\*\*">$/);
});

test("a failed file gets a box that says why, with Show in Finder only when it is there", async t => {
  const file = { area: "media", project: "game", path: "x.mp4" };
  assert.match(missingBox(file, 404, "Library offline: /v"), /x.mp4<\/b> <span>Library offline</);
  assert.match(missingBox(file, 404, "No file"), /Missing from the library/);
  assert.match(missingBox({ ...file, area: "docs" }, 404), /Missing from the docs folder/);
  assert.doesNotMatch(missingBox(file, 404), /data-reveal/);
  assert.match(missingBox(file, 206), /Cannot be shown here[\s\S]*data-reveal="media" data-in="game" data-path="x.mp4">Show in Finder/);
  const asked = [];
  globalThis.fetch = async (url, init) => { asked.push([url, init.headers.Range]); return { ok: false, status: 404, json: async () => ({ error: "Library offline: /v" }) }; };
  globalThis.document = { createElement: () => ({ content: {}, set innerHTML(html) { this.content.firstChild = { html }; } }) };
  t.after(() => { delete globalThis.fetch; delete globalThis.document; });
  let box;
  const el = { dataset: { media: "media", in: "game", path: "x.mp4" }, getAttribute: () => "/files/media/game/x.mp4", replaceWith: b => { box = b; } };
  await mediaError({ target: el });
  assert.match(box.html, /Library offline/);
  await mediaError({ target: { dataset: {} } });
  assert.deepEqual(asked, [["/files/media/game/x.mp4", "bytes=0-0"]]);
});

test("a click on a file link asks the server to open or show it", async t => {
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return { ok: true, json: async () => ({}) }; };
  t.after(() => { delete globalThis.fetch; });
  assert.equal(mediaClick({ open: "docs", in: "game", path: "w.html" }), true);
  assert.equal(mediaClick({ file: "media", in: "game", path: "p.pdf" }), false, "the Docs view opens it");
  assert.equal(mediaClick({ reveal: "media", in: "game", path: "a.zip" }), true);
  assert.equal(mediaClick({ doc: "Design.md" }), false);
  assert.deepEqual(sent, [["/api/media/open", { area: "docs", project: "game", path: "w.html" }], ["/api/media/reveal", { area: "media", project: "game", path: "a.zip" }]]);
});
