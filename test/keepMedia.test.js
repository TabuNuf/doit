// A redraw keeps the elements that play. A small stand-in for the DOM: enough of nodes, attributes and a parser for these pages.
import test from "node:test";
import assert from "node:assert/strict";
import { draw } from "../web/keepMedia.js";

class Node {
  constructor(tag, attrs = {}, text = "") { this.tagName = tag; this.attrs = { ...attrs }; this.text = text; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get nextSibling() { return this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  remove() { if (!this.parentNode) return; this.parentNode.childNodes = this.parentNode.childNodes.filter(n => n !== this); this.parentNode = null; this.gone = true; }
  insertBefore(node, ref) { node.remove(); const at = ref ? this.childNodes.indexOf(ref) : this.childNodes.length; assert.ok(at >= 0); this.childNodes.splice(at, 0, node); node.parentNode = this; }
  getAttribute(n) { return this.attrs[n] ?? null; }
  hasAttribute(n) { return n in this.attrs; }
  setAttribute(n, v) { this.attrs[n] = v; }
  removeAttribute(n) { delete this.attrs[n]; }
  getAttributeNames() { return Object.keys(this.attrs); }
  get innerHTML() { return this.childNodes.map(n => n.outerHTML).join(""); }
  set innerHTML(html) { for (const n of [...this.childNodes]) n.remove(); parse(html, this); }
  get outerHTML() { return this.tagName ? `<${this.tagName}${Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v}"`).join("")}>${this.innerHTML}</${this.tagName}>` : this.text; }
  is(sel) { return sel.split(", ").some(s => s[0] === "." ? (this.attrs.class ?? "").split(" ").includes(s.slice(1)) : s[0] === "[" ? s.slice(1, -1) in this.attrs : s === this.tagName); }
  closest(sel) { for (let n = this; n?.attrs; n = n.parentNode) if (n.is(sel)) return n; return null; }
  querySelectorAll(sel) { return this.childNodes.flatMap(n => [...(n.is(sel) ? [n] : []), ...n.querySelectorAll(sel)]); }
}

function parse(html, root) {
  let at = root;
  for (const [, close, tag, attrs, text] of html.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
    if (close) { at = at.parentNode; continue; }
    const n = text ? new Node("", {}, text) : new Node(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])));
    at.insertBefore(n, null);
    if (!text) at = n;
  }
}

function page(t, html) {
  globalThis.document = { createElement: () => { const content = new Node("content"); return { content, set innerHTML(h) { content.innerHTML = h; } }; } };
  t.after(() => { delete globalThis.document; });
  const root = new Node("main");
  root.innerHTML = html;
  return root;
}

const VIDEO = `<div class="doc"><p>Fight</p><video data-media="media" src="a.mp4"></video></div>`;
const pane = (key, body, head = "Head", list = "rows") => `<section class="list">${list}</section><section class="pane"><div class="pane-h">${head}</div><div class="pane-b" data-scroll="${key}">${body}</div></section>`;

/** Redraws from one page to another; tells whether the first `sel` stayed attached all along, and checks the result reads as asked. */
function redraw(t, from, to, sel = "video") {
  const root = page(t, from), el = root.querySelectorAll(sel)[0];
  const up = []; for (let n = el; n !== root; n = n.parentNode) up.push(n);
  draw(root, to);
  assert.equal(root.innerHTML, to);
  return up.every(n => !n.gone);
}

test("a video stays when only what is around it changes", t => {
  const task = (state, comments) => `<h2>${state}</h2><select></select>${VIDEO}<div class="cmt">${comments}</div>`;
  assert.equal(redraw(t, pane("task:a/T-1", task("todo", "")), pane("task:a/T-1", task("done", "New"), "Other head", "more rows")), true);
});

test("a video is drawn anew when its text, its place or its document changes", t => {
  assert.equal(redraw(t, pane("doc:a", VIDEO), pane("doc:a", VIDEO.replace("Fight", "Boss"))), false);
  assert.equal(redraw(t, pane("doc:a", VIDEO), pane("doc:b", VIDEO)), false);
  assert.equal(redraw(t, pane("doc:a", VIDEO), pane("doc:a", `<div>${VIDEO}</div>`)), false);
  assert.equal(redraw(t, pane("doc:a", VIDEO), pane("doc:a", "<textarea></textarea>")), false);
});

test("a PDF frame is its own block, and an attribute around it still changes", t => {
  const pdf = (key, cls) => `<section class="${cls}"><div class="pane-b" data-scroll="${key}"><iframe src="a.pdf"></iframe></div></section>`;
  assert.equal(redraw(t, pdf("f", "pane"), pdf("f", "pane wide"), "iframe"), true);
});

test("two equal blocks both stay, one that moved past another is drawn anew, and the page still reads right", t => {
  const other = VIDEO.replace("a.mp4", "b.mp4");
  assert.equal(redraw(t, pane("e", VIDEO + VIDEO), pane("e", `<p>x</p>${VIDEO}${VIDEO}`)), true);
  redraw(t, pane("e", VIDEO + other), pane("e", other + VIDEO));
  redraw(t, pane("e", VIDEO + VIDEO), pane("e", VIDEO));
});

test("a box in place of a missing picture does not make the video beside it start over", t => {
  const body = VIDEO.replace("<p>Fight</p>", '<img data-media="media" src="gone.png"></img>');
  const root = page(t, "");
  draw(root, pane("doc:a", body));
  const video = root.querySelectorAll("video")[0], img = root.querySelectorAll("img")[0], box = new Node("span", { class: "media-missing" });
  img.parentNode.insertBefore(box, img); img.remove();
  draw(root, pane("doc:a", body, "Other head"));
  assert.equal(root.querySelectorAll("video")[0], video);
  assert.equal(root.querySelectorAll(".media-missing")[0], box);
});

test("a page without media is simply replaced", t => {
  const root = page(t, "<p>a</p>"), p = root.firstChild;
  draw(root, "<p>a</p>");
  assert.equal(p.gone, true);
});
