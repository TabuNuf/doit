// Composition root of the Mac app: the only file that touches Electron.
import { app, BrowserWindow, dialog, Menu, screen, shell } from 'electron';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { boardWindowOptions } from './window.js';
import { ServerProcess } from './serverProcess.js';
import { isBoardUrl, isExternalUrl } from './links.js';
import { menuTemplate } from './menu.js';
import { WindowState } from './windowState.js';
import { failureKind, failureText } from './failure.js';

const port = process.env.DOIT_PORT || 4317;
const launcherDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'launcher');
// The folder start-server.sh uses: server.log and window.json live there.
const dataDir = process.env.DOIT_HOME || join(homedir(), 'Library', 'Application Support', 'Doit');
const windowState = new WindowState({
  read: () => readFileSync(join(dataDir, 'window.json'), 'utf8'),
  write: (text) => { mkdirSync(dataDir, { recursive: true }); writeFileSync(join(dataDir, 'window.json'), text); },
  defaults: { width: boardWindowOptions().width, height: boardWindowOptions().height },
});

// Real ports for ServerProcess: the launcher scripts, lsof, signals.
function run(script) {
  return new Promise((resolve) => {
    execFile(join(launcherDir, script), (err, stdout) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout });
    });
  });
}
function listenerPid() {
  return new Promise((resolve) => {
    execFile('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], (err, out) => {
      resolve(err ? null : Number.parseInt(out.split('\n')[0], 10) || null);
    });
  });
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const server = new ServerProcess({
  run,
  listenerPid,
  alive,
  kill: (pid, sig) => { try { process.kill(pid, sig); } catch { /* already gone */ } },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
});

// Shows the server's log and quits: a failed server is never a blank window.
async function showFailure(kind) {
  const logPath = join(dataDir, 'server.log');
  let log = '';
  try { log = readFileSync(logPath, 'utf8'); } catch { /* no log yet */ }
  await dialog.showMessageBox({
    type: 'error',
    title: 'Doit',
    message: failureText(kind, log, logPath),
    buttons: ['OK'],
    defaultId: 0,
  });
  app.quit();
}

let quitting = false;
let win = null;

function openOutside(url) {
  if (isExternalUrl(url)) shell.openExternal(url);
}

function showBoard() {
  const saved = windowState.load(screen.getAllDisplays(), screen.getPrimaryDisplay());
  const { maximized, ...bounds } = saved;
  win = new BrowserWindow({ ...boardWindowOptions(), ...bounds });
  if (maximized) win.maximize();
  // The normal bounds, so a maximized window comes back to its old size.
  const current = () => ({ ...win.getNormalBounds(), maximized: win.isMaximized() });
  win.on('resize', () => windowState.saveSoon(current));
  win.on('move', () => windowState.saveSoon(current));
  win.loadURL(`http://localhost:${port}/`);
  win.webContents.on('will-navigate', (e, url) => {
    if (isBoardUrl(url, port)) return;
    e.preventDefault();
    openOutside(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  // Closing hides the window; the Dock icon or Cmd-Q decide what happens next.
  win.on('close', (e) => {
    windowState.saveNow(current());
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(app.name)));
  const started = await server.start();
  if (!started.ok) {
    await showFailure(failureKind(started.kind));
    return;
  }
  showBoard();
  let ticking = false;
  const timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    const state = await server.tick();
    if (state === 'stopped') {
      clearInterval(timer);
      await showFailure('stopped');
    }
    ticking = false;
  }, 5000);
});

app.on('activate', () => {
  if (win) win.show();
});
app.on('before-quit', (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  server.stop().finally(() => app.quit());
});
