import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { section, replaceSection, appendToSection, sectionNames } from "../src/domain/epicText.js";
import { Board } from "../src/domain/board.js";
import { Cli } from "../src/cli/cli.js";
import { BoardDb } from "../src/store/boardDb.js";
import { ProjectList } from "../src/store/projectList.js";
import { SettingsFile } from "../src/store/settings.js";
import { SqliteBoard } from "../src/store/sqliteBoard.js";

const TEXT = "# EPIC-001: Demo\n\nIn short: x\n\n## Findings\n\n1. one\n2. two\n\n## Tasks\n\n## Notes\n\nA note.\n";

test("section returns the body up to the next heading; an unknown name lists the sections", () => {
  assert.equal(section(TEXT, "Findings"), "1. one\n2. two");
  assert.equal(section(TEXT, "notes"), "A note.");
  assert.equal(section(TEXT, "Tasks"), "");
  assert.throws(() => section(TEXT, "Nope"), /No section "Nope"\. Sections: Findings, Tasks, Notes/);
  assert.deepEqual(sectionNames(TEXT), ["Findings", "Tasks", "Notes"]);
});

test("replaceSection keeps the heading and the other sections", () => {
  const out = replaceSection(TEXT, "Findings", "\nnew\n\n");
  assert.equal(out, "# EPIC-001: Demo\n\nIn short: x\n\n## Findings\n\nnew\n\n## Tasks\n\n## Notes\n\nA note.\n");
  assert.equal(section(replaceSection(TEXT, "Notes", "B"), "Notes"), "B");
  assert.ok(replaceSection(TEXT, "Notes", "B").endsWith("## Notes\n\nB\n"));
});

test("appendToSection joins a list, starts an empty section and separates a paragraph", () => {
  assert.equal(section(appendToSection(TEXT, "Findings", "3. three"), "Findings"), "1. one\n2. two\n3. three");
  assert.equal(section(appendToSection(TEXT, "Tasks", "- first"), "Tasks"), "- first");
});

test("appendToSection puts a Notes line at the top, newest first", () => {
  assert.equal(section(appendToSection(TEXT, "Notes", "Newer."), "Notes"), "Newer.\n\nA note.");
  assert.equal(section(appendToSection(TEXT, "notes", "- b"), "Notes"), "- b\n\nA note.");
  const list = replaceSection(TEXT, "Notes", "- a");
  assert.equal(section(appendToSection(list, "Notes", "- b"), "Notes"), "- b\n- a");
  const empty = "# E\n\n## Notes\n\n## Close audit\n\nx\n";
  assert.equal(appendToSection(empty, "Notes", "First."), "# E\n\n## Notes\n\nFirst.\n\n## Close audit\n\nx\n");
  assert.ok(appendToSection("# E\n\n## Notes\n", "Notes", "Only.").endsWith("## Notes\n\nOnly.\n"));
});

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "doit-epic-text-"));
  const home = path.join(root, "home"), now = () => new Date("2026-11-20T09:00:00");
  const db = new BoardDb(home, now);
  const board = new Board(new SqliteBoard(db, new ProjectList(new SettingsFile(home))), now);
  board.addProject({ name: "Game", path: path.join(root, "game"), docs: "Docs" });
  const id = board.addEpic("game", "Lobby", "Active");
  const run = (stdin, ...args) => {
    let out = "", err = "";
    const code = new Cli(board, { write: s => { out += s; } }, { write: s => { err += s; } }, null, null, null, null, null, null, null, null, { readStdin: () => stdin }).run(args);
    return { code, out, err };
  };
  return { board, id, run, cleanup: () => { db.close(); fs.rmSync(root, { recursive: true, force: true }); } };
}

test("epic show, show --section, write, write --section and append over the CLI", t => {
  const s = setup(); t.after(s.cleanup);
  const shown = s.run("", "epic", "show", "game", s.id);
  assert.match(shown.out, /^# EPIC-002: Lobby/);
  assert.doesNotMatch(shown.out, /^Status:/m);
  assert.equal(s.run("", "epic", "show", "game", s.id, "--section", "Findings").out, "\n");
  assert.equal(s.run("1. first\n", "epic", "write", "game", s.id, "--section", "Findings").code, 0);
  assert.equal(s.run("", "epic", "show", "game", s.id, "--section", "Findings").out, "1. first\n");
  assert.equal(s.run("", "epic", "append", "game", s.id, "Findings", "2. second").code, 0);
  assert.equal(s.run("", "epic", "show", "game", s.id, "--section", "Findings").out, "1. first\n2. second\n");
  const r = s.run("", "epic", "show", "game", s.id, "--section", "Nope");
  assert.equal(r.code, 1);
  assert.match(r.err, /Sections: Findings, Tasks/);
  assert.equal(s.run("# EPIC-002: Lobby\n\nIn short: whole\n\n## Findings\n\n1. z\n", "epic", "write", "game", s.id).code, 0);
  assert.match(s.run("", "epic", "show", "game", s.id).out, /In short: whole/);
  assert.match(s.board.epicDocument("game", s.id).text, /^Status: Active$/m);
});

test("a write with a Status line or without the title line is refused and changes nothing", t => {
  const s = setup(); t.after(s.cleanup);
  const before = s.board.epicText("game", s.id);
  assert.match(s.run("# EPIC-002: Lobby\n\nStatus: Done\n", "epic", "write", "game", s.id).err, /Status line/);
  assert.match(s.run("no title\n", "epic", "write", "game", s.id).err, /title line/);
  assert.match(s.run("", "epic", "write", "game", s.id).err, /Nothing on standard input/);
  assert.equal(s.board.epicText("game", s.id), before);
  assert.match(s.run("", "epic", "show", "game", "EPIC-099").err, /No epic EPIC-099/);
});

test("doit help lists the epic text commands", t => {
  const s = setup(); t.after(s.cleanup);
  assert.match(s.run("", "help").out, /doit epic show[\s\S]*doit epic write[\s\S]*doit epic append/);
});

test("epic status sets Planned or Active and refuses anything else", () => {
  const s = setup();
  assert.match(s.run("", "epic", "status", "game", s.id, "Active").out, /is Active/);
  assert.equal(s.board.epicDocument("game", s.id).status, "Active");
  assert.match(s.run("", "epic", "status", "game", s.id, "Done").err, /Planned or Active/);
});
