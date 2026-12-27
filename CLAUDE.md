# Doit

A local task and documentation board shared by Tabu and Claude, replacing Jira and Confluence. Desktop app in Node.js (no dependencies) with a plain HTML/JS page, started from a macOS launcher.

## Read before any work

A turn costs more than a file: every tool call re-sends the whole conversation. Send independent calls in one message, read a source file under about 30 KB whole and once, read large documents by section, and keep one task or batch per session; builds go to the `batch-builder` agent. A hook refuses a whole read over 40 KB. Details in `Docs/Standard/Core/02-Working.md`, Session cost.

- `Docs/Design/Design.md`: what we build now. Source of truth.
- `Docs/Architecture.md`: module rules, folder structure, class diagram, the boundaries.
- The work queue: epics and tasks in Doit's `board.db`, shown on the board and read only through the CLI (`doit epics doit`, `doit epic show doit <EPIC-nnn> [--section <name>]`). Process in `Docs/Standard/Core/01-Tasks.md`, with the deviations in `Docs/Standard/Deviations.md`.
- `Docs/Standard/Core/04-Epics.md`: how an epic and its tasks are written. Read before planning an epic or adding a task.
- Epics and tasks only through the board's CLI: `node bin/doit.js help` (project id `doit`). An epic is written with `doit epic add`, `doit epic write` (text from standard input, one `--section` or the whole) and `doit epic append`; there are no epic or task files. Never read `board.db` or the archive directly (`Core/01-Tasks.md`, The board).
- Parked epics (`doit epics` lists them as Parked): not scheduled. Never plan or build from one until Tabu asks.
- `Docs/Standard/Core/03-Design.md`: how code is shaped: objects, modules, low coupling, which patterns to use and when. Read before adding a class.
- `Docs/Standard/Core/02-Working.md`: commits, versions, test categories, Claude setup.
- `Docs/ProjectStandards.md`: Doit's own rules, where they add to the standard or replace a rule of it. It wins over `Docs/Standard/`. Read Board pages before writing an epic or a task.
- `Docs/Design/Brief.md`: the interview that started the project. Context only; Design.md wins.

## Workflow

A hook lists the open work at session start (the active epic, worktrees, unmerged epic branches, uncommitted files on main). Starting anything beside work that is not this session's own needs Tabu's yes first, once per session (`Docs/Standard/Core/01-Tasks.md`, Parallel work). A session on an epic first names its chat `EPIC-<nnn>: <fewer than 7 plain words>`, never the number alone (Running an epic).

