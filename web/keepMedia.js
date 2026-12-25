// Redraws an element without restarting what plays in it. Everything is replaced as innerHTML would, but a block
// that holds a picture, video or PDF and has the same content stays where it is, with the elements around it: a
// video or frame taken off the page, even for a moment, starts over.

const LIVE = "[data-media], iframe, .media-missing";
const BLOCK = ".doc, .file-view";

// What each block was drawn from: a box put in for a missing file changes the block, not what it shows.
const drawnFrom = new WeakMap();

const attr = (el, name) => el.getAttribute(name) ?? "";
const placeOf = el => attr(el.closest("[data-scroll]") ?? el, "data-scroll");

/** The blocks to match in `root`, by what they show and where; equal ones are numbered in order. */
function blocks(root) {
  const found = new Map(), seen = new Map();
  for (const el of new Set([...root.querySelectorAll(LIVE)].map(m => m.closest(BLOCK) ?? m))) {
    const what = `${placeOf(el)}\n${drawnFrom.get(el) ?? el.outerHTML}`, n = seen.get(what) ?? 0;
    seen.set(what, n + 1);
    found.set(`${n}\n${what}`, el);
  }
  return found;
}

const childOf = (parent, el) => { while (el.parentNode !== parent) el = el.parentNode; return el; };
const depth = (root, el) => { let n = 0; for (; el !== root; el = el.parentNode) n++; return n; };

/** Makes `old` read as `next`; each pair `[kept, twin]` is a block below both that is left alone. */
function merge(old, next, pairs) {
  const stays = new Map(), taken = new Set();
  let last = -1;
  const order = [...old.childNodes];
  for (const [kept, twin] of pairs) {
    const a = childOf(old, kept), b = childOf(next, twin), at = order.indexOf(a);
    if (stays.has(b)) { if (stays.get(b).el === a) stays.get(b).pairs.push([kept, twin]); continue; }
    // Kept elements are never moved, so one that changed places is drawn anew.
    if (taken.has(a) || at <= last || a.tagName !== b.tagName) continue;
    stays.set(b, { el: a, whole: a === kept, pairs: [[kept, twin]] });
    taken.add(a); last = at;
  }
  for (const node of order) if (!taken.has(node)) node.remove();
  let cursor = old.firstChild;
  for (const node of [...next.childNodes]) {
    const stay = stays.get(node);
    if (!stay) { old.insertBefore(node, cursor); continue; }
    cursor = stay.el.nextSibling;
    if (stay.whole) continue;
    for (const name of stay.el.getAttributeNames()) if (!node.hasAttribute(name)) stay.el.removeAttribute(name);
    for (const name of node.getAttributeNames()) if (stay.el.getAttribute(name) !== node.getAttribute(name)) stay.el.setAttribute(name, node.getAttribute(name));
    merge(stay.el, node, stay.pairs);
  }
}

/** Puts `html` into `root`. */
export function draw(root, html) {
  replace(root, html);
  for (const el of blocks(root).values()) if (!drawnFrom.has(el)) drawnFrom.set(el, el.outerHTML);
}

function replace(root, html) {
  const live = root.querySelectorAll(LIVE).length ? blocks(root) : new Map();
  if (!live.size) { root.innerHTML = html; return; }
  const page = document.createElement("template");
  page.innerHTML = html;
  const pairs = [...blocks(page.content)].filter(([what]) => live.has(what)).map(([what, twin]) => [live.get(what), twin])
    .filter(([kept, twin]) => depth(root, kept) === depth(page.content, twin));
  if (pairs.length) merge(root, page.content, pairs); else root.innerHTML = html;
}
