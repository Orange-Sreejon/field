'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('search', {
  /** Receive app commands fired by menu accelerators (Ctrl+T, Ctrl+L, ...). */
  onCommand(callback) {
    ipcRenderer.on('command', (_event, name, arg) => callback(name, arg));
  },
});
