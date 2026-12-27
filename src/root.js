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
import { MediaLibrary } from "./domain/media.js";
import { MediaUses } from "./domain/mediaUses.js";
import { BoardExport } from "./domain/boardExport.js";
import { ExportFolder } from "./store/exportFolder.js";
import { MediaFolder } from "./store/mediaFolder.js";
import { FileOpener } from "./store/fileOpener.js";
import { FileDesk } from "./domain/fileDesk.js";
import { ClaudeView } from "./domain/claude.js";
import { Outreach } from "./domain/outreach.js";
import { Ratings } from "./domain/ratings.js";
import { DocsFiles } from "./store/docsFolder.js";
import { BoardDb } from "./store/boardDb.js";
import { ProjectList } from "./store/projectList.js";
import { SqliteBoard } from "./store/sqliteBoard.js";
import { SqliteVersions } from "./store/sqliteVersions.js";
import { GitLog } from "./store/gitLog.js";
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
import { ChangeWatcher } from "./store/changeWatcher.js";
import { Cli } from "./cli/cli.js";
import { HttpServer } from "./server/server.js";

const realHome = () => path.join(os.homedir(), "Library", "Application Support", "Doit");

export function dataDir() {
  return process.env.DOIT_HOME || realHome();
}

/** `~/Doit Library` for the real data folder only; any other (DOIT_HOME, tests) keeps its own `Library/`. */
export function defaultLibrary(home) {
  return path.resolve(home) === realHome() ? path.join(os.homedir(), "Doit Library") : path.join(path.resolve(home), "Library");
}

export function makeActivity({ home = dataDir(), now } = {}) {
  return new ActivityLog(new ActivityFile(home), now);
}

/** The board over `board.db` (`store`, by default its own), telling the activity log `log` (by default the one in `home`) every change it makes. */
export function makeBoard({ home = dataDir(), now, log = makeActivity({ home, now }), store = makeBoardDb({ home, now }) } = {}) {
  return new Board(store.source, now, (ref, what) => log.record({ ref, what }), store.versions, new GitLog());
}

/** The board in `board.db` (SqliteBoard over BoardImport) and the migration from the files into it; one per process. */
export function makeBoardDb({ home = dataDir(), now = () => new Date() } = {}) {
  const settings = new SettingsFile(home);
  const db = new BoardDb(home, now);
  const files = new BoardImport(settings);
  const source = new SqliteBoard(db, new ProjectList(settings), files);
  return { db, source, files, versions: new SqliteVersions(db), migration: new BoardMigration(files, source, db) };
}

export function makeDocs({ home = dataDir(), board }) {
  return new DocsLibrary(new DocsFiles(new SettingsFile(home)), board);
}

const makeMediaFolder = home => new MediaFolder(new SettingsFile(home), defaultLibrary(home));

/** The library; `source` is the board's store, whose texts hold references. */
export function makeMedia({ home = dataDir(), now, source = makeBoardDb({ home, now }).source } = {}) {
  const settings = new SettingsFile(home);
  const folder = makeMediaFolder(home);
  const projects = () => settings.read().projects.map(p => p.id);
  return new MediaLibrary(folder, projects, new MediaUses(folder, projects, new DocsFiles(settings), source));
}

/** `doit export`: reads board.db, the docs folders and the library, and writes only into its target. */
export function makeExport({ home = dataDir(), now, store = makeBoardDb({ home, now }) } = {}) {
  const { source, versions } = store;
  const settings = new SettingsFile(home);
  const library = makeMedia({ home, now, source });
  // The target may not be in any of these, or hold one.
  const own = () => [home, library.location().folder, ...settings.read().projects.flatMap(p => [p.path, path.join(p.path, p.docs)])];
  return new BoardExport(source, library, new ExportFolder(own), versions);
}

/** The library and the desk over it and the docs; `opener` replaces the Mac's own, for tests. */
export function makeFiles({ home = dataDir(), now, source, docs, opener = new FileOpener() }) {
  const library = makeMedia({ home, now, source });
  return { library, desk: new FileDesk(docs, library, opener) };
}

/** A file the CLI was given, as a stream; a missing path or a folder is refused before anything is read. */
export function openFile(file) {
  let fd;
  try { fd = fs.openSync(file, "r"); } catch (e) { throw new Error(e.code === "ENOENT" ? `No file ${file}` : `Cannot read ${file}: ${e.message}`); }
  if (!fs.fstatSync(fd).isFile()) {
    fs.closeSync(fd);
    throw new Error(`Not a file: ${file}`);
  }
  return fs.createReadStream(null, { fd });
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
  const store = makeBoardDb(options);
  const board = makeBoard({ ...options, log, store });
  const readText = file => fs.readFileSync(file, "utf8");
  const { book, festivals, mailroom, games, ratings } = makeMarketing(options);
  const outreach = makeOutreach({ board, book, festivals, ratings, now: options.now, home: options.home });
  const tools = { readStdin: options.readStdin || (() => fs.readFileSync(0, "utf8")), migration: store.migration, media: makeMedia({ ...options, source: store.source }), openFile, exporter: makeExport({ ...options, store }) };
  return new Cli(board, options.out || process.stdout, options.err || process.stderr, new ClaudeView(board, log, options.now, outreach), book, readText, mailroom, outreach, games, festivals, ratings, tools);
}

export function makeServer(options = {}) {
  const webDir = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "web");
  const log = makeActivity(options);
  const store = makeBoardDb(options);
  const board = makeBoard({ ...options, log, store });
  board.fillFixes();
  const home = options.home ?? dataDir();
  const changes = new ChangeWatcher(new SettingsFile(home), home, { media: makeMediaFolder(home) });
  const { book, festivals, mailroom, games, ratings } = makeMarketing({ ...options, home });
  const outreach = makeOutreach({ board, book, festivals, ratings, now: options.now, home });
  const docs = makeDocs({ home, board });
  return new HttpServer(board, webDir, options.commit ?? null, docs, new ClaudeView(board, log, options.now, outreach), changes, book, mailroom, outreach, games, festivals, ratings, makeFiles({ home, now: options.now, source: store.source, docs, opener: options.opener }));
}
