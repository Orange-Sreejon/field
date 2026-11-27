'use strict';

const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('node:path');
const blocker = require('./blocker');

/** @type {BrowserWindow | null} */
let win = null;

function send(command, arg) {
  if (win && !win.isDestroyed()) win.webContents.send('command', command, arg);
}

function buildMenu() {
  const cmd = (label, accelerator, command) => ({
    label,
    accelerator,
    click: () => send(command),
  });

  const template = [
    {
      label: 'File',
      submenu: [
        cmd('New Tab', 'CmdOrCtrl+T', 'new-tab'),
        cmd('Close Tab', 'CmdOrCtrl+W', 'close-tab'),
        cmd('Reopen Closed Tab', 'CmdOrCtrl+Shift+T', 'reopen-tab'),
        { type: 'separator' },
        { role: 'quit', label: 'Quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        cmd('Focus Address Field', 'CmdOrCtrl+L', 'focus-address'),
        { type: 'separator' },
        cmd('Reload', 'CmdOrCtrl+R', 'reload'),
        cmd('Back', 'Alt+Left', 'back'),
        cmd('Forward', 'Alt+Right', 'forward'),
        { type: 'separator' },
        cmd('Next Tab', 'Ctrl+Tab', 'next-tab'),
        cmd('Previous Tab', 'Ctrl+Shift+Tab', 'prev-tab'),
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Page Developer Tools' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 620,
    minHeight: 400,
    title: 'Field',
    backgroundColor: '#f5f5f3',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'chrome', 'index.html'));
  win.on('closed', () => {
    win = null;
  });
}

// A page asking for a new window (target=_blank, window.open) becomes a tab.
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;

  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) send('open-url', url);
    return { action: 'deny' };
  });

  // Nothing on the pages needs camera, mic, location or notifications.
  contents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

  contents.on('destroyed', () => blocker.forget(contents.id));

  contents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) console.error(`[page] ${message} (${sourceId}:${line})`);
  });
});

app.whenReady().then(() => {
  // Keep history and site data local and named, like the Mac app's own store.
  session.defaultSession.setUserAgent(
    session.defaultSession.getUserAgent().replace(/\sElectron\/\S+/, '')
  );
  blocker.install(session.defaultSession, app.getPath('userData'), {
    onChange: () => send('blocker-changed'),
  });
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
