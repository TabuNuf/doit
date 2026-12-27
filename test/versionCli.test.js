// VersionCli (EPIC-040): every version command, its refusals and exit codes, the questions' flags and the morning lines.
import test from "node:test";
import assert from "node:assert/strict";
import { Cli } from "../src/cli/cli.js";
import { ClaudeView } from "../src/domain/claude.js";
import { setup } from "./versionSetup.js";

function cli(t) {
  const s = setup(t);
  const run = (...args) => {
    let out = "", err = "";
    const code = new Cli(s.board, { write: x => { out += x; } }, { write: x => { err += x; } }).run(args);
    return { code, out, err };
  };
  const ok = (...args) => { const r = run(...args); assert.equal(r.code, 0, r.err); return r.out; };
  const no = (...args) => { const r = run(...args); assert.equal(r.code, 1, r.out); assert.equal(r.out, ""); return r.err; };
  return { ...s, ok, no };
}

test("a version is added, changed, listed, shown and removed", t => {
  const s = cli(t), a = s.epic("Balancer");
  assert.match(s.ok("versions", "game"), /No versions/);
  assert.doesNotMatch(s.ok("epics", "game"), /in \d/);
  assert.match(s.ok("version", "add", "game", "1.5", "--goal", "Out", "--target", "2027-01-08"), /Added version 1.5.0 to game/);
  assert.match(s.no("version", "add", "game", "1.5.0"), /already a version 1.5.0/);
  assert.match(s.no("version", "add", "game", "soon"), /major.minor.patch/);
  assert.match(s.no("version", "add", "game"), /Missing version number/);
  assert.match(s.no("version", "rename", "game", "1.5.0"), /Usage: doit versions/);
  assert.match(s.ok("version", "join", "game", "1.5.0", a), /joined 1.5.0/);
  assert.match(s.ok("epics", "game"), new RegExp(`${a} .* in 1.5.0`));
  assert.match(s.ok("versions", "game"), /^1.5.0  Planned +12 days left  0\/1/);
  const shown = s.ok("version", "show", "game", "1.5.0");
  for (const part of [/game 1.5.0  Planned/, /Goal: Out/, /Target: 2027-01-08 \(12 days left\)/, /Cut from: main/, /Balancer/, /Build Balancer 1  \(ai\)/, /open  1 task is open in the version: T-/, /ok    No bug is open/]) assert.match(shown, part);
  assert.equal(JSON.parse(s.ok("version", "show", "game", "1.5.0", "--json")).number, "1.5.0");
  assert.match(s.ok("version", "set", "game", "1.5.0", "goal=Ship", "target="), /1.5.0: goal=Ship/);
  assert.match(s.no("version", "set", "game", "1.5.0", "state=Locked"), /Unknown key/);
  assert.match(s.no("version", "set", "game", "1.5.0"), /Nothing to set/);
  assert.match(s.ok("version", "leave", "game", "1.5.0", a), /left 1.5.0/);
  assert.match(s.no("version", "leave", "game", "1.5.0", a), /is not in 1.5.0/);
  assert.match(s.ok("version", "remove", "game", "1.5.0"), /Removed version 1.5.0/);
  assert.match(s.no("version", "show", "game", "1.5.0"), /No version 1.5.0/);
});

test("each question names its flags and writes nothing until answered", t => {
  const s = cli(t), a = s.epic("Balancer"), b = s.epic("Tutorial", "Active"), c = s.epic("Shop");
  s.ok("version", "add", "game", "1.5.0");
  s.ok("version", "join", "game", "1.5.0", a);
  const lock = s.no("version", "state", "game", "1.5.0", "Locked");
  assert.match(lock, new RegExp(`${b} Tutorial[\\s\\S]*--join EPIC-nnn,\\.\\.\\. or --wait`));
  assert.match(s.ok("version", "state", "game", "1.5.0", "Locked", "--wait", b), /1.5.0 is Locked/);
  assert.match(s.no("version", "remove", "game", "1.5.0"), /only a Planned version/);
  assert.match(s.no("epic", "status", "game", b, "Active"), /is not set Active/);

  const join = s.no("version", "join", "game", "1.5.0", c);
  for (const part of [/fix or a new feature/, /bad idea/, /--fix says/, /--anyway "<reason>"/, /Ask Tabu in chat before --anyway/]) assert.match(join, part);
  assert.match(s.no("epic", "set", `game/${c}`, "version=1.5.0"), /Ask Tabu in chat/);
  assert.match(s.no("epic", "set", `game/${c}`, "version=1.5.0", "--anyway", " "), /needs a reason/);
  assert.match(s.no("epic", "set", `game/${c}`, "version=1.5.0", "--fix", "--anyway", "x"), /not both/);
  assert.match(s.no("epic", "set", `game/${c}`, "state=Planned", "--fix"), /go with version=/);
  assert.match(s.ok("epic", "set", `game/${c}`, "version=1.5.0", "--anyway", "needed"), new RegExp(`${c}: version=1.5.0`));
  assert.match(s.ok("version", "show", "game", "1.5.0"), /feature  EPIC-\d+  Shop joined: needed/);
  assert.match(s.ok("epic", "set", `game/${c}`, "version="), /version=/);
  assert.match(s.ok("version", "join", "game", "1.5.0", c, "--fix"), /joined 1.5.0/);

  const stable = s.ok("version", "state", "game", "1.5.0", "Stabilizing");
  assert.match(stable, /Feature tasks still open: T-/);
  assert.match(s.no("add", "game", a, "New", "thing"), /Ask Tabu in chat before --anyway/);
  assert.equal(s.tasksOf(a).length, 1);
  assert.match(s.ok("add", "game", a, "Fix", "layout", "--fix"), /Added game\/T-/);
  assert.match(s.ok("add", "game", a, "Extra", "--anyway", "asked"), /Added game\/T-/);
  assert.match(s.no("version", "state", "game", "1.5.0", "Locked"), /needs a reason/);

  assert.match(s.no("version", "state", "game", "1.5.0", "Released"), /--reason "<text>" releases it around/);
  assert.match(s.ok("version", "state", "game", "1.5.0", "Released", "--reason", "date"), /1.5.0 is Released/);
  assert.match(s.ok("version", "show", "game", "1.5.0"), /Released 2026-12-27\nShipped around: date/);
  assert.match(s.ok("versions", "game"), /released 2026-12-27/);
});

test("a released patch says to merge its branch, and morning has a line per running version", t => {
  const s = cli(t);
  const view = new ClaudeView(s.board, { record: () => {} }, () => new Date("2026-12-27T09:00:00"));
  s.ok("version", "add", "game", "1.4.1", "--target", "2026-12-26");
  assert.ok(!view.morning().some(l => l.startsWith("Version ")));
  s.ok("version", "state", "game", "1.4.1", "Stabilizing");
  assert.ok(view.morning().includes("Version game 1.4.1 Stabilizing: 1 day late, 0 tasks left"));
  assert.match(s.ok("version", "state", "game", "1.4.1", "Released"), /Merge release\/1.4 into main, so its fixes are in the next version too./);
});

test("help lists the commands and what needs Tabu's yes", t => {
  const help = cli(t).ok("help");
  for (const part of [/doit versions/, /doit version state/, /--anyway "<reason>"/, /only on Tabu's yes in chat/]) assert.match(help, part);
});
