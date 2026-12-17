# EPIC-034: Mac app

In short: Doit opens as its own Mac app, an Electron window over the board, in place of a browser tab started by an AppleScript applet.
Why it exists: On 2026-12-17 Tabu asked for Doit to be an app of its own on the Mac, built with Electron. It replaces `launcher/Doit.applescript`, which opens the board in the default browser.

Status: Active
Design: Design.md, section Running it

## Findings

1. `[design]` **Doit runs as its own Mac app, on Electron** `Decided`
   - Seen: the applet starts the server and opens `http://localhost:4317` in the browser, where the board is one tab among many.
   - Decided: `Doit.app` is an Electron app. Electron is the project's first npm dependency, a devDependency in `package.json`. The app stays personal: no signing beyond ad-hoc, no auto-update, no installer.
2. `[design]` **The board shows in one window of its own** `Decided`
   - Decided: one window loads `http://localhost:4317/`, titled Doit, with context isolation on, Node integration off and no preload script. The page keeps talking to the server over HTTP and is not changed for the app.
3. `[design]` **The server stays a separate Node process** `Decided`
   - Cause: the server needs Node 24 for `node:sqlite`, and the restart after a commit replaces the server process.
   - Decided: the app starts and stops the server through `launcher/check-server.sh`, `start-server.sh` and `stop-server.sh`, as the applet does: a server on the current commit is used and left running at quit, one on another commit is replaced, none is started. A server the app started is stopped at quit. A server that the restart after a commit replaced is adopted, and the window reloads through the page's own event stream.
4. `[design]` **The app runs the checkout's code** `Decided`
   - Decided: `launcher/build.sh` copies Electron's own app bundle to `launcher/Doit.app`, names it Doit, gives it the logo and an entry that loads `desktop/main.js` from the project folder. A commit or a pull changes the app without a rebuild; only a new Electron version needs one. No packager dependency.
5. `[design]` **Links to other sites open in the browser** `Decided`
   - Decided: only pages on `http://localhost:4317` open in the window. Any other link, `mailto:` and every new-window request go to the default browser or mail app.
6. `[design]` **Mac menus and window behaviour** `Decided`
   - Decided: the standard app menu; Edit with undo, cut, copy, paste and select all, so text fields take the usual keys; View with Reload and zoom; Window. Closing the window hides it, a Dock click shows it again, Cmd-Q quits. The window keeps its size and place between launches in `window.json` in the data folder, moved back onto a screen when that screen is gone.
7. `[design]` **A server that fails is shown, not hidden** `Decided`
   - Decided: when the server does not answer within 20 seconds, or stops and no new one listens within 10, a dialog shows the last 15 lines of `server.log` and its path, then the app quits. Node missing gets its own message.
8. `[design]` **The applet retires** `Decided`
   - Decided: `launcher/Doit.applescript` is removed once the Electron app is built and checked. `npm start` still serves the board to a browser.

## Tasks

- [x] T-034.1 Architecture for the desktop module (done when: Architecture.md has a desktop/ row in Layers, a Modules entry for each desktop file and its classes in the class diagram, and test/boundaries.test.js names desktop/ in its rules.)
- [x] T-034.2 Electron dependency and the board window (done when: npm test passes with a test of the window options, and npm run desktop opens a window showing the board while npm start runs.)
- [x] T-034.3 The app starts, adopts and stops the server (done when: npm test passes with tests for a current server used and kept at quit, a stale one replaced, none started and stopped at quit, and a restarted one adopted.)
- [x] T-034.4 Outside links open in the browser, and the Mac menus (done when: npm test passes with tests that a localhost:4317 URL stays in the window, other http, https and mailto URLs go out, and the menu template has the Edit roles.)
- [x] T-034.5 Window size and place kept between launches (done when: npm test passes with tests for saved bounds read back, a missing or broken window.json giving the default, and bounds off every screen moved back onto the main one.)
- [x] T-034.6 A dialog shows the log when the server fails (done when: npm test passes with tests for the failure text in the three cases: no answer in 20 s, stopped, and Node missing.)
- [x] T-034.7 build.sh builds Doit.app from Electron and the applet goes (done when: launcher/build.sh prints Built, codesign --verify --deep launcher/Doit.app passes, its CFBundleName reads Doit, and npm test passes.)
- [ ] T-034.8 Check in play (done when: Every check is confirmed, or its failure is a task in this epic.)

## Test plan

- Batch A: T-034.1 to .4 (`Docs/Architecture.md`, `package.json`, `desktop/`, `test/`): development
- Batch B: T-034.5 to .7 (`desktop/`, `launcher/`, docs): development
- Performance: none
- Check in play: T-034.8

## Touches

Files a second epic running beside this one must not change.

- `package.json` and the new `package-lock.json`: the first dependency.
- `launcher/`: the build script and the applet's removal.

## Notes

Decisions and deviations, newest first.

- 2026-12-17: built in Speed mode by two batch-builder runs; deviations are comments on T-034.2 to .7. Names follow the task specs (`window.js`, `isBoardUrl`, `isExternalUrl`, `tick()`), not T-034.1's plan; Architecture.md follows the code. `WindowState` gained `saveSoon` and `saveNow`, `failure.js` gained `failureKind`. The Electron binary needed `node node_modules/electron/install.js` after `npm install`. `test/launcher.test.js` now tests `build.sh` instead of the applet.
- 2026-12-17: Tabu accepted findings 2 to 8 as proposed.
- 2026-12-17: planned. This epic only moves Doit into its own app; Tabu's other changes to how Doit works are planned apart.

## Close audit

Audit tests: 532 pass, 0 fail (2026-12-17). Diff read from `131d2df^` against Architecture.md and Core/03-Design.md.

- Fix now: the class diagram's desktop classes named the planned methods (`watch`, `routeLink`, `windowOptions`), not the built ones. Fixed in the close commit.
- Fix before release: `ServerProcess.tick()` does not watch a server the app found running, so finding 7's stopped dialog only covers a server it started. T-022.41.
- Fix before release: `fitToScreens` centres a lost window on the first listed display, not the primary one (finding 6). T-022.42.
- Deliberate: none. `desktop/` imports only `electron`, `node:` built-ins and itself; only `main.js` touches Electron.

## For the standard

nothing: the one rule this epic taught (architecture task and build specs share names) is Doit's planning detail, written in `Docs/ProjectStandards.md`.
