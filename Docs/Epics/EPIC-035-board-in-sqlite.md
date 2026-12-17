# EPIC-035: Board in SQLite

In short: every epic and task of every project lives in one `board.db` beside the settings, and no project holds board files any more.
Why it exists: Tabu found the files slow and cumbersome (2026-12-17); measured, reading is fast, but a checklist tick and a task file drift apart, every change is a commit in the project, and no change across two files is atomic. Replaces the epic files, task files and archive folders in all 15 projects.

Status: Planned
Design: Design.md, section Storage (planned)
Source: Tabu, 2026-12-17, in the storage proposal and its three settled questions

## Findings

1. `[design]` **One database for the whole board** `Decided`
   - Decided: `board.db` beside the settings, through `node:sqlite`, holds every epic (status, place, Closed and Archived dates, whole text) and every task (every field of today's task file, its comments), open and archived, for every project. A tick is the task's state. An epic and its tasks change in one transaction; the schema refuses an unknown state, owner, type or effort.
2. `[design]` **Epic text is a document in the database** `Decided`
   - Decided: an epic's text is everything its file holds today but the checklist and the Status, Closed and Archived lines. Order, Check in play, Game, Event and the brief keys are read from it as from the file now.
3. `[design]` **Epic text through the CLI and the page** `Decided`
   - Decided: `doit epic show <project> <EPIC-nnn> [--section <name>]`, `doit epic write <project> <EPIC-nnn> [--section <name>]` (text from standard input) and `doit epic append <project> <EPIC-nnn> <section> <text>`. The epic page gets Edit, a text box over the whole text. The task CLI is unchanged.
4. `[design]` **No board files and no export** `Decided`
   - Decided: `Docs/Epics/` (epic files, `Tasks/`, `Parked/`, `Completed/`) and `Docs/Archive/Tasks/` are removed from every registered project, one commit per repo. A non-epic file in `Epics/` stays as a document. Nothing about the board is written into a project's git.
5. `[design]` **Daily backups on this Mac** `Decided`
   - Decided: on the first write of a day, `VACUUM INTO backups/board-YYYY-MM-DD.db` beside the settings, the last 14 kept. `doit board restore <file>` copies the current file aside and puts the copy back.
6. `[design]` **Import and check before the files go** `Decided`
   - Decided: `doit board import <project>` reads epic and task files (open, parked, completed, archived) with the rule of 5f88026 (the task file's state wins). `doit board check <project>` lists every difference between the files and the database. Files are removed only from a project that checks clean. `project add` imports a repo that still has epic files.
7. `[design]` **The board stops reading worktrees** `Decided`
   - Decided: an epic in a worktree reads and writes the same database; `EpicWorktrees` and the per-branch reading in `FileSource` go. The watcher watches the data folder for board changes and the docs folders for docs only.
8. `[design]` **A deviation from the standard** `Decided`
   - Decided: the standard writes an epic as a file. Doit records a row in `Docs/Standard/Deviations.md` and its rules in `Docs/ProjectStandards.md`; whether ClaudeStandards changes is Tabu's call (T-035.11); if it does, T-035.13 changes it in the ClaudeStandards repo.

## Tasks

- [ ] T-035.1 Plan board.db in Architecture.md and the class diagram (done when: Architecture.md names every new and removed module of EPIC-035, with the same names as the build tasks, and the boundary test passes)
- [ ] T-035.2 BoardDb: board.db schema, daily backup and restore (done when: BoardDb tests pass: a fresh file has the schema, a second write on the same day makes no second backup, 14 backups are kept, restore puts a copy back)
- [ ] T-035.3 SqliteBoard: the Board's source port on board.db (done when: test/sqliteBoard.test.js runs the board tests FileSource passes today against SqliteBoard and they pass)
- [ ] T-035.4 Epic text: doit epic show, write and append (done when: CLI tests pass for show, show --section, write from stdin, write --section and append, and doit help lists the three)
- [ ] T-035.5 Import and check: doit board import and doit board check (done when: Importing test/fixtures/epics into an empty board.db and running check reports no difference; a changed task field is reported)
- [ ] T-035.6 Epic page: Edit the epic text on the board (done when: web and server tests pass for GET and PUT of an epic's text, and the epic page shows Edit and Done in place of Open file)
- [ ] T-035.7 Switch the board to board.db and import every project (done when: The root builds the Board over SqliteBoard, doit board check is clean for all 15 projects, and npm test passes)
- [ ] T-035.8 Remove the code that only served board files (done when: npm test passes with projectFiles.js, worktrees.js and the board half of source.js gone, and nothing imports them)
- [ ] T-035.9 Remove board files from every project, one commit per repo (done when: No registered project has Docs/Epics epic files, Tasks/, Parked/, Completed/ or Archive/Tasks/, each removal is one commit in its repo, and doit epics shows the same counts as before)
- [ ] T-035.10 Rules and docs: Design, CLAUDE.md, ProjectStandards, Deviations (done when: Design.md describes board.db as built, CLAUDE.md and ProjectStandards say how epics are read and written through the CLI, and Deviations.md has the row)
- [ ] T-035.11 Decide whether ClaudeStandards drops epic files (done when: ClaudeStandards either says epics live in Doit's board.db, or keeps files and Doit's deviation stays)
- [ ] T-035.12 Check in play (done when: Every check is confirmed, or its failure is a task in this epic)
- [ ] T-035.13 ClaudeStandards: epics and tasks live in Doit's board.db (done when: No rule or starter file in ClaudeStandards/Standard tells a project to read or write an epic or task file, and the ClaudeStandards CHANGELOG has the line)

Added with `doit add`, never by hand. The last one is "Check in play" for Tabu; the last build task blocks it.

## Test plan

- Batch A: T-035.1 to .3 (Architecture.md, store: board.db handle, board source): development
- Batch B: T-035.4 to .6 (domain epic text, CLI, importer, web epic page): development
- Batch C: T-035.7 to .10 (root switch, code removal, every project's files, rules and docs): development, then Audit at the close
- T-035.13 runs in the ClaudeStandards repo, after T-035.11, outside the batches
- Performance: none
- Check in play: T-035.12

## Notes

Decisions and deviations, newest first.

- 2026-12-17: planned. From T-035.7 on, this epic's own tasks live in `board.db`; the coordinator reads them through the CLI as before.

## Close audit

## For the standard
