// Dropping and pasting a file into a text box: where the reference goes, a refused upload, saves that wait, and drops elsewhere.
import test from "node:test";
import assert from "node:assert/strict";
import { S } from "../web/state.js";
import { addFiles, uploading, uploadsDone, fileDrag, fileDrop, filePaste, pasteName } from "../web/mediaDrop.js";

/** A text box with the parts of a textarea the module uses; its input events keep the draft, as the page's do. */
function textBox(id, value = "", at = value.length) {
  const box = {
    id, value, selectionStart: at, selectionEnd: at,
    focus() {},
    setRangeText(text, start, end, mode) {
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
      if (mode === "end") this.selectionStart = this.selectionEnd = start + text.length;
    },
    dispatchEvent() { if (id === "doc-text" && box === page.box) S.docs.draft = box.value; },
  };
  return box;
}

const page = { box: null };
const toasts = { textContent: "", hidden: true };
const sent = [];

/** The server: refuses a name that starts with "bad". */
function setup(t, box) {
  page.box = box; sent.length = 0; toasts.textContent = "";
  globalThis.document = { querySelector: s => (s === "#toast" ? toasts : page.box && s === `#${page.box.id}` ? page.box : null) };
  globalThis.fetch = async (url, init) => {
    sent.push([url, init.method, init.body]);
    const name = new URL(url, "http://x").searchParams.get("name");
    return name.startsWith("bad") ? { ok: false, json: async () => ({ error: "Library offline: /v" }) } : { ok: true, json: async () => ({ markdown: `![${name}](media:game/${name})` }) };
  };
  Object.assign(S.docs, { project: "game", draft: box.value });
  t.after(() => { delete globalThis.document; delete globalThis.fetch; });
}

const drop = (target, files, items = files.map(() => ({ kind: "file" }))) => {
  const ev = { target, stopped: false, preventDefault() { this.stopped = true; }, dataTransfer: { types: ["Files"], files, items } };
  return { ev, done: fileDrop(ev) };
};

test("the reference goes at the cursor, one line per file, and the draft follows", async t => {
  const box = textBox("doc-text", "before after", 7);
  setup(t, box);
  const { ev, done } = drop(box, [{ name: "a.png" }, { name: "a.png" }]);
  assert.equal(ev.stopped, true);
  assert.equal(box.value, "before [uploading a.png...]\n[uploading a.png (2)...]after");
  assert.equal(S.docs.draft, box.value);
  assert.equal(uploading(), true);
  await done;
  await uploadsDone();
  assert.equal(uploading(), false);
  assert.equal(box.value, "before ![a.png](media:game/a.png)\n![a.png](media:game/a.png)after");
  assert.equal(S.docs.draft, box.value);
  assert.deepEqual(sent.map(s => s.slice(0, 2)), [["/api/media/game?name=a.png", "POST"], ["/api/media/game?name=a.png", "POST"]]);
  assert.deepEqual(sent[0][2], { name: "a.png" }, "the file's own bytes are the body");
});

test("a refused upload takes its line away and says why; the others stay", async t => {
  const box = textBox("doc-text", "top\n");
  setup(t, box);
  await drop(box, [{ name: "bad.png" }, { name: "ok.png" }, { name: "bad2.png" }]).done;
  assert.equal(box.value, "top\n![ok.png](media:game/ok.png)");
  assert.equal(S.docs.draft, box.value);
  assert.match(toasts.textContent, /bad2\.png: Library offline/);
});

test("a redrawn box gets the reference, and a draft whose box is gone too", async t => {
  const old = textBox("doc-text", "x ");
  setup(t, old);
  const done = addFiles(old, [{ name: "a.png", blob: {} }]);
  page.box = textBox("doc-text", old.value);
  await done;
  assert.equal(page.box.value, "x ![a.png](media:game/a.png)");
  assert.equal(S.docs.draft, page.box.value);

  const gone = textBox("doc-text", "y ");
  page.box = gone; S.docs.draft = gone.value;
  const later = addFiles(gone, [{ name: "b.png", blob: {} }]);
  page.box = null;
  await later;
  assert.equal(S.docs.draft, "y ![b.png](media:game/b.png)");
});

