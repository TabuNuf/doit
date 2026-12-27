// Versions turned off for a project: it behaves as before versions, and gets them back unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { makeCli, makeServer } from "../src/root.js";
import { setup } from "./versionSetup.js";

const OFF = "Versions are off for game. Turn them on with: doit project set game versions=yes";

/** A running version with one epic, and one Planned epic outside it. */
function game(t) {
  const s = setup(t);
  s.board.addVersion("game", { number: "1.5.0", goal: "Ship" });
  const inside = s.epic("Inside"), outside = s.epic("Outside");
  s.board.joinVersion("game", "1.5.0", inside);
  s.board.setVersionState("game", "1.5.0", "Locked");
  s.board.setVersionState("game", "1.5.0", "Stabilizing");
  const cli = (...argv) => {
    let out = "";
    const io = { write: x => { out += x; } };
    const code = makeCli({ home: s.home, now: () => new Date("2026-12-27T09:00:00"), out: io, err: io }).run(argv);
    return { code, out };
  };
  return { ...s, inside, outside, cli, kept: () => JSON.stringify(s.board.listVersions("game")) };
}
const release = s => { s.board.setVersionState("game", "1.5.0", "Released", { reason: "done enough" }); };

test("turning off is refused while a version runs, naming it", t => {
  const s = game(t);
  assert.throws(() => s.board.setProjectVersions("game", "no"), e => e.status === 409 && /1\.5\.0 is Stabilizing/.test(e.message));
  assert.equal(s.board.projects()[0].versions, undefined);
  assert.throws(() => s.board.setProjectVersions("game", "maybe"), /Versions must be yes or no/);
});

test("off: no guard, no list, every version write is refused; on again everything is back", t => {
  const s = game(t);
  release(s);
  const before = s.kept(), view = () => s.board.view({ project: "game" });
  assert.equal(s.board.setProjectVersions("game", false).versions, false);
  assert.deepEqual(view().versions.game, []);
  assert.ok(view().epics.every(e => e.version === null));
  for (const fn of [() => s.board.listVersions("game"), () => s.board.showVersion("game", "1.5.0"), () => s.board.addVersion("game", { number: "2.0.0" }),
    () => s.board.setVersion("game", "1.5.0", { goal: "x" }), () => s.board.removeVersion("game", "1.5.0"), () => s.board.joinVersion("game", "1.5.0", s.outside),
    () => s.board.leaveVersion("game", "1.5.0", s.inside), () => s.board.setVersionState("game", "1.5.0", "Planned"), () => s.board.laterVersion("game", "1.5.0", { epic: s.outside }),
    () => s.board.setEpicProps("game", s.outside, { version: "" })]) assert.throws(fn, e => e.status === 409 && e.message === OFF);
  s.board.setEpicStatus("game", s.outside, "Active");
  s.board.setEpicStatus("game", s.outside, "Planned");
  s.board.setProjectVersions("game", true);
  assert.equal(s.board.projects()[0].versions, undefined);
  assert.equal(s.kept(), before);
});

test("off: a task that a patch would ask about is added without the question", t => {
  const s = game(t);
  release(s);
  s.board.addVersion("game", { number: "1.5.1" });
  s.board.addVersion("game", { number: "1.5.2" });
  s.board.joinVersion("game", "1.5.2", s.outside, { fix: true });
  s.board.setVersionState("game", "1.5.1", "Stabilizing");
  s.board.setVersionState("game", "1.5.1", "Released", { reason: "done enough" });
  const add = () => s.board.addTask({ project: "game", epic: s.outside, title: "More" });
  assert.throws(add, e => e.ask === "fix-or-feature");
  s.board.setProjectVersions("game", false);
  assert.doesNotThrow(add);
});

test("the CLI marks it, refuses the version commands with exit 1, and morning has no version line", t => {
  const s = game(t);
  assert.match(s.cli("morning").out, /Version game 1\.5\.0/);
  release(s);
  s.board.addVersion("game", { number: "1.6.0" });
  s.board.setVersionState("game", "1.6.0", "Locked", {});
  s.board.setVersionState("game", "1.6.0", "Planned", { reason: "r" });
  assert.match(s.cli("epics", "game").out, /in 1\.5\.0/);
  s.cli("project", "set", "game", "marketed=no");
  assert.match(s.cli("project", "set", "game", "versions=no").out, /game: versions off/);
  assert.match(s.cli("projects").out, /\(not marketed\) \(no versions\)/);
  assert.doesNotMatch(s.cli("epics", "game").out, /in 1\./);
  assert.doesNotMatch(s.cli("morning").out, /Version game/);
  for (const argv of [["versions", "game"], ["version", "show", "game", "1.5.0"], ["epic", "set", `game/${s.outside}`, "version=1.6.0"]]) {
    const got = s.cli(...argv);
    assert.equal(got.code, 1, argv.join(" "));
    assert.ok(got.out.includes(OFF), got.out);
  }
  assert.match(s.cli("project", "set", "game", "versions=yes").out, /game: versions on/);
  assert.equal(s.cli("versions", "game").code, 0);
});

test("the routes refuse with 409, and the page has no versions while off", async t => {
  const s = game(t);
  const server = makeServer({ home: s.home, now: () => new Date("2026-12-27T09:00:00") });
  const port = await server.listen(0);
  t.after(() => server.close());
  const api = (p, method = "GET", body) => fetch(`http://127.0.0.1:${port}${p}`, {
    method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async r => ({ status: r.status, body: await r.json() }));
  const { settingsPanes, versionsRequest } = await import("../web/projectSettings.js");
  const off = versionsRequest("game", false);
  assert.equal((await api(off.path, off.method, off.body)).status, 409);
  release(s);
  assert.equal((await api(off.path, off.method, off.body)).status, 200);
  assert.equal((await api("/api/versions/game")).status, 409);
  assert.equal((await api("/api/versions/game", "POST", { number: "2.0.0" })).status, 409);
  const board = (await api("/api/board?project=game")).body;
  const { S } = await import("../web/state.js");
  const { leftPane } = await import("../web/leftPane.js");
  Object.assign(S, { data: board, project: "game", vFold: {}, epic: null });
  S.docs.trees = { game: [] };
  const html = leftPane();
  assert.doesNotMatch(html, /New version|No version|data-open-version/);
  assert.match(html, /data-drop-epic="open"/);
  const settings = settingsPanes(board.projects[0], undefined, "", null, "");
  assert.match(settings, /id="ps-versions" > Versions<\/label>\s*<div class="muted">Off: for an internal app/);
});
