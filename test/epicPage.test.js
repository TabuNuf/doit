// The epic page's header, In short block and facts grid.
import test from "node:test";
import { S } from "../web/state.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { epicPage } from "../web/epicPage.js";

const text = name => fs.readFileSync(path.join(import.meta.dirname, "fixtures", "epics", name), "utf8");
const epic = (name, o = {}) => ({ project: "g", id: "EPIC-135", status: "Planned", text: text(name), ...o });
const t = (n, o = {}) => ({ project: "g", id: `T-135.${n}`, state: "todo", owner: "ai", blocks: null, ...o });

test("the header shows status, progress and both counts", () => {
  const tasks = [t(1, { state: "done" }), t(2), t(3, { owner: "human", state: "todo" }), t(4, { blocks: "T-135.3" })];
  S.data = { pages: { g: { after: { "T-135.3": "T-135.4" } } } }; // the board view's blockers (projectRules.js)
  const h = epicPage(epic("new-shape.md"), tasks);
  assert.match(h, /dchip status">Planned</);
  assert.match(h, /1 of 4 tasks done/);
  assert.match(h, /width:25%;background:var\(--select\)/);
  assert.match(h, /dchip claude">[^<]*2 for Claude/);
  assert.match(h, /dchip you">[^<]*1 for you after \.4/);
});

test("In short, Why it exists and one grid row per fact", () => {
  S.data = { tasks: [], epics: [{ project: "g", id: "EPIC-136" }] };
  const h = epicPage(epic("new-shape.md"), []);
  assert.match(h, /A box keeps a goal/);
  assert.match(h, /Why it exists<\/b> in the level 14/);
  const grid = /<dl class="ep-facts">[\s\S]*?<\/dl>/.exec(h)[0];
  assert.equal((grid.match(/<dt>/g) || []).length, 3);
  assert.doesNotMatch(grid, /<dt>Order<\/dt>/);
  assert.match(h, /id="ep-after" value="EPIC-136"/);
});

test("an epic with none of them shows none", () => {
  const h = epicPage({ project: "g", id: "EPIC-9", status: "Planned", text: "# EPIC-9: Bare\n\nStatus: Planned\n" }, []);
  assert.doesNotMatch(h, /ep-short|ep-facts|Why it exists|for Claude|for you/);
  assert.match(h, /0 of 0 tasks done/);
});

test("a placeholder fact shows no row", () => {
  const h = epicPage({ project: "g", id: "EPIC-9", status: "Planned", text: "# EPIC-9: Bare\n\nIn short: <one sentence>\nWhy it exists: <why>\nSource: <where>\nStatus: Planned\n" }, []);
  assert.doesNotMatch(h, /ep-short|ep-facts|&lt;/);
});

test("findings: one folded row each with the count line, an opened one shows its detail", () => {
  const e = epic("new-shape.md");
  const h = epicPage(e, [], {});
  assert.match(h, /3 findings · 2 decided · 1 proposed/);
  assert.equal((h.match(/data-epic-open="g\/EPIC-135:f\d+\.\d+\.\d+"/g) || []).length, 3);
  assert.doesNotMatch(h, /<dt>Seen<\/dt>/);
  const o = epicPage(e, [], { "g/EPIC-135:f0.2.1": true });
  assert.match(o, /<dt>Seen<\/dt><dd>at the pause one card read/);
  assert.match(o, /<dt>Decided<\/dt>/);
});

test("tasks: one table row per task, who, last column, muted when done", () => {
  const tasks = [t(1, { title: "A", state: "done", owner: "human", completed: "2026-11-20" }), t(2, { title: "B", model: "Sonnet 5.5", effort: "medium" }), t(3, { owner: "human", title: "C" }), t(4, { blocks: "T-135.3" })];
  S.data = { pages: { g: { after: { "T-135.3": "T-135.4" } } } }; // the board view's blockers (projectRules.js)
  const h = epicPage(epic("new-shape.md"), tasks, {});
  assert.equal((h.match(/<tr class="ep-trow/g) || []).length, 4);
  assert.match(h, /ep-trow muted" data-id="g\/T-135\.1"/);
  assert.match(h, /<td>2026-11-20<\/td>/);
  assert.match(h, /<td>after \.4<\/td>/);
  assert.match(h, /Sonnet 5\.5 · medium/);
});

test("test plan: a batch grid with Performance and Close rows", () => {
  const h = epicPage(epic("test-plan-loose.md", { id: "EPIC-022" }), [], {});
  assert.equal((h.match(/<td><b>Batch /g) || []).length, 2);
  assert.match(h, /<td class="mono">T-022\.1 to \.3<\/td><td>Fighters, Combat, App editor/);
  assert.match(h, /<td><b>Close<\/b><\/td>/);
  assert.match(h, /Build all, then test once/);
});

test("end sections: folded rows, a note when empty, the content when written", () => {
  const h = epicPage(epic("new-shape.md"), [], {});
  assert.match(h, /<b>Notes<\/b><span class="ep-note">none yet/);
  assert.match(h, /<b>Close audit<\/b><span class="ep-note">filled at close/);
  assert.match(h, /<b>For the standard<\/b><span class="ep-note">filled at close/);
  const w = epicPage({ project: "g", id: "EPIC-9", status: "Planned", text: "# EPIC-9: X\n\nStatus: Planned\n\n## Notes\n\nA deviation.\n" }, [], {});
  assert.match(w, /data-epic-open="g\/EPIC-9:Notes"/);
  assert.doesNotMatch(w, /A deviation/);
  assert.match(epicPage({ project: "g", id: "EPIC-9", status: "Planned", text: "# EPIC-9: X\n\n## Notes\n\nA deviation.\n" }, [], { "g/EPIC-9:Notes": true }), /A deviation/);
});

test("other sections stay markdown in file order", () => {
  const h = epicPage(epic("unknown-sections.md", { id: "EPIC-005" }), [], {});
  assert.ok(h.indexOf("Specification") < h.indexOf("Touches") && h.indexOf("Touches") < h.indexOf("Check in play"));
  assert.match(h, /GhostClient/);
});

test("a completed epic's page counts and lists the tasks its document brought", async () => {
  const { epicViewPane } = await import("../web/epicView.js");
  const tasks = [t(1, { state: "archived" }), t(2, { state: "archived" }), t(3, { state: "todo" })];
  Object.assign(S, { data: { tasks: [], pages: {} }, epic: null, docs: { ...S.docs, trees: {} } });
  S.epicView = { ...epic("new-shape.md"), completed: true, status: "Done", tasks };
  const h = epicViewPane("");
  assert.match(h, /2 of 3 tasks done/);
  assert.equal((h.match(/<tr class="ep-trow/g) || []).length, 3);
  S.epicView = null;
});

test("the epic page has Edit in place of Open file; Edit opens a text box, Done saves and renders again, a refused save keeps the box", async () => {
  const { epicViewPane, epicClick, epicInput } = await import("../web/epicView.js");
  Object.assign(S, { data: { tasks: [], pages: {} }, epic: null, epicEdit: null });
  S.epicView = { ...epic("new-shape.md"), updated: "2026-11-20 09:00" };
  let h = epicViewPane("");
  assert.match(h, /data-epic-edit="g\/EPIC-135"[^>]*>Edit</);
  assert.doesNotMatch(h, /Open file|data-doc=/);
  assert.match(h, /changed 20 Nov/);
  assert.doesNotMatch(h, /<textarea/);

  const calls = [];
  let refuse = false;
  globalThis.document = { querySelector: () => ({ textContent: "", hidden: true, focus() {} }) };
  globalThis.fetch = async (url, o) => {
    calls.push([o.method, url, o.body]);
    if (o.method === "GET" && url.endsWith("/text")) return { ok: true, json: async () => ({ text: "# EPIC-135: Steady\n\nIn short: stored.\n" }) };
    if (o.method === "PUT") return refuse ? { ok: false, statusText: "Bad", json: async () => ({ error: "The text must not hold a Status line" }) } : { ok: true, json: async () => ({}) };
    return { ok: true, json: async () => ({ ...epic("new-shape.md"), text: "# EPIC-135: Steady\n\nStatus: Planned\nIn short: saved.\n", updated: "2026-11-21 10:00" }) };
  };
  try {
    assert.equal(epicClick({ epicEdit: "g/EPIC-135" }), true);
    await new Promise(r => setTimeout(r, 0));
    h = epicViewPane("");
    assert.match(h, /<textarea id="epic-text"[^>]*>[^<]*In short: stored\./);
    assert.match(h, /data-epic-done="g\/EPIC-135"[^>]*>Done</);
    assert.deepEqual(calls[0].slice(0, 2), ["GET", "/api/epics/g/EPIC-135/text"]);

    assert.equal(epicInput({ target: { id: "epic-text", value: "# EPIC-135: Steady\n\nStatus: Done\n" } }), true);
    refuse = true;
    epicClick({ epicDone: "g/EPIC-135" });
    await new Promise(r => setTimeout(r, 0));
    assert.ok(S.epicEdit, "a refused save keeps the text box open");
    assert.match(epicViewPane(""), /<textarea id="epic-text"/);

    refuse = false;
    epicInput({ target: { id: "epic-text", value: "# EPIC-135: Steady\n\nIn short: saved.\n" } });
    epicClick({ epicDone: "g/EPIC-135" });
    await new Promise(r => setTimeout(r, 0));
    assert.equal(S.epicEdit, null);
    const put = calls.find(c => c[0] === "PUT" && JSON.parse(c[2]).text.includes("saved"));
    assert.ok(put);
    assert.doesNotMatch(epicViewPane(""), /<textarea/);
    assert.match(S.epicView.text, /saved\./);
  } finally { delete globalThis.fetch; delete globalThis.document; S.epicView = null; S.epicEdit = null; }
});

test("an epic id in a fact becomes a button only as plain text of a known epic", () => {
  S.data = { tasks: [], epics: [{ project: "g", id: "EPIC-136" }], parkedEpics: [{ project: "g", id: "EPIC-140" }] };
  const page = value => epicPage({ project: "g", id: "EPIC-9", status: "Planned", text: `# EPIC-9: X\n\nStatus: Planned\nNeeds: ${value}\n` }, []);
  assert.match(page("after EPIC-136 and EPIC-140"), /data-open-epic="g\/EPIC-136">EPIC-136<\/button> and <button class="link" data-open-epic="g\/EPIC-140"/);
  assert.doesNotMatch(page("after EPIC-777"), /<button class="link"/);
  const link = page("see [the epic](https://x.test/EPIC-136) then EPIC-136");
  assert.match(link, /href="https:\/\/x.test\/EPIC-136"/);
  assert.equal((link.match(/<button class="link"/g) || []).length, 1);
  const code = page("run `EPIC-136` after EPIC-140");
  assert.match(code, /<code>EPIC-136<\/code>/);
  assert.equal((code.match(/<button class="link"/g) || []).length, 1);
});

test("two Findings sections each show their own findings, with distinct fold keys", () => {
  const text = '# EPIC-9: Two\n\nStatus: Planned\n\n## Findings\n\n1. **First one.** `Decided`: alpha text.\n\n## Findings, later\n\n1. **Second one.** `Proposed`: beta text.\n';
  const h = epicPage({ project: "g", id: "EPIC-9", status: "Planned", text }, [], { "g/EPIC-9:f1.1.0": true });
  assert.match(h, /First one/);
  assert.match(h, /Second one/);
  assert.match(h, /beta text/);
  assert.doesNotMatch(h, /alpha text/);
  assert.match(h, /data-epic-open="g\/EPIC-9:f0\.1\.0"/);
});

test("two findings with the same number get different fold keys", () => {
  const text = "# EPIC-9: Dup\n\nStatus: Planned\n\n## Findings\n\n1. **A one.** `Decided`: a.\n\n1. **B one.** `Decided`: b.\n";
  const h = epicPage({ project: "g", id: "EPIC-9", status: "Planned", text }, [], {});
  const keys = [...h.matchAll(/data-epic-open="([^"]+)"/g)].map(m => m[1]);
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
});

test("the properties box: State, Deadline, After, Created and Updated, each with its control, on every epic page", () => {
  S.data = { tasks: [], epics: [], closedEpics: [{ project: "g", id: "EPIC-135", archived: true }] };
  const open = epicPage(epic("new-shape.md", { created: "2026-12-01", createdEstimated: true, updated: "2026-12-02 10:00", deadline: "2999-01-01" }), []);
  assert.match(open, /doit epic set g\/EPIC-135 key=value/);
  assert.match(open, /<select id="ep-state"[^>]*>(<option value="(Planned|Active|Parked|Completed|Archived)" [^>]*>\w+<\/option>){5}<\/select>/);
  assert.match(open, /<option value="Planned" selected>/);
  assert.match(open, /<input type="date" id="ep-dl" value="2999-01-01"/);
  assert.doesNotMatch(open, /Deadline passed/);
  assert.match(open, /pattern="EPIC-\\d\+"/);
  assert.match(open, /2026-12-01 \(estimated\)/);
  assert.match(open, /2026-12-02 10:00/);
  assert.equal((open.match(/set by the board/g) || []).length, 2);
  const passed = epicPage(epic("new-shape.md", { deadline: "2020-01-01" }), []);
  assert.match(passed, /Deadline passed/);
  assert.match(epicPage(epic("new-shape.md", { completed: true, status: "Done" }), []), /<option value="Archived" selected>/);
  assert.match(epicPage(epic("new-shape.md", { parked: true }), []), /<option value="Parked" selected>/);
  assert.match(epicPage(epic("new-shape.md", { status: "Active" }), []), /<option value="Active" selected>/);
});

test("the pane header has no Set Active button; a change posts to the set route, Completed asks first, a refusal is a toast", async () => {
  const { epicViewPane, epicChange } = await import("../web/epicView.js");
  const calls = [], asked = [], toasts = [];
  const el = { textContent: "", hidden: true };
  Object.defineProperty(el, "textContent", { set: v => toasts.push(v), get: () => "" });
  globalThis.document = { querySelector: () => el, querySelectorAll: () => [] };
  let refuse = false, answer = true;
  globalThis.confirm = m => { asked.push(m); return answer; };
  globalThis.alert = () => {};
  globalThis.fetch = async (url, o) => {
    calls.push([o.method, url, o.body]);
    if (o.method === "POST" && refuse) return { ok: false, statusText: "Conflict", json: async () => ({ error: "state must be one of: Planned" }) };
    return { ok: true, json: async () => ({ ...epic("new-shape.md"), warning: null, tasks: [], projects: [], epics: [] }) };
  };
  Object.assign(S, { data: { tasks: [], pages: {} }, epic: null, docs: { ...S.docs, trees: {} } });
  S.epicView = { ...epic("new-shape.md"), open: true };
  const h = epicViewPane("");
  assert.doesNotMatch(h, /Set Active|Set Planned|data-epic-status/);
  assert.match(h, /data-close-epic/);
  const change = (id, value) => epicChange({ target: { id, value } });
  assert.equal(change("ep-dl", "2026-12-30"), true);
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(calls[0], ["POST", "/api/epics/g/EPIC-135/set", JSON.stringify({ deadline: "2026-12-30" })]);
  calls.length = 0; answer = false;
  change("ep-state", "Completed");
  await new Promise(r => setTimeout(r, 0));
  assert.match(asked[0], /EPIC-135.*Completed/);
  assert.equal(calls.length, 0);
  answer = true; refuse = true;
  change("ep-state", "Nope");
  await new Promise(r => setTimeout(r, 0));
  assert.ok(toasts.some(m => /state must be one of/.test(m)));
  assert.equal(epicChange({ target: { id: "other", value: "" } }), false);
  S.epicView = null;
});
