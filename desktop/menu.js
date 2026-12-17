// The Mac menus as Electron's template, so text fields take the usual keys. Pure.
export function menuTemplate(name = 'Doit') {
  return [
    { role: 'appMenu', label: name },
    { label: 'Edit', submenu: ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].map((role) => ({ role })) },
    {
      label: 'View',
      submenu: ['reload', 'forceReload', 'toggleDevTools', 'resetZoom', 'zoomIn', 'zoomOut', 'togglefullscreen']
        .map((role) => ({ role })),
    },
    { role: 'windowMenu' },
  ];
}
