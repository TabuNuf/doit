// The page's files stay small and leave ranking to the server.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const WEB = path.join(import.meta.dirname, "..", "web");
const files = fs.readdirSync(WEB).filter(f => /\.(js|css)$/.test(f));

test("no web file is over 300 lines", () => {
  for (const f of files) {
    const lines = fs.readFileSync(path.join(WEB, f), "utf8").split("\n").length;
    assert.ok(lines <= 300, `${f} has ${lines} lines`);
  }
});

// Files that may read `data.tasks` past shownTasks, each with its reason.
const READS_ALL_TASKS = {
  "state.js": "defines shownTasks, a lookup by key, and the selected epic's own list",
  "epicView.js": "the epic page shows its own hidden tasks",
  "render.js": "contact names are fetched for every task, hidden or not",
};

test("a page list reads the board's tasks only through shownTasks", () => {
  for (const f of files) {
    if (READS_ALL_TASKS[f]) continue;
    const text = fs.readFileSync(path.join(WEB, f), "utf8");
    assert.doesNotMatch(text, /\bdata\.tasks\b/, `${f} reads data.tasks; use shownTasks or add it to the allow list`);
  }
});

test("the page does no rank arithmetic", () => {
  for (const f of files) {
    const text = fs.readFileSync(path.join(WEB, f), "utf8");
    assert.doesNotMatch(text, /\brank\s*[-+*/]|[-+*/]\s*\w*\.?rank\b|between\s*\(/i, `${f} computes ranks`);
  }
});

test("column widths keep their minimums and leave the middle column room", async () => {
  const { clampWidths, DEFAULTS } = await import("../web/resize.js");
  assert.deepEqual(clampWidths(DEFAULTS, 1400), DEFAULTS);
  assert.deepEqual(clampWidths({ left: 10, right: 10 }, 1400), { left: 160, right: 260 });
  const wide = clampWidths({ left: 900, right: 900 }, 1400);
  assert.ok(1400 - wide.left - wide.right - 20 >= 320, "middle column keeps 320 px");
});

test("the Board and the document layout keep their column widths apart", async () => {
  const { loadWidths, VIEW_DEFAULTS } = await import("../web/resize.js");
  const saved = new Map([["doit.columns", JSON.stringify({ left: 300, right: 420 })]]);
  const storage = { getItem: k => saved.get(k) ?? null };
  assert.deepEqual(loadWidths("board", storage), { left: 300, right: 420 });
  assert.deepEqual(loadWidths("docs", storage), VIEW_DEFAULTS.docs);
  saved.set("doit.columns.docs", "not json");
  assert.deepEqual(loadWidths("docs", storage), VIEW_DEFAULTS.docs);
});

test("the markdown renderer shows headings, lists and checkboxes, and escapes text", async () => {
  const { renderMarkdown } = await import("../web/markdown.js");
  const html = renderMarkdown("# EPIC-1: A <b>\n\nGoal: **fast** `x`\n\n## Tasks\n\n- [x] T-1.1 Done (done when: ok)\n- [ ] T-1.2 Open\n\n1. one\n2. two\n\n```\n<script>\n```");
  assert.match(html, /<h1>EPIC-1: A &lt;b&gt;<\/h1>/);
  assert.match(html, /<strong>fast<\/strong> <code>x<\/code>/);
  assert.match(html, /<h2>Tasks<\/h2>/);
  assert.match(html, /<li class="check"><input type="checkbox" disabled checked[^>]*> T-1.1 Done/);
  assert.match(html, /<li class="check"><input type="checkbox" disabled  [^>]*> T-1.2 Open/);
  assert.match(html, /<ol><li>one<\/li><li>two<\/li><\/ol>/);
  assert.match(html, /<pre>&lt;script&gt;<\/pre>/);
  assert.doesNotMatch(html, /<script>|<b>/);
});

test("single newlines inside a paragraph become line breaks", async () => {
  const { renderMarkdown } = await import("../web/markdown.js");
  assert.equal(renderMarkdown("Status: Active\nGoal: x\n\nNext"), "<p>Status: Active<br>Goal: x</p>\n<p>Next</p>");
});

test("a pipe table renders as a table with header and body cells, keeping inline formatting and escaping", async () => {
  const { renderMarkdown } = await import("../web/markdown.js");
  const html = renderMarkdown("Intro\n| Tier | Modules |\n|---|:--:|\n| Domain | `src/domain/` and **more** |\n| <b> | a \\| b |\n\nAfter");
  assert.match(html, /<p>Intro<\/p>\n<table><thead><tr><th>Tier<\/th><th>Modules<\/th><\/tr><\/thead>/);
  assert.match(html, /<td>Domain<\/td><td><code>src\/domain\/<\/code> and <strong>more<\/strong><\/td>/);
  assert.match(html, /<td>&lt;b&gt;<\/td><td>a \| b<\/td>/);
  assert.match(html, /<\/table>\n<p>After<\/p>/);
  assert.doesNotMatch(html, /<b>/);
  assert.equal(renderMarkdown("a | b\n\ntext"), "<p>a | b</p>\n<p>text</p>");
});

test("HTML comments show as notes without their markers, except inside code spans and fenced blocks", async () => {
  const { renderMarkdown } = await import("../web/markdown.js");
  const note = t => `<span class="md-note">${t}</span>`;
  assert.equal(renderMarkdown("Stage: demo\n<!-- from **Design** -->\nRelease:"), `<p>Stage: demo<br>${note("from <strong>Design</strong>")}<br>Release:</p>`);
  assert.equal(renderMarkdown("<!--\nmany\nlines\n-->\n\n<!-- -->y"), `<p>${note("many lines")}</p>\n<p>y</p>`);
  assert.equal(renderMarkdown("- Engine: Unity\n  <!-- ProjectVersion.txt -->\n- Players: one"), `<ul><li>Engine: Unity<br>${note("ProjectVersion.txt")}</li><li>Players: one</li></ul>`);
  assert.equal(renderMarkdown("`<!-- kept -->`"), "<p><code>&lt;!-- kept --&gt;</code></p>");
  assert.equal(renderMarkdown("```\n<!-- kept -->\n```\n<!-- shown -->"), `<pre>&lt;!-- kept --&gt;</pre>\n<p>${note("shown")}</p>`);
});

test("the epic header has Close epic on an open epic and not on a completed or parked one", async () => {
  const { S } = await import("../web/state.js");
  const { epicViewPane } = await import("../web/epicView.js");
  S.epicView = { project: "p", id: "EPIC-001", status: "Active", completed: false, open: true, text: "# EPIC-001: A" };
  assert.match(epicViewPane(""), /data-close-epic="p\/EPIC-001"[^>]*>Close epic</);
  S.epicView = { ...S.epicView, status: "Done", completed: true, open: false };
  assert.doesNotMatch(epicViewPane(""), /Close epic/);
  S.epicView = { ...S.epicView, status: "Parked", completed: false, open: false };
  assert.doesNotMatch(epicViewPane(""), /Close epic/);
});

test("the epic pane has Parked, Completed and Archived sections, folded until their header is clicked", async () => {
  const { S } = await import("../web/state.js");
  const { epicSections, toggleFold } = await import("../web/epicList.js");
  const e = (id, extra) => ({ project: "p", id, name: "Name " + id, status: "Done", done: 1, total: 1, ...extra });
  S.data = { epics: [e("EPIC-010", { status: "Active" })], parkedEpics: [e("EPIC-009", { status: "Parked" })],
    closedEpics: [e("EPIC-003", { closed: "2026-11-19", archived: false }), e("EPIC-001", { archived: true }), e("EPIC-002", { archived: true })] };
  S.epicFold = {};
  const body = (html, sec) => html.split(`data-drop-epic="${sec}"`)[1].split('class="sec-body"')[1];
  const folded = epicSections("p");
  const heads = [...folded.matchAll(/data-drop-epic="(\w+)"[^>]*aria-expanded="(\w+)">[^<]*? (\w+)<span class="c">(\d+)/g)].map(m => m.slice(1).join(","));
  assert.deepEqual(heads, ["parked,false,Parked,1", "completed,false,Completed,1", "archived,false,Archived,2"]);
  for (const sec of ["parked", "completed", "archived"]) assert.match(body(folded, sec), /^ hidden>/);
  assert.doesNotMatch(folded, /EPIC-010/);
  toggleFold("p", "parked");
  assert.match(body(epicSections("p"), "parked"), /^>[\s\S]*draggable="true"[\s\S]*data-open-epic="p\/EPIC-009"/);
  toggleFold("p", "completed"); toggleFold("p", "archived");
  const open = epicSections("p");
  assert.match(body(open, "completed"), /^>[\s\S]*EPIC-003/);
  assert.match(body(open, "archived"), /^>[\s\S]*EPIC-001[\s\S]*EPIC-002/);
  assert.match(epicSections("other"), /Parked<span class="c">0/);
});

test("dropping an epic calls the move API, and asks first for Completed and Archived", async () => {
  const { S } = await import("../web/state.js");
  const { dropEpic } = await import("../web/epicMove.js");
  const calls = [], asked = [];
  globalThis.document = { querySelector: () => ({ textContent: "", hidden: true }) };
  globalThis.fetch = async (path, o) => { calls.push([o.method, path, o.body]); return { ok: true, json: async () => ({ moved: true, projects: [], tasks: [], epics: [] }) }; };
  S.project = "all"; S.tab = "open";
  let answer = true;
  globalThis.confirm = m => { asked.push(m); return answer; };
  for (const to of ["parked", "open", "completed", "archived"]) await dropEpic("p/EPIC-007", to);
  const moves = calls.filter(c => c[0] === "POST");
  assert.deepEqual(moves.map(c => [c[1], c[2]]), ["parked", "open", "completed", "archived"].map(to => ["/api/epics/p/EPIC-007/move", JSON.stringify({ to })]));
  assert.equal(asked.length, 2);
  assert.match(asked[0], /EPIC-007.*Completed/);
  assert.match(asked[1], /EPIC-007.*Archived/);
  answer = false; calls.length = 0;
  await dropEpic("p/EPIC-007", "archived");
  assert.equal(calls.length, 0);
});

test("a click on an epic section header is not taken by the Docs view, which reads the click first", async () => {
  const { S } = await import("../web/state.js");
  const { epicSections } = await import("../web/epicList.js");
  S.data = { epics: [], parkedEpics: [], closedEpics: [] };
  const header = epicSections("p").match(/<button class="sub-h[^>]*>/)[0];
  const keys = [...header.matchAll(/data-([\w-]+)=/g)].map(m => m[1].replace(/-(\w)/g, (_, c) => c.toUpperCase()));
  const src = fs.readFileSync(path.join(WEB, "docsView.js"), "utf8");
  const click = src.slice(src.indexOf("export function docsClick"), src.indexOf("\n}\n", src.indexOf("export function docsClick")));
  const docs = new Set([...click.matchAll(/\bd\.(\w+)/g)].map(m => m[1]));
  assert.deepEqual(keys.filter(k => docs.has(k)), []);
});

test("the Claude badge counts what the Board's due-within-7-days filter shows on 🧑 tasks", async () => {
  const { S, visible, dueSoonCount, tabOf } = await import("../web/state.js");
  const day = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const t = (id, owner, state, deadline, type = "task") => ({ project: "game", id, epic: "EPIC-1", owner, state, deadline, type, title: id, description: "" });
  S.data = { tasks: [
    t("T-1.1", "human", "todo", day(0)), t("T-1.2", "human", "progress", day(7)), t("T-1.3", "human", "backlog", day(3), "bug"),
    t("T-1.4", "human", "todo", day(8)), t("T-1.5", "human", "todo", null), t("T-1.6", "ai", "todo", day(1)),
    t("T-1.7", "human", "done", day(2)), t("T-1.8", "human", "archived", day(2)),
  ] };
  Object.assign(S, { epic: null, q: "", owner: "human", f: { task: true, bug: true, due: "week" } });
  const onBoard = visible().filter(x => tabOf(x.state) === "open").map(x => x.id);
  assert.deepEqual(onBoard, ["T-1.1", "T-1.2", "T-1.3"]);
  assert.equal(dueSoonCount(), onBoard.length);
  S.data = null;
  assert.equal(dueSoonCount(), 0, "no badge before the board loads");
});

test("switching to the Claude view loads the selected project", async () => {
  const urls = [];
  globalThis.fetch = async url => { urls.push(url); return { ok: true, json: async () => ({ working: [], blocked: [], upNext: [], log: [] }) }; };
  try {
    const { S } = await import("../web/state.js");
    const { refreshClaude } = await import("../web/claudeView.js");
    S.project = "game";
    S.view = "claude";
    await refreshClaude();
    assert.deepEqual(urls, ["/api/claude?project=game"]);
    assert.equal(S.project, "game");
  } finally { delete globalThis.fetch; }
});

test("a reload is held for text entry, drags and open menus, not for selects or checkboxes", async () => {
  const { reloadHeld } = await import("../web/state.js");
  const st = (o = {}) => ({ newProj: false, newTask: false, newEpic: null, fOpen: false, projOpen: false, view: "board", docs: { editing: false, active: false }, ...o });
  assert.equal(reloadHeld(st(), null), false);
  assert.equal(reloadHeld(st(), { tagName: "INPUT", type: "text" }), true);
  assert.equal(reloadHeld(st(), { tagName: "INPUT", type: "search" }), true);
  assert.equal(reloadHeld(st(), { tagName: "TEXTAREA" }), true);
  assert.equal(reloadHeld(st(), { tagName: "SELECT" }), false);
  assert.equal(reloadHeld(st(), { tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(reloadHeld(st(), { tagName: "INPUT", type: "radio" }), false);
  assert.equal(reloadHeld(st(), { tagName: "BUTTON" }), false);
  assert.equal(reloadHeld(st(), null, true), true);
  for (const k of ["newProj", "newTask", "fOpen", "projOpen"]) assert.equal(reloadHeld(st({ [k]: true }), null), true, k);
  assert.equal(reloadHeld(st({ newEpic: "" }), null), true);
  assert.equal(reloadHeld(st({ docs: { editing: true, active: true } }), null), true);
  assert.equal(reloadHeld(st({ docs: { editing: true, active: false } }), null), false);
});

test("the owner chip carries its class per owner and story openers render bold", async () => {
  const { whoChip } = await import("../web/chips.js");
  assert.match(whoChip("human"), /class="dchip you"/);
  assert.match(whoChip("ai"), /class="dchip claude"/);
  const { descSection } = await import("../web/render.js");
  const html = descSection({ project: "game", id: "T-1.1", epic: "E", description: "As a player,\nI want a map,\nso that I find the way." });
  for (const w of ["As", "I want", "so that"]) assert.match(html, new RegExp(`<strong>${w}</strong>`));
});

test("a hidden task shows only with its epic selected, and is not counted as due or waiting", async () => {
  const { S, visible, dueSoonTasks } = await import("../web/state.js");
  const { waiting } = await import("../web/projectPage.js");
  const day = new Date().toISOString().slice(0, 10);
  const t = (id, epic, hidden) => ({ project: "game", id, epic, owner: "human", state: "todo", deadline: day, type: "task", title: id, description: "", hidden, blocks: null });
  S.data = { tasks: [t("T-1.1", "EPIC-1", false), t("T-9.1", "EPIC-9", true)], pages: { game: { waiting: ["T-1.1"], active: null, order: [], after: {} } } };
  Object.assign(S, { epic: null, q: "", owner: "all", f: { task: true, bug: true, due: "any" } });
  assert.deepEqual(visible().map(x => x.id), ["T-1.1"]);
  S.epic = "game/EPIC-9";
  assert.deepEqual(visible().map(x => x.id), ["T-9.1"]);
  S.epic = null;
  assert.deepEqual(dueSoonTasks().map(x => x.id), ["T-1.1"]);
  assert.deepEqual(waiting("game", S.data).map(x => x.id), ["T-1.1"]);
  S.data = null;
});

test("the list pane says why when the selected epic is parked and holds a hidden task", async () => {
  const { S } = await import("../web/state.js");
  const { listPane: listPaneHtml } = await import("../web/render.js");
  const t = { project: "game", id: "T-9.1", epic: "EPIC-9", owner: "ai", state: "todo", type: "task", title: "x", description: "", hidden: true };
  S.data = { tasks: [t], epics: [{ project: "game", id: "EPIC-1", name: "Open" }], parkedEpics: [{ project: "game", id: "EPIC-9" }], closedEpics: [], settings: { keepCompletedDays: 7 }, projects: [] };
  Object.assign(S, { tab: "open", q: "", owner: "all", fOpen: false, newTask: false, f: { task: true, bug: true, due: "any" }, epic: "game/EPIC-9" });
  assert.match(listPaneHtml(), /EPIC-9 is parked, so its open tasks show only here\. Drag it onto the open epics to bring them back\./);
  S.data.closedEpics = [{ project: "game", id: "EPIC-9", archived: true }]; S.data.parkedEpics = [];
  assert.match(listPaneHtml(), /EPIC-9 is archived/);
  S.epic = null;
  assert.doesNotMatch(listPaneHtml(), /show only here/);
  S.epic = "game/EPIC-1"; t.hidden = false; t.epic = "EPIC-1";
  assert.doesNotMatch(listPaneHtml(), /show only here/);
  S.data = null;
});

test("a test task shows a green dot and Test, the + Task select offers Test, and the Tests filter hides it", async () => {
  const { S, visible, hasFilter } = await import("../web/state.js");
  const { listPane: listPaneHtml } = await import("../web/render.js");
  const mk = (id, type) => ({ project: "game", id, epic: "EPIC-1", owner: "ai", state: "todo", type, title: id, description: "", hidden: false });
  S.data = { tasks: [mk("T-1.1", "task"), mk("T-1.2", "test")], epics: [{ project: "game", id: "EPIC-1", name: "Open" }], parkedEpics: [], closedEpics: [], settings: { keepCompletedDays: 7 }, projects: [] };
  Object.assign(S, { tab: "open", q: "", owner: "all", fOpen: true, newTask: true, f: { task: true, bug: true, test: true, due: "any" }, epic: null });
  const h = listPaneHtml();
  assert.match(h, /class="tdot test" title="Test"/);
  assert.match(h, /<option value="test">Test<\/option>/);
  assert.match(h, /id="f-test" checked/);
  assert.deepEqual(visible().map(x => x.id), ["T-1.1", "T-1.2"]);
  assert.equal(hasFilter(), false);
  S.f.test = false;
  assert.equal(hasFilter(), true);
  assert.deepEqual(visible().map(x => x.id), ["T-1.1"]);
  S.data = null;
});
