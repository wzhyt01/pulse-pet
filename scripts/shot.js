'use strict';

// 开发期截图脚本：npm run shot
// 用假数据把三个窗口渲染出来，输出到系统临时目录，方便核对视觉与排版。

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const OUT = path.join(os.tmpdir(), 'pulsepet-shots');

const SETTINGS = {
  maxHeartRate: 195,
  zoneThresholds: [50, 60, 75, 88],
  zoneMode: 'percent',
  zoneBoundaries: [98, 117, 146, 172],
  zoneLabels: ['待机', '进入状态', '战斗中', '白热化', '爆表'],
  alertBpm: 165,
  soundAlert: false,
  petScale: 1,
  hudScale: 1,
  showHud: true,
  hudLayout: 'column',
  showSparkline: true,
  typingMotion: true,
  clickMotion: true,
  mouseFollow: true,
  gamepad: true,
  lowPowerInGame: true,
  idleMotion: true,
  idleTimeout: 45,
  specialKey: 'F8',
  specialPadButton: 'A',
  transformKey: '',
  transformPadButton: '',
  mockIntensity: 0.35,
  petVisible: true,
  skin: process.env.SHOT_SKIN || 'builtin-cat',
  showKeycaps: true,
  showKeyLabels: false,
  keyboardLayout: 'basic',
  keyboardScale: 1,
  keyboardX: 0,
  keyboardY: 0,
  heartRateSource: 'ble',
  hyperateId: '',
  hyperateToken: '',
  analysisAlgorithm: 'default',
  restHeartRate: 60,
};

const DURATION = 23 * 60;
const timeline = Array.from({ length: 240 }, (_, index) => {
  const t = (index / 239) * DURATION * 1000;
  const bpm = Math.round(
    96
    + Math.sin((index / 239) * Math.PI * 3.2) * 26
    + Math.sin((index / 239) * Math.PI * 11) * 9
    + (index > 150 && index < 185 ? 26 : 0),
  );
  const zone = bpm >= 172 ? 4 : bpm >= 146 ? 3 : bpm >= 117 ? 2 : bpm >= 97 ? 1 : 0;
  return { t, bpm, zone };
});

const REPORT = {
  id: '1',
  startedAt: Date.now() - DURATION * 1000,
  endedAt: Date.now(),
  durationSec: DURATION,
  maxHeartRate: 195,
  zoneThresholds: [50, 60, 75, 88],
  avg: 128,
  max: 174,
  min: 78,
  peakAtSec: 612,
  dominantZone: 2,
  zoneStats: [
    { zone: 0, seconds: 96, percent: 7 },
    { zone: 1, seconds: 384, percent: 27.8 },
    { zone: 2, seconds: 612, percent: 44.3 },
    { zone: 3, seconds: 246, percent: 17.8 },
    { zone: 4, seconds: 42, percent: 3.1 },
  ],
  algorithm: 'default',
  emotionStats: [
    { id: 'excited', label: '兴奋', seconds: 318, percent: 22.1 },
    { id: 'focus', label: '专注', seconds: 642, percent: 44.5 },
    { id: 'tense', label: '紧张', seconds: 187, percent: 13 },
    { id: 'relaxed', label: '轻松', seconds: 294, percent: 20.4 },
  ],
  dominantEmotion: 'focus',
  stressAvg: 54,
  stressPeak: 86,
  stressPeakAtSec: 704,
  stressBuckets: [
    { label: '轻度', seconds: 421, percent: 29.2 },
    { label: '中度', seconds: 712, percent: 49.4 },
    { label: '重度', seconds: 308, percent: 21.4 },
  ],
  timeline,
};

