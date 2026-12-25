'use strict';

const path = require('path');
const fs = require('fs');
const {
  app, BrowserWindow, ipcMain, screen, dialog, Menu, shell, Tray, nativeImage,
} = require('electron');

const store = require('./store');
const { MockHeartRateSource, zoneOf } = require('./heart-rate');
const { RelayServer } = require('./relay-server');
const { HyperateClient } = require('./hyperate');
const analysis = require('./analysis');
const { InputHook } = require('./input-hook');
const { GameWatch } = require('./game-watch');
const { SessionStore } = require('./session');

const PET_BASE = { width: 380, height: 480 };
const PET_MARGIN = 24;

let petWin = null;
let panelWin = null;
let hotkeyRecording = false;
let reportWin = null;
let hrSource = null;
let relay = null;
let hyperate = null;
let hudWin = null;
let tray = null;
let bleStatus = { connected: false, name: '' };
let inputHook = null;
let gameWatch = null;
let sessionStore = null;
let idleTimer = null;
// 用户手动停止记录后，切源不再自动拉起
let recordingPaused = false;
let cursorTimer = null;
let petInteractive = false;
let quitting = false;

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

function broadcast(channel, payload) {
  [petWin, panelWin, reportWin, hudWin].forEach((win) => {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  });
}

function loadView(win, view) {
  // zoomFactor 是按 origin 共享的：任何窗口曾被缩放过，其它窗口都会跟着变。
  // 这里统一归位，缩放只由渲染进程的 CSS transform 负责。
  if (win.webContents.getZoomFactor() !== 1) win.webContents.setZoomFactor(1);
  win.webContents.on('did-finish-load', () => {
    if (win.webContents.getZoomFactor() !== 1) win.webContents.setZoomFactor(1);
  });
  if (isDev) {
    win.loadURL(`${process.env.VITE_DEV_SERVER_URL}?win=${view}`);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query: { win: view } });
  }
}

function physicalDisplays() {
  return screen.getAllDisplays().map((d) => ({
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
  }));
}

// 用户雪碧图皮肤放在 userData/skins；内置模板 A/B 已移除，仅保留经典小猫
function skinsDir() {
  return path.join(app.getPath('userData'), 'skins');
}

function builtinSkinsDir() {
  return path.join(__dirname, '..', 'skins');
}

function listSkins() {
  const list = [{ id: 'builtin-cat', name: '经典小猫', kind: 'builtin' }];
  const scan = (dir) => {
    try {
      if (!fs.existsSync(dir)) return;
      fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
        if (!entry.isDirectory() || list.some((item) => item.id === entry.name)) return;
        const manifestPath = path.join(dir, entry.name, 'manifest.json');
        if (!fs.existsSync(manifestPath)) return;
        try {
          const raw = fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, '');
          const manifest = JSON.parse(raw);
          // 方案 B（独立动图）暂时停用，保留原判断以便以后恢复：
          // const animated = manifest.type === 'animated';
          if (manifest.type === 'animated') return;
          if (!manifest.animations || typeof manifest.animations !== 'object') return;
          if (!manifest.frameWidth || !manifest.frameHeight) return;
          list.push({
            id: entry.name,
            name: manifest.name || entry.name,
            kind: 'sprite',
            manifest,
          });
        } catch (err) {
          console.warn('[skin] 读取皮肤失败', entry.name, err.message);
        }
      });
    } catch (err) {
      console.warn('[skin] 扫描皮肤目录失败', err.message);
    }
  };
  scan(skinsDir());
  // 内置模板 A/B 已移除；以后恢复时再启用：
  // scan(builtinSkinsDir());
  return list;
}

function petWindowSize() {
  const scale = store.get().petScale || 1;
  return {
    width: Math.round(PET_BASE.width * scale),
    height: Math.round(PET_BASE.height * scale),
    scale,
  };
}

