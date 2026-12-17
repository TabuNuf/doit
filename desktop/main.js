// Composition root of the Mac app: the only file that touches Electron.
import { app, BrowserWindow } from 'electron';
import { boardWindowOptions } from './window.js';

const port = process.env.DOIT_PORT || 4317;

app.whenReady().then(() => {
  const win = new BrowserWindow(boardWindowOptions());
  win.loadURL(`http://localhost:${port}/`);
});

app.on('window-all-closed', () => app.quit());
