// Sandboxed preload bridge: the renderer can ask the main process for a WCA
// scramble, read/write userData storage, and listen for updater status. No Node
// APIs are exposed to the page.

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cubesolver', {
  nextScramble: () => ipcRenderer.invoke('tnoodle:next-scramble'),

  loadLibraryProgress: () => ipcRenderer.invoke('library:load-progress'),
  saveLibraryProgress: (progress) => ipcRenderer.invoke('library:save-progress', progress),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  loadPreferences: () => ipcRenderer.invoke('preferences:load'),
  savePreferences: (preferences) => ipcRenderer.invoke('preferences:save', preferences),
  loadTimerData: () => ipcRenderer.invoke('timer:load'),
  saveTimerData: (timer) => ipcRenderer.invoke('timer:save', timer),
  loadUiState: () => ipcRenderer.invoke('ui:load'),
  saveUiState: (ui) => ipcRenderer.invoke('ui:save', ui),
  flushStorage: () => ipcRenderer.invoke('storage:flush'),

  getUpdateState: () => ipcRenderer.invoke('updater:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  restartAndInstall: () => ipcRenderer.invoke('updater:restart-and-install'),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, status) => {
      try {
        callback(status);
      } catch (err) {
        console.warn('Update status listener failed:', err);
      }
    };
    ipcRenderer.on('updater:status', listener);
    return () => ipcRenderer.removeListener('updater:status', listener);
  },
});
