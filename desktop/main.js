// Composition root of the Mac app: the only file that touches Electron.
import { app, BrowserWindow, Menu, shell } from 'electron';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { boardWindowOptions } from './window.js';
import { ServerProcess } from './serverProcess.js';
import { isBoardUrl, isExternalUrl } from './links.js';
import { menuTemplate } from './menu.js';

const port = process.env.DOIT_PORT || 4317;
const launcherDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'launcher');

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

let quitting = false;
let win = null;

function openOutside(url) {
  if (isExternalUrl(url)) shell.openExternal(url);
}

function showBoard() {
  win = new BrowserWindow(boardWindowOptions());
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
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(app.name)));
  const started = await server.start();
  if (!started.ok) {
    console.error(`Doit server did not start: ${started.kind}`);
    app.quit();
    return;
  }
  showBoard();
  setInterval(async () => {
    if ((await server.tick()) === 'stopped') app.quit();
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
