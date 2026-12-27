# Doit: project standards

Doit's own rules. `Docs/Standard/` is a copy of ClaudeStandards and is never edited here. What Doit adds to it, or does differently, is written in this file. Where the two differ, this file wins for Doit, and the rule it replaces has a row in `Docs/Standard/Deviations.md`.
Why: a standard changed from inside each project slides, because every project sees it from its own context (Tabu, 2026-11-29).

- Every rule has its why on the next line.
- Nothing here is pushed to ClaudeStandards. A rule another project would need too is named to Tabu, who decides whether it is written into the standard there.
- A new rule gets a line in the Changelog at the end.

## Board pages

How an epic, a task and the design doc are written so the board's Detail column can show them (`Docs/Design/Design.md`, Project page and Epics). Tabu decided these on 2026-11-22; the requirements are in ClaudeStandards, `Docs/Requirements/standard-readable-board-pages.md`. They replace the Template in `Core/01-Tasks.md` and the Epic rules named under each heading.

### The epic header

- Every epic opens, under its title, with two lines: `In short:`, the goal in one sentence (what the user gets), and `Why it exists:`, what was seen or asked for, when, and what replaces it. `In short:` takes the place of the `Goal:` line. A campaign epic (`doit campaign add`) keeps its `Goal:` brief line and gets no `In short:` line.
  Why: a reader decides in the first lines whether to read on, and weeks later Tabu no longer knows what prompted an epic. Two lines saying the goal would drift apart.
- After a blank line come the facts, one `Key: value` line each. `Status` holds one word: `Parked`, `Planned`, `Active` or `Done`. Dates and planning notes are never written into it. `Design` is always written. `Order`, `Source` and the related epics are written only when they have something to say. `Order` names the epic it follows as `after EPIC-<nnn>`. The key of the related line may say what ties the epics together (`Same playtest:`), or be plain `Related:`.
  Why: the board reads the first word of Status and replaces the whole line when the status changes, so notes written after the word are lost. It shows the facts as a grid and lists epics in build order from the `Order` line, so it needs one form it can read.
- The header holds no free paragraph. Text that is not In short, Why it exists or a fact goes under Notes, and a planning note is a dated line there. The close date stays in the `Closed:` line the board writes.
  Why: a paragraph between the facts and the first section is the wall of text the header is there to prevent.
- An epic merged into another or dissolved goes to `Completed/` with Status `Done` and a `Moved to: EPIC-<nnn>` line among its facts. This replaces "a status saying where its scope went".
  Why: a sentence in Status breaks the one-word rule.

### Findings

- An epic's numbered items stand in one `## Findings` section above `## Tasks`: a playtest finding, a review finding, or a spec item of a feature epic (tagged `[design]`). No section of another name, such as `## Specification`, holds them.
  Why: the board can fold only a section it knows.
- Each finding opens with one line: a kind tag (`[design]` or `[bug]`), a short bold title under about 60 characters, and `Decided` or `Proposed`. Its detail follows in labelled lines, never one paragraph: Seen, Cause, Decided, the labels that apply, in that order. A finding that is not decided yet ends with a `Proposed:` line in place of `Decided:`, and its opening line carries `Proposed`.

  ```markdown
  1. `[design]` **<short title>** `Decided`
     - Seen: <what happened, and where>
     - Cause: <why, once it is known>
     - Decided: <what the app does when done>
  ```

  Why: the board folds each finding to its opening line, so Tabu scans the list and opens the two that matter, and the title has to fit one row beside its number, tag and chip. In one paragraph the decision sat at the end.
- Each finding says what the app does when done. No quotes from sessions, no "X said".

### Check in play

- What Tabu checks by hand in the running app is one task, never a section of the epic's text: owner human, titled "Check in play", the last task of the epic. Its description lists each check with the task ids it covers. An epic with nothing to check has no such task. A "done when" that must be seen in the running app becomes a check in this task.
  Why: a list in the epic's text shows on none of the board's task lists.
