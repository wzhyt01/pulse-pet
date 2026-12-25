'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULTS = {
  maxHeartRate: 195,
  zoneThresholds: [50, 60, 75, 88],
  zoneMode: 'percent',
  zoneBoundaries: [98, 117, 146, 172],
  zoneLabels: ['待机', '进入状态', '战斗中', '白热化', '爆表'],
  alertBpm: 165,
  soundAlert: true,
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
  specialKey: '',
  specialPadButton: '',
  transformKey: '',
  transformPadButton: '',
  mockIntensity: 0.35,
  petVisible: true,
  skin: 'builtin-cat',
  showKeycaps: true,
  showKeyLabels: false,
  keyboardLayout: 'basic',
  keyboardScale: 1,
  keyboardX: 0,
  keyboardY: 0,
  heartRateSource: 'mock',
  hyperateId: '',
  hyperateToken: '',
  analysisAlgorithm: 'default',
  restHeartRate: 60,
};

let filePath = null;
let data = {};

function init() {
  filePath = path.join(app.getPath('userData'), 'settings.json');
  try {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    data = {};
  }
  // 旧版本的使用场景配置已删除，避免历史值继续参与状态判断
  delete data.usageMode;
}

function get() {
  const merged = { ...DEFAULTS, ...data };
  merged.zoneThresholds = Array.isArray(data.zoneThresholds) && data.zoneThresholds.length === 4
    ? data.zoneThresholds.map(Number)
    : [...DEFAULTS.zoneThresholds];
  merged.zoneLabels = Array.isArray(data.zoneLabels) && data.zoneLabels.length === 5
    ? data.zoneLabels.map((label) => String(label ?? ''))
    : [...DEFAULTS.zoneLabels];
  merged.idleTimeout = Math.max(1, Math.min(300, Number(merged.idleTimeout) || DEFAULTS.idleTimeout));
  return merged;
}

function update(patch) {
  data = { ...data, ...patch };
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[store] 保存设置失败', err.message);
  }
  return get();
}

module.exports = { init, get, update, DEFAULTS };
