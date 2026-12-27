// The version dialogs: what each answer sends, and that Cancel sends nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { S, reloadHeld } from "../web/state.js";
import { attempt, dialogAct, dialogHtml, dialogInput, dialogKey } from "../web/versionDialogs.js";
import { epicProps } from "../web/epicProps.js";

const facts = { number: "1.5.0", next: "1.6.0", ref: "EPIC-057", question: "Is this a fix or a new feature? <Tutorial>. 1.5.0 is Stabilizing, so only fixes belong in it.",
  title: "Adding this now is a bad idea", text: "1.5.0 has 5 tasks left. This adds 11 tasks before players get any of it. No feature has joined since the lock." };

/** A page without a DOM: `answers` are the replies in turn; `sent` lists the writes, `toasts` the messages. */
function page(t, answers) {
  const sent = [], toast = {};
  globalThis.document = { activeElement: null, querySelector: s => s === "#toast" ? toast : null };
  globalThis.fetch = async (path, o) => {
    if (path.startsWith("/api/board")) return { ok: true, json: async () => ({ projects: [], epics: [], tasks: [], versions: {} }) };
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