- The task follows the designer task shape (below): the story, then each check as a numbered step ending with its task ids in brackets. Its "done when" reads: every check is confirmed, or its failure is a task in this epic. The half-minute limit does not hold for it: its length is its number of checks.
  Why: Tabu works through the checks one by one, and the ids on a check say which task a failure goes back to.
- The planner writes the checks when the epic is planned. A check that comes up during the build is added as a comment on the task (`doit comment`), never by editing its description.
  Why: descriptions are written by the planner alone, and Tabu reads a task's comments on the same page.
- The planner sets `blocks` on the epic's last build task, naming the Check in play task: `doit set doit/<T-id> blocks=<T-id>`.
  Why: the board counts a task of Tabu's as waiting only when no open task blocks it, so the check shows up once the build is done.
- The Test plan's last line names the task: `- Check in play: T-<nnn>.<n>`, or `- Check in play: none`. The board finds the task by this line.
  Why: with no section in the file, an epic with nothing to check and an epic whose check task was forgotten would look the same.
- The close steps (Audit tests, the architecture audit, the project rules) run when the last build task is done. The last step, `doit epic close`, waits until the Check in play task is done, and the board refuses it before that. A failed check becomes a task in the same epic.
  Why: the close hides every open task of the epic, so a check Tabu had not done yet would leave the waiting list at the close.
- An epic whose only open task is its Check in play task keeps Status `Active` and does not count towards the limit of one `Active` epic. The open-work list still names it; Claude reports it as waiting for Tabu's check, and the next epic needs no yes because of it.
  Why: the next epic must not wait for Tabu to try the last one.
- Every rule of `Core/01-Tasks.md` that names the "Check in play list" means this task: Build all then test once, trying an epic, and Speed mode's close, which adds each "unchecked in play" item to the task as a comment.

### A task for Tabu

- The description is separate markdown lines, never one paragraph: the user story on three lines, then "What to do" as numbered steps, then, when it helps, "Today" (how it works now), then `Source:`. It is passed to `doit add --description` as one quoted argument with real line breaks.

  ```markdown
  As <who>,
  I want <what>,
  so that <why>.

  ### What to do
  1. <where to go>
  2. <what to decide or do>
  3. <what happens after>

  ### Today
  <how it works now>

  Source: <the finding, doc section or recording and its time>
  ```

  Why: Tabu reads a task to learn where to start, and in one paragraph the choices to make sat in the middle.
- A fact the task rests on (an id, a requirement) goes in the step that needs it. A deadline goes in the task's deadline field (`--deadline`), never in the text.
  Why: a fact is read where it is used, and a deadline in its field is one the board can sort and sweep by.
- Unchanged from the standard: short enough to read in half a minute, and doable without opening another file.

### A task for Claude

- The description is labelled markdown sections, each label a `###` heading, in this order:

  | Label | Holds |
  |---|---|
  | Goal | The goal in one sentence with its why |
  | Decided | The facts the agent cannot find in the repo: the decisions and their numbers. For Haiku and Sonnet also the fix direction and the steps. For Opus and Fable what is approved, each approval naming the action |
  | Files | The files, classes or methods it touches, one per line, a new file marked "new" |
  | Design | The design doc section, and the source with its time in a recording |
  | Leave alone | What not to change. A "never" carries its exception in the same sentence |
  | Check | The command whose output proves the "done when", in a code block |

  Every label is written; one with nothing to say holds "nothing". Decided and Files are lists. For Haiku and Sonnet, Check ends after the command with "Run <check> and report its output. The task is done only when it passes."
  Why: an agent needs the spec in a fixed order, and Tabu checking a task needs to see which part is missing. An empty label is a decision the planner made, and a missing one is a gap nobody saw.
- Unchanged from the standard: nothing the agent can find by reading the code, under about 150 words, steps for Haiku and Sonnet, goal, limits and approvals for Opus and Fable. Agent, model and effort stay in the board's three fields.

