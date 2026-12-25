'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('api', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  onSettings: (cb) => subscribe('settings:data', cb),
  onSample: (cb) => subscribe('hr:sample', cb),
  onKey: (cb) => subscribe('input:key', cb),
  onMove: (cb) => subscribe('input:move', cb),
  onSpecial: (cb) => subscribe('input:special', cb),
  onTransform: (cb) => subscribe('input:transform', cb),
  setHotkeyRecording: (recording) => ipcRenderer.send('input:hotkey-recording', recording),
  onGame: (cb) => subscribe('game:state', cb),
  onSession: (cb) => subscribe('session:state', cb),
  onReport: (cb) => subscribe('report:data', cb),
  onCursor: (cb) => subscribe('pet:cursor', cb),

  petHover: (hovering) => ipcRenderer.send('pet:hover', hovering),
  togglePet: (visible) => ipcRenderer.send('pet:toggle', visible),
  openPanel: () => ipcRenderer.send('panel:open'),
  openReport: () => ipcRenderer.send('report:open'),
  quit: () => ipcRenderer.send('app:quit'),
  windowAction: (action) => ipcRenderer.send('window:action', action),

  sessionStart: () => ipcRenderer.invoke('session:start'),
  sessionStop: () => ipcRenderer.invoke('session:stop'),
  sessionState: () => ipcRenderer.invoke('session:state'),
  sessionRange: (fromTs, toTs) => ipcRenderer.invoke('session:range', fromTs, toTs),
  openSessions: () => ipcRenderer.invoke('sessions:open'),
  latestReport: () => ipcRenderer.invoke('report:latest'),
  exportReport: (format) => ipcRenderer.invoke('report:export', format),
  listSkins: () => ipcRenderer.invoke('skins:list'),
  skinAsset: (skinId, file) => ipcRenderer.invoke('skins:asset', skinId, file),
  openSkinFolder: () => ipcRenderer.send('skins:open-folder'),

  heartRateState: () => ipcRenderer.invoke('hr:state'),
  pushHeartRate: (bpm) => ipcRenderer.invoke('hr:push', bpm),
  setBleStatus: (status) => ipcRenderer.invoke('hr:ble-status', status),
  onHeartSource: (cb) => subscribe('hr:source', cb),
  onBleDevices: (cb) => subscribe('ble:devices', cb),
  pickBluetooth: (deviceId) => ipcRenderer.send('ble:pick', deviceId),
  cancelBluetooth: () => ipcRenderer.send('ble:cancel'),
  listAlgorithms: () => ipcRenderer.invoke('analysis:list'),
  reloadAlgorithms: () => ipcRenderer.invoke('analysis:reload'),
  openAlgorithmFolder: () => ipcRenderer.invoke('analysis:open-folder'),
  petDragStart: () => ipcRenderer.send('pet:drag-start'),
  petDragEnd: () => ipcRenderer.send('pet:drag-end'),
});
