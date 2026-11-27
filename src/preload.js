'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('search', {
  /** Receive app commands fired by menu accelerators (Ctrl+T, Ctrl+L, ...). */
  onCommand(callback) {
    ipcRenderer.on('command', (_event, name, arg) => callback(name, arg));
  },

  /** Fired when a tab's blocked count changes, so the sidebar can follow along. */
  onBlocked(callback) {
    ipcRenderer.on('blocker-changed', () => callback());
  },

  blocker: {
    /** What the blocker is doing for one tab: site, on/off, how much it stopped. */
    stats(webContentsId) {
      return ipcRenderer.invoke('blocker:stats', webContentsId);
    },
    /** Flip the switch for the site this tab is showing, then reload it. */
    toggle(webContentsId) {
      return ipcRenderer.invoke('blocker:toggle', webContentsId);
    },
  },
});