- An epic's architecture task and its build tasks name the same files, classes and functions. The architecture task reads the build specs before it writes Modules and the class diagram; where the builder still has to deviate, it updates the Modules entry and the class diagram in the same commit.
  Why: in EPIC-034 the architecture task planned `boardWindow.js` and `routeLink` while the specs named `window.js` and `isBoardUrl`; the builder followed the specs and fixed the Modules entries, and the class diagram stayed on the old names until the close audit.

### One page, two descriptions

- Both kinds of task use the same page on the board, the same fields in the same order. Only the description differs. On a task Tabu owns the page shows agent, model and effort greyed and keeps the stored values; the CLI's plain `show` leaves them out, and `--json` carries them.
  Why: a task changes owner, and a page that changed shape with it would move every control.

### Epics live in board.db

- An epic is planned, changed and closed only through the CLI: `doit epic add`, then `doit epic write <project> <EPIC-nnn>` with the whole text on standard input (or `--section <name>` for one section), `doit epic append` for a line under Notes (it goes at the top, newest first) or a finding, `doit epic status ... Active` when it starts, `doit epic close` at the end. The text follows the template below without the `Status:` line, which the board keeps apart.
  Why: since EPIC-035 there is no epic file to edit; an edit through the CLI is one transaction and shows on the board at once.
- Before an epic's text is written in full, read it back with `doit epic show` and change it with `--section` where a section is enough.
  Why: `epic write` without `--section` replaces the whole text, and a planner writing from memory drops what the board added.

### The design doc

- `Docs/Design/Design.md` opens, directly under its title, with `In short: <one or two sentences>`: what the project is. An optional second line, `Now testing: <the question this iteration answers>`, may stand under it. The board shows both on the project's page.
  Why: the design doc is the source of truth for what the project is and is in git. A field on the board's project would live in the settings file, outside the repo.

### The epic template

`doit epic add` writes the header's two lines, `Status:` and `Design:` and the empty sections. The planner fills in the rest.

```markdown
# EPIC-<nnn>: <Name>

In short: <the goal in one sentence: what the user gets>
Why it exists: <what was seen or asked for, when, and what replaces it>

Status: Parked | Planned | Active | Done
Design: Design.md, section <name>
Order: after EPIC-<nnn>; EPIC-<nnn> builds on it
Source: <the playtest, review or request, its date, where its files are>
Related: <EPIC-<nnn> <name>>

## Findings

1. `[design]` **<short title>** `Decided`
   - Seen: <what happened, and where>
   - Cause: <why, once it is known>
   - Decided: <what the app does when done>

## Tasks

Added with `doit add`, never by hand. The last one is "Check in play" for Tabu, when there is anything to check; the last build task blocks it.

## Test plan

- Batch A: T-<nnn>.1 to .3 (<modules touched>): development
- Batch B: T-<nnn>.4 to .7 (<modules touched>): development
- Performance: <the measurements a task changes, or "none">
- Check in play: T-<nnn>.<n>, or "none"

## Notes

Decisions and deviations, newest first.

## Close audit

Filled when the epic closes: each finding with its file, the rule it breaks, and its kind (fix now, fix before release, deliberate) with where it went. Or "nothing found".

## For the standard

Filled when the epic closes: what moved into this file (the section and the rule), or "nothing".
```

## Quick fixes

- A quick fix is a task in the Fixes epic of its version. File it with `doit fix <doit-id> "<title>"`, commit it as `T-<epic>.<n>: <summary>` on the branch the command names, then set it done. The `Quick:` prefix is no longer used. A project with no unreleased version, or with versions off, gets the fix in its rolling bug epic by the same command.
  Why: a `Quick:` commit belonged to no task, epic or version, so nobody could list what a release held (EPIC-042).
- It stays quick: a title is enough. A Quick implement asked for by name still has no spec, docs, tests or play check. A bug keeps its failing test, as the rolling bug epic's do.
  Why: if filing a fix cost more than making it, it would be skipped.
- A new feature never goes into a Fixes epic; it gets an epic of its own. So does a fix that no longer fits in one sitting and one commit.
  Why: the Fixes epic would become the way around the feature freeze, and would grow past what a release can close.
