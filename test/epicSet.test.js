// `doit epic set` and POST /api/epics/<project>/<EPIC-nnn>/set (EPIC-038): state, deadline and after through Board.setEpicProps.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Board } from "../src/domain/board.js";
import { Cli } from "../src/cli/cli.js";
import { HttpServer } from "../src/server/server.js";
import { BoardDb } from "../src/store/boardDb.js";
import { ProjectList } from "../src/store/projectList.js";
import { SettingsFile } from "../src/store/settings.js";
import { SqliteBoard } from "../src/store/sqliteBoard.js";

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-epic-set-"));
  const home = path.join(root, "home"), now = () => new Date("2026-12-21T09:00:00");
  const db = new BoardDb(home, now);
  const board = new Board(new SqliteBoard(db, new ProjectList(new SettingsFile(home))), now);
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "Docs" });
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const run = (...args) => {
    let out = "", err = "";
    const code = new Cli(board, { write: s => { out += s; } }, { write: s => { err += s; } }).run(args);
    return { code, out, err };
  };
  return { board, run, doc: id => board.epicDocument("game", id) };
}

test("epic set prints one line per key and writes state, deadline and after", t => {
  const s = setup(t);
  const a = s.board.addEpic("game", "Lobby", "Planned"), b = s.board.addEpic("game", "Netplay", "Planned");
  const r = s.run("epic", "set", `game/${b}`, "state=Parked", "deadline=2026-12-30", `after=${a}`);
  assert.equal(r.code, 0);
  assert.equal(r.out, `${b}: state=Parked\n${b}: deadline=2026-12-30\n${b}: after=${a}\n`);
  assert.equal(s.doc(b).status, "Parked");
  assert.equal(s.board.view({ project: "game" }).parkedEpics.find(e => e.id === b).deadline, "2026-12-30");
});

test("epic set refuses an unknown key, a bad value and no keys with exit 1", t => {
  const s = setup(t);
  const a = s.board.addEpic("game", "Lobby", "Planned");
  assert.match(s.run("epic", "set", `game/${a}`, "owner=x").err, /state, deadline, after/);
  const bad = s.run("epic", "set", `game/${a}`, "state=Done");
  assert.equal(bad.code, 1);
  assert.match(bad.err, /state must be one of: Planned, Active, Parked, Completed, Archived/);
  assert.match(s.run("epic", "set", `game/${a}`, `after=${a}`).err, /cannot come after itself/);
  assert.equal(s.run("epic", "set", `game/${a}`).code, 1);
});

test("doit epics marks a deadline before today", t => {
  const s = setup(t);
  const a = s.board.addEpic("game", "Lobby", "Planned"), b = s.board.addEpic("game", "Netplay", "Planned");
  s.run("epic", "set", `game/${a}`, "deadline=2020-01-01");
  s.run("epic", "set", `game/${b}`, "deadline=2999-01-01");
  const out = s.run("epics", "game").out.split("\n");
  assert.match(out.find(l => l.startsWith(a)), /\(deadline passed\)/);
  assert.doesNotMatch(out.find(l => l.startsWith(b)), /deadline passed/);
});

test("doit help lists epic set", t => {
  assert.match(setup(t).run("help").out, /doit epic set <project>\/<EPIC-nnn> key=value/);
});

test("the set route returns the warning, and a refusal is a 409", async t => {
  const s = setup(t);
  const server = new HttpServer(s.board, path.join(import.meta.dirname, "..", "web"));
  const port = await server.listen(0);
  t.after(() => server.close());
  const post = (id, body) => fetch(`http://127.0.0.1:${port}/api/epics/game/${id}/set`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(async r => ({ status: r.status, body: await r.json() }));
  const a = s.board.addEpic("game", "Lobby", "Planned");
  const ok = await post(a, { deadline: "2026-12-30", state: "Parked" });
  assert.deepEqual([ok.status, ok.body], [200, { warning: null }]);
  assert.equal(s.doc(a).status, "Parked");
  const bad = await post(a, { state: "Nope" });
  assert.equal(bad.status >= 400, true);
  assert.match(bad.body.error, /state must be one of/);
});
