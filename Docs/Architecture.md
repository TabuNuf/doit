# Architecture

Doit is built from modules wired in one composition root. The general rules are in `Docs/Standard/Core/03-Design.md`; this file holds this project's instance of them.

## Layers

| Tier | Modules | May reference | Never references |
|---|---|---|---|
| Domain | `src/domain/` | itself only | `node:fs`, `node:http`, the store, the CLI, the server |
| Adapters | `src/store/` | the domain, `node:fs`, `node:path`, `node:os`, `node:child_process` (git, for who last changed a document and for a version's commits; `security`, to read the mail password from the Keychain), `node:tls` (only here: SMTP and IMAP), `node:sqlite` (only here: `marketing.db` and `board.db`) | the CLI, the server |
| Interface | `src/cli/`, `src/server/`, `web/` | the domain (the `Board`, `DocsLibrary`, `ClaudeView`, `ContactBook`, `FestivalBook`, `GameCatalog`, `Mailroom` and `Outreach` facades and their value types) | the store, each other; `web/` only talks HTTP |
| Composition root | `src/root.js`, `bin/` | everything | |
| Desktop shell | `desktop/` (its own composition root, `desktop/main.js`) | itself, `electron`, `node:` built-ins; the server over HTTP and the `launcher/` scripts as processes | `src/`, `web/` |

Module order, low to high: domain → store → cli, server → root. `desktop/` stands apart: it runs the server as a separate process and shows the page in a window, so it shares no code with `src/` or `web/`.

## How the boundaries are enforced

`test/boundaries.test.js` reads every `import` in `src/`, `bin/` and `desktop/` and fails when a module imports a tier it may not, per the table above.

## Modules

- `domain/task.js`: the task value, its states, sections and defaults for a task without a file; `makeTask` sets `epicOpen` (from `epicIsOpen(epic)`: the epic is not in `Parked/` or `Completed/` and its Status is neither Parked nor Done; `epicIsParked(epic)`, filed in `Parked/` or left in `Epics/` with Status Parked, is the one parked test `Board.view` and `placeOf` in `epicMoves.js` also use) and `hidden` (an open task of an epic that is not open, from `isHidden`; computed, never written to the file); it carries `agent`, `model` and `effort` (free text, free text, one of `EFFORTS`; null when unset, kept in the task file, never touched by a change of owner) and `contact` (a contact id or null, kept in the task file like `blocks`) and `game` (the campaign epic's game or null). Pure.
- `domain/campaignBrief.js`: `BRIEF_KEYS`, `OCCASIONS` and `checkBrief(changes, current)`: lower-case brief keys, occasion one of release, demo, festival, update, sale, announcement, other, starts/ends as dates with ends not before starts, the rest one line; an empty value clears. Pure.
- `domain/rules.js`: the sweep (deadline and retention archiving), whether a closed epic is archived (`epicArchived`) and comma lists (`commaList`) and rank between neighbours (the only place ranks are computed; the page asks `Board.move`). Pure, takes today's date.
- `domain/mover.js`: `TaskMover`, where a task goes in the Open tab: from the task and its project's tasks it returns the rank and state change. Pure; `Board.move` delegates to it.
- `domain/activity.js`: `ActivityLog`, the activity log: one line per task change (`YYYY-MM-DD HH:MM  <project/T-id>  <what>`), newest first for reading, lines past 30 days dropped on write; `describeChanges` puts a task update in words. Over an activity-file port. Pure.
- `domain/epicMoves.js`: `EpicMoves`, closes an epic and moves it between open, parked, completed and archived; `planEpicMove` is pure (epic and tasks in, plan out, or a refusal). `EpicDesk.close` and `EpicDesk.move` delegate to it. `close` throws, before archiving anything, while the task the epic's `check` names is neither done nor archived, so the CLI, the button and the drags are all held. `close` archives only the epic's done tasks; its To-do, In progress and Backlog tasks are left as they are (hidden). A reopen restores the tasks archived with reason `Epic <id> closed`.
- `domain/boardView.js`: `boardView({ids, source, load, today, keep, archived, hidden})`, what `Board.view` returns past the projects and settings: open, parked and closed epics (each open one with `check`, the task its Test plan's Check in play line names), the tasks and `pages`. Split out of `board.js` (T-022.33). Pure over the loader it is given.
- `domain/projectRules.js`: the project page's rules, pure (T-022.33): `waitingTasks` (the designer's open tasks no open task blocks; hidden tasks neither wait nor block), `activeEpic` (an Active epic whose only open task is its `check` does not take the card), `buildOrder` (Active first, Order lines placed once the epic they follow is placed, a cycle last, epics without tasks last), `blockers` (each open task's blocker in its own epic) and `projectPage(epics, tasks)`, which `boardView` sends per project as `pages[project]` = `{waiting, active, order, after}`, ids only.
- `domain/epicLimit.js`: pure: `countedEpics(epics, tasks, exceptId)` lists the project's epics under way (open, Active or with a task done, with an open task that is not a designer's test task), each with its open Claude tasks and open `Decide:` tasks; `activation(epics, tasks, epicId)` gives `{counted, refused, message}` (refused at two or more, a warning at one). `EpicDesk.setStatus` and `EpicDesk.add` call it before writing Active, so the CLI and the server share one count (EPIC-037).
- `domain/epicDesk.js`: `EpicDesk`, the Board's epic writes, split out of `board.js` (T-022.9): `add` (status, or a campaign's game, event and brief), `setProps(project, epicId, {state, deadline, after}, keepDays)` (an epic's state, Planned, Active, Parked, Completed or Archived, by `setStatus` and `move`, Active on a parked or closed epic checking the limit before it reopens; its deadline, YYYY-MM-DD or empty; its After, written as the `Order: after EPIC-<nnn>` line; all checked before the first write, returns `{warning}`; `Board.setEpicProps` is its pass-through, EPIC-038), `setHeader` (writes one header line and records it), `document` (carries `path`, the epic file inside the docs folder, for Open file, and `open`, from `epicIsOpen`, for Close epic; a completed epic's also carries its own `tasks`, archived ones included, since the board view leaves those out), `close` and `move` (over `EpicMoves`, loading the project's tasks itself). `Board` keeps `addEpic`, `setEpicHeader`, `epicDocument`, `closeEpic` and `moveEpic` as one-line pass-throughs that check the project first, so the CLI and the server keep their calls. Over the same source port.
- `domain/board.js`: `Board`, the facade both interfaces use. `view({project, archived, hidden})` leaves hidden tasks out unless `hidden` is true; `list` includes them when `epic` is given; `get` always finds them. Lists, filters, hands task writes to `TaskDesk`, sweeps, closes an epic (archives its completed tasks, then the source sets it Done, writes `Closed: <date>` and files it in `Completed/`), returns the closed epics in `view` as `closedEpics` (each with `closed` and `archived`, an `Archived:` line counting) and parked ones as `parkedEpics`, next to the open `epics` (the CLI's `epics` lists open then parked) and serves an epic's document. An epic carries `game`, `event` (the `Game:` and `Event:` lines of a campaign, null when absent) `brief` (the brief lines, `""` for each absent one) and `after` (the epic its `Order: after EPIC-<nnn>` line names, null without one; also on parked epics); `setEpicHeader(project, epicId, key, value)` writes or removes one header line through the source and records it; `addTask` and `update` accept `contact` (a whole-number id or empty), and `subscribe(listener)` hands each listener a plain fact `{ref, project, epic, title, contact, game, date}` when a task with a contact moves to done. Given a `ProjectSource` (the store's port: `projects()`, `load(project)`, `save...`) a clock and a `record(ref, what)` function from the root that it tells every change it writes (the root points it at the `ActivityLog`, so the CLI and the page are logged alike).
- `domain/taskEdit.js`: `applyChanges(task, changes, now)`, the field edits of `Board.update` (state, owner, type, deadline, rank, blocks, contact, agent, model, effort, title, doneWhen, description) with their checks; after an edit it sets `hidden` again from `isHidden`, since a state change can hide or show the task. Pure; split out so `board.js` stays under 220 lines.
- `domain/taskLoader.js`: `loadTasks(source, project, archived)`, joins epics, checklist lines and task files into tasks (the Board's read side, split out to keep `board.js` under 220 lines). Pure over the source port.
- `domain/doneNotifier.js`: `DoneNotifier`, `subscribe(listener)` and `announce(task, now)`, which hands each listener the plain done fact for a task with a contact; a listener's failure goes to `onError(fact, error)` (the Board points it at `record`, so it reaches the activity log). `Board.subscribe` delegates to it.
- `store/markdown.js`: parses epic text and, for the import, task files (`parseTaskFile`); writes header lines of epic text (`setStatus`, `setClosed`, `setArchived`, `setHeader`) and `epicTemplate`, including the `Game:` and `Event:` lines under `Status:` and the campaign brief lines (`BRIEF_KEYS`: Occasion, Goal, Change, Measure, Audience, Message, Ask, Channels, Starts, Ends, Budget; a `<...>` Goal is a placeholder, read as empty; `setHeader(text, key, value)` adds, replaces or removes one header line in a fixed order) `parseEpic` reads `check`, the task id in the Test plan's `- Check in play: T-<nnn>.<n>` line (null without one), and `after`, the first `EPIC-<nnn>` following "after" in the header's `Order:` line (null without one), and the task's `contact` field. Pure text in and out.
- `store/activityFile.js`: `ActivityFile`, `activity.log` in the app's data folder: read its lines, append, or replace them all.
- `store/settings.js`: `SettingsFile`, the project list and settings in the app's data folder, and `marketingProjectOf(settings)`, the marketing project's id with its fallback.
- `store/changeWatcher.js`: `ChangeWatcher`, watches the data folder (`board.db`, the settings) and each project's docs folder with `fs.watch`, debounces bursts (300 ms) into one call to its subscribers and rebuilds its folder list when the settings file changes and every 5 s. Over `SettingsFile`; only the root builds it.
- `domain/claude.js`: `ClaudeView`, the Claude view's facade: from the board's tasks and the activity log, the panes Working on now, Blocked on you (human To-do tasks with `blocks`), Due within 7 days (what the badge counts) and Up next, each card with its last logged change; `morning()` sweeps and writes the morning report (`morningReport`, pure) to the log as one block; `note(topic, text)` writes one line under a name that is not a task (`doit log`, used by the festivals run). The pane filters (`workingOn`, `blockedOnYou`, `upNext`, `dueSoon`) are pure functions. Given the `Board` and the `ActivityLog`.
- `domain/docs.js`: `DocsLibrary`, the docs facade: tree, read, save, `locate` (a file of any type, by `checkFilePath`) and the tasks linked to a document, over a `DocsSource` port and the `Board`; `checkDocPath` keeps paths inside the docs folder (`.md` only, no `..`, no hidden names). Pure.
- `store/docsFolder.js`: `DocsFiles`, the `DocsSource` port on disk: the docs tree (leaving out `Archive/` and `Standard/`; with `files` also pictures, videos, PDFs and HTML files), read, write, and the last change from `git log`.
- `domain/contacts.js`: the `Contact` value and its vocabulary (types, statuses, channel kinds, touch kinds), validation that refuses an unknown value (reach is a non-negative whole follower count or empty; genres are a list of tags; about is free text), and the filters (`contactFilter`: type, game fit, contacted about a game, not contacted about a game, no about text, genre, status, reach at least n followers, due by date). `lastContact(touches)` is the newest touch date, `historyOf(touches, sentDrafts)` a contact's touches and sent drafts newest first (a draft its send logged as a touch shows once); `genresOf(contacts)` the genres in use. Pure.
- `domain/contacts.js` also holds `checkProfile` (a game profile's fields from input) and the scale vocabulary (`SCALES`: solo, indie, triple-i, aa, aaa; `checkScales` accepts `iii`/`III` for triple-i through `scaleLabel`, which the profile reader uses too), the contact fields `reddit`, `scales`, `scaleNote` and `checked`, the status `parked` (due by `next` like active), channels as `{kind, url, followers, active, dead}` (followers a count or null, active a date or empty, dead the date the account was seen dead or empty: the book turns an input of `dead` into today and `alive` into empty; kinds now include kick, tiktok, reddit, patreon, podcast and rumble), `isRelevant(contact, profiles)` (a fit, or `scales` sharing a label with a profile's `scale`) and the filters `relevant`, `irrelevant`, `parked`, `all` and `scale`. A list without a status filter leaves parked contacts out. `countLabel(n)` writes a follower count short (4.77M), for the CLIs. Pure.
- `domain/contacts.js` also holds `COVERED_GAMES_MIN` (3), `checkGame` (a covered game: title, scales, kind played|reviewed|streamed, a date, an http(s) source, genres) and `relevance(contact, profiles)`, the paths a contact is relevant by (`fit`, `scale`, `games`); `isRelevant` is true when there is one. A contact carries `games` like `fit`; the book adds `why` and, for a parked contact that is relevant, `nowRelevant`. Pure.
- `domain/contactBook.js`: `ContactBook`, the contacts facade: list with filters, get (each contact carries `due`, `last`, the date of its newest touch, `active`, the newest reply or video touch, and `relevant`), `genres()`, add, update, `setChannel` (one channel added or updated by its URL), set and remove fit, add touch, `setProfile` (named fields of a project's profile), the profiles, and the sheet import (`importCsv(text)`, so an interface never calls the mapper). Over a `ContactSource` port (`all()`, `get(id)`, `insert(contact)`, `update(id, contact)`, `setFit(id, game, reason)`, `removeFit(id, game)`, `addTouch(id, touch)`, a touch with optional `note` and `ref`) and a `ProfileShelf` port (`list()`, `has(game)`, `create`, `createFor`, `save(project, fields)`; a profile has `scale`, a list of labels), with a clock for "due". A fit to a game with no profile is refused. Festivals are `FestivalBook`'s.
- `domain/festivalBook.js`: `FestivalBook`, festivals and conferences, split out of `ContactBook` (T-022.13): `festivals(filter)` (by deadline with days left, optionally only those matching a game through `EventMatch`), `upsertFestival` (by name and year, only the given fields change), `setFestivalState`. Over the same `ContactSource` and `ProfileShelf` as `ContactBook` (an event is stored as a contact), with a clock; the two books never import each other.
- `domain/contactFacts.js`: what both books need, pure: `contactFacts(c, today, profiles)` (the facts a stored contact is shown with, each covered game with the `key` of its Games entry), `getFacts(source, shelf, id, today)` (both books' get), `plain`, `linkKey`, `contactId` and `day`.
- `domain/events.js`: the event fields of a festival or conference contact, pure: `checkEvent` (year; start, end and application deadline as dates; cost as text; where: steam, epic, gog, itch, physical, online; criteria `{genres, stages, platforms}`, stages being game stages; watch state: watching, applied, accepted, declined, past) refuses an unknown value, `daysLeft`. A contact carries `event` (null when it is not an event); only types festival and conference may.
- `domain/eventMatch.js`: `EventMatch.check(profile, festival)`, pure: `{match:true}`, `{match:true, criteriaUnknown:true}` (no criteria at all) or `{match:false, reason}`. Each criterion that is given must hold: a genre in common, the game's stage among the allowed stages, a platform in common; a criterion left empty is not checked. Tests: `test/eventMatch.test.js` ("matches on a genre in common", "refuses on a genre not shared", "refuses on stage", "refuses on platform", "marks a festival without criteria as unknown", "checks only the criteria given", "refuses a contact that is not an event"); fields in `test/events.test.js`.
- `domain/contactImport.js`: the sheet import, pure: `parseCsv` (quotes, commas and newlines in quoted fields), `mapStreamers` (every column of the New Streamers sheet: `Contact` is the email; Linktree, Youtube, Twitch, Steam, Discord, Bluesky, X, Instagram, Facebook, Kick, Tiktok, Reddit, Patreon, Rumble and WWW are channels of that kind (`channelKind(url)` retypes a website link of a known host), a bare `@handle` becoming a profile link; a reach bucket such as `D - Big >5.000` is its lower bound, a count is kept (`reachOf(cell)`, which also reads `12k` and `1.2M`), any other text is left out of reach and noted as `Sheet reach: <cell>`; `dateOf` reads `16-Sep-2025`; Genre to genres; Last Contact to a dated mail touch, Replied and Posted Video to touches, BB1 and BB2 to mail touches for `bunny-bunker` noted `BB1`/`BB2`, dated by Last Contact or, with none, the import day), `mergeNotes` (a re-import keeps what a person wrote and replaces the import's own `Sheet reach`/`Platform` lines) and `takeGenreLines` (the schema migration moves an old `Genre:` line out of notes). `ContactBook.import(rows)` matches by email, then a channel of one person (not Discord or a website), then name where emails do not clash, and returns `{added, updated, skipped}`; the sheet's touches are logged once (a reply, video or a game's mailing by kind, game and note; a mail by date).
- `store/sqliteContacts.js`: `SqliteContacts`, the `ContactSource` port on `marketing.db` in the data folder (`node:sqlite`): tables contacts (with genres, about, special, reddit, scales, scale_note and checked), channels (with followers, active and dead), fit, games (a contact's covered games, one row per contact and title, any case), touches, events (a festival's event, one row per contact); the handle and the schema come from `MarketingDb`, opened on first use, so a command that never reads contacts leaves no file. A touch carries a note and a ref (a ref is logged once).
- `store/profileShelf.js`: `ProfileShelf`, the profile port (a project marked `marketed: false` in the settings file is left out): reads each registered project's `<docs folder>/Marketing/Profile.md` (the game is the project id) and `<docs folder>/Profiles/*.md` of the marketing project (settings key `marketingProject`, default `polyspice-marketing`, resolved through `SettingsFile`) for games without a project; a project's own wins and takes the project's kind, and a project with a kind but no file is listed with `missing`. Writes a template with `createFor(project, kind)` or `create(game, name)`; `save(project, fields)` sets Kind, Genres, Platforms, Stage, Release, Needs and, when given, Scale in a project's Profile.md (created from the template when missing, every other line kept) and refuses a project with no kind.
- `domain/mail.js`: the mail vocabulary, pure: `parseTemplate`, `fillTemplate` (refuses a `{{...}}` left over with a `MailError`), the draft value and its states (draft, approved, sent, failed) with edit and approve rules, and `composeMail` (headers, RFC 2047 subject, base64 body, Message-ID).
- `domain/mail.js` also decodes headers read from IMAP (`decodeHeader`, `parseMessageHeaders`: encoded words, From address, date, Message-ID).
- `domain/mailroom.js`: `Mailroom`, the mail facade: templates, draft, edit, discard, approve and send (daily cap, touch, copy to Marketing), `sweep` (replies in Inbox logged as touches and moved to Marketing), `status`, `history(contact)` (touches and sent drafts through `historyOf`). Over ports for drafts, the `ContactBook`, templates, account, sender and mailbox. The root builds one `MarketingDb` per process (`makeMarketing`) and gives it to the contacts and the drafts store.
- `store/marketingDb.js`: `MarketingDb`, the handle on `marketing.db` shared by `SqliteContacts` and `SqliteDrafts`: opens on first use, the migrations (one step per `user_version`; the file lists each step and what it adds, so this line carries no version number), `atomic(fn)`, `close()`.
- `store/sqliteDrafts.js`: `SqliteDrafts`, the drafts port on `marketing.db`: `all(filter)`, `get`, `insert`, `update`, `remove`, `sentOn(day)`.
- `store/templateShelf.js`: `TemplateShelf`, reads `<docs folder>/Templates/*.md` of the marketing project: `list()`, `read(name)`.
- `store/mailAccount.js`: `MailAccount`, the account from settings key `mail` and the app password from the Keychain (`security find-generic-password -s doit-mail -a <address> -w` through `execFile`); `read()` gives the account or `null`. The password is never stored or logged.
- `store/smtpSender.js`: `SmtpSender`, a minimal SMTP client over `node:tls` (port 465, AUTH PLAIN); `send(account, message)` returns `{ok}` or `{ok: false, error}`, never throws.
- `store/imapMailbox.js`: `ImapMailbox`, a minimal IMAP client over `node:tls`: `session(account, fn)` with select, search from, headers (never bodies), move, sent mailbox, copy by Message-ID. Errors come back as results.
- `cli/mailCli.js`: `MailCli`, the mail commands (`templates`, `draft`, `drafts`, `mail sweep`), over the `Mailroom`. Nothing approves or sends. `Cli.run` returns a promise of the exit code when a command is async (`mail sweep`); `bin/doit.js` awaits it.
- `server/mailRoutes.js`: `mailRoutes(mailroom)`, the `/api/drafts` (list, show, edit, discard, send) and `/api/mail` (sweep, status) routes, and `GET /api/contacts/:id/history`; refusals are 400, a missing draft 404. `HttpServer` awaits async handlers and takes the `Mailroom` as its last argument.
- `web/draftsPane.js`: the Drafts pane of the Marketing view (each draft as the mail will look, edit, approve and send, discard, status line); pure HTML and request builders like `contactDetail.js`. `marketingView.js` switches between the Contacts and Drafts panes and sweeps once when the view opens.
- The rating (EPIC-033), planned by T-033.4; the build tasks name the same files and functions:
  - `domain/gameTypes.js`: the fixed list of types of game, pure: `parseGameTypes(text)` (lines `- <type>: <neighbour>, ...` into `[{type, neighbours}]`, lower case), `checkTypes(value, list)` (one or two known types, a list or a comma string, else a `ContactError`) and `typeWeight(type, profileTypes, list)` (1 for a profile type, 0.5 for a neighbour of one, else 0).
  - `store/gameTypeShelf.js`: `GameTypeShelf`, the `types` port: `list()` reads `GameTypes.md` from the marketing project's docs, found as `TemplateShelf` finds its folder; a missing file is an empty list. `GameCatalog` takes it and offers `types()`.
  - `domain/gameEntries.js` gains `types` and the six scores `achiever`, `explorer`, `socialiser`, `killer`, `pressure`, `creation` (0 to 3 or null) and the `noTypes` filter; `GameCatalog.set` checks `types` against its types port. `marketingDb.js` gets one migration step for the columns, and `SqliteContacts.all()` hands each covered game its entry's types and scores.
  - `store/profileShelf.js`: `parseProfile` also reads `Types:`, `Beat: YYYY-MM-DD <name>` lines into `beats` (by date) and a `## Personas` section into `personas` (`[{name, who, types, scores}]`); a bad date or score goes into the profile's `problems`, nothing throws. The shelf does not check types against the list, so `ContactBook` stays unaware of it.
  - `domain/rating.js`: one pure rating, its limits as named constants: `creatorProfile(games, today)` (`{counted, shares, scores}` from covered games of the last 12 months with a type and all six scores), `rate({games, profile, typeList, comps, today})` (`{tier, points, parts: {type, persona, comps}, persona, counted}`) and `compareRatings(a, b)` (tier, then points).
  - `domain/contactGroups.js`: `groupOf(contact, profiles)`, pure: `{group, reason}`, one of `shown`, `hidden` (covers only other scales, or every channel dead) or `unresearched` (no scales and no covered games); a fit or `special` is always shown, an event has no group. `ContactBook.list` adds `group` and `groupReason` (`withGroup`) and leaves hidden people out unless asked (`hidden`, `unresearched`, `all`; `groupKeeps`).
  - `domain/ratings.js`: `Ratings`, the rating facade over the `ContactBook`, the `GameCatalog` (comps and the types port) and a clock: `forGame(game, {tier, limit})` (every shown person with a rating, best first, then reach: `{id, name, reach, status, next, rating, replied, lastAbout, last}`), `forGames(games)` (the same per game over one read of the book, for `Outreach`) and `of(contactId)` (one rating per profile). A fit's tier set by hand (`fit.tier`, marketing.db v11; `checkTier` and `TIERS` in `rating.js`, so `ContactBook.setFit` checks it without knowing the facade) wins over the computed one, which stays as `computed`. `ContactBook` and `GameCatalog` never import it; the root builds it and hands it to the CLI (`doit rating`), the server (`GET /api/ratings`, `GET /api/contacts/:id/ratings`) and `Outreach`.
  - `domain/outreachPlan.js` changes: `planWeek` takes `rated` (per game, the `forGame` rows) and `beats` (per game, the next beat's date: a profile's `Beat:` line or the start of a festival the game is accepted into, which `Outreach.week` gathers): campaign tasks first, then active rated people by tier, replied, points and reach, five in all; anyone touched in the last 56 days or on an open campaign task is left out; a game more than 42 days from its next beat, or with none, offers only `strong`, within 42 days also `good`, never `long shot`. The due-date path goes. `pickContacts` orders by the best rating across the campaign's games and leaves out `long shot` people without a fit.
  - `domain/outreach.js` changes: `Outreach` takes a ratings port (the `Ratings` facade) beside the board, the book and the festivals, and hands `planWeek` and `pickContacts` the ratings and beats.
- `domain/outreachPlan.js`: the weekly outreach list, pure. `planWeek({contacts, festivals, tasks, today, rated, beats, caps, window})` gives `{contacts, festivals, steps}` (contacts: open campaign tasks with a contact, then rated people by tier, replied, points and reach with `tier`, `parts` and `persona`, cut to 5; `QUIET_DAYS` 56 and `BEAT_DAYS` 42 are named constants; festivals: watching ones with a deadline in the next 14 days and a game, not capped; steps: open campaign tasks with no contact, cut to 3), `pickContacts({contacts, games, rated, until, taken, limit})` (active, rated for a game, not due after the event, not already on the campaign, `long shot` only with a fit; best rating first, then reach; adds `rating` and `ratedGame`) and `outreachLines(plan)` for the morning report.
- `domain/outreach.js`: `Outreach`, the campaign facade: `week()`, `addCampaign(project, name, {game, event})` (`game` is one project or several, a list or comma-separated; the epic's Game line lists them, and the board view gives each epic `games`), `startCampaign(game, name, {event})` (the page's + Campaign: `addCampaign` in the marketing project, which the root names from the settings' `marketingProject`), `addContacts(project, epicId, limit)`, `addContact(project, epicId, contactId)` (one task; an unknown contact or one already on the campaign is refused), `setBrief(project, epicId, changes)` (brief keys, `game` checked against the profiles, `event` as in `addCampaign`; all checked before any line is written; a non-campaign epic is refused), `suggest(project, epicId, limit)` (`{contacts: [{id, name, reach, game, reason, lastAbout, similar, tier, parts, persona}], festivals}`: fitting contacts not on the campaign through `pickContacts`, and open festivals fitting any of its games, each once with its games; `lastAbout` is the newest touch for that game) and `taskDone(fact)`; `addCampaign` and `startCampaign` also take the brief keys, which logs a touch per game of the campaign (kind mail, with the task ref, plus `#<game>` when there are several, so a re-tick logs once; a game without a profile logs it without the game, an unknown contact is skipped, any other failure is thrown to the notifier). Over the `Board`, the `ContactBook`, the `FestivalBook` (festival deadlines and suggestions), the `Ratings` port and a clock; the root subscribes it to the board's done facts, so the `Board` knows no contacts. `ClaudeView` takes it as an optional `week()` port for the morning report.
- `cli/campaignCli.js`: `CampaignCli`, the commands `campaign add` (with the brief flags), `campaign contacts`, `campaign set`, `campaign show`, `campaign suggest` and `outreach`, over `Outreach`; `Cli` also checks `--contact` and `contact=` against the `ContactBook`.
- `server/outreachRoutes.js`: `outreachRoutes(outreach)`, `GET /api/outreach` (the plan), `POST /api/campaigns` (also takes `occasion`), `PATCH /api/campaigns/:project/:epic` (brief keys, `game` as a list or comma string, `event`: `Outreach.setBrief`), `GET /api/campaigns/:project/:epic/suggest[?limit=n]` (`{contacts, festivals}`), `POST /api/campaigns/:project/:epic/contact` (`{contact}`: one Reach out task) and `POST /api/campaigns/:project/:epic/contacts` (Add contacts); a refusal is a 400. `HttpServer` takes `Outreach` as a new last argument.
- `web/weekPane.js`: the Overview tab of the Marketing view, this week's contacts, festival deadlines and campaign steps as three panes, for every game (a row opens its tab with the detail); pure HTML like `festivalsPane.js`.
- `web/contactGroupsPane.js`: the Contacts tab's groups and ratings, pure builders and requests: one `GET /api/contacts?...&all=1` split into shown, hidden (behind the **Show hidden** switch with its count; a hidden row shows its `groupReason`) and not researched (a folded **Not researched** section, `GET /api/contacts?unresearched=1`), and `GET /api/ratings?game=` for the **Tier** column, which `contactColumns.js` offers only while the Fits filter names a game (sorted by rating by default).
- `web/contactRating.js`: pure HTML of the rating: `ratingBlock(rows)` (the contact pane's Rating block before Games: per game the tier, `type 4 · persona 3 · comps 0`, the persona and the counted games, `set by hand` for a tier set on a fit) and `tierPills(row)` (tier and persona beside the name on the Overview and suggestion rows). The rows come from `ratingsFor` in `contactGroupsPane.js` (`GET /api/contacts/:id/ratings`).
- Types and scores in the pages (T-033.15): `web/gameDetail.js` has a Types field (two selects filled from `GET /api/game-types`, `GameCatalog.types()`) and six score selects (0 to 3 or empty) saved through the game PATCH; `gameFilters.js` a Type filter and a Not typed checkbox (`noTypes`; `GameCatalog.list` takes `type`); `projectSettings.js` a Types field saved through the profile PUT and the personas, beats and `problems` read only, with `Edit them in Marketing/Profile.md`.
- `web/campaignsPane.js`: the left pane of the Campaigns tab (the campaign epics with Active first, a row selects one; the + Campaign form: project checkboxes each on one line with its label, a name, an occasion and an optional event, preselected when opened from a festival or event; posts to `/api/campaigns`); pure HTML and the request builder.
- `web/campaignBrief.js`: the middle pane of the Campaigns tab (the selected campaign's brief as fields saved on change through `PATCH /api/campaigns/<project>/<epic>`, For checkboxes with a Settings button per project, Open on Board, Add contacts (10), and the suggestions: fitting contacts with reason and last contact, Add per row, fitting festivals and events); pure HTML and `briefRequest`.
- `web/projectSettings.js`: a project's settings on the Board, opened in place by the gear beside a project name in the left pane (the top-bar view does not change): its kind (middle column) and, for a project with a kind, its marketing profile form (right column), a Marketed switch under the kind, saved through `PATCH /api/projects/<id>` (`kind`, `marketed`) and `PUT /api/projects/<id>/profile`.
- `web/eventDetail.js`: the detail pane of a festival or store event (name, year, dates, deadline, cost, where, state, criteria, all editable; no contact fields) and the PATCH an edit sends; pure.
- `server/festivalRoutes.js`: `festivalRoutes(festivals)`, `GET /api/festivals[?game=<game>]`: the festivals by deadline with `daysLeft`, `match` (so the criteria-unknown mark) and state, from `FestivalBook.festivals({fits, open: true})`; events past their deadline are never in it. An unknown game is a 400.
- `web/festivalsPane.js`: the Festivals and Events tabs of the Marketing view (Events are the store events, where steam, epic, gog or itch, every other festival and conference is under Festivals; a Fits select in the left pane that narrows the list to one game, list rows with days left, cost, state and the criteria-unknown mark; a row opens the festival in the event detail pane (`eventDetail.js`), which has + Campaign around this); pure HTML like `draftsPane.js`.
- `cli/cli.js`: `Cli`, parses arguments and prints; `show` prints a `hidden:` line for a hidden task and `brief` (list --json) carries `hidden`. Given a `Board`, output streams, the `ClaudeView` (for `morning`), the `ContactBook` and `readText(path)` (a file reader the root supplies, since the CLI tier has no `node:fs`); the contact commands go to `ContactsCli`, the festival commands to `FestivalsCli`. A twelfth argument, `tools` (`readStdin`, `migration`), feeds `EpicCli` and `BoardCli`; the epic `show`, `write`, `append` and `status` commands go to `EpicCli`, `board` to `BoardCli`.
- `cli/parse.js`: `parse(argv)`, argv split into positional words and `--flags` (a flag takes the next word unless it is a switch), and `keyValues(words, repeat)`, the key=value words of `contact set` and `game set` with the keys that may repeat; split out of `cli.js` in EPIC-031 so it stays under 220 lines.
- `cli/help.js`: `HELP`, the text `doit help` prints, apart from the command table so `cli.js` stays under 220 lines.
- `cli/assignmentLine.js`: `assignmentLine(task)`, the plain-text `agent · model · effort` line of `show`: empty unless the owner is `ai`, holding only the set parts.
- `cli/contactsCli.js`: `ContactsCli`, the contact commands (`contacts`, `contact`, `fit` (`--remove` drops one), `touch`, `profiles`), over the `ContactBook`; `contact set` takes `genres=a,b`, `about=` and `special=` (a one-line reason, empty clears it), `contacts` takes `--genre`, `--contacted <game>`, `--not-contacted <game>` and `--no-about`. `contact game add|remove` writes a contact's covered games; `contacts --relevant` and `--parked --now-relevant` print why a contact is relevant; `contact set` takes `channel=` several times (any other key given twice is an error and nothing is written), and a channel's fourth part marks it dead (`dead`, a date, or `alive`). The class also runs `profile add|set` (a project's marketing profile, `scale` among its keys), and `contacts` takes `--scale`, `--irrelevant`, `--parked` and `--all`.
- `cli/festivalsCli.js`: `FestivalsCli`, the festival commands (`festivals`, `festival upsert|set`), over the `FestivalBook`; an upsert finds the festival by name and year.
- `server/server.js`: `HttpServer`, the JSON API (`GET /api/board` asks the view for hidden tasks too; the page keeps them out of the Open tab, the due badge and the waiting list, and lists them only with their epic selected) (including `GET /api/version`, the start commit) and the static page. Given a `Board`, the web folder, the commit, the `DocsLibrary` (the `/api/docs/` routes) and the `ClaudeView` (`GET /api/claude`), and `GET /api/events`, a server-sent event stream that sends `changed` on connect and on every event of the optional `changes` port (`subscribe(listener)` returning an unsubscribe; the root passes the `ChangeWatcher`); `close()` ends the open streams first and closes the port, since the server is its only user. `bin/server.js` reads the commit with `git rev-parse HEAD`. It also takes the `ContactBook` and adds the contact routes.
- `server/contactRoutes.js`: `contactRoutes(book)`, the rows for `GET /api/contacts` (filters `type`, `except`, `fits`, `contacted`, `notContacted`, `noAbout=1`, `genre`, `status`, `reach`, `due`, `scale`, `relevant`, `irrelevant`, `parked`, `all`), `GET /api/genres` (the genres in use), `GET` and `PATCH /api/contacts/:id` (fields include `genres`, `about`, `reddit`, `scales`, `scaleNote` and `checked`), `POST /api/contacts/:id/fit`, `DELETE /api/contacts/:id/fit/:game` and `POST /touch`, `POST /api/contacts/:id/games` and `DELETE /api/contacts/:id/games/:title` (covered games; the list also takes `nowRelevant=1`), `GET /api/profiles` and `PUT /api/projects/:id/profile` (the project settings' Save, through `ContactBook.saveProfile`); a refused value is a 400 with the message, a missing contact a 404.
- `domain/gameEntries.js`: the covered-game entry and its vocabulary, pure (EPIC-031): `STORES`, `TRACKERS`, `GAME_STAGES` (unreleased, demo, early-access, released), `SALES_PER_REVIEW` (30), `entryKey(title)` (the title trimmed, in lower case), `makeEntry(title)` (every field empty), `checkEntry(changes, current)` (refuses an unknown key or value with a `ContactError`; `store` and `tracker` are `kind=url`, one link per kind, an empty URL removes it; counts read `12k` and `1.2M`; `sales` or `revenue` without `salesSource` is refused), `estimates(entry)` (`{sales, salesFrom, revenue, revenueFrom}`: the tracker's figure, else reviews times `SALES_PER_REVIEW` and sales times price, null where neither can be had), `compare(entry, profile)` (`{game, name, tags, scales, platforms}`: what the two share, without case) and `entryFilter(filter)`. It imports the scale and date checks from `contacts.js`.
- `domain/gameCatalog.js`: `GameCatalog`, the Games facade: `list(filter)` (each entry with `coverage` `{count, reach, newest}`, `estimates` and `comps`; filters genre, keyword, scale, stage, store, rating, reviews, covered, comp, similar, noFacts; most covered first, `similar` most shared first), `get(title)` (also `coveredBy`, one row per contact with id, name, reach, kind, date and source, and `compare`, one per profile), `add(title)`, `set(title, changes)`, `setComp(title, game, reason)`, `removeComp(title, game)` and `tags()` (`{genres, keywords}` in use). Over a `GameSource` port (`all()`, `get(key)`, `insert(entry)`, `update(key, entry)`, `setComp(key, game, reason)`, `removeComp(key, game)`) and the `ContactBook`, which gives the contacts' covered games and the profiles. A comp to a game with no profile is refused.
- `store/sqliteGames.js`: `SqliteGames`, the `GameSource` port on `marketing.db`: tables `game_entries` (one row per key; lists comma separated, `stores`, `trackers` and `sources` as JSON text) and `comps` (entry_key, game, reason). `MarketingDb` schema v9 creates both and fills `game_entries` from the distinct titles in `games`, with the union of their scales and genres. From v9 `SqliteContacts.all()` reads a covered game's scales and genres from its entry, and `setGame` writes them there inside one `atomic` (creating the entry when the title is new; genres only when given); the `scales` and `genres` columns of `games` are no longer read.
- `cli/gamesCli.js`: `GamesCli`, the commands `games` (the filters as flags, `--json`) and `game show|add|set|comp`, over the `GameCatalog`. `Cli` takes the catalog as a new last argument and hands `games` and `game` to it; `contact game` stays with `ContactsCli`.
- `server/gameRoutes.js`: `gameRoutes(catalog)`: `GET /api/games` (the filters as query keys), `GET /api/game-tags`, `POST /api/games` (`{title}`), `GET` and `PATCH /api/games/:key`, `POST /api/games/:key/comp` (`{game, reason}`) and `DELETE /api/games/:key/comp/:game`; a refused value is a 400, a missing entry a 404. `HttpServer` takes the `GameCatalog` as a new last argument.
- `cli/ratingCli.js`: `RatingCli`, the command `rating <game>` (`--tier`, `--limit`, `--json`) and the rating lines of `contact show` (`contactLines`), over `Ratings`; `ratingText(r)` is one rating as text. `Cli` and `ContactsCli` take it as their last argument.
- `server/ratingRoutes.js`: `ratingRoutes(ratings)`: `GET /api/ratings?game=` (`tier`, `limit`) and `GET /api/contacts/:id/ratings`.
- `web/gamesTab.js`, `gameFilters.js`, `gameColumns.js`, `gameDetail.js`, `gameLinks.js`, `gameCompare.js`: the Games tab of the Marketing view, with its own state `S.gm`. `gamesTab.js` loads and holds the tab (the three panes, the list request, clicks, changes, arrow keys) and is the only one `marketingView.js` imports; `gameFilters.js` is the filter column and the list path; `gameColumns.js` the list columns, header sort (kept per browser as `doit.games.sort`) and row; `gameDetail.js` the entry's pane, every field editable, and the PATCH an edit sends; `gameLinks.js` its Stores, Trackers and Covered by blocks; `gameCompare.js` its Compare block, the Comparable to form and its requests. All but `gamesTab.js` are HTML and request builders that touch no DOM; `gameColumns.js` also reads the open dropdown (`S.colMenu`) and, through the picker, the saved column choice.
- `desktop/`: the Electron shell (EPIC-034). `main.js` is its composition root and the only file that touches Electron's `app`, `BrowserWindow`, `Menu`, `shell` and `dialog`: it builds the parts below, opens the board window and hands each part its ports. Every other file is pure or works over injected ports, so `npm test` runs it without Electron.
  - `desktop/window.js`: `boardWindowOptions()`: the `BrowserWindow` options, titled Doit, 1280 by 820, `contextIsolation` and `sandbox` on, `nodeIntegration` off, no preload. Pure.
  - `desktop/serverProcess.js`: `ServerProcess`, the server's life seen from the app: `start()` runs `check-server.sh` and by its exit code uses a current server (its pid is watched too; never stopped at quit), replaces one on another commit or starts one (both stopped at quit), then polls the check for 20 s; `tick()`, called every 5 s, notices a server that stopped, used or started, and adopts the one a restart after a commit put in its place (`idle`, `ok`, `adopted`, `stopped`); `stop()` at quit sends SIGTERM, then SIGKILL after 5 s, only to a server it started (a replacement of one it started stays its own; one of a used server does not). Over injected ports (`run(script) → {code, stdout}`, `listenerPid()`, `alive(pid)`, `kill(pid, signal)`, `sleep(ms)`).
  - `desktop/links.js`: `isBoardUrl(url, port)`: true only for `http://localhost` or `127.0.0.1` on the board's port; `isExternalUrl(url)`: true for `http`, `https` and `mailto`. `main.js` keeps the first in the window and sends the second to `shell.openExternal`. Pure.
  - `desktop/menu.js`: `menuTemplate(name)`: the Mac menus as Electron's template (app menu, Edit with undo, redo, cut, copy, paste and select all, View with reload, zoom and full screen, Window). Pure.
  - `desktop/windowState.js`: `WindowState`, the window's size and place in `window.json` in the data folder: `load(displays, primary)` gives the saved bounds moved back onto the main screen when no screen holds them, or the default for a missing or broken file; `save(state)`, `saveSoon(getState)` (debounced 500 ms) and `saveNow(state)` (on close). Over file and timer ports; `fitToScreens(bounds, displays, primary)` centres on the primary display, else the first, and is pure.
  - `desktop/failure.js`: `failureText(kind, logText, logPath)`: the dialog's message when the server gives no answer in 20 s (`noAnswer`), stops with no new one within 10 s (`stopped`) or Node is missing (`noNode`); the last 15 lines of `server.log` and its path. `failureKind(startKind)` maps ServerProcess's start kinds (`node`, `start`, `timeout`) to these. Pure.
- `launcher/`: `build.sh` (builds the gitignored `Doit.app`: a copy of the installed Electron app with `desktop/main.js` of this checkout imported, named Doit, the logo as icon, signed ad hoc), `start-server.sh`, `check-server.sh` (running server on the checked-out commit? exit 0, 1 none, 3 other), `stop-server.sh`, and `morning-run.md` (the desktop app scheduled task's prompt for `doit morning`; created by hand) and `festivals-run.md` (the weekly gathering run's prompt: sources, `festival upsert`, `doit log`; created by hand).
- `web/columnPicker.js`, `columnEvents.js`: the shared column picker. `columnPicker.js` touches no DOM and no page state, and is the one place that reads and writes the saved choice in `localStorage`: the shown columns of a list from the hidden ids kept per browser as `doit.picker.<list>` (the old `doit.columns.<list>` is read when it is absent; a tick is also kept in memory for the visit, so it holds with storage off; the first column never hides, unreadable storage shows all), the grid template from their widths, the header row with its corner button, and the dropdown. Each list hands its columns to the picker once with `registerColumns(list, columns)`, where they are defined; `headerRow` also draws a table's header row (`table: true`, the epic task table). `columnEvents.js` imports no list: `columnEvents(doc, draw)` adds the listeners (the page's document at load, a fake one in tests), looks a list's columns up with `columnsOf`, opens the dropdown (right click on a header row or the corner button), closes it (Escape, a click outside) and applies a ticked box; an open dropdown holds live reloads. Users: the Contacts list (`contactColumns.js`, `marketingView.js`), the Games list (`gameColumns.js`, `gamesTab.js`) and the epic page task table (`epicParts.js`; its last, unnamed column is always shown). A list built later with column headers uses it too.
- `web/`: the board page, plain HTML, CSS and JS as ES modules, none over 300 lines: `state.js` (page state, helpers, API calls; `shownTasks` is the one way a list reads the board's tasks without the hidden ones), `contactColumns.js` (the Contacts list columns, header row and header-click sort, kept per browser), `render.js` (views; the list pane adds a note line when the selected epic is parked, completed or archived and its hidden open tasks are listed), `assignment.js` (the Agent, Model and Effort rows of the task page, shown for both owners and greyed for a designer's task; pure HTML), `taskProps.js` (the task page's properties box: every value a control, the same for both owners; pure HTML), `epicView.js` (the epic document view, drawn from the tasks a completed epic's document brings, else the board's; its Close epic button, shown while the document says it is `open`, and Open file, from the document's own `path`), `epicList.js` (the left pane's epic buttons and the Closed and Archived sections), `leftPane.js` (the Board's left pane: the Epics and Docs buttons in its header, kept per browser as `doit.show` and global to all projects; per project the name and gear, an Epics headline over the epics, a rule, and a Docs headline over the doc tree, each part only while its button is on; trees load only while Docs is on), `docsView.js` (Docs on the Board: the per-project trees, the document layout with the document and its Linked tasks; a doc opened from the left pane takes the middle and right columns, a chosen task brings the task layout back), `claudeView.js` (the Claude view: its three panes; a Waiting-on-you card says why it is listed and what to do; a card opens the task on the Board), `festivalsPane.js` (the Festivals tab), `marketingView.js` (the Marketing view: its tabs Campaigns, Contacts, Games, Festivals, Events, Drafts and Overview, which replace the project chips in the top bar while Marketing is shown; filters (type, reach, genre, status, Fits, Contacted), contacts with due ones on top, the Contacts tab lists every contact whatever game is picked and marks the ones that fit the game the Fits filter names; arrow up and down move the selection in the Contacts, Festivals and Events lists; and the send and reload of edits), `contactFilters.js` (the Contacts filter column and list request: type, reach, genre, status, Fits and Contacted per profile; `parkedPath`, the request for the folded Parked section that `marketingView.js` draws under the list and that ignores the filters), `campaignsPane.js`, `campaignBrief.js` and `weekPane.js` (the Campaigns and Overview tabs), `contactDetail.js` (the contact detail pane, with Scales, Scale note, Checked and Reddit, and the requests its edits send, pure), `contactHistory.js` (its History list, Last contact and the list row's last-contact pill), `contactGames.js` (its Games block: `gamesOf(contact, profiles)` gives one entry per game fitted or contacted about, with the fit reason and newest touch date; + Fit form and the fit and unfit requests), `contactCovered.js` (its Covered games block: each game with scale, kind, date and source link, why the contact is relevant, and the remove request; pure), `contactChannels.js` (its Channels block: kind, URL, followers and last-active date edited in place, remove, add, a dead channel greyed with its date; the requests send the whole list), `markdown.js` (markdown to HTML, no packages; an indented list row nests one level under the item above), `epicDoc.js` (`parseEpicDoc(text)`: an epic file's text read into title, In short, Why it exists, Status word and the words after it, facts, loose header text, findings and every `##` section in file order; old shapes fall back to markdown and no text is dropped; pure), `epicPage.js` (the epic page: status chip, progress bar and counts, In short block, facts grid, then each section in file order; a task's "after .n" is read from the board view's `pages`), `epicParts.js` (its lists: findings folded under a count line, the tasks table, the test plan grid and the folded Notes, Close audit and For the standard; opened rows kept in `S.epicOpen`; no DOM access, and the tasks table reads the open dropdown (`S.colMenu`) and the saved column choice), `projectPage.js` (the project page, opened from a project name in the left pane or shown for the one project selected with nothing chosen: header with the design doc's In short line, three cards, Waiting on you, the open epics in build order (waiting, the active epic and the order are the board view's `pages`; the page only draws them), a parked row and document links; `loadProjectPage` fetches the docs tree and the In short line into `S.docs.trees` and `S.pp` and redraws, the rest is pure), `chips.js` (`whoChip(owner, text)`: the You and Claude chips), `headline.js` (a long checklist title split into a heading and a spec for reading; the stored title stays whole), `ordering.js` (drag and keyboard moves), `listSort.js` (`clickSort`, `orderBy` and `nextRow`, the header-click sort and the arrow-key step the Contacts and Games lists share), `gameLists.js` (the Games tab's store and tracker kinds, stages and scales), `resize.js` (column widths), `scrollKeep.js` (each pane's scroll kept across a redraw, matched by its `data-scroll` key, the document, task, epic or project it shows, or else by place and title), `events.js` (listeners and live updates: an `EventSource` on `/api/events` reloads the page, held while the user types, drags or has a menu or form open), `app.js` (wires them); `style.css`, `marketing.css` (the Marketing view's rules, split out to keep each file under the 300-line guard) and `detail.css`. `epicProps.js` (the epic page's properties box, pure HTML: State, Deadline, After as controls posting to `.../set`, Created and Updated read only; `epicView.js` carries the change handler and no longer a Set Active button; `epicMove.js` exports the `ASK` texts it shares; `epicList.js` marks a passed deadline).
- `root.js`: `makeContacts` builds the contact book over `SqliteContacts` and `ProfileShelf` (handed to the CLI, with a file reader, and to the server); `makeFestivals` the festival book over the same `marketing.db` (handed to the CLI, the server and `Outreach`); `makeGames` builds the `GameCatalog` over `SqliteGames` and the contact book, on the same `MarketingDb`, and hands it to the CLI and the server; builds `Outreach` over the board and the contact book, subscribes it to the board's done facts and hands it to the Claude view, the CLI and the server; builds the change watcher (server only), the activity log and points the board's `record` at it, the Claude view over both, the settings file, one `makeBoardDb` per process (`BoardDb`, `ProjectList`, `BoardImport`, `SqliteBoard`, `BoardMigration`), the board over its `SqliteBoard`, the docs files and library, and hands the board to the CLI or the server.

The board in `board.db` (EPIC-035):

- `store/boardDb.js`: `BoardDb`, the one handle on `board.db` in the data folder, as `MarketingDb` is for `marketing.db`: opens on first use, `user_version` migrations, `atomic(fn)`, `close()`. Tables `epics` (project, id, status, place, closed, archived, text, updated, created, created_estimated, deadline), `tasks` (project, id, epic, position, title, done_when, the task file's fields, description) and `comments` (project, task, at, who, text), with CHECK constraints on state, owner, type and effort. On the first write of a local day it copies the file with `VACUUM INTO backups/board-YYYY-MM-DD.db` and keeps the newest 14; `restore(file)` copies the current file aside first. Clock injected. Schema v2 adds `ticked`, the checklist tick an archived task keeps; v4 adds the epic's `created` (filled for existing epics from the earliest task `created`, flagged `created_estimated`; null when it has no task) and `deadline`.
- `store/projectList.js`: `ProjectList`, the project list and settings the Board's source port carries: `projects`, `settings`, `saveSettings`, `addProject` (registers only), `setStarred`, `setKind`, `setMarketed`. Over `SettingsFile`.
- `store/sqliteBoard.js`: `SqliteBoard`, the Board's source port on `BoardDb`, with the methods and return shapes the domain was written against when the board was files, so the domain did not change. `load` returns `{epics, files, archivedIds}` built from rows: each epic is `parseEpic(text)` with the row's status, place and dates, its `lines` from task rows by `position`, `ticked` from the state. `epicDocument` gives the text with the Status, Closed and Archived lines put back and `path: null`. `setEpicHeader` with key Status sets the column. Delegates the project and settings methods to `ProjectList`; `addProject` imports through `BoardImport` when the folder has epic files, else creates the Bugs (rolling) epic; a registered project with no rows and epic files on disk is imported on first use (`#ensure`). `epicText`, `writeEpicText` and `importProject(project, epics, tasks, replace)` besides. A line's tick is the state (done ticked, open not), and an archived task's stored `ticked`. No worktree reading.
- `domain/epicText.js`: pure: `section(text, name)`, `replaceSection(text, name, body)`, `appendToSection(text, name, line)`; an unknown section is an error naming the ones there are. `EpicDesk` gains `text` and `setText` (a text holding a Status line is refused); `Board` keeps one-line delegates, since `board.js` is at its guard.
- `cli/epicCli.js`: `EpicCli`, `epic show`, `epic write` (text from standard input, which the root supplies as it supplies `readText`), `epic append` (at the top of Notes, newest first, else at the end) `epic status` (Planned or Active, through `setEpicHeader` with key Status) and `epic set <project>/<EPIC-nnn> key=value` (state, deadline, after, through `Board.setEpicProps`; a refusal exits 1). Its own module because `cli/cli.js` is at its guard; `Cli` hands the three on.
- `store/boardImport.js`: `BoardImport`, the read side of the board files projects used to hold, kept for import, check and `project add`: `load(project, {archived})` returns the same `{epics, files, archivedIds}` as `SqliteBoard.load` (each epic also carrying `text`, the file without its checklist and its Status, Closed and Archived lines) from the main checkout only, with its own folder scan, the first line of a repeated task id kept and the repeat left in the text; `hasEpicFiles(project)`. Read only. Over `SettingsFile`.
- `domain/boardMigration.js`: `BoardMigration`, over the files port (`BoardImport`), the board port (`SqliteBoard`) and a backups port (`BoardDb.restore`): `import(project, {replace})` builds tasks with `loadTasks` over the files, archived included (so the rule of 5f88026 holds), and hands them to `importProject`; `check(project)` runs `loadTasks` over both and returns one difference per epic, task and field; `restore(file)`. Pure over its ports.
- `cli/boardCli.js`: `BoardCli`, `board import <project> [--replace]`, `board check <project>` (exit 1 on any difference) and `board restore <file>`, over `BoardMigration`.
- `server/epicRoutes.js`: `GET` and `PUT /api/epics/<project>/<EPIC-nnn>/text` over the Board, and `POST .../status` and `POST .../set` ({state?, deadline?, after?} through `Board.setEpicProps`, returns {warning}, a refusal is a 409). `web/epicView.js` swaps Open file for Edit and shows "changed <date>" from the epic's `updated`.
- `root.js`: builds `BoardDb`, `ProjectList`, `BoardImport`, `SqliteBoard` and `BoardMigration`, and the Board over `SqliteBoard`. `ChangeWatcher` watches the data folder for board changes and each project's docs folder for docs, over `SettingsFile` only.

The media library (EPIC-039):

- `domain/media.js`: `MediaLibrary`, the facade the CLI and the server use for media, over a `MediaFolder` port and the project ids: `add(project, name, stream)` (async, gives `{ref, name, kind, markdown}`), `list(project)`, `locate(project, name)`, `location()` (`{folder, state}`), `setLocation(folder)` and `summary()` (the place with its counts); `uses(ref)`, `rename(ref, newName)` and `check(project)` (`{missing, unused, found, skipped}`) are handed to `MediaUses`. `MediaError` carries the status. Pure helpers: `cleanName`, `checkMediaName`, `fileKind(name)` (`picture`, `video`, `pdf`, `html`, `other`; the one list of extensions in `src/`), `mediaRefs(text)` (each reference with its place in the text; code blocks and spans left out) and `markdownFor(ref, name)`.
- `store/mediaFolder.js`: `MediaFolder`, the port on disk over `SettingsFile`: the folder's place (`mediaFolder` in the settings, else the default the root gives it) and its state (`empty`: no key and no folder; `ready`; `offline`: key set and folder gone), `list`, `add` (a hidden temp file in the project's folder, then a link to a free name, so no file is replaced), `rename` (never over another file), `locate`, `setRoot`.
- `domain/fileDesk.js`: `FileDesk`, what may be done with one file of a docs folder or the library, named as `{area: "docs" | "media", project, path}`: `resolve` gives its path on disk and its kind, `open` hands an HTML file to the opener and refuses every other kind, `reveal` shows any file. Over the `DocsLibrary`, the `MediaLibrary` and a `FileOpener` port; the kind is judged on the real path, after links.
- `store/fileOpener.js`: `FileOpener`, `real(path)`, `open(path)` and `reveal(path)` (`/usr/bin/open`, arguments as an array).
- `server/fileRoutes.js`: `FileRoutes`, the requests that are not JSON in and JSON out: `GET /files/media/...` and `GET /files/docs/...` (streamed, one byte range, HTML refused) and the raw upload `POST /api/media/<project>?name=`; `mediaRoutes(library, desk)` gives the JSON rows (`GET /api/media?project=`, `GET /api/media/uses?ref=`, `POST /api/media/rename`, `GET` and `PUT /api/media/location`, `open`, `reveal`). `HttpServer` takes `{library, desk}` as its last argument and hands both over. A request that cannot be read is a 400.
- `cli/mediaCli.js`: `MediaCli`, `media add`, `list`, `rename`, `check` and `location`, over `MediaLibrary`; the root gives it `openFile(path)`, since the CLI reads no files itself.
- `domain/mediaUses.js`: finds and replaces whole references in a text (`findRefs`, `replaceRefs`, `resolveName`, `placeLine`), and `MediaUses`, the uses, check and rename over three ports: the `MediaFolder`, `DocsFiles` (`search`, `read`, `write`) and `SqliteBoard` (`textUses`, `replaceText`, `restoreText`). A rename writes board.db in one transaction, then the documents, then the file, and puts back on a failure.
- `domain/boardExport.js`: `BoardExport`, `doit export`: `export(target, {project})` writes each project's docs folder, epics, tasks and library files as plain files, with every `media:` reference a relative link (`relativeLink`). Reads the board through `SqliteBoard` and `loadTasks` (no sweep) and the library through `MediaLibrary`; pure over its ports. It reads the versions port too and writes `versions.md` in each project that has a version, versions on or off.
- `store/exportFolder.js`: `ExportFolder`, its folder port: `check(target)` refuses a used folder or one in or around the data folder, the library or a project; `docsFiles(project)` (links followed only inside the docs folder); `write` through a temp folder beside the target, then a rename.
- `cli/exportCli.js`: `ExportCli`, `export <folder> [--project <id>]`, exit 1 when a file is missing. `cli/projectCli.js`: `ProjectCli`, `projects` and `project add|set`, apart from `cli.js` for its line guard. `root.js`: `makeExport`.
- `web/mediaView.js` (kinds, the missing-file box, the open and reveal clicks), `web/fileView.js` (one file in the document pane: its head and body; `docsView.openFile` puts it there), `web/mediaDrop.js` (drop and paste into a text box; its `uploadsDone` is what the three saves wait for) and `web/mediaList.js` (a project's Media list under its doc tree, folded and kept per browser). `fileView.js` also loads a library file's size and uses and holds Copy reference and the inline rename; `projectSettings.js` holds the Media library part.
- `web/keepMedia.js`: `draw(root, html)`, how `render.js` writes the panes: like `innerHTML`, but a block with a picture, video or PDF whose content and place are unchanged stays attached, so it keeps playing.
- `root.js`: `makeMedia` builds the library and its `MediaUses` over the same `SettingsFile` and the board's store, `makeFiles` the desk over docs, library and opener. `ChangeWatcher` also watches the library's folder and passes over its temp files.

Versions (EPIC-040; Design.md, section Versions):

- `domain/taskDesk.js`: `TaskDesk`, the Board's task writes, split out of `board.js`: `get`, `add`, `update`, `move` (via `TaskMover`), `comment`, `archive` and `write` (the task and its log line, which `EpicDesk` is handed for its moves). Over the source port; it holds the `DoneNotifier`.
- `domain/versionRules.js`: every version rule, pure, over plain versions, epics and tasks: numbers and types (`parseNumber`, `typeOf`, `compareNumbers`, `nextMinor`, `cutFrom`), what runs (`isRunning`, `holds`: a running minor or major, never a patch), `stateMove`, the question (`asks`), the warning's text (`lateWarning`), `outsiders` and `shipChecklist`.
- `domain/versionDesk.js`: `VersionDesk`, plans a version, moves it through its states, puts epics in and out, and guards other writes: `guardActive(project, epic)` throws when an epic outside the running version would be set Active, `guardTask(project, epic, task, answer)` asks about a task in a Stabilizing version. A question or refusal is an error with `status` 409 and, for a question, `ask` and `facts`. Over the board's source port and the versions port.
- `domain/versionView.js`: `versionView`, everything an interface shows of one version (progress, days left, what holds it, the checklist, the outsiders, the log), with `openTasksOf`, `featuresAdded` and `daysLeft`, which the desk uses too. Pure.
- `domain/versionLookup.js`: finding a version in a project's list, or refusing: `findVersion`, `unreleased`, `freeNumber`, `nextPlanned` and `freeMinor`. Pure; `VersionDesk` and `FixesDesk` share it.
- `domain/fixesDesk.js` (EPIC-042): `FixesDesk`, the epic `Fixes for <number>` of every version: `ensure` finds or makes it, `fill` does so for every unreleased version of a project, `renumber`, `drop` (with a removed version), `guardStays` (refuses parking and closing by hand), `file` (a quick fix, or an open task moved from another epic, in the version it picks) and `release` (moves open fixes on, closes the epic). The flag `epics.fixes` marks the epic, never its name.
- `domain/versionCommits.js` (EPIC-042): `versionCommits`, a version's commits grouped by epic with the rest apart, and `commitRange`, where they start and end, both pure; `readCommits` reads them through the `GitLog` port for `Board.versionCommits`.
- `store/gitLog.js` (EPIC-042): `GitLog`, the port that reads a project's labels, branches and commits with `git`. Read only.
- The four desks do not know each other. `Board` composes them and hands each the functions it needs: the guards to `EpicDesk` and `TaskDesk`; the epic moves, the adding of an epic and a task and the Fixes epic's part of a version's changes to `VersionDesk`; the adding and reopening of an epic and the reading, adding, writing and archiving of a task to `FixesDesk`, behind `Board.addFix`; for a release also the adding of a version, the logging on it and the closing of an epic, while `VersionDesk` is handed `release` itself.
- `store/sqliteVersions.js`: `SqliteVersions`, the versions port on `board.db`: the versions, which epic is in which (`epics.version`) and each version's log.
- `cli/versionCli.js`: `VersionCli`, `versions` and `version ...`, apart from `cli.js` for its line guard. `cli/fixCli.js`: `FixCli`, `doit fix`. `server/versionRoutes.js`: `/api/versions/<project>/...` over the Board; the page reads versions from `Board.view`, which gets them from `VersionDesk`.
- `web/versionList.js` (a project's versions in the left pane with their epics nested, No version, Released), `web/versionPage.js` (the version page in the Detail pane), `web/versionCommits.js` (its Commits block, fetched when the page opens), `web/versionDialogs.js` (the dialog frame, fix or new feature and the warning) and `web/versionStateDialogs.js` (the lock, stabilizing, going back and ship dialogs). `web/epicMove.js` also drops an epic on a version (`join`, asking through `versionDialogs.js`) and on No version (`leave`). Whether a project uses versions at all is a flag beside `marketed` (`versions: false`, no key is on), set by `Board.setProjectVersions` through `ProjectList`, `ProjectCli`, the project PATCH route and `web/projectSettings.js`; `VersionDesk` reads it: off, its guards do nothing, its list is empty and it refuses the rest.

## Class diagram

```mermaid
classDiagram
  class Board {
    +view(filter) View
    +list(filter) Task[]
    +setProjectKind(id, kind)
    +get(ref) Task
    +addTask(...)
    +setEpicHeader(project, epicId, key, value)
    +update(ref, changes)
    +move(ref, placement)
    +comment(ref, who, text)
    +addEpic(project, name)
    +addProject(...)
    +sweep()
    +sweepTasks() refs
    +closeEpic(project, epic, archived)
    +moveEpic(project, epic, to)
    +epicDocument(project, epic)
  }
  class ProjectRules { +waitingTasks(tasks) +activeEpic(epics, tasks) +buildOrder(epics) +blockers(tasks) +projectPage(epics, tasks) }
  class BoardView { +boardView(opts) }
  class ContactFacts { +contactFacts() +getFacts() +plain() +linkKey() +contactId() +day() }
  Board ..> BoardView
  BoardView ..> ProjectRules
  ContactBook ..> ContactFacts
  FestivalBook ..> ContactFacts
  class EpicDesk { +add() +setStatus() +setProps() +setHeader() +document() +close() +move() }
  Board --> EpicDesk
  EpicDesk --> EpicMoves
  class Ratings { +forGame(game, opts) +forGames(games) +of(contactId) }
  class Rating { +creatorProfile(games, today) +rate(input) +compareRatings(a, b) +checkTier(value) }
  class GameTypes { +parseGameTypes(text) +checkTypes(value, list) +typeWeight(type, profileTypes, list) }
  class GameTypeShelf { +list() }
  class ContactGroups { +groupOf(contact, profiles) +withGroup() +groupKeeps(filter) }
  Ratings --> ContactBook
  Ratings --> GameCatalog
  Ratings ..> Rating
  Rating ..> GameTypes
  GameCatalog --> GameTypeShelf : types port
  ContactBook ..> ContactGroups
  Outreach --> Ratings : ratings port
  ContactBook ..> Rating : checkTier
  OutreachPlan ..> Rating
  GameCatalog ..> GameTypes
  class RatingCli { +rating(pos, flags) +contactLines(id) }
  class RatingRoutes { +ratingRoutes(ratings) }
  Cli --> RatingCli
  ContactsCli --> RatingCli
  RatingCli --> Ratings
  HttpServer --> RatingRoutes
  RatingRoutes --> Ratings
  class ClaudeView { +panes(project) +morning() +note(topic, text) }
  class Outreach { +week() +addCampaign() +startCampaign() +setBrief() +suggest() +addContacts() +addContact() +taskDone(fact) }
  class OutreachPlan { +planWeek() +pickContacts() +outreachLines() }
  class CampaignCli { +campaign() +outreach() }
  class OutreachRoutes { +outreachRoutes(outreach) }
  class ActivityLog { +record(entries) +recent(project, limit) }
  class ActivityFile { +lines() +append(lines) +replace(lines) }
  class DocsLibrary { +locate(project, path) +tree(project, options) +read(project, path) +save(project, path, text) +linked(project, path) }
  class DocsFiles { +locate(id, path) +tree(id, options) +read(id, path) +write(id, path, text) +lastChange(id, path) +search() }
  class ContactBook { +list(filter) +get(id) +genres() +add(input) +update(id, changes) +setChannel(id, channel) +setFit(id, game, reason) +removeFit(id, game) +addTouch(id, touch) +profiles() +addProfile(project, kind) +saveProfile(project, input) +setProfile(project, changes) +addGame(id, game) +removeGame(id, title) +import(rows) +importCsv(text) }
  class FestivalBook { +festivals(filter) +upsertFestival(name, year, fields) +setFestivalState(id, state) }
  class EventMatch { +check(profile, festival) }
  class FestivalsCli { +festivals() +festival() }
  class ContactRoutes { +contactRoutes(book) }
  class FestivalRoutes { +festivalRoutes(book) }
  class ContactsCli { +contacts() +contact() +fit() +touch() +profiles() +profile() }
  class SqliteContacts { +all() +get(id) +insert(c) +update(id, c) +setFit() +removeFit() +addTouch() +setGame() +removeGame() }
  class ProfileShelf { +list() +has(game) +create(game, name) +createFor(project, kind?) +save(project, fields) }
  class GameCatalog { +list(filter) +get(title) +add(title) +set(title, changes) +setComp(title, game, reason) +removeComp(title, game) +tags() +types() }
  class GameEntries { +entryKey(title) +makeEntry(title) +checkEntry(changes, current) +estimates(entry) +compare(entry, profile) +entryFilter(filter) }
  class SqliteGames { +all() +get(key) +insert(entry) +update(key, entry) +setComp() +removeComp() }
  class GamesCli { +games() +game() }
  class GameRoutes { +gameRoutes(catalog) }
  class Mailroom { +templates() +draft() +drafts() +history(contact) +edit() +discard() +approveAndSend() +send() +sweep() +status() }
  class MarketingDb { +db() +atomic(fn) +close() }
  class SqliteDrafts { +all(filter) +get(id) +insert(d) +update(id, d) +remove(id) +sentOn(day) }
  class TemplateShelf { +list() +read(name) }
  class MailAccount { +read() account }
  class SmtpSender { +send(account, message) }
  class ImapMailbox { +session(account, fn) }
  class MailCli { +templates() +draft() +drafts() +mail() }
  class MailRoutes { +mailRoutes(mailroom) }
  class TaskEdit { +applyChanges(task, changes, now) }
  class TaskMover { +plan(task, tasks, placement) changes }
  class EpicMoves { +close() +move(project, epic, to) }
  class SqliteBoard { +projects() +addProject() +settings() +load(id) +writeTask() +addLine() +createEpic() +completeEpic() +parkEpic() +reopenEpic() +setEpicArchived() +setEpicDeadline() +setEpicHeader() +closedEpics() +epicDocument() +epicText() +writeEpicText() +importProject() +textUses() +replaceText(change) +restoreText(edits) }
  class ProjectList { +projects() +settings() +saveSettings() +addProject() +setStarred() +setKind() +setMarketed() }
  class BoardDb { +db() +atomic(fn) +restore(file) +close() }
  class BoardImport { +load(id, archived) +hasEpicFiles(id) }
  class BoardMigration { +import(project, replace) +check(project) +restore(file) }
  class EpicText { +section() +replaceSection() +appendToSection() }
  class EpicCli
  class BoardCli
  class EpicRoutes
  class SettingsFile
  class ChangeWatcher { +subscribe(listener) +close() }
  class Cli
  class HttpServer { +commit }
  class TaskDesk { +get() +add() +update() +move() +comment() +archive() +write() }
  class VersionDesk { +list() +show() +add() +set() +remove() +join() +leave() +setState() +later() +guardActive() +guardTask() }
  class VersionRules { +parseNumber() +typeOf() +stateMove() +asks() +lateWarning() +outsiders() +shipChecklist() }
  class SqliteVersions { +all(project) +insert() +update() +remove() +setEpicVersion() +log() +addLog() +atomic(fn) }
  class VersionCli { +versions() +version(pos, flags) }
  class VersionLookup { +findVersion() +unreleased() +freeNumber() +nextPlanned() +freeMinor() }
  class FixesDesk { +ensure() +fill() +renumber() +drop() +guardStays() +file() +release() }
  class VersionCommits { +readCommits() +versionCommits() +commitRange() }
  class GitLog { +refs(project) +commits(project, range) }
  class FixCli { +fix(pos, flags) }
  class VersionRoutes
  Board --> TaskDesk
  Board --> VersionDesk
  Board --> FixesDesk
  Board ..> VersionCommits
  Board --> GitLog : port
  FixesDesk ..> VersionLookup
  FixesDesk ..> VersionRules
  FixesDesk --> SqliteVersions : port
  FixesDesk --> SqliteBoard : port
  VersionDesk ..> VersionLookup
  VersionLookup ..> VersionRules
  VersionCommits ..> VersionRules
  Cli --> FixCli
  FixCli --> Board
  class VersionView { +versionView() +openTasksOf() +featuresAdded() +daysLeft() }
  VersionDesk ..> VersionRules
  VersionDesk ..> VersionView
  VersionView ..> VersionRules
  VersionDesk --> SqliteVersions : port
  VersionDesk --> SqliteBoard : port
  SqliteVersions --> BoardDb
  Cli --> VersionCli
  VersionCli --> Board
  HttpServer ..> VersionRoutes
  VersionRoutes --> Board
  TaskDesk --> TaskMover
  TaskDesk --> TaskEdit
  TaskDesk --> DoneNotifier
  TaskDesk --> SqliteBoard : port
  EpicMoves --> SqliteBoard : port
  EpicDesk ..> EpicText
  EpicDesk ..> EpicLimit
  Board ..> ActivityLog : record fn from root
  ActivityLog --> ActivityFile : port
  Board --> SqliteBoard : port
  SqliteBoard --> BoardDb
  SqliteBoard --> ProjectList
  SqliteBoard --> BoardImport : project add
  ProjectList --> SettingsFile
  BoardImport --> SettingsFile
  BoardMigration --> BoardImport : files port
  BoardMigration --> SqliteBoard : board port
  BoardMigration --> BoardDb : backups port
  Cli --> EpicCli
  EpicCli --> Board
  Cli --> BoardCli
  BoardCli --> BoardMigration
  HttpServer --> EpicRoutes
  EpicRoutes --> Board
  ContactBook --> SqliteContacts : port
  ContactBook --> ProfileShelf : port
  FestivalBook --> EventMatch
  FestivalBook --> SqliteContacts : port
  FestivalBook --> ProfileShelf : port
  ProfileShelf --> SettingsFile
  SqliteContacts --> MarketingDb
  SqliteDrafts --> MarketingDb
  GameCatalog --> SqliteGames : port
  GameCatalog --> ContactBook
  GameCatalog --> GameEntries
  SqliteGames --> MarketingDb
  Cli --> GamesCli
  GamesCli --> GameCatalog
  HttpServer --> GameRoutes
  GameRoutes --> GameCatalog
  TemplateShelf --> SettingsFile
  MailAccount --> SettingsFile
  Mailroom --> SqliteDrafts : port
  Mailroom --> ContactBook
  Mailroom --> TemplateShelf : port
  Mailroom --> MailAccount : port
  Mailroom --> SmtpSender : port
  Mailroom --> ImapMailbox : port
  Cli --> MailCli
  MailCli --> Mailroom
  HttpServer --> MailRoutes
  MailRoutes --> Mailroom
  Outreach --> Board
  Outreach --> ContactBook
  Outreach --> FestivalBook
  Outreach --> OutreachPlan
  Board ..> Outreach : taskDone facts via subscribe (from root)
  ClaudeView ..> Outreach : week port
  Cli --> CampaignCli
  CampaignCli --> Outreach
  HttpServer --> OutreachRoutes
  OutreachRoutes --> Outreach
  Cli --> Board
  Cli --> ClaudeView
  Cli --> ContactsCli
  ContactsCli --> ContactBook
  Cli --> FestivalsCli
  FestivalsCli --> FestivalBook
  HttpServer --> Board
  HttpServer --> DocsLibrary
  HttpServer --> ClaudeView
  HttpServer --> ContactRoutes
  ContactRoutes --> ContactBook
  HttpServer --> FestivalRoutes
  FestivalRoutes --> FestivalBook
  HttpServer ..> ChangeWatcher : changes port
  ChangeWatcher --> SettingsFile
  ChangeWatcher --> MediaFolder : library folder
  ClaudeView --> Board
  ClaudeView --> ActivityLog
  DocsLibrary --> Board
  DocsLibrary --> DocsFiles : port
  DocsFiles --> SettingsFile
  class MediaLibrary { +add(project, name, stream) +list(project) +locate(project, name) +location() +setLocation(folder) +summary() +uses(ref) +rename(ref, name) +check(project) }
  class MediaFolder { +root() +state() +list(project) +add(project, name, stream) +locate(project, name) +setRoot(folder) +rename(project, from, to) }
  class MediaUses { +uses(ref) +check(project) +rename(ref, name) }
  class FileDesk { +resolve(file) +open(file) +reveal(file) }
  class FileOpener { +real(path) +open(path) +reveal(path) }
  class FileRoutes { +handles(method, url) +handle(req, res, url) +mediaRoutes(library, desk) }
  class MediaCli { +media() }
  class BoardExport { +export(target, options) }
  class ExportFolder { +check(target) +docsFiles(project) +read(file) +write(dest, plan) }
  class ProjectCli { +projects() +project(pos, flags) }
  class ExportCli { +export() }
  MediaLibrary --> MediaFolder : port
  MediaLibrary ..> MediaUses
  MediaUses --> DocsFiles : search port
  MediaUses --> SqliteBoard : text port
  MediaFolder --> SettingsFile
  FileDesk --> MediaLibrary
  FileDesk --> DocsLibrary
  FileDesk --> FileOpener : port
  HttpServer --> FileRoutes
  FileRoutes --> FileDesk
  FileRoutes --> MediaLibrary
  Cli --> MediaCli
  MediaCli --> MediaLibrary
  Cli --> ExportCli
  Cli --> ProjectCli
  ProjectCli --> Board
  ExportCli --> BoardExport
  BoardExport --> MediaLibrary
  BoardExport --> SqliteBoard : board port
  BoardExport --> SqliteVersions : versions port
  BoardExport --> ExportFolder : port
  class DesktopMain { +whenReady() +showBoard() +showFailure(kind) }
  class ServerProcess { +start() +tick() +stop() +pid }
  class WindowState { +load(displays) +save(state) +saveSoon(getState) +saveNow(state) +fitToScreens(bounds, displays) }
  class BoardWindow { +boardWindowOptions() }
  class Links { +isBoardUrl(url, port) +isExternalUrl(url) }
  class Menu { +menuTemplate(name) }
  class Failure { +failureKind(startKind) +failureText(kind, log, path) }
  DesktopMain --> ServerProcess
  DesktopMain --> WindowState
  DesktopMain ..> BoardWindow
  DesktopMain ..> Links
  DesktopMain ..> Menu
  DesktopMain ..> Failure
  ServerProcess ..> HttpServer : HTTP and launcher scripts
```

## Known hubs

Files at their line guard in `test/structure.test.js`; split one before it grows: `domain/board.js` (under 200 lines), `cli/cli.js` (under 220), `web/marketingView.js` (under 220).

## Departures

| Where | What | Why | Until |
|---|---|---|---|
| `Board.view`, `Board.list` | A read sweeps first: it archives tasks past their deadline or retention, which writes `board.db` | Archiving is by date; the morning run (EPIC-004) sweeps only on weekdays while the desktop app is open, so a read still has to | A sweep that runs whenever the Mac is on |

## Design hooks

| Hook | Why the later iteration needs it |
|---|---|
| Task `source` field (where a task came from) | The Marketing epic marks fetched events and Reddit threads |
| Board API is read from disk on every request | The morning run writes through the CLI while the page is open; the page learns of it from `/api/events` and reloads |