function createPetWindow() {
  const { width, height } = petWindowSize();
  const area = screen.getPrimaryDisplay().workArea;
  petWin = new BrowserWindow({
    width,
    height,
    x: Math.round(area.x + area.width - width - PET_MARGIN),
    y: Math.round(area.y + area.height - height - PET_MARGIN),
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  petWin.setAlwaysOnTop(true, 'screen-saver');
  petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 默认整窗鼠标穿透，只有移到猫咪/HUD 上时才取消穿透
  petWin.setIgnoreMouseEvents(true, { forward: true });

  petWin.webContents.on('context-menu', () => {
    Menu.buildFromTemplate([
      { label: '打开控制面板', click: () => showPanel() },
      { label: '隐藏桌宠', click: () => togglePet(false) },
      { type: 'separator' },
      { label: '退出 PulsePet', click: () => app.quit() },
    ]).popup({ window: petWin });
  });

  petWin.once('ready-to-show', () => petWin.showInactive());
  petWin.on('closed', () => { petWin = null; });
  loadView(petWin, 'pet');
}

function showPanel() {
  if (panelWin && !panelWin.isDestroyed()) {
    panelWin.show();
    panelWin.focus();
    return;
  }
  panelWin = new BrowserWindow({
    width: 1020,
    height: 960,
    minWidth: 880,
    minHeight: 620,
    backgroundColor: '#0b0f17',
    autoHideMenuBar: true,
    title: 'PulsePet 控制面板',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  panelWin.once('ready-to-show', () => {
    panelWin.show();
    panelWin.focus();
  });
  // 关闭面板时只隐藏，保证 BLE 连接（渲染进程）不被销毁
  panelWin.on('close', (event) => {
    hotkeyRecording = false;
    if (!quitting) {
      event.preventDefault();
      panelWin.hide();
    }
  });
  panelWin.on('closed', () => {
    hotkeyRecording = false;
    panelWin = null;
  });
  loadView(panelWin, 'panel');
}

function showReport() {
  if (reportWin && !reportWin.isDestroyed()) {
    reportWin.show();
    reportWin.focus();
    return;
  }
  reportWin = new BrowserWindow({
    width: 1060,
    height: 760,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#0b0f17',
    autoHideMenuBar: true,
    title: 'PulsePet 对局报告',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  reportWin.once('ready-to-show', () => {
    reportWin.show();
    reportWin.focus();
  });
  reportWin.on('closed', () => { reportWin = null; });
  loadView(reportWin, 'report');
}

function applyPetScale() {
  if (!petWin || petWin.isDestroyed()) return;
  const { width, height } = petWindowSize();
  petWin.setSize(width, height);
  // 缩放由渲染进程用 CSS transform 完成；zoomFactor 是按 origin 共享的，会把面板也一起放大
  if (petWin.webContents.getZoomFactor() !== 1) petWin.webContents.setZoomFactor(1);
}

// 心率胶囊是独立窗口：可以单独调大小、单独拖位置，不会跟着桌宠动
// 窗口按最大倍率一次性开够，内容在窗口内缩放——透明窗口在 Windows 上改尺寸不可靠
const HUD_BASE = { width: 300, height: 80 };
const HUD_MAX_SCALE = 1.8;

function hudWindowSize() {
  return {
    width: Math.ceil(HUD_BASE.width * HUD_MAX_SCALE),
    height: Math.ceil(HUD_BASE.height * HUD_MAX_SCALE),
  };
}

function createHudWindow() {
  if (hudWin && !hudWin.isDestroyed()) return hudWin;
  const settings = store.get();
  if (settings.showHud === false) return null;
  const { width, height } = hudWindowSize();
  const area = screen.getPrimaryDisplay().workArea;
  const saved = { x: settings.hudX, y: settings.hudY };
  const hasSaved = Number.isFinite(saved.x) && Number.isFinite(saved.y);

  hudWin = new BrowserWindow({
    width,
    height,
    x: hasSaved ? saved.x : area.x + area.width - width - 28,
    y: hasSaved ? saved.y : area.y + Math.round(area.height * 0.42),
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  hudWin.setAlwaysOnTop(true, 'screen-saver');
  loadView(hudWin, 'hud');
  hudWin.once('ready-to-show', () => hudWin.show());
  hudWin.on('closed', () => { hudWin = null; });
  return hudWin;
}

function applyHudScale() {
  // 窗口尺寸固定为最大倍率，缩放完全交给渲染进程的 CSS transform
  if (!hudWin || hudWin.isDestroyed()) return;
  hudWin.webContents.send('settings:data', store.get());
}

function applyHudVisibility() {
  const show = store.get().showHud !== false;
  if (show) {
    if (!hudWin || hudWin.isDestroyed()) createHudWindow();
    else hudWin.show();
  } else if (hudWin && !hudWin.isDestroyed()) {
    hudWin.hide();
  }
}

function openSessionsDir() {
  if (!sessionStore) return false;
  try {
    const dir = sessionStore.dirPath();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
    return true;
  } catch {
    return false;
  }
}

// 托盘是隐藏/最小化之后唯一的入口：桌宠 skipTaskbar，没有它就找不回来了
function refreshTrayMenu() {
  if (!tray) return;
  const settings = store.get();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开控制面板', click: () => showPanel() },
    { label: '对局报告', click: () => showReport() },
    { type: 'separator' },
    {
      label: '显示桌宠',
      type: 'checkbox',
      checked: settings.petVisible !== false,
      click: (item) => togglePet(item.checked),
    },
    {
      label: '显示心率胶囊',
      type: 'checkbox',
      checked: settings.showHud !== false,
      click: (item) => {
        store.update({ showHud: item.checked });
        broadcast('settings:data', store.get());
        applyHudVisibility();
        refreshTrayMenu();
      },
    },
    { type: 'separator' },
    { label: '历史记录文件夹', click: () => openSessionsDir() },
    { label: '退出 PulsePet', click: () => app.quit() },
  ]));
}

function createTray() {
  if (tray) return tray;
  let icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  if (icon.isEmpty()) icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('PulsePet 心率桌宠');
  // 左键单击直接开面板
  tray.on('click', () => showPanel());
  refreshTrayMenu();
  return tray;
}

// 透明窗口默认整窗穿透；只有指针落在猫咪/HUD 上时才让窗口接收鼠标。
// 穿透状态下渲染进程收不到 mousemove，所以由主进程轮询光标位置再交给渲染进程做命中测试。
function setPetInteractive(next) {
  const value = Boolean(next);
  if (!petWin || petWin.isDestroyed() || value === petInteractive) return;
  petInteractive = value;
  petWin.setIgnoreMouseEvents(!value, { forward: true });
}

function startCursorWatch() {
  stopCursorWatch();
  let last = { x: -1, y: -1 };
  cursorTimer = setInterval(() => {
    if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) {
      setPetInteractive(false);
      return;
    }
    const point = screen.getCursorScreenPoint();
    const bounds = petWin.getBounds();
    const inside = point.x >= bounds.x && point.x < bounds.x + bounds.width
      && point.y >= bounds.y && point.y < bounds.y + bounds.height;
    if (!inside) {
      setPetInteractive(false);
      if (last.x !== -1) {
        last = { x: -1, y: -1 };
        petWin.webContents.send('pet:cursor', null);
      }
      return;
    }
    if (Math.abs(point.x - last.x) < 2 && Math.abs(point.y - last.y) < 2) return;
    last = { x: point.x, y: point.y };
    // 不再按倍率换算：渲染进程里内容用 CSS transform 缩放，鼠标坐标是窗口物理坐标
    petWin.webContents.send('pet:cursor', {
      x: point.x - bounds.x,
      y: point.y - bounds.y,
    });
  }, 70);
}

function stopCursorWatch() {
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = null;
}

function togglePet(visible) {
  const next = typeof visible === 'boolean' ? visible : !store.get().petVisible;
  store.update({ petVisible: next });
  broadcast('settings:data', store.get());
  refreshTrayMenu();
  if (!petWin || petWin.isDestroyed()) return next;
  if (next) petWin.showInactive();
  else {
    setPetInteractive(false);
    petWin.hide();
  }
  return next;
}

// 供分析算法使用的滚动窗口（最近 30 条样本）
const analysisWindow = [];

function handleSample(input) {
  const bpm = Math.round(Number(input && input.bpm));
  if (!Number.isFinite(bpm)) return;
  const settings = store.get();
  const ts = Date.now();

  analysisWindow.push({ bpm, ts });
  if (analysisWindow.length > 30) analysisWindow.shift();

  const annotation = analysis.analyze(analysisWindow, settings, settings.analysisAlgorithm);
  const sample = {
    bpm,
    ts,
    zone: zoneOf(bpm, settings.maxHeartRate, settings.zoneThresholds, settings.zoneBoundaries),
    stress: annotation.stress,
    emotion: annotation.emotion,
    scores: annotation.scores,
  };
  broadcast('hr:sample', sample);
  // 模拟数据只用于调试，不进记录
  if (sessionStore && settings.heartRateSource !== 'mock' && bpm > 0) sessionStore.add(sample);
}

/** 当前心率源是否真正连着设备/手机/云端 */
function sourceConnected() {
  const source = store.get().heartRateSource || 'mock';
  if (source === 'mock') return true;
  if (source === 'ble') return Boolean(bleStatus.connected);
  if (source === 'relay') {
    const state = relay ? relay.state() : null;
    return Boolean(state && state.clients > 0);
  }
  if (source === 'hyperate') {
    const state = hyperate ? hyperate.state() : null;
    return Boolean(state && state.running);
  }
  return false;
}

/** 未连接时把心率显示成 0，而不是停在最后一个值 */
function startIdleTick() {
  if (idleTimer) clearInterval(idleTimer);
  idleTimer = setInterval(() => {
    if (store.get().heartRateSource === 'mock') return;
    if (sourceConnected()) return;
    broadcast('hr:sample', { bpm: 0, ts: Date.now(), zone: 0, idle: true });
  }, 1000);
}

function sourceState() {  return {
    source: store.get().heartRateSource || 'mock',
    relay: relay ? relay.state() : { running: false, url: '', clients: 0 },
    ble: bleStatus,
    hyperate: hyperate ? hyperate.state() : { running: false, deviceId: '', error: '' },
  };
}

async function applyHeartRateSource() {
  const source = store.get().heartRateSource || 'mock';

  if (source === 'mock') {
    if (hrSource) hrSource.start(handleSample);
  } else if (hrSource) {
    hrSource.stop();
  }

  if (source === 'relay') {
    // start() 是异步的，必须等监听成功后状态才是 running
    if (relay) await relay.start();
  } else if (relay) {
    relay.stop();
  }

  if (source === 'hyperate') {
    const settings = store.get();
    if (hyperate) hyperate.start(settings.hyperateId, settings.hyperateToken);
  } else if (hyperate) {
    hyperate.stop();
  }

  const state = sourceState();
  broadcast('hr:source', state);

  // 切到真实来源但设备还没连上时，立刻把心率归零，而不是停在上一来源的数值
  if (source !== 'mock' && !sourceConnected()) {
    broadcast('hr:sample', { bpm: 0, ts: Date.now(), zone: 0, idle: true });
  }

  // 真实来源自动开始记录；模拟数据不记录
  if (source !== 'mock') {
    if (!recordingPaused && sessionStore && !sessionStore.recording) {
      sessionStore.start();
      broadcast('session:state', sessionStore.state());
    }
  }
  startIdleTick();
  return state;
}

function handleGameState(state) {
  // 只在检测到游戏时切低占用/隐藏动画，不再联动记录（软件读不到对局开始结束）
  broadcast('game:state', state);
}

// Web Bluetooth：把扫描到的设备交给面板选择，而不是一发现就自动回调
// 注意：事件可能连续触发多次（设备陆续发现），空列表时绝不能回调，否则等于用户取消
let bleRequest = null;

function setupBluetooth() {
  const { session } = require('electron');
  try {
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(true));
    session.defaultSession.setPermissionCheckHandler(() => true);
  } catch (err) {
    console.warn('[ble] 权限初始化失败', err.message);
  }

  app.on('web-contents-created', (_event, contents) => {
    contents.on('select-bluetooth-device', (event, deviceList, callback) => {
      event.preventDefault();

      if (bleRequest) clearTimeout(bleRequest.timer);
      bleRequest = {
        callback,
        timer: setTimeout(() => {
          if (!bleRequest) return;
          const pending = bleRequest;
          bleRequest = null;
          pending.callback('');
          broadcast('ble:devices', []);
          console.log('[ble] 扫描超时，已取消');
        }, 30000),
      };

      // 同一设备会以多条广播返回，按 deviceId 去重；优先保留真实名称，命名的排前面
      const byId = new Map();
      deviceList.forEach((item) => {
        const named = Boolean(item.deviceName) && !item.deviceName.startsWith('未知或不支持');
        const existing = byId.get(item.deviceId);
        if (!existing) {
          byId.set(item.deviceId, {
            id: item.deviceId,
            name: item.deviceName || `未命名设备 ${item.deviceId.slice(0, 8)}`,
            named,
          });
        } else if (!existing.named && named) {
          existing.name = item.deviceName;
          existing.named = true;
        }
      });
      const devices = Array.from(byId.values())
        .sort((a, b) => Number(b.named) - Number(a.named) || a.name.localeCompare(b.name))
        .map((item) => ({ id: item.id, name: item.name }));
      broadcast('ble:devices', devices);    });
  });
}

function resolveBluetooth(deviceId) {
  if (!bleRequest) return false;
  clearTimeout(bleRequest.timer);
  const { callback } = bleRequest;
  bleRequest = null;
  callback(deviceId || '');
  broadcast('ble:devices', []);
  return true;
}

function registerIpc() {
  ipcMain.handle('settings:get', () => store.get());

  ipcMain.handle('settings:update', (_event, patch) => {
    const before = store.get();
    const next = store.update(patch || {});
    broadcast('settings:data', next);
    if (next.petScale !== before.petScale) applyPetScale();
    if (next.hudScale !== before.hudScale) applyHudScale();
    if (next.showHud !== before.showHud) {
      applyHudVisibility();
      refreshTrayMenu();
    }
    if (next.petVisible !== before.petVisible) togglePet(next.petVisible);
    if (next.heartRateSource !== before.heartRateSource) applyHeartRateSource();
    else if (next.heartRateSource === 'hyperate'
      && (next.hyperateId !== before.hyperateId || next.hyperateToken !== before.hyperateToken)) {
      applyHeartRateSource();
    }
    return next;
  });

  ipcMain.on('pet:hover', (_event, hovering) => setPetInteractive(hovering));

  // 拖动：桌宠和心率胶囊各自独立，谁被按住就移动谁
  let dragTimer = null;
  let dragTarget = null;
  ipcMain.on('pet:drag-start', (event) => {
    const target = BrowserWindow.fromWebContents(event.sender);
    if (!target || target.isDestroyed()) return;
    dragTarget = target;
    const start = screen.getCursorScreenPoint();
    const bounds = target.getBounds();
    const offset = { x: start.x - bounds.x, y: start.y - bounds.y };
    if (dragTimer) clearInterval(dragTimer);
    // 兜底：光标长时间不动就认为松手了，避免窗口一直粘着鼠标
    const begun = Date.now();
    let idleSince = Date.now();
    let lastPoint = start;
    dragTimer = setInterval(() => {
      if (!dragTarget || dragTarget.isDestroyed()) {
        clearInterval(dragTimer);
        dragTimer = null;
        return;
      }
      const point = screen.getCursorScreenPoint();
      if (Math.abs(point.x - lastPoint.x) > 1 || Math.abs(point.y - lastPoint.y) > 1) {
        lastPoint = point;
        idleSince = Date.now();
      } else if (Date.now() - idleSince > 1200 || Date.now() - begun > 15000) {
        clearInterval(dragTimer);
        dragTimer = null;
        dragTarget = null;
        return;
      }
      dragTarget.setPosition(Math.round(point.x - offset.x), Math.round(point.y - offset.y));
    }, 16);
  });
  ipcMain.on('pet:drag-end', () => {
    if (dragTimer) clearInterval(dragTimer);
    dragTimer = null;
    // 记住心率胶囊的位置
    if (dragTarget && hudWin && dragTarget === hudWin && !hudWin.isDestroyed()) {
      const bounds = hudWin.getBounds();
      store.update({ hudX: bounds.x, hudY: bounds.y });
    }
    dragTarget = null;
  });

  ipcMain.on('pet:toggle', (_event, visible) => togglePet(visible));
  ipcMain.on('input:hotkey-recording', (_event, recording) => {
    hotkeyRecording = Boolean(recording);
  });
  ipcMain.on('panel:open', () => showPanel());
  ipcMain.on('report:open', () => showReport());
  ipcMain.on('app:quit', () => app.quit());

  ipcMain.on('window:action', (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (action === 'minimize') win.minimize();
    if (action === 'close') win.close();
  });

  ipcMain.handle('session:start', () => {
    if (!sessionStore) return null;
    const state = sessionStore.start();
    recordingPaused = false;
    broadcast('session:state', state);
    return state;
  });

  ipcMain.handle('session:stop', () => {
    if (!sessionStore) return null;
    recordingPaused = true;
    const report = sessionStore.stop();
    // 停下来就落盘一份，避免下一次 start() 清空样本后丢数据
    sessionStore.exportHistory();
    broadcast('session:state', sessionStore.state());
    if (report) broadcast('report:data', report);
    return report;
  });

  // 从已记录的心率流水里截取任意时间段生成报告
  ipcMain.handle('session:range', (_event, fromTs, toTs) => {
    if (!sessionStore) return null;
    const report = sessionStore.reportRange(Number(fromTs), Number(toTs));
    if (report) broadcast('report:data', report);
    return report;
  });

  ipcMain.handle('sessions:open', () => openSessionsDir());

  ipcMain.handle('session:state', () => (sessionStore ? sessionStore.state() : null));

  ipcMain.handle('report:latest', () => (sessionStore ? sessionStore.latest : null));

  ipcMain.handle('hr:state', () => sourceState());

  ipcMain.handle('analysis:list', () => analysis.list());

  ipcMain.handle('analysis:reload', () => {
    analysis.reload();
    return analysis.list();
  });

  ipcMain.handle('analysis:open-folder', async () => {
    const dir = analysis.folderPath();
    analysis.reload();
    await shell.openPath(dir);
    return dir;
  });

  ipcMain.handle('hr:push', (_event, bpm) => {
    handleSample({ bpm });
    return true;
  });

  ipcMain.handle('hr:ble-status', (_event, status) => {
    bleStatus = {
      connected: Boolean(status && status.connected),
      name: (status && status.name) || '',
    };
    broadcast('hr:source', sourceState());
    return bleStatus;
  });

  ipcMain.on('ble:pick', (_event, deviceId) => resolveBluetooth(deviceId));
  ipcMain.on('ble:cancel', () => resolveBluetooth(''));

  ipcMain.handle('skins:list', () => listSkins());

  ipcMain.handle('skins:asset', (_event, skinId, file) => {
    try {
      if (typeof skinId !== 'string' || typeof file !== 'string') return null;
      if (file.includes('..') || skinId.includes('..')) return null;
      const bases = [path.join(skinsDir(), skinId), path.join(builtinSkinsDir(), skinId)];
      for (const base of bases) {
        const target = path.join(base, file);
        if (!target.startsWith(base) || !fs.existsSync(target)) continue;
        const buffer = fs.readFileSync(target);
        const ext = path.extname(target).slice(1).toLowerCase() || 'png';
        const mime = ext === 'jpg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
        return `data:${mime};base64,${buffer.toString('base64')}`;
      }
      return null;
    } catch {
      return null;
    }
  });

  ipcMain.on('skins:open-folder', () => {
    const dir = skinsDir();
    try {
      fs.mkdirSync(dir, { recursive: true });
      shell.openPath(dir);
    } catch (err) {
      console.warn('[skin] 打开皮肤目录失败', err.message);
    }
  });

  ipcMain.handle('report:export', async (event, format) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const report = sessionStore && sessionStore.latest;
    if (!win || !report) return { ok: false, reason: 'empty' };

    const stamp = new Date(report.startedAt).toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const isPng = format === 'png';
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: isPng ? '导出对局报告图片' : '导出对局数据',
      defaultPath: path.join(
        app.getPath('downloads'),
        `pulse-pet-${stamp}.${isPng ? 'png' : 'json'}`,
      ),
      filters: isPng
        ? [{ name: 'PNG 图片', extensions: ['png'] }]
        : [{ name: 'JSON 数据', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, reason: 'canceled' };

    try {
      if (isPng) {
        const image = await win.webContents.capturePage();
        require('fs').writeFileSync(filePath, image.toPNG());
      } else {
        require('fs').writeFileSync(filePath, JSON.stringify(report, null, 2), 'utf8');
      }
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    togglePet(true);
    showPanel();
  });

  app.whenReady().then(async () => {
    store.init();
    setupBluetooth();
    analysis.init(app.getPath('userData'));

    sessionStore = new SessionStore(app.getPath('userData'), store.get);

    createPetWindow();
    createHudWindow();
    createTray();
    startCursorWatch();

    hrSource = new MockHeartRateSource(store.get);
    relay = new RelayServer((bpm) => handleSample({ bpm }));
    relay.onChange = () => broadcast('hr:source', sourceState());
    hyperate = new HyperateClient((bpm) => handleSample({ bpm }));
    hyperate.onChange = () => broadcast('hr:source', sourceState());
    applyHeartRateSource();

    inputHook = new InputHook(broadcast, store.get, () => hotkeyRecording);
    if (!inputHook.start()) {
      console.warn('[main] 键鼠联动已降级：未加载全局监听');
    }

    gameWatch = new GameWatch(handleGameState, physicalDisplays);
    if (await gameWatch.init()) gameWatch.start();

    registerIpc();

    app.on('activate', () => {
      if (!petWin) createPetWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    quitting = true;
    // 退出前把本次心率流水落到 sessions 目录，供以后查看
    if (sessionStore) {
      if (sessionStore.recording) sessionStore.stop();
      sessionStore.exportHistory();
    }
    if (idleTimer) clearInterval(idleTimer);
    if (hrSource) hrSource.stop();
    if (relay) relay.stop();
    if (hyperate) hyperate.stop();
    if (inputHook) inputHook.stop();
    if (gameWatch) gameWatch.stop();
    stopCursorWatch();
  });
}




