// The version dialogs: what each answer sends, and that Cancel sends nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { S, reloadHeld } from "../web/state.js";
import { attempt, dialogAct, dialogHtml, dialogInput, dialogKey } from "../web/versionDialogs.js";
import { epicProps } from "../web/epicProps.js";
import { startMove, goBack } from "../web/versionStateDialogs.js";

const facts = { number: "1.5.0", next: "1.6.0", ref: "EPIC-057", question: "Is this a fix or a new feature? <Tutorial>. 1.5.0 is Stabilizing, so only fixes belong in it.",
  title: "Adding this now is a bad idea", text: "1.5.0 has 5 tasks left. This adds 11 tasks before players get any of it. No feature has joined since the lock." };

/** A page without a DOM: `answers` are the replies in turn; `sent` lists the writes, `toasts` the messages. */
function page(t, answers, versions = {}) {
  const sent = [], toast = {};
  globalThis.document = { activeElement: null, querySelector: s => s === "#toast" ? toast : null };
  globalThis.fetch = async (path, o) => {
    if (path.startsWith("/api/board")) return { ok: true, json: async () => ({ projects: [], epics: [], tasks: [], versions }) };
    sent.push([o.method, path, o.body && JSON.parse(o.body)]);
    const [status, data] = answers.shift();
    return { ok: status < 400, status, json: async () => data };
  };
  S.project = "all"; S.dialog = null;
  t.after(async () => { await settle(); delete globalThis.document; delete globalThis.fetch; });
  return { sent, toast };
}
const ask = [409, { error: "Is this?", ask: "fix-or-feature", facts }];
const join = o => ({ method: "POST", path: "/api/versions/g/1.5.0/join", body: { epic: "EPIC-057" }, project: "g", what: { epic: "EPIC-057" }, ...o });
const settle = () => new Promise(r => setImmediate(r));

test("a question opens the dialog; a fix sends the same request again with fix", async t => {
  const p = page(t, [ask, [200, { number: "1.5.0", planned: false }]]);
  await attempt(join());
  assert.equal(S.dialog.step, "question");
  assert.equal(reloadHeld(S, null), true);
  const h = dialogHtml(S.dialog);
  assert.match(h, /role="dialog" aria-modal="true" aria-labelledby="dlg-title"/);
  assert.match(h, /EPIC-057 joins 1\.5\.0[^]*<p>&lt;Tutorial&gt;\. 1\.5\.0 is Stabilizing[^]*A fix[^]*A new feature[^]*Cancel/);
  await dialogAct("fix");
  assert.deepEqual(p.sent[1], ["POST", "/api/versions/g/1.5.0/join", { epic: "EPIC-057", fix: true }]);
  assert.equal(S.dialog, null);
});

test("a feature is warned about; adding it anyway needs a reason and sends it", async t => {
  const p = page(t, [ask, [200, { number: "1.5.0", planned: false }]]);
  await attempt(join());
  dialogAct("feature");
  const h = dialogHtml(S.dialog);
  assert.match(h, /bad idea[^]*any of it\.<\/p><p>No feature[^]*Put it in 1\.6\.0[^]*Cancel[^]*Back to the question[^]*data-needs-reason disabled>Add it anyway/);
  await dialogAct("anyway");
  dialogInput({ target: { id: "dlg-why", value: "  " } });
  await dialogAct("anyway");
  assert.equal(p.sent.length, 1);
  dialogInput({ target: { id: "dlg-why", value: " players asked " } });
  assert.equal(dialogHtml(S.dialog), h, "typing does not change the dialog's words, so it is not redrawn");
  await dialogAct("anyway");
  assert.deepEqual(p.sent[1][2], { epic: "EPIC-057", reason: "players asked" });
});

test("the next version takes the epic or the task, and says where it went", async t => {
  const p = page(t, [ask, [200, { number: "1.6.0" }]]);
  const task = { title: "New", type: "task", owner: "ai" };
  let put;
  await attempt({ method: "POST", path: "/api/tasks", body: task, project: "g", what: { task }, done: (r, later) => { put = later; } });
  dialogAct("feature");
  await dialogAct("later");
  assert.deepEqual(p.sent[1], ["POST", "/api/versions/g/1.5.0/later", { task }]);
  assert.equal(p.toast.textContent, "Put in 1.6.0");
  assert.equal(put, true);
});

