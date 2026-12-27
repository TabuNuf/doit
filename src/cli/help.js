// The text of `doit help`, apart from the command table so cli.js stays small.

export const HELP = `doit: the task board, from the command line. Every command archives what is due first.

  doit projects                                   list projects
  doit project add <name> <folder> [--docs Docs]  register a project (imports its epic files, if it has any, into board.db)
  doit project set <id> kind=game|application|podcast   what the project is (kind= clears it); Marketing offers games, applications and podcasts
  doit project set <id> marketed=yes|no                 no: keep the kind but leave Marketing (+ Campaign, For lists, Overview, fit)
  doit project set <id> versions=yes|no                 no: one plain epic list and no freeze; the versions are kept. Refused while one runs
  doit epics <project>                            open epics with done/total, and the version each is in
  doit versions <project>                         the versions: number, state, days left, done/total
  doit version show <project> <number> [--json]   goal, target, where it is cut from, epics, open tasks, ship checklist and log
  doit version commits <project> <number>         its commits by epic, then those not in this version; git is only read
  doit version add <project> <number> [--goal text] [--target YYYY-MM-DD]   number is major.minor.patch
  doit version set <project> <number> key=value ...   keys: number goal target (an empty value clears goal or target)
  doit version join <project> <number> <EPIC-nnn> [--fix | --anyway "<reason>"]   puts the epic in the version
  doit version leave <project> <number> <EPIC-nnn>
  doit version state <project> <number> Planned|Locked|Stabilizing|Released [--join EPIC-nnn,...] [--wait EPIC-nnn,...] [--reason text]
  doit version remove <project> <number>          a Planned version only; its epics stay, in no version
           A lock, a step back, a release and --anyway are run only on Tabu's yes in chat. A question (fix or new feature, which epics join or wait, unmet ship checks) exits 1 with nothing written and names the flags that answer it.
  doit fix <project> "<title>" [--version <number>] [--type task] [--description text]   files a quick fix (a bug unless --type) in a version's Fixes epic
  doit fix <project> --from <T-id> [--version <number>]   moves an open task there; the old one is archived
           Without --version: the version that runs, else the lowest unreleased; with none, or versions off, the rolling bug epic. --fix and --anyway answer "fix or new feature?" as in doit add.
  doit epic add <project> <name> [--status Planned|Active|Parked]   (Active is held by the epic limit, as epic status)
  doit epic close <project> <EPIC-nnn>            archive the epic's completed tasks, leave open ones hidden, set it Done and completed
  doit epic show <project> <EPIC-nnn> [--section <name>]     the epic's text (no Status, Closed, Archived or checklist), or one section's body
  doit epic write <project> <EPIC-nnn> [--section <name>]    replaces the text, or one section's body, with standard input (a Status line is refused)
  doit epic append <project> <EPIC-nnn> <section> <text>     adds one line at the end of a section (under Notes: at the top, newest first)
  doit epic set <project>/<EPIC-nnn> key=value ...  keys: state (Planned|Active|Parked|Completed|Archived), deadline (YYYY-MM-DD or empty), after (EPIC-nnn or empty), version (a number, or empty for none; set alone, with --fix or --anyway "<reason>"); a refusal exits 1
  doit epic status <project> <EPIC-nnn> Planned|Active       sets an open epic's status (park or close it by moving it)
           Active is held by the epic limit. An epic counts while it is open, set Active or with a task done (whatever its status word), and has an open task other than a designer's test task.
           None counted: set. One: set, with a warning naming it, its open Claude tasks and its Decide: tasks (ask the designer's yes in chat). Two or more: refused, exit 1, nothing written; finish or park one. No flag overrides it.
  doit board import <project> [--replace]         moves the project's epic and task files into board.db (refuses a project that has rows without --replace; reads the files only)
  doit board check <project>                      compares the files with board.db, one line per difference, exit 1 when any
  doit board restore <file>                       puts a backup (data folder, backups/) in place of board.db; the replaced file is kept beside it
  doit media add <project> <file> [--name <name>]  copies the file into the media library and prints its Markdown reference (media:<project>/<file>)
  doit media list [<project>]                     the library's files: reference, type and size
  doit media rename <project>/<file> <name>       renames the file and every reference to it, and lists what changed (Standard/ is left)
  doit media check [<project>]                    references with no file (exit 1) and files nothing refers to
  doit export <folder> [--project <id>]           writes docs, epics, tasks and media as plain files with relative links into a new or empty folder (exit 1 when a file is missing)
  doit media location [<folder>]                  the library's folder and its state; with a folder (it must exist) points the library there, moving nothing
  doit list [--project p] [--epic EPIC-nnn] [--state open|active|backlog|done|archived] [--owner ai|human] [--json]  (open tasks of a parked, completed or archived epic only with --epic)
  doit show <project>/<T-id> [--json]
  doit add <project> <EPIC-nnn> <title> [--owner ai|human] [--type task|bug|test] [--done-when text]
           [--deadline YYYY-MM-DD] [--state todo|progress|backlog] [--description text] [--contact <id>]
           [--agent a] [--model m] [--effort low|medium|high|xhigh|max]
           [--fix | --anyway "<reason>"]   answers "fix or new feature?" in a Stabilizing version; --anyway only on Tabu's yes in chat
  doit set <project>/<T-id> key=value ...         keys: state owner type deadline rank title done-when description blocks contact agent model effort (an empty value clears; agent, model and effort are left out of plain show for owner human but stay in the file and in --json)
  doit comment <project>/<T-id> <text> [--as ai|human]   (default author: ai)
  doit keep <days>                                days a completed task stays before it is archived
  doit sweep                                      archive what is past its deadline or retention
  doit morning                                    sweep, then write the morning report to the activity log and print it
  doit log <name> <text>                          one line in the activity log under <name> (lower case, like festivals), for a scheduled run's summary

  doit contacts [--type t] [--fits <game>] [--contacted <game>] [--not-contacted <game>] [--no-about] [--genre g] [--status active|dormant|parked|archived] [--due] [--reach <n>] [--json]   one line per contact, due first; --reach n = at least n followers; --contacted/--not-contacted keep contacts with/without a touch for the game; --no-about keeps those with no about text yet
           [--scale <label>] [--relevant] [--irrelevant] [--parked] [--hidden] [--unresearched] [--all]   parked contacts are hidden unless --parked (only them), --all (everyone) or --status; people who cover no game of our scale, or whose every channel is dead, are hidden unless --hidden (only them, with the reason) or --all; --unresearched keeps those with no scales and no covered games; --relevant = has a fit or shares a scale with a game profile; --irrelevant = neither (who would be parked, read only); --scale keeps contacts covering that scale; with --parked, --due lists those whose review date (next) has come
  doit contacts import <file>                     import every column of the New Streamers CSV (email, channels, reach, genres, dates, Last Contact and BB1/BB2 as mail touches); re-import updates in place by email or channel
  doit contact show <id> [--json]
  doit contact add <name> --type a,b [--email] [--reach <followers>] [--genres a,b] [--about text] [--topic] [--notes] [--status] [--next YYYY-MM-DD] [--channels kind=url|followers|date,...] [--reddit url] [--scales a,b] [--scale_note text] [--checked YYYY-MM-DD]
  doit contact set <id> key=value ...             keys: name types topic email reach genres about notes status next channels channel reddit scales scale_note checked special (channels=kind=url|followers|date,... REPLACES the whole list; channel=kind=url|followers|date adds or updates one channel by url and keeps the rest, and may be given several times in one command; any other key given twice is an error and nothing is written)
           A channel is kind=url or kind=url|followers|date|dead, the date being when it was last active; a fourth part of dead marks the account dead (suspended, deleted) as of today, a date sets that day, alive clears it, and a dead channel stays on the contact and is shown as dead: youtube=https://youtube.com/@a|4.77M|2026-11-26 (followers as 12400, 12k or 1.2M; leave a part empty when unknown, twitch=https://twitch.tv/a||2026-11-20).
           Channel kinds: youtube twitch kick tiktok bluesky x instagram facebook reddit discord steam patreon podcast rumble website linktree. Status parked = not relevant to any game; next is then its review date.
           Scales (contact scales and a profile's scale): solo = made primarily by one developer, may still use purchased assets, freelancers or publishing support; indie = independent development, often a small team, not a precise measure of budget or team size;
           triple-i (III) = independently funded, ambitious scope or production values approaching AAA, the team may include developers from large studios; aa = mid-sized production between indie and AAA in budget, team size and scope, the boundary is informal;
           aaa = blockbuster scale, large budgets, teams and marketing. The labels describe production scale, funding, ownership or team structure, not quality, and a creator or game can carry several.
  doit contact game add <id> <title> --scale a,b --kind played|reviewed|streamed --date YYYY-MM-DD --source <url> [--genre a,b]   a game the creator played, reviewed or streamed; the date and a source URL (their own video, stream or post) are required, the same title again updates it
  doit contact game remove <id> <title>           drop a covered game
           Relevant = a fit, OR scales sharing a label with a game profile's scale, OR at least 3 distinct covered games whose scale shares a label with a profile's (same league); scale alone does not decide fit. --relevant prints why. doit contacts --parked --now-relevant lists parked contacts that became relevant (read only, nothing is unparked).
  doit fit <id> <game> <reason> [--tier t]        the contact fits a game (a profile's file name); --tier strong|good|long-shot sets the tier by hand, which wins over the computed one (none clears it)
  doit rating <game> [--tier t] [--limit n] [--json]   every shown person rated for a game profile, best first: tier, points (type 0-4, persona 0-3, comps 0-2), nearest persona, counted games; doit contact show prints one rating line per game
  doit fit <id> <game> --remove                   drop the contact's fit for that game
  doit touch <id> mail|reply|video [--game g] [--date YYYY-MM-DD]
  doit profiles                                   the game profiles contacts can fit, with each one's scale, types, persona names, next beat and any problems found in the file (Types:, Beat: lines and the ## Personas section are written by hand)
  doit profile add <project> [--kind k]           write <docs>/Marketing/Profile.md in the project; the game is its id, the kind the project's
  doit profile set <project> key=value ...        keys: scale (solo,indie,triple-i,aa,aaa; empty clears) types (one or two game types, a comma list) genres platforms stage release needs; the other fields stay

  doit games [--genre g] [--keyword k] [--scale s] [--stage s] [--store s] [--rating n] [--reviews n] [--covered n] [--comp <game>] [--similar <game>] [--no-facts] [--no-types] [--json]   the covered games, most covered first: genres, scale, rating, reviews, estimated sales (~ = from reviews x 30), contacts covering it, stores; --rating/--reviews/--covered = at least; --comp keeps games marked for that game profile; --similar those sharing a genre or keyword with it, most shared first; --no-facts those not yet checked; --no-types those with no type or a missing player-type score
  doit game-types [--json]                        the fixed list of game types with each one's neighbours (GameTypes.md in the marketing project's docs)
  doit game show <title> [--json]                 one entry with links, estimates, comps and who covered it
  doit game add <title>                           an entry with nothing filled (covering a game by a contact creates one too)
  doit game set <title> key=value ...             keys: developer publisher release stage platforms description hook look team dev_time festivals early_access worked notes genres keywords modes types (one or two from doit game-types) achiever explorer socialiser killer pressure creation (0 to 3) scale (solo,indie,triple-i,aa,aaa) price launch_price reviews sales revenue peak_players followers languages rating rating_label metacritic opencritic playtime sales_source demo sources checked, store=kind=url and tracker=kind=url (each may repeat, an empty url removes the kind), stores=kind=url,... and trackers=... (replace all); an empty value clears a key; counts read 12400, 12k or 1.2M; rating 0 to 100; sales and revenue need sales_source (a tracker kind or a URL)
           Stores: steam epic gog itch playstation xbox switch appstore googleplay humble other. Trackers: gamalytic steamdb vgchartz steamspy steamcharts metacritic opencritic howlongtobeat igdb other. Stage: unreleased demo early-access released. The title is every word before the first key=value.
  doit game comp <title> <game> <reason>          mark the entry as a comp of a game profile, with a one-line reason
  doit game comp <title> <game> --remove          drop the mark

  doit festivals [--fits <game>] [--deadline-within <days>] [--state s] [--json]   festivals and conferences by deadline with days left; past ones hidden unless --state past; --fits keeps those matching the game's profile (and not past their deadline), --deadline-within n those due in n days
  doit festival upsert <name> --year <yyyy> [--type festival,conference] [--topic] [--starts d] [--ends d] [--deadline d] [--cost] [--where steam|epic|gog|itch|physical|online]
           [--genres a,b] [--stages demo,...] [--platforms a,b] [--url] [--notes] [--state s]   add, or update the one of that name and year; fields not given stay
  doit festival set <id> state=watching|applied|accepted|declined|past

  doit templates                                  the mail templates (Templates/ in the marketing docs)
  doit campaign add <project> <name> [--game <game[,game...]>] [--event <festival id|YYYY-MM-DD>] [--occasion o] [--goal t] [--change t] [--measure t] [--audience t] [--message t] [--ask t] [--channels t] [--starts d] [--ends d] [--budget t]   a campaign epic (Active) in the project for a game, application or podcast (the project itself when it has a kind, else --game names a profile); prints its id
  doit campaign contacts <project> <EPIC-nnn> [--limit n]   one "Reach out to" task per fitting contact (default 10), largest reach first
  doit campaign set <project> <EPIC-nnn> key=value ...   change the brief (occasion: release|demo|festival|update|sale|announcement|other; goal, change, measure, audience, message, ask, channels, starts, ends, budget), game=a,b or event=<festival id|date>; an empty value clears one
  doit campaign show <project> <EPIC-nnn> [--json]   the brief, games, event and done/total
  doit campaign suggest <project> <EPIC-nnn> [--limit n] [--json]   fitting contacts not on the campaign (id, name, reach, fit reason, last contacted about the game) and open fitting festivals
  doit outreach [--json]                          this week: contacts to reach, festival deadlines within 14 days, campaign steps
  doit draft add <contact id> --template <name> --game <game> --personal <text>   fill a template into a draft, print it
  doit draft show <id> [--json]
  doit drafts [--state draft|approved|sent|failed] [--json]
  doit mail sweep                                 file replies from contacts as touches and move them to Marketing
  (approving and sending a draft is done in the page, never here)

States: todo, progress, backlog, done, archived. "open" = todo + progress + backlog. Archived is never listed unless asked.`;
