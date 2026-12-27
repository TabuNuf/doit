// A board with one project on a fixed clock, and helpers for the version tests.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeBoard, makeBoardDb } from "../src/root.js";

export function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-versions-")), home = path.join(root, "home");
  const now = () => new Date("2026-12-27T09:00:00"), store = makeBoardDb({ home, now });
  const board = makeBoard({ home, now, store });
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "Docs" });
  t.after(() => { store.db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const epic = (name, status = "Planned", tasks = 1) => {
    const id = board.addEpic("game", name, status);
    for (let i = 1; i <= tasks; i++) board.addTask({ project: "game", epic: id, title: `Build ${name} ${i}` });
    return id;
  };
  const tasksOf = id => board.list({ project: "game", epic: id });
  const finish = id => { for (const x of tasksOf(id)) board.update(`game/${x.id}`, { state: "done" }); };
  const status = id => board.epicDocument("game", id).status;
  const v = n => board.showVersion("game", n);
  /** The ids of a version's epics but its Fixes epic, and that one's id. */
  const planned = n => v(n).epics.filter(e => !e.fixes).map(e => e.id), fixes = n => v(n).epics.find(e => e.fixes)?.id;
  /** Everything a refusal must leave alone. */
  const snapshot = () => JSON.stringify([board.listVersions("game"), board.view({ project: "game" }).epics, board.list({ project: "game" })]);
  const refused = (fn, ask) => {
    const before = snapshot();
    let error;
    assert.throws(fn, e => { error = e; return e.status === 409; });
    assert.equal(error.ask, ask);
    assert.equal(snapshot(), before);
    return error;
  };
  return { board, home, epic, finish, status, v, planned, fixes, refused, tasksOf };
}