test("Back to the question undoes a wrong answer; Cancel and Escape send nothing", async t => {
  const p = page(t, [ask, ask]);
  await attempt(join());
  dialogAct("feature");
  dialogAct("back");
  assert.equal(S.dialog.step, "question");
  dialogAct("cancel");
  assert.equal(S.dialog, null);
  await attempt(join());
  assert.equal(dialogKey({ key: "Escape", preventDefault() {}, target: {} }), true);
  await settle();
  assert.equal(S.dialog, null);
  assert.equal(p.sent.length, 2);
});

test("another refusal is a toast, and an epic sent back to Planned is told", async t => {
  const p = page(t, [[409, { error: "No" }], [200, { planned: true }]]);
  await attempt(join());
  assert.deepEqual([S.dialog, p.toast.textContent], [null, "No"]);
  await attempt(join());
  assert.match(p.toast.textContent, /EPIC-057 is back to Planned/);
});

test("the epic's Version field offers none and the unreleased versions, only when there are versions", () => {
  const e = { project: "g", id: "EPIC-001", status: "Planned" };
  S.data = { epics: [{ ...e, version: "1.5.0" }], versions: { g: [] } };
  assert.doesNotMatch(epicProps(e), /ep-version/);
  S.data.versions.g = [{ number: "1.6.0", state: "Planned" }, { number: "1.4.0", state: "Released" }, { number: "1.5.0", state: "Locked" }];
  const h = epicProps(e);
  assert.match(h, /id="ep-version"[^>]*><option value="" >None<\/option><option value="1\.5\.0" selected>1\.5\.0<\/option><option value="1\.6\.0" >/);
  assert.doesNotMatch(h, /1\.4\.0/);
});

const ver = o => ({ number: "1.5.0", state: "Planned", epics: [], outsiders: [], openFeatures: [], checklist: [], next: "1.6.0", ...o });
const data = () => ({ projects: [{ id: "g", name: "Game" }], parkedEpics: [], closedEpics: [], epics: [{ project: "g", id: "EPIC-002", name: "Half <one>" }],
  tasks: [{ project: "g", id: "T-001.1", title: "Fix it", epicName: "Balancer" }] });

test("Lock waits for every outsider's answer, then sends who joins and who waits", async t => {
  const p = page(t, [[200, { merge: null }]]);
  startMove("g", ver({ outsiders: [{ id: "EPIC-001", name: "A", done: 2, total: 5, half: true }, { id: "EPIC-002", name: "B", done: 0, total: 3, half: false }] }), "Locked");
  const h = dialogHtml(S.dialog);
  assert.match(h, /1\.5\.0 · Planned to Locked[^]*Active, but not in 1\.5\.0[^]*2 of 5 done[^]*half-built work is on main/);
  assert.equal(h.split("half-built").length, 2);
  assert.doesNotMatch(h, /aria-pressed="true"/);
  assert.match(h, /data-dlg="lock" disabled/);
  dialogAct("choose", { epic: "EPIC-001", to: "join" });
  await dialogAct("lock");
  assert.equal(p.sent.length, 0);
  dialogAct("choose", { epic: "EPIC-002", to: "wait" });
  assert.doesNotMatch(dialogHtml(S.dialog), /disabled/);
  await dialogAct("lock");
  assert.deepEqual(p.sent[0], ["POST", "/api/versions/g/1.5.0/state", { to: "Locked", join: ["EPIC-001"], wait: ["EPIC-002"] }]);
});

test("with no outsider Lock only confirms; open features are listed before stabilizing", async t => {
  const p = page(t, [[200, {}], [200, {}]]);
  S.data = data();
  startMove("g", ver(), "Locked");
  assert.doesNotMatch(dialogHtml(S.dialog), /Active, but not|data-dlg="lock" disabled/);
  dialogAct("cancel");
  startMove("g", ver({ state: "Locked", openFeatures: ["T-001.1"] }), "Stabilizing");
  assert.match(dialogHtml(S.dialog), /T-001\.1<\/span> Fix it[^]*Start stabilizing anyway[^]*Cancel/);
  assert.equal(p.sent.length, 0);
  await dialogAct("stabilize");
  S.data = data();
  await startMove("g", ver({ state: "Locked" }), "Stabilizing");
  assert.equal(S.dialog, null);
  assert.deepEqual(p.sent.map(x => x[2]), [{ to: "Stabilizing" }, { to: "Stabilizing" }]);
});

