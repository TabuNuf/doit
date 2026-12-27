// A version's commits (EPIC-042): the range among labels and branches, the groups, and a throwaway git repo behind the Board and the CLI.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { commitRange, versionCommits } from "../src/domain/versionCommits.js";
import { GitLog } from "../src/store/gitLog.js";
import { Cli } from "../src/cli/cli.js";
import { setup } from "./versionSetup.js";

const range = (number, labels, branches = ["main"], state = "Planned") => commitRange({ number, state }, { labels, branches });

test("a minor starts at the highest release below it, a label or a stable branch", () => {
  assert.deepEqual(range("1.6.0", ["1.4", "1.5.0", "1.5.1", "1.6", "nightly", "--all"]), { from: "refs/tags/1.5.0", to: "refs/heads/main", reason: null });
  assert.equal(range("1.6.0", ["1.4"], ["main", "stable/1.5"]).from, "refs/heads/stable/1.5");
  assert.equal(range("2.0.0", ["1.9", "1.10.0"]).from, "refs/tags/1.10.0");
  assert.equal(range("1.6.0", ["1.6.0"], ["main"], "Released").to, "refs/tags/1.6.0");
});

test("a patch starts at its own minor and ends on its branch; a missing branch is named", () => {
  assert.deepEqual(range("1.4.2", ["1.4", "1.4.1", "1.5"], ["main", "release/1.4"]), { from: "refs/tags/1.4", to: "refs/heads/release/1.4", reason: null });
  assert.equal(range("1.4.2", [], ["stable/1.4", "release/1.4"]).from, "refs/heads/stable/1.4");
  const gone = range("1.4.2", ["1.4"]);
  assert.equal(gone.to, null);
  assert.match(gone.reason, /no branch release\/1\.4/);
});

test("the first task or epic of a subject decides the group; without a start only the version's own are kept", () => {
  const epics = [{ id: "EPIC-001", name: "One", version: 7 }, { id: "EPIC-002", name: "Two", version: 8 }];
  const commits = ["T-001.2, T-002.1: both", "Quick: typo", "EPIC-001: plan", "T-002.1: theirs", "About T-001.1: no"].map((subject, i) => ({ hash: String(i), subject }));
  const got = versionCommits({ id: 7, number: "1.5.0" }, epics, commits, true);
  assert.deepEqual(got.groups.map(g => [g.epic, g.name, g.commits.map(c => c.hash)]), [["EPIC-001", "One", ["0", "2"]]]);
  assert.deepEqual([got.other.map(c => c.hash), got.note], [["1", "3", "4"], null]);
  const own = versionCommits({ id: 7, number: "1.5.0" }, epics, commits, false);
  assert.deepEqual([own.groups.length, own.other], [1, []]);
  assert.match(own.note, /No earlier release/);
});

const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@example.invalid" };

/** The setup's board with a version 1.5.0 holding a closed epic `a`; `git` runs in its project folder. */
function repo(t) {
  const s = setup(t), dir = path.join(path.dirname(s.home), "game");
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync("git", args, { cwd: dir, env, stdio: "ignore" });
  const commit = subject => git("commit", "--allow-empty", "-m", subject);
  const a = s.epic("Balancer"), task = `T-${a.slice(5)}.1`;
  s.board.addVersion("game", { number: "1.5.0" });
  s.board.joinVersion("game", "1.5.0", a);
  s.finish(a);
  s.board.closeEpic("game", a);
  const read = number => s.board.versionCommits("game", number);
  const subjects = list => list.map(c => c.subject);
  return { ...s, git, commit, a, task, read, subjects };
}

test("a minor lists its epics' commits, closed epics too, and the rest since the last release", t => {
  const s = repo(t);
  s.git("init", "-b", "main");
  s.commit("Before: old");
  s.git("tag", "1.4");
  s.commit(`${s.task}: build`);
  s.commit("Quick: typo");
  s.git("switch", "-c", "side");
  s.commit("Side: work");
  s.git("switch", "main");
  s.git("merge", "--no-ff", "-m", "Merge side", "side");
  const got = s.read("1.5.0");
  assert.deepEqual(got.groups.map(g => [g.epic, g.name, s.subjects(g.commits)]), [[s.a, "Balancer", [`${s.task}: build`]]]);
  assert.deepEqual(s.subjects(got.other).sort(), ["Quick: typo", "Side: work"]);
  assert.equal(got.note, null);
  assert.match(got.groups[0].commits[0].hash, /^[0-9a-f]{4,}$/);
  assert.match(got.groups[0].commits[0].date, /^\d{4}-\d\d-\d\d$/);

  let out = "";
  new Cli(s.board, { write: x => { out += x; } }, { write: x => { out += x; } }).run(["version", "commits", "game", "1.5"]);
  assert.match(out, new RegExp(`${s.a}  Balancer \\(1\\)[^]*${s.task}: build[^]*Not in this version \\(2\\)[^]*Quick: typo`));
});

test("a patch counts from its minor on its own branch, a stable/ branch too", t => {
  const s = repo(t);
  s.git("init", "-b", "main");
  s.commit("Before: old");
  s.git("branch", "stable/1.5");
  s.git("switch", "-c", "release/1.5");
  s.commit("Quick: hotfix");
  s.board.addVersion("game", { number: "1.5.1" });
  assert.deepEqual(s.subjects(s.read("1.5.1").other), ["Quick: hotfix"]);
  s.board.addVersion("game", { number: "1.6.0" });
  s.git("switch", "main");
  s.commit("Quick: on main");
  assert.deepEqual(s.subjects(s.read("1.6.0").other), ["Quick: on main"]);
});

test("no earlier release, a missing branch and no git each give their reason", t => {
  const s = repo(t);
  assert.match(s.read("1.5.0").note, /not in git/);
  s.git("init", "-b", "trunk");
  s.commit(`${s.task}: build`);
  s.commit("Quick: typo");
  assert.match(s.read("1.5.0").note, /no branch main/);
  s.git("branch", "-m", "main");
  const got = s.read("1.5.0");
  assert.match(got.note, /No earlier release/);
  assert.deepEqual([got.groups[0].commits.length, got.other], [1, []]);
});

test("the port refuses a name that is not a full ref", () => {
  assert.throws(() => new GitLog().commits({ path: "." }, { from: null, to: "--all" }), /full ref/);
});
