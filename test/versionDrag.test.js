// Dragging an epic onto a version or No version: what each drop sends, and that a cancelled question sends nothing more.
import test from "node:test";
import assert from "node:assert/strict";
import { S } from "../web/state.js";
import { dropEpic, bindEpicDrag, epicDragging } from "../web/epicMove.js";
import { dialogAct } from "../web/versionDialogs.js";
import { leftPane } from "../web/leftPane.js";

const epic = (id, version) => ({ project: "g", id, name: id, status: "Planned", done: 0, total: 1, version });
const v = (number, state) => ({ number, state, type: "minor", running: state === "Locked", daysLeft: null, done: 0, total: 0 });
const versions = [v("1.5.0", "Locked"), v("1.6.0", "Planned"), v("1.4.0", "Released")];
const data = () => ({ projects: [{ id: "g", name: "Game" }], tasks: [], versions: { g: versions },
  epics: [epic("EPIC-001", null), epic("EPIC-002", "1.6.0")], parkedEpics: [epic("EPIC-003", null), epic("EPIC-004", "1.6.0")],
  closedEpics: [epic("EPIC-005", "1.4.0")] });
const settle = () => new Promise(r => setImmediate(r));

/** A page without a DOM; `answers` are the replies to the writes, in turn, then plain success. */
function page(t, answers = []) {
  const sent = [], toast = {};
  globalThis.document = { activeElement: null, querySelector: s => s === "#toast" ? toast : null };
  globalThis.fetch = async (path, o) => {
    if (path.startsWith("/api/board")) return { ok: true, json: async () => data() };
    sent.push([path.replace("/api/", ""), o.body && JSON.parse(o.body)]);
    const [status, body] = answers.shift() ?? [200, {}];
    return { ok: status < 400, status, json: async () => body };
  };
  Object.assign(S, { data: data(), project: "all", dialog: null, vFold: {}, epicFold: {} });
  S.docs.trees = { g: [] };
  t.after(async () => { await settle(); delete globalThis.document; delete globalThis.fetch; });
  return { sent, toast };
}

test("versions not released and No version are drop targets, one for each element", t => {
  page(t);
  const h = leftPane();
  assert.deepEqual([...h.matchAll(/data-drop-epic="([^"]+)"/g)].map(m => m[1]),
    ["version:1.5.0", "version:1.6.0", "none", "parked", "completed", "archived"]);
  S.vFold["g/1.6.0"] = false;
  assert.match(leftPane(), /data-v-fold="g\/1.6.0" aria-expanded="false"[^]*?vbody" hidden>[^]*?EPIC-002/);
});

test("a drop on a version joins, from Parked too; on its own version it does nothing", async t => {
  const p = page(t);
  await dropEpic("g/EPIC-001", "version:1.6.0");
  await dropEpic("g/EPIC-003", "version:1.6.0");
  await dropEpic("g/EPIC-002", "version:1.6.0");
  assert.deepEqual(p.sent, [["versions/g/1.6.0/join", { epic: "EPIC-001" }], ["versions/g/1.6.0/join", { epic: "EPIC-003" }]]);
});

test("a drop on No version leaves; a parked or closed epic is opened first", async t => {
  const p = page(t);
  await dropEpic("g/EPIC-001", "none");
  assert.equal(p.sent.length, 0);
  await dropEpic("g/EPIC-002", "none");
  await dropEpic("g/EPIC-003", "none");
  await dropEpic("g/EPIC-004", "none");
  assert.deepEqual(p.sent, [["versions/g/1.6.0/leave", { epic: "EPIC-002" }], ["epics/g/EPIC-003/move", { to: "open" }],
    ["epics/g/EPIC-004/move", { to: "open" }], ["versions/g/1.6.0/leave", { epic: "EPIC-004" }]]);
});

test("an epic of a released version is refused with the server's words and is not reopened", async t => {
  const p = page(t, [[409, { error: "1.4.0 is Released and no longer changes" }]]);
  await dropEpic("g/EPIC-005", "none");
  assert.deepEqual(p.sent, [["versions/g/1.4.0/leave", { epic: "EPIC-005" }]]);
  assert.equal(p.toast.textContent, "1.4.0 is Released and no longer changes");
});

test("a running version asks on the drop, and Cancel sends nothing more", async t => {
  const p = page(t, [[409, { error: "Is this?", ask: "fix-or-feature", facts: { number: "1.5.0", ref: "EPIC-001", question: "?" } }]]);
  await dropEpic("g/EPIC-001", "version:1.5.0");
  assert.equal(S.dialog.step, "question");
  dialogAct("cancel");
  assert.equal(S.dialog, null);
  assert.equal(p.sent.length, 1);
});

/** An element that only keeps its listeners, attributes and children. */
function element(dataset, attrs = {}, children = {}) {
  const on = {}, classes = new Set();
  return { dataset, on, classes, innerHTML: "▸", classList: { add: c => classes.add(c), remove: c => classes.delete(c) },
    addEventListener: (e, fn) => { on[e] = fn; }, getAttribute: n => attrs[n] ?? null, setAttribute: (n, x) => { attrs[n] = x; },
    removeAttribute: n => { delete attrs[n]; }, querySelector: s => children[s] ?? null, contains: () => false, attrs };
}

test("a folded version opens in place after the dwell, a drag cancelled outside a target sends nothing", t => {
  const p = page(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const fold = element({ vFold: "g/1.6.0" }, { "aria-expanded": "false" }), body = element({}, { hidden: "" });
  const target = element({ project: "g", dropEpic: "version:1.6.0" }, {}, { "[data-v-fold]": fold, ".vbody": body });
  const button = element({ epicKey: "g/EPIC-001" });
  document.querySelectorAll = s => s.startsWith(".epic") ? [button] : [target];
  S.vFold["g/1.6.0"] = false;
  bindEpicDrag();
  button.on.dragstart({ dataTransfer: {} });
  assert.equal(epicDragging(), true);
  target.on.dragenter();
  t.mock.timers.tick(599);
  assert.equal(fold.attrs["aria-expanded"], "false");
  t.mock.timers.tick(1);
  assert.equal(fold.attrs["aria-expanded"], "true");
  assert.equal(body.attrs.hidden, undefined);
  assert.equal(S.vFold["g/1.6.0"], true);
  button.on.dragend();
  assert.equal(epicDragging(), false);
  assert.equal(p.sent.length, 0);
});
