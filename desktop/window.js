// The board window's BrowserWindow options. Pure, so tests need no Electron.
// `plugins` turns on the built-in PDF viewer.
export function boardWindowOptions() {
  return {
    title: 'Doit',
    width: 1280,
    height: 820,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true },
  };
}
