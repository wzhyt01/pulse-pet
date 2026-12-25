'use strict';

/**
 * 分析算法注册表。
 *
 * 算法负责把「心率序列」翻译成「压力值 + 情绪」，是本项目里最容易被替换的一环。
 * 内置一个可解释的简单实现；用户也可以自己写一个丢进算法目录，界面上就会出现。
 *
 * ===== 算法接口（写自己的算法照这个来）=====
 * 文件：<userData>/algorithms/xxx.js，CommonJS 导出：
 *
 *   module.exports = {
 *     id: 'my-algo',            // 唯一标识，别和内置的 default 重名
 *     name: '我的算法',          // 面板里显示的名字
 *     description: '一句话说明',  // 可选
 *     analyze(window, settings) {
 *       // window: 最近的样本数组，最后一条是最新样本
 *       //   [{ bpm: 128, ts: 1712345678901, ... }]，最多 30 条
 *       // settings: 当前设置（maxHeartRate / zoneThresholds / ...）
 *       // 返回：
 *       return {
 *         stress: 0,            // 0~100
 *         emotion: 'excited',   // excited | focus | tense | relaxed
 *         scores: { excited: 0.8, focus: 0.2, tense: 0.4, relaxed: 0.1 },
 *       };
 *     },
 *   };
 *
 * 抛异常不会影响主流程，会自动回退到内置算法。
 */

const fs = require('fs');
const path = require('path');

const EMOTIONS = ['excited', 'focus', 'tense', 'relaxed'];

const EMOTION_LABELS = {
  excited: '兴奋',
  focus: '专注',
  tense: '紧张',
  relaxed: '轻松',
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function mean(list) {
  if (!list.length) return 0;
  return list.reduce((sum, value) => sum + value, 0) / list.length;
}

function std(list) {
  if (list.length < 2) return 0;
  const avg = mean(list);
  return Math.sqrt(mean(list.map((value) => (value - avg) ** 2)));
}

/**
 * 内置算法：心率强度 + 心率波动 + 心率斜率。
 * 思路简单但可解释：
 *   - 强度：当前心率在「静息~最大」之间的位置，越高越紧张/兴奋
 *   - 波动：最近若干拍的标准差，越大越说明起伏剧烈（紧张）
 *   - 斜率：最近 5 拍的变化趋势，上升说明正在冲（兴奋），平稳偏低说明放松
 */
const builtinDefault = {
  id: 'default',
  name: '默认（心率强度 + 波动）',
  description: '按心率强度、短期波动和上升趋势推算压力与情绪，无需任何额外设备',
  builtin: true,
  analyze(window, settings) {
    const list = window && window.length ? window : [];
    if (!list.length) {
      return { stress: 0, emotion: 'relaxed', scores: { excited: 0, focus: 0, tense: 0, relaxed: 1 } };
    }

    const bpm = list[list.length - 1].bpm;
    const rest = Number(settings.restHeartRate) || 60;
    const max = Number(settings.maxHeartRate) || 195;
    const span = Math.max(1, max - rest);
    const intensity = clamp((bpm - rest) / span, 0, 1);

    const recent = list.slice(-12).map((item) => item.bpm);
    // 常见心率抖动在 1~3 拍，10 拍左右已经算剧烈
    const volatility = clamp(std(recent) / 10, 0, 1);

    const before = list.length >= 6 ? list[list.length - 6].bpm : bpm;
    const slope = clamp((bpm - before) / 12, -1, 1);

    const stress = Math.round(clamp(0.62 * intensity + 0.26 * volatility + 0.12 * Math.max(0, slope), 0, 1) * 100);

    // 情绪区分：上升陡峭 → 兴奋；高心率但上下乱跳 → 紧张；高心率且平稳 → 专注
    const rise = Math.max(0, slope);
    const scores = {
      excited: clamp(0.5 * intensity + 0.45 * rise, 0, 1),
      focus: clamp(0.6 * intensity * (1 - volatility * 0.8) + 0.18 * (1 - Math.abs(slope)), 0, 1),
      tense: clamp(0.45 * intensity + 0.45 * volatility - 0.25 * rise, 0, 1),
      relaxed: clamp(1 - intensity * 1.3, 0, 1),
    };

    let emotion = 'relaxed';
    let best = -1;
    EMOTIONS.forEach((id) => {
      if (scores[id] > best) {
        best = scores[id];
        emotion = id;
      }
    });

    return { stress, emotion, scores };
  },
};

const algorithms = new Map([[builtinDefault.id, builtinDefault]]);
let folder = '';

function normalize(candidate, file) {
  if (!candidate || typeof candidate !== 'object') return null;
  if (!candidate.id || typeof candidate.id !== 'string') return null;
  if (typeof candidate.analyze !== 'function') return null;
  return {
    id: candidate.id,
    name: candidate.name || candidate.id,
    description: candidate.description || `来自 ${path.basename(file)}`,
    builtin: false,
    analyze: candidate.analyze,
  };
}

function init(userDataDir) {
  folder = path.join(userDataDir, 'algorithms');
  try {
    fs.mkdirSync(folder, { recursive: true });
  } catch (err) {
    console.warn('[analysis] 算法目录创建失败', err.message);
  }
  reload();
}

function reload() {
  algorithms.forEach((_value, key) => {
    if (key !== builtinDefault.id) algorithms.delete(key);
  });
  if (!folder) return;
  let files = [];
  try {
    files = fs.readdirSync(folder).filter((name) => name.endsWith('.js'));
  } catch {
    return;
  }
  files.forEach((name) => {
    const full = path.join(folder, name);
    try {
      delete require.cache[require.resolve(full)];
      const loaded = normalize(require(full), full);
      if (loaded && loaded.id !== builtinDefault.id) algorithms.set(loaded.id, loaded);
    } catch (err) {
      console.warn(`[analysis] 算法 ${name} 加载失败：${err.message}`);
    }
  });
}

function list() {
  return Array.from(algorithms.values()).map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description || '',
    builtin: Boolean(item.builtin),
  }));
}

function get(id) {
  return algorithms.get(id) || builtinDefault;
}

/**
 * 用指定算法给窗口内最新样本打标。算法异常时回退到内置算法，保证数据流不断。
 */
function analyze(window, settings, id) {
  const algorithm = get(id);
  try {
    const result = algorithm.analyze(window, settings || {});
    const stress = clamp(Math.round(Number(result && result.stress) || 0), 0, 100);
    const emotion = EMOTIONS.includes(result && result.emotion) ? result.emotion : 'relaxed';
    const scores = {};
    EMOTIONS.forEach((key) => {
      const value = result && result.scores ? Number(result.scores[key]) : 0;
      scores[key] = Number.isFinite(value) ? clamp(Math.round(value * 100) / 100, 0, 1) : 0;
    });
    return { stress, emotion, scores };
  } catch (err) {
    if (!analyze.warned) {
      analyze.warned = true;
      console.warn(`[analysis] 算法 ${algorithm.id} 执行失败，已回退内置算法：${err.message}`);
    }
    return analyze(window, settings, builtinDefault.id);
  }
}

module.exports = {
  init,
  reload,
  list,
  get,
  analyze,
  EMOTIONS,
  EMOTION_LABELS,
  folderPath: () => folder,
};