1. Design input: update the design doc and its Changelog.
2. Plan: an epic that opens with `In short:` and `Why it exists:`, its numbered items under `## Findings`, and small tasks, written by Opus 5.5 at high effort. Each task has a short title, a "done when", and its spec in the description: for a Claude task the six labelled sections (Goal, Decided, Files, Design, Leave alone, Check) and its agent, model and effort in the task's fields (`doit add ... --description --done-when --agent --model --effort`); for a task of Tabu's the three-line story and numbered steps. What must be seen running is one last task for Tabu, "Check in play", which the last build task blocks. A Test plan in batches of 3 to 5 (`Docs/Standard/Core/04-Epics.md`). When it goes `Active` (`doit epic status doit <EPIC-nnn> Active`), first `python3 ../../Unity/ClaudeStandards/Tools/sync_standard.py update Docs/Standard` on main and commit any pull as `Standard: pull <short commit>`; then build it on main in the main checkout, with no branch or worktree. One epic is active at a time. A second runs beside it only on Tabu's yes, in a worktree (below), with a Touches list that overlaps the first's in nothing (`Docs/Standard/Core/01-Tasks.md`, Branches; `Core/04-Epics.md`, Epics).
3. Before coding a task: update the class diagram, check it against `Core/03-Design.md` and the boundaries in `Architecture.md`.
4. One task at a time: builds with zero errors, committed as `T-<epic>.<n>: <summary>` on main (on the epic's branch when it runs in a worktree). Never `git push` unless Tabu asks for that push; fetch and `git pull --ff-only` are fine. End a turn that left unpushed commits with the branches and the push commands.
   A quick fix is filed with `doit fix doit "<title>"` and committed under the task id it prints, never as `Quick:` (`Docs/ProjectStandards.md`, Quick fixes).
5. Tests by category (`Docs/Standard/Core/02-Working.md`, Tests): Development at each batch's end, under 2 minutes, without starting the app; Audit at an epic's close; every category in the release. No test or play run over 15 minutes. More only in an away run the designer starts.
6. Close a task: `doit set doit/T-<nnn>.<n> state=done`, note deviations. Close the epic (`Docs/Standard/Core/01-Tasks.md`, Closing an epic): the Audit tests, the architecture audit, fix-now findings fixed, then `doit epic close` once Tabu has done the Check in play task, committed. An epic in a worktree merges main in first and ends with a `--no-ff` merge to main from the main checkout. Tabu pushes main.
7. Project rules: before an epic is `Done`, write any rule it taught into `Docs/ProjectStandards.md` with a line in its Changelog, and fill the epic's "For the standard" section with it, or "nothing". Never edit `Docs/Standard/`, and never run `sync_standard.py push`.

## The standard is read-only here

`Docs/Standard/` is a copy of ClaudeStandards. Doit pulls it at an epic's start and never edits it or pushes it. The standard changes only in ClaudeStandards.
Why: a standard changed from inside each project slides, because every project sees it from its own context (Tabu, 2026-11-29).

What Doit learns goes in `Docs/ProjectStandards.md`: at an epic's close, when a mistake costs time a second time, when a review ends, and when a rule proves wrong. Each rule has its reason on the next line. A rule of the standard that Doit does not follow gets a row in `Docs/Standard/Deviations.md`. A rule another project would need too is named to Tabu, who decides whether it goes into ClaudeStandards.

## Design rules

- Object-oriented, in modules with one job each. A feature is a module; removing it removes the module and one line in the composition root.
- One composition root creates every module and passes in its dependencies. No singletons (`static Instance`), no service locator.
- Dependencies go one way, in the order written in `Architecture.md`. The rules know nothing of the engine, framework, interface or storage.
- Modules at the same level never reference each other; they talk through events that carry facts.
- A class past about 300 lines or with two reasons to change is split first.
- Comments state intent, one or two lines.

## App

- Build: none (plain Node ES modules). Test by category: Development `npm test`, Audit `npm run test:audit`, Performance: none yet.
- Run locally: `npm start`, at `http://localhost:4317`. Tabu starts it with `launcher/Doit.app`, the Electron app (build it with `launcher/build.sh` after `npm install`; `npm run desktop` runs it without the bundle).
- After any Bash call that runs git, a PostToolUse hook (`Tools/Claude/restart_after_commit.py`) restarts a running server on the new commit via `launcher/restart-server.sh`. No manual restart.
- Modules live in `src/<module>/`; the composition root is `src/root.js`. Module order and boundaries in `Docs/Architecture.md`.
- Epics are built on main. A worktree only for a second epic beside it, after Tabu's yes, and never two: `git worktree add ../doit-wt/<nnn>-<short-name> -b epic/<nnn>-<short-name>` until the project has its own tool (`Docs/Standard/Core/01-Tasks.md`, Branches and Parallel work).
- `Docs/Standard/App/README.md` lists what this stack has not decided yet; a decision made here goes in `Docs/ProjectStandards.md`.

## Using Doit as Claude (any project)

Claude reads and changes epics and tasks only through the CLI: `node /Users/tabu/Repos/doit/bin/doit.js help` (`doit epic show/write/append` for an epic's text). No project holds epic or task files any more; they live in Doit's `board.db`. Archived tasks are never read unless Tabu asks.

A picture, video or other file for a document, epic or task is added with `doit media add <project> <file>`; paste the reference it prints.
