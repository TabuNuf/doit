# Working

How any project is kept, tested and released, whatever its stack. The stack layer adds how each part is done there (Unity: `Unity/02-Project.md`).

## Repo and commits

The commit rules themselves are in `01-Tasks.md`, Commits.

- When the designer has uncommitted edits in a file a task must change (a config asset tuned in the editor), commit only the task's lines: build the file from `HEAD` plus the task's edit, `git hash-object -w` it and stage it with `git update-index --cacheinfo`, and make the same edit in the working copy. Never commit, stash or revert the designer's edits.
  Why: in Box Trainer the config asset held the designer's tuning mid-epic; committing the file would have published half-finished values, and leaving the task's values out would have shipped wrong defaults.
- A package or plugin upgrade is its own commit, never inside a task. Its `.meta` and manifest churn would hide the task's change.

## Versions and releases

- **One version source, edited in one place.** The stack layer names the place (Unity: Player Settings' Version; an app: its package file). Every other place a version appears (an analytics build number, a build stamp, an about screen) is written from it by the release tool, never by hand.
  Why: two version numbers kept in step by hand drift, and then a report names a version that matches no build.
- **A version is three numbers, `major.minor.patch`**, and what changed decides which one goes up:
  - **Major**: a change big enough to give the product a different feel. Minor and patch go to 0.
  - **Minor**: small features that enhance it without changing what it is. Patch goes to 0.
  - **Patch**: stabilizing. Only bugfixes, no new feature, and nothing that makes it unstable; it should be possible to release after almost every fix.
  Why: the number tells players, a playtest report and the designer how much changed before anyone reads the notes. With two numbers a fix and a feature looked the same.
- **A dev version is `1.2.1-dev1`**: the number of the coming release, then a counter. It is an experiment or an internal build and may be thrown away; one that turns out well is merged into the version it belongs to. It uses up no release number and gets no label.
  Why: a fourth number (`1.2.0.1`) reads as something after 1.2.0, and does not say which release it leads to.
- **The kind of release (patch, minor or major) is chosen when it is cut**, and the release tool counts from the last released version and shows the number before anything is written. The number is never raised ahead of a release.
  Why: nobody knows right after a release whether a fix or a feature comes next, and counting from what was released gives the same number again after a release that failed halfway.
- **A minor or major release is cut from main and labelled in git**: a tag named `<major.minor>` (`1.4`) at the released commit, set by the release tool.
  Why: the label is that release's exact code, found again without a branch to keep.
- **A patch is cut from the branch `release/<major.minor>`** (`release/1.4`), made at that release's label when its first patch is needed. Only bugfixes are committed there, and every patch of that release comes from the same branch. After a patch ships, the branch is merged into main; main keeps its own version when it is the higher one.
  Why: main may already hold the next version's features, so a patch cut from it would not be bugfixes only, and an urgent fix would have to wait for them. A fix left out of main comes back as a bug in the next minor.
- **No label or branch carries a patch number.** Which patches went out, and from which commit, is in the release's record on its branch.
  Why: one label and at most one branch per release keeps the git tree readable.
- A project from before labels keeps its `stable/<version>` branches; they count as released versions and none is renamed. A two-number version reads with patch 0 (`1.4` is 1.4.0), and every version written from now on has three numbers.
  Why: renaming them would break every older note that names one.
- A minor or major release is cut in the main checkout, never with an epic branch half merged. It waits while an epic on main has open tasks, unless `<Designer>` ships it half built, which the release report names; and not while the conformance epic has open tasks unless `<Designer>` ships around it (`01-Tasks.md`, The conformance epic).
  Why: architecture drift found at each epic's close must be paid before players or users get the version, or "later" never comes. With epics built on main, a release mid-epic would ship half a feature.
- **Marketing material lives in `<Docs>/Marketing/`**, in three parts, each started from `Core/Templates/Marketing/`:
  - `Profile.md`: the lines the Doit board reads (`Kind`, `Genres`, `Platforms`, `Stage` as `in development`, `demo` or `released`, `Release` as a date, `Needs` as wishlists, demo players, press or the like). Festivals and contacts are matched against them.
  - `Pitch.md`: what a campaign is written from: the hook, audience, comparables, selling points, short and long descriptions, the look, the links (store pages, trailer, press kit, community) and open questions.
  - `Releases/<version>/`: each release's kit (The release kit, below) and shots, ordered by version.
  Why: release notes are marketing copy too; kept beside the profile, whoever markets the product finds everything about it in one folder instead of searching the design docs. A campaign mail needs the hook, the trailer, the store link and the ask, and Doit's festival match needs the profile's lines, so both must be in files a tool and a person can read.
- **Every release brings `Profile.md` and `Pitch.md` up to date with the version it ships**, written by the session that writes the release notes, from the same epics and commits since the last release. It checks each part against what changed: a feature added or removed (selling points, descriptions), a new platform or store (platforms, links), a change of stage or release date, and a change to how the product looks (palette, art style, interface, logo, name), which makes the look section and every screenshot, capsule, trailer and key art made before it out of date. Art that is out of date is listed under the look, with what replaces it (the release's own shots, or art still to make). The pitch's first line, `Checked for: <version>`, is set to the version. The release report names a profile or pitch not checked for this version; like missing notes, that never stops a release.
  Why: Box Trainer's itch page still promised two features removed several epics earlier, because nothing tied the marketing copy to the release that removed them; a campaign started from that text would have pitched a game that no longer exists.
- **A marketing field with no source stays empty and goes under the pitch's Open questions**, each filled field with an HTML comment naming the doc it came from. A release date, a price or a need is never guessed.
  Why: the designer corrects a draft field by field, and a guessed date or ask sent to a contact cannot be taken back.

### The release kit

- **Every minor and major version of a marketed product has a release kit** in `<Docs>/Marketing/Releases/<version>/`, started from `Core/Templates/Marketing/Release/`. With it `<Designer>` can set up the campaign and release without writing anything first:
  - `Campaign.md`: the version's own pitch, the brief in the fields a Doit campaign has, the pictures and video needed, and the steps by day.
  - `Copy.md`: every text, finished and ready to paste: the store update, store page changes, social posts, the mail to creators and press, the community post.
  - `ReleaseNotes.md`: what is new, changed and fixed, and what is built but switched off.
  A patch has `ReleaseNotes.md` only, and its store update text goes at the end of it. A product that is not marketed has no kit.
  Why: `Pitch.md` sells the product and the notes list the changes, but neither is a campaign; the pitch for this version, the brief and the posts were still to be written on release day.
- **The kit is drafted when the version is locked** (`doit version state <doit-id> <version> Locked`), by the session that locks it, from the version's goal and its epics' `In short:` lines. When `<Designer>` locks it on the board, the next session that works on the version drafts it. Unfinished work is marked *(planned)*. A version whose epics can still change gets no kit unless `<Designer>` asks.
  Why: a locked version's features are settled, so the text will hold, and pictures, a trailer and mails to creators need the weeks before the release.
- **The kit is made ready while the version is stabilizing.** Every line is checked against what the version ships, each *(planned)* mark is removed or its line cut, and `Campaign.md`'s first line becomes `Status: ready`. The release report names a missing file, an empty field, a picture not made and a status still at draft; none of them stops the release.
  Why: a feature cut after the lock would otherwise be promised in a post. A quick release must not wait for marketing.
- Dates in the kit come from the version's target date on the board and are marked as targets until `<Designer>` confirms them. Claude posts, sends and publishes nothing from the kit; it may set up the campaign on the board when `<Designer>` asks.
  Why: a post or a mail cannot be taken back.

How a release is built and shipped is the stack layer's (Unity: `Unity/02-Project.md`, Versions and releases).

## Tests

Testing comes in two kinds. **Development testing** keeps the iterations fast and only checks that everything still works. **Shipping testing** is thorough and may take as long as it needs. Each test category is named for when it runs, and each has a budget.

| Category | What runs | Budget | When |
|---|---|---|---|
| Task check | Build, read the errors, the tests of the code the task touched | Seconds | Every task |
| Development | Every rule and every guard, without starting the game or app | Under 2 minutes wall clock, about 60 s inside tests | End of each batch, and before any commit on main |
| Audit | Development, then whole-system tests (whole levels or flows, saves, end to end), then the architecture audit (`01-Tasks.md`, Closing an epic) | About 10 minutes of tests | When an epic closes |
| Performance | Measurements, long simulations, balance, and the frame-time or response-time check | Each test under 15 minutes | In the release and in away runs. A task that changes a measurement or its bar runs that measurement's tests only; an epic close runs the category only when the epic changed what it measures |
| Release | Every category, Behaviour (a learning system's behaviour), every build target built and checked | As long as it takes; it may collect data. No single run over 15 minutes | Prepare release |

Why: Bunny Bunker's sessions played the game in the editor for 5 to 15 minutes at a stretch, often, and held the editor so the designer could not play or try anything; judging its AI thoroughly by play would have taken about a month of play time. The names say when a test runs, which "light", "deep" and "slow" did not.

The stack layer names the test assembly or suite for each category and how each runs (Unity: `Unity/02-Project.md`, Tests).

- **A change to what the user sees is checked in the running app before its task is closed.** Tests prove the logic; they do not see layout. Whoever built it, or the session that delegated it, opens the screen and uses the changed part.
  Why: a page view passed every test while it left half the screen blank and ran its lines together; one look found both.
- **Check against a copy of the app's data, and cross the views.** Point the running app at a scratch copy of its data folder (the stack's data-home setting) so an edit made while checking never reaches real data. Select something, then switch tab or view and look again: tests that render one pane at a time do not see state carried between them.
  Why: a three-task batch passed every page test while an event picked in one tab showed a contact's fields in the next; one switch found it, on a copy, so nothing real was changed.
- **When a control moves or goes, search for every message that names it.** Grep the interface's text for the control's label and fix each hint, empty state and warning in the same task.
  Why: a settings button moved behind a gear icon and passed every test, while two empty states still told the user to use the button that was gone.
- **No test and no play run lasts more than 15 minutes, in any category.** A check that would take longer is redesigned before it is written: run the simulation headless at full speed instead of in play, replay recorded inputs, shorten the scenario to the moment that matters, use fewer seeds, compare a state dump instead of screenshots, assert the mechanism instead of a behaviour bar. What still cannot fit goes to the designer's playtest.
  Why: a gameplay check that needs Claude to play for hours or weeks never finishes inside a working day, and it holds the editor the whole time.
- **Away runs.** When `<Designer>` says they are away and gives the time ("I'm out, you have 3 hours"), the run may test more: Audit at each batch's end instead of Development, Performance where the epic touches what it measures, and a Behaviour run if one is due, finished inside the time given. Only the designer's words start an away run; it ends when they are back or the time is up.
  Why: thorough tests cost nothing while nobody waits on them, and nobody else can tell whether someone is waiting.
- Guard tests keep Development inside its budget: in Box Trainer, any edit-mode test that trains more than 50 runs fails the build, and so does any Development test that takes longer than 1.5 s.
  Why: in Box Trainer the per-batch check grew from 52 s to 224 s in three weeks and the slow measurements ran in most batches, so one batch of three tasks waited 19 minutes on tests; 70 of 1711 fast tests took 147 of its 180 s.
- Rules that matter are guard tests, not prose. The stack layer lists its own (Unity: `ModuleRulesTests`, `DesignRulesTests`, `UIStructureTests`, `NoColourLiteralsTests`, readable-text and token tests).
- A refactor's done-when is the Performance tests' logged numbers unchanged, plus a throwaway fingerprint test run before and after each task: a few seeded runs on several levels, hashing every frame's position and heading into one number. The fingerprint is not committed; it only has to match.
  Why: Box Trainer's nine-task brain refactor kept every number; the fingerprint checked each task in seconds, while the Performance tests take about five minutes.
- A test never asserts a tunable's current number from the config asset; it reads the number from the config, or builds its own rules with the number it needs. The designer tunes the asset on the Balancer at any time.
  Why: two tests broke in one round, one on a heal wind-up the designer had tuned from 18 to 5 ticks, one on a damage number a new full-charge multiplier changed.
- When a Performance test fails at an epic's close, run it on the commit before the epic's first task (for an epic in a worktree, on main) before treating a failure as the epic's: only a bar that passes there and fails at the close is the epic's; the rest go to the designer as older failures.
  Why: Box Trainer's first Learning run in five days failed five bars at a close; four failed the same way, to the digit, on main, and only one came from the epic.
- **Removing one random draw shifts every seeded stream, so pick test seeds by scanning a range and write the pass rate beside the seed.** Run 30 or more seeds, choose one in a group that passes, and note "passes 14 of 17 seeds".
  Why: after one draw was removed, several seed-pinned tests flipped at once, and a fight scene passed only 4 of 17 seeds with nothing to say the pinned seed was a lucky one.

## Claude setup

What carries over so a new project's sessions start with the same habits:

- **`CLAUDE.md`** from `Core/CLAUDE.core.md` followed by the stack's template (`Unity/CLAUDE.unity.md`, `App/CLAUDE.app.md`), filled in.
- **Project skills** in `.claude/skills/`, tracked, from the stack's Starter (Unity: `playtest-video`). A workflow repeated three times becomes a skill.
- **Shared permissions** in `.claude/settings.json`, tracked: the read-only calls a build or test run makes, so it does not stop for approval (Unity's list: `Unity/02-Project.md`, Claude setup in Unity). Personal ones stay in `settings.local.json`.
- **The read guard and the build agent**: `Core/Starter/` holds `Tools/Claude/read_guard.py`, `Tools/Claude/open_work.py` (the open-work list at session start, `01-Tasks.md`, Parallel work) and the `.claude/settings.json` that wires both, and `.claude/agents/batch-builder.md` from the stack's Starter (`Unity/Starter/`, `App/Starter/`) is the agent type every task handed to a sub-agent goes to (Session cost, below). A Unity game copies `Unity/Starter/.claude/settings.json` instead of Core's: it is the same wiring plus the deny rules for Unity's generated folders. An app fills the agent's build and test commands on day one.
  Why: a project's `CLAUDE.md` names the hook and the agent from its first session, and an app that got neither was told of two things it did not have.
- **Scheduled runs** (a Claude task on a timer) keep their prompt in the repo, name only the project's own CLI commands with their exact flags, and end with one summary line written through the CLI to a log the designer reads. A test reads the commands out of the prompt and runs them against a fake data folder.
  Why: a prompt is code nobody compiles; the test is what catches a renamed flag before the next unattended run fails silently.
- **Memory is per machine and per project.** Notes that hold for any project belong in this standard instead, where git keeps them. When a memory note turns out to be general, move its rule here and shorten the note to a pointer.
- **Working agreements** (from Box Trainer, each in `01-Tasks.md`): build a whole epic in one go and stop only for the designer's decisions; one question at a time with a recommendation; commit per task and push only when the designer asks; stage explicit paths only.

## Session cost

A session's cost is its turns times its context: every tool call re-sends the whole conversation. Reading files is a small share.
Why: a week of logs (2026-11) showed file reads at about 0.5% of the tokens; the average turn re-sent 145K, 88K of it fixed at the start.

- Few turns: send independent tool calls in one message; read a source file under about 30 KB whole, once, never in slices. Large documents are read by section, after a `grep -n` of their headings.
  Why: each extra call costs about as much as 60 KB of new text.
- One task or one batch per session. A session running an epic coordinates: it holds the brief and the reports, plans and closes, and hands each task or batch to the build agent. A new session for the next epic or for unrelated work.
  Why: context grows with every turn, so a long session pays for its own history again on each call.
- Builds go to the `batch-builder` agent type (the stack's `Starter/.claude/agents/`): the cheaper model, only the tools a build needs, a brief that names the files and sections to read.
  Why: measured over four days after the switch, a sub-agent's first turn fell from 66K to 18K and a typical sub-agent session from 5.5M to 2.6M tokens. A general sub-agent loads every tool and connector schema before it starts.
- The read guard hook refuses a whole read of a text file over 40 KB, by `Read` or `cat`, and names the way out; it skips Claude's own saved output and scratchpad.
  Why: a large file read whole rides along in every later turn. Refusing Claude's saved output only cost a turn, since that file is already a cut.
- Keep the fixed start small: rarely needed rules move out of `CLAUDE.md` into files read on demand (releases, the bridge setup), deny rules keep generated folders out, and unused connectors are switched off.
  Why: the first turn's context is paid on every turn of the session. The main session's share fell from 88K to 82K, and a typical main session from 6.3M to 5.0M tokens: smaller than the sub-agent gain, since main sessions stayed long.
- Measure before and after a change to these rules with `Tools/Claude/usage_by_context.py` (from `Core/Starter/`): first-turn context, turns per session, tokens per session, main and sub-agents apart.
  Why: the first guess (thin reads) was wrong, and only the session logs showed it.
