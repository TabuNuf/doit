// The version routes (EPIC-040): each one, each refusal with its ask and facts, and what Board.view sends.
import test from "node:test";
import assert from "node:assert/strict";
import { HttpServer } from "../src/server/server.js";
import { Board } from "../src/domain/board.js";
import { makeBoardDb } from "../src/root.js";
import { setup } from "./versionSetup.js";

async function served(t) {
  const s = setup(t), server = new HttpServer(s.board, ".");
  const port = await server.listen(0);
  t.after(() => server.close());
  const call = async (method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const ok = async (...args) => { const r = await call(...args); assert.equal(r.status, 200, r.body.error); return r.body; };
  const no = async (ask, ...args) => {
    const before = JSON.stringify(s.board.view({ project: "game" }));
    const r = await call(...args);
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.ask, ask);
    assert.equal(JSON.stringify(s.board.view({ project: "game" })), before);
    return r.body;
  };
  return { ...s, call, ok, no };
}

const V = "/api/versions/game", N = `${V}/1.5.0`;

test("versions are added, changed, listed and removed", async t => {
  const s = await served(t);
  assert.equal((await s.ok("POST", V, { number: "1.5", goal: "Out", target: "2027-01-08" })).number, "1.5.0");
  await s.no(undefined, "POST", V, { number: "1.5.0" });
  assert.equal((await s.ok("PATCH", N, { goal: "Ship" })).goal, "Ship");
  assert.equal((await s.ok("GET", V)).length, 1);
  assert.deepEqual(await s.ok("DELETE", N), {});
  assert.deepEqual(await s.ok("GET", V), []);
  assert.equal((await s.call("DELETE", N)).status, 400);
});

test("each question is a 409 with ask and facts, and its answer passes", async t => {
  const s = await served(t), a = s.epic("Balancer"), b = s.epic("Tutorial", "Active"), c = s.epic("Shop");
  await s.ok("POST", V, { number: "1.5.0" });
  await s.ok("POST", `${N}/join`, { epic: a });

  const lock = await s.no("outsiders", "POST", `${N}/state`, { to: "Locked" });
  assert.deepEqual(lock.facts.outsiders.map(e => e.id), [b]);
  assert.equal((await s.ok("POST", `${N}/state`, { to: "Locked", wait: [b] })).state, "Locked");
  await s.no(undefined, "POST", `/api/epics/game/${b}/status`, { status: "Active" });

  const join = await s.no("fix-or-feature", "POST", `${N}/join`, { epic: c });
  assert.equal(join.facts.next, "1.6.0");
  assert.match(join.facts.text, /task/);
  await s.no("fix-or-feature", "POST", `/api/epics/game/${c}/set`, { version: "1.5.0" });
  await s.ok("POST", `/api/epics/game/${c}/set`, { version: "1.5.0", reason: "needed" });
  await s.ok("POST", `/api/epics/game/${c}/set`, { version: "" });
  await s.ok("POST", `${N}/join`, { epic: c, fix: true });
  await s.ok("POST", `${N}/leave`, { epic: c });

  await s.ok("POST", `${N}/state`, { to: "Stabilizing" });
  await s.no("fix-or-feature", "POST", "/api/tasks", { project: "game", epic: a, title: "New thing" });
  await s.ok("POST", "/api/tasks", { project: "game", epic: a, title: "Layout", fix: true });
  await s.ok("POST", "/api/tasks", { project: "game", epic: a, title: "Extra", reason: "asked" });

  const later = await s.ok("POST", `${N}/later`, { task: { title: "Idea" } });
  assert.equal(later.number, "1.6.0");
  assert.equal((await s.ok("POST", `${N}/later`, { epic: c })).epic, c);

  const ship = await s.no("ship", "POST", `${N}/state`, { to: "Released" });
  assert.ok(ship.facts.checklist.some(line => !line.ok));
  assert.equal((await s.ok("POST", `${N}/state`, { to: "Released", reason: "date" })).state, "Released");
});

test("the view carries each project's versions and each epic's number, the same with archived tasks", async t => {
  const s = await served(t), a = s.epic("Balancer", "Planned", 2), parked = s.epic("Later"), closed = s.epic("Old"), free = s.epic("Free");
  s.board.addVersion("game", { number: "1.5.0", target: "2027-01-08" });
  for (const id of [a, parked, closed]) s.board.joinVersion("game", "1.5.0", id);
  s.board.moveEpic("game", parked, "parked");
  s.finish(closed);
  s.board.closeEpic("game", closed);
  const first = s.tasksOf(a)[0].id;
  s.board.update(`game/${first}`, { state: "done" });
  s.board.update(`game/${first}`, { state: "archived" });

  const view = await s.ok("GET", "/api/board?project=game"), all = await s.ok("GET", "/api/board?project=game&archived=1");
  assert.ok(all.tasks.length > view.tasks.length);
  assert.deepEqual(all.versions, view.versions);
  const [v] = view.versions.game;
  assert.deepEqual([v.number, v.type, v.state, v.daysLeft, v.done, v.total, v.openAi, v.cutFrom, v.next], ["1.5.0", "minor", "Planned", 12, 2, 4, 1, "main", "1.6.0"]);
  for (const key of ["goal", "target", "openHuman", "added", "holding", "checklist", "outsiders", "log"]) assert.ok(key in v, key);
  const numberOf = (list, id) => list.find(e => e.id === id).version;
  assert.deepEqual([numberOf(view.epics, a), numberOf(view.epics, free), numberOf(view.parkedEpics, parked), numberOf(view.closedEpics, closed)], ["1.5.0", null, "1.5.0", "1.5.0"]);
});

test("a board without a versions store has no versions in its view", t => {
  const s = setup(t), a = s.epic("Balancer");
  const store = makeBoardDb({ home: s.home });
  t.after(() => store.db.close());
  const view = new Board(store.source).view({ project: "game" });
  assert.deepEqual(view.versions, {});
  assert.equal(view.epics.find(e => e.id === a).version, null);
});

test("the commits route answers with the groups, and with the reason when the folder is not in git", async t => {
  const s = await served(t);
  await s.ok("POST", V, { number: "1.5.0" });
  const got = await s.ok("GET", `${N}/commits`);
  assert.deepEqual([got.groups, got.other], [[], []]);
  assert.match(got.note, /not in git/);
  assert.equal((await s.call("GET", `${V}/9.0.0/commits`)).status, 400);
  assert.doesNotMatch(JSON.stringify(await s.ok("GET", "/api/board?project=game")), /not in git/);
});