const line = (key, ok, items, label) => ({ key, ok, items, label });
const checklist = [line("tasks", false, ["T-001.1"], "1 task is open in the version"), line("bugs", false, ["T-009.9"], "1 bug is open"),
  line("check", false, ["T-001.1"], "1 Check in play is not done"), line("rolling", false, ["T-001.1"], "The rolling bug epic has 1 open bug"),
  line("conformance", false, ["T-001.1"], "1 Conformance task is open"), line("half", false, ["EPIC-002"], "1 other epic is half built on main")];

test("the ship dialog names every unmet line, and a release with a reason sends it; a released patch says to merge", async t => {
  const p = page(t, [[200, { merge: "release/1.5" }]]);
  S.data = data();
  startMove("g", ver({ state: "Stabilizing", checklist, epics: [{ id: "EPIC-001", open: true, done: 1, total: 2 }] }), "Released");
  const h = dialogHtml(S.dialog);
  assert.match(h, /Not ready to ship yet[^]*Six of six checks are not met/);
  for (const c of checklist) assert.match(h, new RegExp(c.label));
  assert.match(h, /Fix it[^]*T-009\.9[^]*Balancer[^]*Half &lt;one&gt;/);
  assert.match(h, /data-needs-reason disabled>Release anyway[^]*Back to the open tasks[^]*Move unfinished epics to 1\.6\.0/);
  await dialogAct("around");
  assert.equal(p.sent.length, 0);
  dialogInput({ target: { id: "dlg-why", value: "demo is due" } });
  await dialogAct("around");
  assert.deepEqual(p.sent[0][2], { to: "Released", reason: "demo is due" });
  assert.equal(S.dialog.step, "merge");
  assert.match(dialogHtml(S.dialog), /Merge release\/1\.5 into main[^]*Close/);
});

test("all lines met offers Release; unfinished epics move one by one and the checklist is read again", async t => {
  const met = [line("tasks", true, [], "No task is open in the version")];
  const after = ver({ state: "Stabilizing", checklist: met });
  const p = page(t, [[200, { number: "1.6.0" }], [200, { number: "1.6.0" }]], { g: [after] });
  S.data = data();
  startMove("g", ver({ state: "Stabilizing", checklist, epics: ["EPIC-001", "EPIC-002"].map(id => ({ id, open: true, done: 0, total: 2 })) }), "Released");
  await dialogAct("moveOut");
  assert.deepEqual(p.sent.map(x => [x[1], x[2]]), ["EPIC-001", "EPIC-002"].map(epic => ["/api/versions/g/1.5.0/later", { epic }]));
  assert.match(dialogHtml(S.dialog), /Ready to ship/);
  assert.doesNotMatch(dialogHtml(S.dialog), /Move unfinished|dlg-why/);
  assert.match(dialogHtml(S.dialog), /data-dlg="release">Release</);
});

test("going back needs a reason; a server that asks brings the dialog back with its facts", async t => {
  const p = page(t, [[200, {}], [409, { error: "Before", ask: "outsiders", facts: { outsiders: [{ id: "EPIC-007", name: "New", done: 0, total: 1 }] } }]]);
  goBack("g", ver({ state: "Stabilizing" }), "Locked");
  assert.match(dialogHtml(S.dialog), /Stabilizing to Locked[^]*data-needs-reason disabled>Go back to Locked/);
  dialogInput({ target: { id: "dlg-why", value: "not done" } });
  await dialogAct("goBack");
  assert.deepEqual(p.sent[0][2], { to: "Locked", reason: "not done" });
  startMove("g", ver(), "Locked");
  await dialogAct("lock");
  assert.match(dialogHtml(S.dialog), /EPIC-007/);
});
