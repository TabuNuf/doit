// Composition root: builds every module and hands the board to an interface.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Board } from "./domain/board.js";
import { ContactBook } from "./domain/contactBook.js";
import { FestivalBook } from "./domain/festivalBook.js";
import { GameCatalog } from "./domain/gameCatalog.js";
import { Mailroom } from "./domain/mailroom.js";
import { ActivityLog } from "./domain/activity.js";
import { DocsLibrary } from "./domain/docs.js";
import { ClaudeView } from "./domain/claude.js";
import { Outreach } from "./domain/outreach.js";
import { Ratings } from "./domain/ratings.js";
import { DocsFiles } from "./store/docsFolder.js";
import { FileSource } from "./store/source.js";
import { BoardDb } from "./store/boardDb.js";
import { ProjectList } from "./store/projectList.js";
import { SqliteBoard } from "./store/sqliteBoard.js";
import { BoardImport } from "./store/boardImport.js";
import { BoardMigration } from "./domain/boardMigration.js";
import { ActivityFile } from "./store/activityFile.js";
import { SettingsFile, marketingProjectOf } from "./store/settings.js";
import { MarketingDb } from "./store/marketingDb.js";
import { SqliteContacts } from "./store/sqliteContacts.js";
import { SqliteGames } from "./store/sqliteGames.js";
import { SqliteDrafts } from "./store/sqliteDrafts.js";
import { TemplateShelf } from "./store/templateShelf.js";
import { GameTypeShelf } from "./store/gameTypeShelf.js";
import { MailAccount } from "./store/mailAccount.js";
import { SmtpSender } from "./store/smtpSender.js";
import { ImapMailbox } from "./store/imapMailbox.js";
import { ProfileShelf } from "./store/profileShelf.js";
import { EpicWorktrees } from "./store/worktrees.js";
import { ChangeWatcher } from "./store/changeWatcher.js";
import { Cli } from "./cli/cli.js";
import { HttpServer } from "./server/server.js";

export function dataDir() {
  return process.env.DOIT_HOME || path.join(os.homedir(), "Library", "Application Support", "Doit");
}

export function makeActivity({ home = dataDir(), now } = {}) {
  return new ActivityLog(new ActivityFile(home), now);
}

/** The board, telling the activity log `log` (by default the one in `home`) every change it makes. */
export function makeBoard({ home = dataDir(), now, log = makeActivity({ home, now }) } = {}) {
  return new Board(new FileSource(new SettingsFile(home), new EpicWorktrees()), now, (ref, what) => log.record({ ref, what }));
}

/** The board in `board.db` (SqliteBoard over BoardImport) and the migration between the files and it; T-035.7 builds the Board over `source`. */
export function makeBoardDb({ home = dataDir(), now = () => new Date() } = {}) {
  const settings = new SettingsFile(home);
  const db = new BoardDb(home, now);
  const files = new BoardImport(settings);
  const source = new SqliteBoard(db, new ProjectList(settings), files);
  return { db, source, files, migration: new BoardMigration(files, source, db) };
}

export function makeDocs({ home = dataDir(), board }) {
  return new DocsLibrary(new DocsFiles(new SettingsFile(home)), board);
}

/** The contact book over `marketing.db` in `home` (or the given `db`) and the profiles of the marketing project. */
export function makeContacts({ home = dataDir(), now, db = new MarketingDb(home) } = {}) {
  return new ContactBook(new SqliteContacts(db), new ProfileShelf(new SettingsFile(home)), now);
}

/** The festival book over the same `marketing.db` and profiles as the contacts. */
export function makeFestivals({ home = dataDir(), now, db = new MarketingDb(home) } = {}) {
  return new FestivalBook(new SqliteContacts(db), new ProfileShelf(new SettingsFile(home)), now);
}

/** The mailroom over the same `db` and `book` as the contacts (one marketing.db handle per process).
 *  `ports` overrides account, sender, mailbox or random, for tests. */
export function makeMailroom({ home = dataDir(), now, db, book, ports = {} }) {
  const settings = new SettingsFile(home);
  return new Mailroom({
    drafts: new SqliteDrafts(db), book, templates: new TemplateShelf(settings), account: new MailAccount(settings),
    sender: new SmtpSender(), mailbox: new ImapMailbox(), now, ...ports,
  });
}

/** The games catalog over the same `db` and `book` as the contacts: entries from `marketing.db`, coverage and profiles from the book. */
export function makeGames({ db, book, home = dataDir() }) {
  return new GameCatalog(new SqliteGames(db), book, new GameTypeShelf(new SettingsFile(home)));
}

/** The contact book, the festival book, the mailroom, the games catalog and the ratings over the book and the catalog, sharing one `marketing.db`. */
export function makeMarketing(options = {}) {
  const home = options.home ?? dataDir();
  const db = new MarketingDb(home);
  const book = makeContacts({ ...options, home, db });
  const games = makeGames({ db, book, home });
  return { book, festivals: makeFestivals({ ...options, home, db }), mailroom: makeMailroom({ ...options, home, db, book }), games, ratings: new Ratings(book, games, options.now) };
}

/** Outreach over the board, the book and the festivals, listening for the board's done facts. */
export function makeOutreach({ board, book, festivals, ratings, now, home = dataDir() }) {
  const settings = new SettingsFile(home);
  const outreach = new Outreach(board, book, now, () => marketingProjectOf(settings.read()), festivals, ratings);
  board.subscribe(fact => outreach.taskDone(fact));
  return outreach;
}

export function makeCli(options = {}) {
  const log = makeActivity(options);
  const board = makeBoard({ ...options, log });
  const readText = file => fs.readFileSync(file, "utf8");
  const { book, festivals, mailroom, games, ratings } = makeMarketing(options);
  const outreach = makeOutreach({ board, book, festivals, ratings, now: options.now, home: options.home });
  const tools = { readStdin: options.readStdin || (() => fs.readFileSync(0, "utf8")), migration: makeBoardDb(options).migration };
  return new Cli(board, options.out || process.stdout, options.err || process.stderr, new ClaudeView(board, log, options.now, outreach), book, readText, mailroom, outreach, games, festivals, ratings, tools);
}

export function makeServer(options = {}) {
  const webDir = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "web");
  const log = makeActivity(options);
  const board = makeBoard({ ...options, log });
  const home = options.home ?? dataDir();
  const changes = new ChangeWatcher(new SettingsFile(home), new EpicWorktrees(), home);
  const { book, festivals, mailroom, games, ratings } = makeMarketing({ ...options, home });
  const outreach = makeOutreach({ board, book, festivals, ratings, now: options.now, home });
  return new HttpServer(board, webDir, options.commit ?? null, makeDocs({ home, board }), new ClaudeView(board, log, options.now, outreach), changes, book, mailroom, outreach, games, festivals, ratings);
}
