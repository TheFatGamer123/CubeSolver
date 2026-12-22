// Sandboxed preload bridge: the renderer can ask the main process for a WCA
// scramble, read/write userData storage, and listen for updater status. No Node
// APIs are exposed to the page.

'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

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
  loadTrainerData: () => ipcRenderer.invoke('trainer:load'),
  saveTrainerData: (trainer) => ipcRenderer.invoke('trainer:save', trainer),
  loadUiState: () => ipcRenderer.invoke('ui:load'),
  saveUiState: (ui) => ipcRenderer.invoke('ui:save', ui),
  flushStorage: () => ipcRenderer.invoke('storage:flush'),

  // Backgrounds: only basenames cross the bridge; main copies/deletes files.
  chooseBackground: (previous) => ipcRenderer.invoke('backgrounds:choose', { previous }),
  importBackgroundFile: (file, previous) => {
    let sourcePath = '';
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        sourcePath = webUtils.getPathForFile(file) || '';
      }
    } catch (err) {
      sourcePath = '';
    }
    if (!sourcePath) return Promise.resolve({ ok: false, error: 'Drop an image file from Explorer, or use Choose image.' });
    return ipcRenderer.invoke('backgrounds:import', { path: sourcePath, previous });
  },
  removeBackground: (name) => ipcRenderer.invoke('backgrounds:remove', name),
  openDataFolder: () => ipcRenderer.invoke('data:open-folder'),
  exportThemePreset: (payload) => ipcRenderer.invoke('preset:export', payload),
  importThemePreset: () => ipcRenderer.invoke('preset:import'),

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
