// The left pane's versions with their epics nested, and the version page.
import test from "node:test";
import assert from "node:assert/strict";
import { S, reloadHeld } from "../web/state.js";
import { leftPane } from "../web/leftPane.js";
import { versionList, versionListClick, toggleVersionFold } from "../web/versionList.js";
import { versionPane, shownVersion, versionInput } from "../web/versionPage.js";
import { epicProps } from "../web/epicProps.js";

const v = (number, state, o = {}) => ({ number, state, type: number.endsWith(".0") ? "minor" : "patch", running: state === "Locked" || state === "Stabilizing",
  goal: "Ship <it>", target: null, daysLeft: null, cutFrom: "main", epics: [], done: 0, total: 0, openHuman: 0, openAi: 0, added: 0, holding: [], log: [], ...o });
const epic = (id, version) => ({ project: "g", id, name: `Name ${id}`, status: "Active", done: 1, total: 2, version });
const epics = [epic("EPIC-001", "1.5.0"), epic("EPIC-002", "1.6.0"), epic("EPIC-003", null), epic("EPIC-004", "1.4.0"), epic("EPIC-005", "1.5.1")];
const versions = [v("1.6.0", "Planned"), v("1.4.0", "Released", { released: "2026-12-01" }), v("1.5.1", "Stabilizing"),
  v("1.5.0", "Stabilizing", { daysLeft: -3, target: "2026-12-24", done: 1, total: 2 }), v("1.7.0", "Planned", { daysLeft: 12 })];
const reset = (list = versions) => {
  Object.assign(S, { data: { projects: [{ id: "g", name: "Game" }], epics, parkedEpics: [], closedEpics: [], tasks: [], versions: { g: list } },
    project: "g", version: null, newVersion: null, vFold: {}, epic: null, sel: null });
  S.docs.trees = { g: [] };
};

test("versions come running first, a minor before a patch, then by number, then No version and Released", () => {
  reset();
  const h = leftPane();
  const at = [...h.matchAll(/data-open-version="g\/([\d.]+)"/g)].map(m => m[1]);
  assert.deepEqual(at, ["1.5.0", "1.5.1", "1.6.0", "1.7.0", "1.4.0"]);
  assert.ok(h.indexOf("+ New version") < h.indexOf("No version") && h.indexOf("+ New epic") < h.indexOf("data-v-released"));
  for (const e of epics) assert.equal(h.split(`data-epic-key="g/${e.id}"`).length, 2, e.id);
  assert.match(h, /data-v-released="g" aria-expanded="false">▸ Released<span class="c">1<\/span><span class="c">· 1 open epic/);
  assert.match(h, /data-drop-epic="none"[^]*EPIC-003/);
  assert.doesNotMatch(h, /No epics yet/);
  assert.match(h, /3 days late/);
  assert.match(h, /12 days left/);
});

