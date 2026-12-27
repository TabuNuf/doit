# Quick fixes go into the version's Fixes epic

For a session in `/Users/tabu/Unity/ClaudeStandards`. Written 2026-12-27, against commit `2446967`.

## The job

A Quick fix today is a `Quick:` commit with no task and no epic, so nothing says which version it went out in. Change the standard so every quick fix is a task in the epic `Fixes for <version>`, and its commit carries the task's id.

Read `CLAUDE.md` and `Standard/README.md` in this repo first.

## When

Change the standard after Doit's EPIC-042 is built. The rules name `doit fix`, and every project pulls the standard when its next epic starts, so an earlier change would name a command that does not exist.

## What Doit does (EPIC-042, `Docs/Design/Design.md`, Versions)

- Every version has an epic `Fixes for <number>`, made with the version. It cannot leave it.
- `doit fix <doit-id> "<title>"` adds the fix there and prints the task's id and the branch to commit on.
- It picks the running version, else the lowest unreleased one. With a patch and a minor or major both running it asks for `--version`.
- In a project with no unreleased version, or with versions turned off, it uses the rolling bug epic.
- `doit fix <doit-id> --from <T-id>` moves a bug there from the rolling bug epic. The task gets a new id.
- Releasing the version closes its Fixes epic. Fixes still open move to the next version's.
- `doit version commits <doit-id> <number>` lists the version's commits by epic, and apart from them those that belong to none of its epics.

## The new rules

Wording is a proposal. Each rule keeps its why on the next line.

1. **A quick fix is a task in the version's Fixes epic.** File it with `doit fix`, commit it as `T-<epic>.<n>: <summary>`, then set it done. The `Quick:` prefix is no longer used.
   Why: a `Quick:` commit belonged to no task, epic or version, so nobody could list what a release held.
2. **It stays quick.** No spec, docs, tests, play check or test plan. A title is enough.
   Why: if filing a fix cost more than making it, it would be skipped.
3. **A new feature never goes there.** It gets an epic, or waits for the next minor. A small change to something that exists is fine until the version is Stabilizing; from then on, and always in a patch, only fixes.
   Why: the Fixes epic would become the way around the feature freeze.
4. **A fix that grows gets its own epic.** The sign is that it no longer fits in one sitting and one commit.
   Why: this keeps the Fixes epic from bloating. The release closing it does the rest.
5. **The rolling bug epic is the inbox** for bugs nobody has picked a version for. A bug picked for a version moves with `doit fix --from` before it is fixed.
   Why: the commit then carries the id that names the version.
6. **A Fixes epic does not count towards the epic limit** and has no Findings, test plan, close audit or Check in play. The release closes it, not Claude.
   Why: it is open as long as its version, so it would always take one of the two places.

## Where the old rules are

| File | What it says now | Change |
|---|---|---|
| `Core/01-Tasks.md:134`, Quick implement | Commit as `Quick: <summary>`. No epic. Docs and tests are caught up through the `Quick:` commits | Rules 1 and 2. Docs and tests are caught up through the Fixes epic's tasks |
| `Core/01-Tasks.md:67`, Branches | Lists `Quick:` commits as work outside an epic, on main | The Fixes epic's tasks. On main, or on `release/<major.minor>` for a patch |
| `Core/01-Tasks.md:84` and `:89`, Parallel work | A Quick implement counts as new work and needs a yes | Keep the rule, name the Fixes epic |
| `Core/01-Tasks.md:102`, Closing an epic, step 3 | The epic's diff also holds the Quick commits made beside it | Say "the Fixes epic's commits" |
| `Core/01-Tasks.md:157`, Rolling bug epics | Every bug met outside a playtest round goes here and is fixed here | Rule 5 |
| `Core/04-Epics.md:16`, Epics | The rolling bug epic and the conformance epic count while they have open tasks | Add rule 6. Those two still count |
| `Core/02-Working.md`, Commits | One commit per task; work outside an epic says what it does in plain words | Add that a quick fix is a task |
| `Core/02-Working.md`, Versions and releases | Nothing on what a version holds | Add: before a release, read `doit version commits` and place whatever stands under Not in this version |
| `Core/Starter/Tools/Claude/open_work.py`, `counted_epics` | Counts every epic that is under way | Skip epics named `Fixes for <number>` |

Line numbers are from 2026-12-27. Search `Standard/` for `Quick` and `olling bug` again before editing. The word "quick" in `Unity/02-Project.md` about release pictures is not this rule.

## Decide first

**Does a bug fixed as a quick fix still need its failing test?** The rolling bug epic asks for a test that fails without the fix. Quick implement asks for no tests. Both now land in the Fixes epic.
Recommended: a bug keeps its test, and only a Quick implement asked for by name skips it. That is what each rule says today.

## Leave alone

- Old `Quick:` commits are not renamed. They show under Not in this version.
- **Quick build**, the mode for a closed playtest list, is a different thing and does not change.
- Playtest rounds still get their own findings epic.
- No game's repo and nothing in Doit is changed from this session.

## Done means

- No current rule tells anyone to commit as `Quick:`. Old changelog lines stay as they are.
- Each changed rule has its why on the next line, with no project names in the rule text.
- `open_work.py` leaves a Fixes epic out of the count, checked on a project that has one with a task done and one open.
- `Standard/CHANGELOG.md` has a line under the open version, naming Doit EPIC-042 as the source, and says that projects copy the new `open_work.py`.
- Committed as `Standard: <summary>`, staging explicit paths only, not pushed.
