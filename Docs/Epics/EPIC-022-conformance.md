# EPIC-022: Conformance

Status: Active
Goal: Drift found at EPIC-021's close is fixed before the next release.
Design: Architecture.md

## Tasks

- [x] T-022.1 Festival rows carry platform; the page stops listing stores (done when: marketingView.js reads the contact's platform fact, no file in web/ tests where against steam, epic, gog and itch, and npm test passes)
- [x] T-022.2 checkProfile moves from events.js to contacts.js (done when: events.js holds only event fields; npm test passes)
- [x] T-022.3 Domain comma lists use commaList (done when: grep finds no split(",") in events.js or contacts.js; npm test passes)
- [x] T-022.4 The default marketing project id is written once (done when: "polyspice-marketing" appears once in src/; npm test passes)
- [x] T-022.5 One "leaving the layout" predicate for events.js and docsView.js (done when: the condition is written once; npm test passes)
- [x] T-022.6 One profile stage list in web/ (done when: the list in development, demo, released is written once in web/; npm test passes)
- [x] T-022.7 marketingView.js under 220 lines: campaign handlers to campaignsPane.js (done when: test/structure.test.js holds marketingView.js under 220 lines and npm test passes)
- [x] T-022.8 One comma-list helper in rules.js, used by splitGames and the CLI (done when: commaList is the only comma split in rules.js, contactsCli.js and festivalsCli.js; npm test passes)
- [x] T-022.9 Split Board: it sits at its 220-line guard (done when: board.js is under 200 lines with its doc comments restored, one part moved to its own module, and npm test passes with the structure test)
- [x] T-022.10 One effort list: web/assignment.js keeps its own copy of the domain's EFFORTS (done when: npm test passes and grep finds the five effort names in one source file only)
- [x] T-022.11 Contact pane shows Last active (done when: The contact pane shows the newest reply or video date, with a test; or Tabu drops the line from Design.md and the fact from ContactBook)
- [x] T-022.12 The parked-and-relevant rule lives once in contacts.js (done when: One function in contacts.js answers nowRelevant, ContactBook #facts and contactFilter both call it, and npm test passes)
- [x] T-022.13 Split ContactBook: the festival methods get their own class (done when: The festival methods live in their own class, the class diagram matches, and npm test passes)
- [x] T-022.14 One sort and one arrow-key step for the Contacts and Games lists (done when: One web module holds the header-click sort, the ordering and the next-row step; the Contacts and Games lists use it; npm test passes)
- [x] T-022.15 The game entry lists live once in web/ (done when: One web module exports the store, tracker, stage and scale lists and the Games files import them; npm test passes)
- [x] T-022.16 One key=value reader in cli/parse.js (done when: One function in cli/parse.js reads key=value words with the keys that may repeat; contact set and game set use it; npm test passes)
- [x] T-022.17 One count reader and one line() in the domain (done when: Reading 12k and 1.2M, and line(), are each written once in src/domain; npm test passes)
- [x] T-022.18 A covered game carries its entry key from the server (done when: A contact's covered games come with key, contactCovered.js uses it, entryKey is gone from web/; npm test passes)
- [x] T-022.19 A list registers its columns with the picker in one place (done when: columnEvents.js imports no list, each list hands its columns to the picker once, headerRow serves the task table, COLUMNS and GM_COLUMNS are gone, and npm test passes with a test of columnEvents.js)
- [x] T-022.20 style.css under 300 lines, and the size guard counts CSS (done when: The guard in test/web.test.js counts the page's CSS files too, style.css is split under the line, and npm test passes)
- [x] T-022.21 Column picker storage: own keys, a tick that holds, one read per redraw (done when: The picker's keys cannot meet the pane widths' keys, a tick holds for the visit with storage off, a redraw reads the choice once per list, and npm test passes)
- [x] T-022.22 profile set on a project with no Profile.md says add one first (done when: A new test runs profile set scale=indie on a project with a kind and no Profile.md and gets the add-one-first refusal; npm test passes)
- [x] T-022.23 Arrow keys in Contacts move through the open Parked rows (done when: A new test selects a parked row with the section open and moves up and down through both lists; npm test passes)
- [x] T-022.24 A parity test for the lists written in the domain and in web/ (done when: A test fails when a channel kind, contact status or touch kind is in one list and not the other, PERSONAL and KIND_OF each say in a comment why they differ, and npm test passes)
- [x] T-022.25 The iii alias for triple-i is written once (done when: One function in contacts.js maps iii to triple-i, checkScales and parseProfile both call it, and npm test passes)
- [x] T-022.26 Remove the one-off migrate-scale (done when: Tabu has confirmed the migration ran on the real data, the five places are gone, Architecture.md and the class diagram follow, and npm test passes)
- [x] T-022.27 Build order: an epic placed after a moved epic keeps its place (done when: A new test with 030 after 031, 031 after 029 and 032 unplaced gives 029 031 030 032; npm test passes)
- [x] T-022.28 A completed epic's page shows its done count and task list (done when: A completed epic's page shows its done count and its tasks from the epic file or the archive; a new test holds it; npm test passes)
- [x] T-022.29 Open file shows on an epic page before the Docs tree has loaded (done when: Opening an epic in All projects with Docs off shows Open file; a new test holds it; npm test passes)
- [x] T-022.30 Epic page facts: an epic id inside a link or code stays text (done when: A new test with a fact holding a link whose URL has an epic id, and one with an id in backticks, gives valid HTML; an id with no epic opens nothing; npm test passes)
- [x] T-022.31 Each Findings section on an epic page shows its own findings (done when: A new test with two Findings sections shows each one's own text; npm test passes)
- [x] T-022.32 Detail chips get their own class; the top bar chips keep theirs (done when: The Detail column's chip has its own class, the top bar chips and Marketing tabs keep the border, padding and size style.css gives them, Tabu has looked at both, and npm test passes)
- [x] T-022.33 Project page rules move from web/ to the domain (done when: The board view sends each epic's check task; waiting, the active epic and the build order are computed in the domain with their tests; the page only draws; npm test passes)
- [x] T-022.34 Detail column helpers are written once (done when: The placeholder test, the template sentences, isOpen, the progress bar and the docs tree request each have one home that the others use; npm test passes)
- [x] T-022.35 Detail column loose ends: five small corrections (done when: Each of the five is corrected, with a test for the fold key; npm test passes)
- [x] T-022.36 No Close epic button on a parked epic's page (done when: A parked epic's page has no Close epic button, and a test holds it beside the completed case; npm test passes)
- [x] T-022.37 One function answers whether an epic is open (done when: One function answers it and task.js, epicMoves.js and board.js use it; an epic left in Epics/ with Status Parked by hand is listed and hidden the same way; npm test passes)
- [x] T-022.38 One helper gives the tasks a page list may show (done when: The page asks one helper for the tasks a list may show, a test fails when a page list reads the board's tasks past it, and npm test passes)
- [x] T-022.39 Design.md decides two effects of hiding tasks (done when: Tabu's answer to each of the two is in Design.md, section Epics, with a Changelog line)
- [x] T-022.40 Tests hold the two hiding decisions (done when: One test for the waiting list and one for Linked tasks hold what Design.md, section Epics, says; npm test passes)
- [x] T-022.41 Mac app: a server it did not start is watched too (done when: A test stops a server the app found running and gets the stopped state, one replaced within 10 s is adopted and not stopped at quit; npm test passes)
- [x] T-022.42 Mac app: a lost window returns to the primary screen (done when: A test with the primary display listed second centres the window on it; npm test passes)
- [ ] T-022.43 Check in play (done when: Every check is confirmed, or its failure is a task in this epic.)

## Test plan

- Batch A: T-022.8, .3, .2, .4, .25 (domain comma lists and helpers): development
- Batch B: T-022.17, .12, .22, .24, .1 (contacts domain): development
- Batch C: T-022.16, .9, .37, .13 (CLI parse, Board and ContactBook splits): development
- Batch D: T-022.18, .11, .23, .5, .6 (contact pane, small web dedup): development
- Batch E: T-022.10, .15, .7, .14 (web lists and Marketing view): development
- Batch F: T-022.19, .21, .20, .32 (column picker, CSS): development
- Batch G: T-022.27, .33, .38, .39, .40 (project page, hiding decisions): development
- Batch H: T-022.28, .29, .36, .30, .31 (epic page): development
- Batch I: T-022.34, .35, .41, .42 (detail helpers, Mac app findings): development
- T-022.26 waits for Tabu's word that migrate-scale ran on the real data.
- Performance: none
- Check in play: T-022.43

## Notes

Decisions and deviations, newest first.

- 2026-12-17: built in Speed mode: six batch-builder runs, the coordinator doing T-022.9, .13, .19, .27, .28, .33, .34, .37 and .39 itself beside them in the same checkout. The batches did not keep the Test plan's letters: each builder run took tasks whose files the coordinator was not editing, and npm test ran at the end of each. Deviations are comments on the tasks. Splits made: EpicDesk (Board's epic writes), boardView and projectRules (Board.view and the project page rules), FestivalBook and contactFacts (ContactBook's festivals). T-022.26 stays open: it waits for Tabu's word that migrate-scale ran on the real data (the dry run finds nothing left).

- 2026-12-17: set Active for the build. The epic had no Test plan and no Check in play task; both added at the start, the checks taken from the tasks whose done-when must be seen running. T-022.41 and T-022.42 came from EPIC-034's close audit.

## Close audit

Audit tests: 574 pass, 0 fail (2026-12-17). Diff `519f8c2..HEAD` read against Architecture.md, Core/03-Design.md and the guards, by a separate reviewer.

- Fix now, fixed in the close commit: the Layers table's Interface row did not name `FestivalBook`; the class diagram still had `ContactBook --> EventMatch`, drew `Board ..> ProjectRules` where `boardView.js` is the user, and had no `BoardView` or `ContactFacts`; the `web/` entry did not name `listSort.js`, `gameLists.js` or `marketing.css`; the `cli/parse.js` entry did not name `keyValues`.
- Fix before release, fixed here since this is the conformance epic: `ContactBook.get` and `FestivalBook.#get` had the same body (now `getFacts` in `contactFacts.js`); `ContactBook.#facts` only forwarded (inlined); `festivalRoutes(book)` renamed to `festivalRoutes(festivals)`; the three files at their line guard (`board.js`, `cli.js`, `marketingView.js`) are now named under Known hubs in Architecture.md.
- Deliberate, a question for Tabu: `contactsCli.js` and `festivalsCli.js` import `commaList` from `domain/rules.js`, a pure helper and not a facade, as the CLI already did with `contacts.js`. Recommendation: the Interface row says the CLI may use the domain's pure parsing helpers (`contacts.js`, `rules.js`).
- Deliberate, a question for Tabu: `makeFestivals` builds its own `ProfileShelf` and `SettingsFile` over the same data folder as the contact book's. Recommendation: keep it, and say in the root entry that the two books share the database, not the shelf instance.

## For the standard

nothing: the rule this epic taught (a builder beside the coordinator in one checkout) is Doit's way of running agents, written in `Docs/ProjectStandards.md`. Tabu may judge it useful for ClaudeStandards' Speed mode.