test("a fold hides the epics and a second one shows them", () => {
  reset();
  toggleVersionFold("g/1.5.0");
  assert.match(versionList("g", epics, ""), /data-v-fold="g\/1.5.0" aria-expanded="false"[^]*?vbody" hidden/);
  toggleVersionFold("g/1.5.0");
  assert.doesNotMatch(versionList("g", epics, ""), /data-v-fold="g\/1.5.0" aria-expanded="false"/);
});

test("a project with no version keeps the list as it was, with + New version under it", () => {
  reset([]);
  const h = leftPane();
  assert.doesNotMatch(h, /No version|data-open-version/);
  assert.ok(h.indexOf("+ New epic") < h.indexOf("+ New version"));
  for (const e of epics) assert.match(h, new RegExp(`data-open-epic="g/${e.id}"`));
});

test("a click opens a version; one that has gone is forgotten", () => {
  reset();
  S.sel = "g/T-1"; S.epic = "g/EPIC-001";
  versionListClick({ openVersion: "g/1.5.0" });
  assert.deepEqual([S.version, S.sel, S.epic], ["g/1.5.0", null, null]);
  assert.equal(shownVersion().v.number, "1.5.0");
  S.version = "g/9.0.0";
  assert.equal(shownVersion(), null);
  assert.equal(S.version, null);
});

test("the form keeps what is typed and holds the reload", () => {
  reset();
  S.newVersion = { project: "g", number: "", goal: "", target: "" };
  versionInput({ target: { id: "nv-goal", value: "A \"goal\"" } });
  assert.match(leftPane(), /id="nv-goal"[^>]*value="A &quot;goal&quot;"/);
  assert.equal(reloadHeld(S, null), true);
});

const fixesEpic = { ...epic("EPIC-009", "1.5.0"), fixes: true, done: 0, total: 0 };
const withFixes = (list = versions) => { reset(list); S.data.epics = [fixesEpic, ...epics]; };

test("the Fixes epic is listed last in its version, with no tasks too, and cannot be dragged", () => {
  withFixes();
  const h = leftPane();
  assert.ok(h.indexOf('data-epic-key="g/EPIC-001"') < h.indexOf('data-epic-key="g/EPIC-009"'));
  assert.match(h, /draggable="false" data-epic-key="g\/EPIC-009"/);
  assert.match(h, /draggable="true" data-epic-key="g\/EPIC-001"/);
});

test("the version page has no Take out on the Fixes epic and does not offer another version's", () => {
  withFixes();
  const row = { id: "EPIC-009", name: "Fixes for 1.5.0", done: 0, total: 0, fixes: true };
  const h = page(v("1.5.0", "Planned", { epics: [{ id: "EPIC-001", name: "Name", done: 1, total: 2 }, row] }));
  assert.match(h, /data-v-out="EPIC-001"/);
  assert.match(h, /Fixes for 1\.5\.0/);
  assert.doesNotMatch(h, /data-v-out="EPIC-009"/);
  assert.doesNotMatch(page(v("1.6.0", "Planned")), /<option value="EPIC-009">/);
});

test("its properties box shows Version and State but takes no change; with versions off it is ordinary", () => {
  withFixes();
  const e = { ...fixesEpic };
  assert.match(epicProps(e), /id="ep-state" aria-label="State" disabled[^]*id="ep-version" aria-label="Version" disabled/);
  assert.doesNotMatch(epicProps(epics[0]), /disabled/);
  S.data.versions = {};
  assert.doesNotMatch(epicProps(e), /disabled/);
  assert.match(leftPane(), /draggable="true" data-epic-key="g\/EPIC-009"/);
});

const page = x => versionPane({ project: "g", v: x }, "");

test("each state has its button, going back and removing", () => {
  reset();
  const planned = page(v("1.6.0", "Planned"));
  assert.match(planned, /data-v-state="Locked">Lock</);
  assert.match(planned, /data-v-remove/);
  assert.doesNotMatch(planned, /data-v-back/);
  assert.match(page(v("1.5.1", "Planned")), /data-v-state="Stabilizing">Start stabilizing</);
  const locked = page(v("1.5.0", "Locked"));
  assert.match(locked, /data-v-state="Stabilizing">Start stabilizing</);
  assert.match(locked, /data-v-back[^]*Since the lock/);
  assert.match(page(v("1.5.0", "Stabilizing")), /data-v-state="Released">Release</);
  const done = page(v("1.4.0", "Released", { released: "2026-12-01", around: "a <b>", epics: [{ id: "EPIC-004", name: "Old", done: 2, total: 2 }] }));
  assert.doesNotMatch(done, /data-v-state|data-v-back|data-v-out|id="v-add"|<input/);
  assert.match(done, /Shipped around: a &lt;b&gt;/);
});

test("a late target, the figures, what holds it, the epics and the log", () => {
  reset();
  S.data.tasks = [{ project: "g", id: "T-001.2", title: "Check <it>", owner: "human", state: "todo" }];
  const h = page(v("1.5.0", "Stabilizing", { daysLeft: -1, openHuman: 2, openAi: 3, added: 1, holding: ["T-001.2"],
    epics: [{ id: "EPIC-001", name: "Name", done: 1, total: 2 }], log: [{ at: "2026-12-26 10:00", kind: "fix", ref: "EPIC-001", text: "Name joined as a fix" }] }));
  assert.match(h, /<b>1<\/b><span>day late/);
  assert.match(h, /<b>2<\/b><span>for you[^]*<b>3<\/b><span>for Claude[^]*<b>1<\/b><span>feature added/);
  assert.match(h, /data-id="g\/T-001\.2"[^]*Check &lt;it&gt;/);
  assert.match(h, /data-v-out="EPIC-001"/);
  assert.match(h, /<option value="EPIC-002">EPIC-002 Name EPIC-002 \(in 1\.6\.0\)/);
  assert.doesNotMatch(h, /<option value="EPIC-001">/);
  assert.match(h, /26 Dec<\/span><span>EPIC-001 Name joined as a fix/);
});