ipcMain.handle('settings:get', () => SETTINGS);
ipcMain.handle('settings:update', (_event, patch) => ({ ...SETTINGS, ...patch }));
ipcMain.handle('session:state', () => ({
  recording: false,
  startedAt: REPORT.startedAt,
  endedAt: REPORT.endedAt,
  elapsedSec: 0,
  sampleCount: 0,
}));
ipcMain.handle('report:latest', () => REPORT);
ipcMain.handle('report:export', () => ({ ok: false, reason: 'canceled' }));
ipcMain.handle('skins:list', () => {
  return [{ id: 'builtin-cat', name: '经典小猫', kind: 'builtin' }];
});
ipcMain.handle('skins:asset', (_event, skinId, file) => {
  try {
    const target = path.join(__dirname, '..', 'skins', skinId, file);
    const ext = path.extname(target).slice(1).toLowerCase();
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'gif' ? 'image/gif' : 'image/png';
    return `data:${mime};base64,${fs.readFileSync(target).toString('base64')}`;
  } catch {
    return null;
  }
});
ipcMain.handle('hr:state', () => ({
  source: 'ble',
  relay: { running: true, url: 'http://192.168.1.10:8765', clients: 0 },
  ble: { connected: true, name: 'Polar H10' },
  hyperate: { running: false, deviceId: '', error: '' },
}));
ipcMain.handle('analysis:list', () => [
  { id: 'default', name: '默认（心率强度 + 波动）', description: '内置', builtin: true },
  { id: 'demo', name: '示例：只用区间', description: '示例算法', builtin: false },
]);
ipcMain.handle('analysis:reload', () => []);
ipcMain.handle('analysis:open-folder', () => '');
ipcMain.handle('hr:push', () => true);
ipcMain.handle('hr:ble-status', (_event, status) => status);

async function capture(view, size, name, bpm) {
  const win = new BrowserWindow({
    width: size[0],
    height: size[1],
    show: false,
    backgroundColor: view === 'pet' ? '#1b2230' : '#0b0f17',
    frame: view !== 'pet',
    webPreferences: {
      preload: path.join(__dirname, '..', 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query: { win: view } });
  win.showInactive();
  await new Promise((resolve) => setTimeout(resolve, 700));

  if (bpm) {
    const zone = bpm >= 172 ? 4 : bpm >= 146 ? 3 : bpm >= 117 ? 2 : bpm >= 97 ? 1 : 0;
    for (let i = 0; i < 3; i += 1) {
      win.webContents.send('hr:sample', {
        bpm: bpm + i, ts: Date.now(), zone, stress: 72, emotion: 'excited',
      });
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  if (view === 'pet') {
    // 第一次键盘输入会触发模式回正；等回正结束后再截持续键盘状态
    win.webContents.send('input:key', { side: 'left', key: 'Q', source: 'keyboard' });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    win.webContents.send('input:key', { side: 'left', key: 'Q', source: 'keyboard' });
    win.webContents.send('input:key', { side: 'right', key: 'Space', source: 'keyboard' });
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (process.env.SHOT_DEBUG) {
      console.log(await win.webContents.executeJavaScript(`(() => {const root=document.querySelector('.game-keyboard');const design=document.querySelector('.game-keyboard-design');const r=root?.getBoundingClientRect();const d=design?.getBoundingClientRect();return {viewport:[innerWidth,innerHeight],root:r&&[r.x,r.y,r.width,r.height,r.bottom],design:d&&[d.x,d.y,d.width,d.height,d.bottom],style:root?.getAttribute('style')};})()`));
    }
  }

  if (view === 'panel') {
    for (let i = 0; i < 80; i += 1) {
      const value = Math.round(118 + Math.sin(i / 6) * 22 + Math.cos(i / 3) * 6);
      const zone = value >= 172 ? 4 : value >= 146 ? 3 : value >= 117 ? 2 : value >= 97 ? 1 : 0;
      win.webContents.send('hr:sample', { bpm: value, ts: Date.now() + i * 1000, zone });
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }

  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, name), image.toPNG());
  win.destroy();
}

app.on('window-all-closed', () => {
  // 截图过程中窗口会逐个销毁，这里阻止 Electron 默认退出
});

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await capture('pet', [380, 480], 'pet-calm.png', 78);
  await capture('pet', [380, 480], 'pet-excited.png', 136);
  await capture('pet', [380, 480], 'pet-panic.png', 178);
  await capture('panel', [1020, 930], 'panel.png');
  await capture('report', [1060, 800], 'report.png');
  console.log('截图已输出到', OUT);
  app.quit();
});




