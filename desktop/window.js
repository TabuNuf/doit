// The board window's BrowserWindow options. Pure, so tests need no Electron.
export function boardWindowOptions() {
  return {
    title: 'Doit',
    width: 1280,
    height: 820,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  };
}