test("the file goes to the project of the epic or task that is open", async t => {
  const box = textBox("epic-text");
  setup(t, box);
  t.after(() => Object.assign(S, { epicEdit: null, sel: null, descEdit: null }));
  S.epicEdit = { key: "alpha/EPIC-001", draft: "" };
  await addFiles(box, [{ name: "a.png", blob: {} }]);
  assert.equal(S.epicEdit.draft, "", "the fake box sends no epic input event");
  page.box = textBox("desc"); S.sel = "beta/T-001.1";
  await addFiles(page.box, [{ name: "a.png", blob: {} }]);
  assert.deepEqual(sent.map(s => s[0].split("?")[0]), ["/api/media/alpha", "/api/media/beta"]);
});

test("a folder says so and is not uploaded; a drop outside a text box is cancelled; other drags are left alone", async t => {
  const box = textBox("desc");
  setup(t, box);
  S.sel = "beta/T-001.1";
  t.after(() => { S.sel = null; });
  await drop(box, [{ name: "Folder" }, { name: "a.png" }], [{ kind: "file", webkitGetAsEntry: () => ({ isDirectory: true }) }, { kind: "file", webkitGetAsEntry: () => ({ isDirectory: false }) }]).done;
  assert.equal(box.value, "![a.png](media:game/a.png)");
  assert.equal(sent.length, 1);
  assert.match(toasts.textContent, /folder cannot be added/);

  const outside = drop({ id: "q" }, [{ name: "a.png" }]);
  assert.equal(outside.ev.stopped, true);
  assert.equal(outside.done, undefined);
  const over = { target: { id: "q" }, preventDefault() { this.stopped = true; }, dataTransfer: { types: ["Files"] } };
  fileDrag(over);
  assert.deepEqual([over.stopped, over.dataTransfer.dropEffect], [true, "none"]);
  for (const handler of [fileDrag, fileDrop]) handler({ target: box, preventDefault() { assert.fail("a task drag"); }, dataTransfer: { types: ["text/plain"] } });
  assert.equal(sent.length, 1);
});

test("a pasted picture without text is uploaded under the local time; with text it pastes as usual", async t => {
  assert.equal(pasteName(new Date(2026, 0, 5, 7, 8, 9)), "pasted-2026-01-05-070809.png");
  const box = textBox("doc-text");
  setup(t, box);
  const paste = (text, files) => {
    const ev = { target: box, preventDefault() { this.stopped = true; }, clipboardData: { getData: () => text, files } };
    return { ev, done: filePaste(ev) };
  };
  for (const [text, files] of [["words", [{ type: "image/png" }]], ["", [{ type: "application/zip" }]], ["", []]]) assert.equal(paste(text, files).ev.stopped, undefined);
  const { ev, done } = paste("", [{ type: "image/png" }]);
  assert.equal(ev.stopped, true);
  await done;
  assert.match(box.value, /^!\[pasted-\d{4}-\d\d-\d\d-\d{6}\.png\]/);
});

test("Done on a document waits for the upload, so the marker is never saved", async t => {
  const box = textBox("doc-text", "");
  setup(t, box);
  const saved = [], server = globalThis.fetch;
  let release;
  const held = new Promise(r => { release = r; });
  globalThis.fetch = async (url, init) => {
    if (init.method === "PUT") saved.push(JSON.parse(init.body).text);
    if (url.startsWith("/api/media/")) { await held; return server(url, init); }
    return { ok: true, json: async () => (url.includes("linked") ? [] : { text: saved.at(-1) }) };
  };
  Object.assign(S.docs, { path: "Design.md", editing: true, doc: { text: "" } });
  t.after(() => Object.assign(S.docs, { path: null, editing: false, doc: null }));
  const { docsClick } = await import("../web/docsView.js");
  const done = addFiles(box, [{ name: "a.png", blob: {} }]);
  docsClick({ docDone: "" });
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(saved, []);
  release();
  await done;
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(saved, ["![a.png](media:game/a.png)"]);
});