- The rolling bug epic is the inbox for bugs nobody has picked a version for. A bug picked for a version is moved with `doit fix <doit-id> --from <T-id>` before it is fixed.
  Why: the commit then carries the id that names the version.
- A Fixes epic does not count towards the epic limit and has no Findings, Test plan, Close audit or Check in play. Releasing its version closes it, never Claude.
  Why: it is open as long as its version, so it would always take one of the two places.
- Before a release, read `doit version commits <doit-id> <number>` and name to Tabu what stands under Not in this version.
  Why: a commit without a task id is the one thing the board cannot place by itself.

## Code

- A document names what the code holds, never its current number: a schema version, a migration list or a file's line count is read from the code.
  Why: `Architecture.md` gave the database's schema version in two module lines, and at a close audit one was four versions behind and the other five (EPIC-030).
- A task that narrows what a query returns by default (a list that now leaves out one status) reads every caller of that query and decides, per caller, whether it wants the narrow list or the whole one.
  Why: the contact list began leaving out parked contacts, and the mail sweep that called it without a filter stopped filing their replies. No test failed, and a close audit found it (EPIC-029).

- When a build agent and the coordinator edit the same checkout at once, the brief names the files the coordinator holds; each side stages only its own paths, and a test failing in the other side's files is rerun before it counts as one's own. Never commit on a red run, even one the other side caused.
  Why: in EPIC-022 builders saw failures from the coordinator's half-written edits, and the coordinator once committed on a run that the builder's half-written edits had turned red.

- A research agent that writes real data through the CLI leaves its task open and reports its done-when number; the coordinator reruns the command that gives the number and closes the task.
  Why: in EPIC-033 the T-033.17 count (people with three counted games) depended on code another agent was still building; only a rerun after both were in proved the number.

## Pages and server

- A list with column headers uses one shared column picker, never its own. A right click on the header row, or a corner button in it, opens a dropdown with a checkbox per column. The first column cannot be hidden, the choice is kept per list in the browser, and every column shows until changed. The grid template is built from the shown columns, so rows and header drop the same cells.
  Why: each list that grew its own picker would differ in where it opens and what it keeps, and the first column is what tells rows apart (EPIC-032).
- A request path is decoded once, where the server reads it; a route handler takes its parts as they are. A route whose last part is free text (a title) matches the rest of the path, slashes included. Tests send a name with `%` and one with `/`.
  Why: a handler that decoded a part the server had already decoded threw on a title with `%`, and a pattern that stopped at `/` found no route for a title with one. Neither failed until such a title was in the data (EPIC-031).

- A change to how the page draws, or to what holds state in the page (a player, a frame, a text box), is tried in a real browser on a throwaway `DOIT_HOME` and port before its commit, with the board changed from outside meanwhile.
  Why: the redraw that keeps a playing video passed its tests on a stand-in page, and in the browser the video still started over: a box put in for a missing picture had changed the page behind the redraw's back (EPIC-039).

## Changelog

- 2026-12-27, EPIC-042: Quick fixes (new): a quick fix is a task in its version's Fixes epic.
- 2026-12-25, EPIC-039: Pages and server: a drawing change is tried in a real browser.
- 2026-12-18, EPIC-035: Board pages: `doit epic append` puts a Notes line at the top.
- 2026-12-17, EPIC-035: Board pages: Epics live in board.db (planned, changed and closed through the CLI).
- 2026-12-17, EPIC-033: Code: a research agent leaves its task open for the coordinator.
- 2026-12-17, EPIC-022: Code: a builder beside the coordinator in one checkout.
- 2026-12-17, EPIC-034: A task for Claude: the architecture task and the build specs name the same files and functions.
- 2026-11-29: file created. Board pages moved here from the commit that had written them into `Docs/Standard/` (`81ba9ad`). The four rules under Code and Pages and server moved here from `Core/03-Design.md` and `App/README.md`, where EPIC-029 to EPIC-032 had added them. Why: Tabu decided that projects no longer change or push the standard.
