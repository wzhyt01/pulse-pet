'use strict';

/**
 * 心率数据层。
 *
 * 输出统一为 { bpm:number, ts:number, zone:0..4 }。
 * 目前只有模拟源；接真实设备（手环 / 胸带 / 手机中转）时，
 * 只要实现同样的 start(onSample) / stop() / setIntensity() 接口，
 * 在 main.js 里替换 new MockHeartRateSource(...) 即可，上层无需改动。
 */

// 依据「最大心率百分比」或「固定 BPM 边界」把心率映射到 5 个区间
function zoneOf(bpm, maxHeartRate, thresholds, boundaries) {
  if (Array.isArray(boundaries) && boundaries.length === 4) {
    let zone = 0;
    for (let i = 0; i < boundaries.length; i += 1) {
      if (bpm >= boundaries[i]) zone = i + 1;
    }
    return Math.min(zone, 4);
  }
  const pct = (bpm / maxHeartRate) * 100;
  let zone = 0;
  for (let i = 0; i < thresholds.length; i += 1) {
    if (pct >= thresholds[i]) zone = i + 1;
  }
  return Math.min(zone, 4);
}

class MockHeartRateSource {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.timer = null;
    this.onSample = null;
    this.bpm = 72;
    this.target = 72;
    this.phase = 0;
    this.spikeUntil = 0;
    this.spikeBoost = 0;
  }

  start(onSample) {
    this.stop();
    this.onSample = onSample;
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setIntensity() {
    // 强度直接从实时设置读取，无需另存
  }

  tick() {
    const settings = this.getSettings();
    const intensity = Math.max(0, Math.min(1, Number(settings.mockIntensity) || 0));
    const now = Date.now();
    this.phase += 0.11;

    // 基础目标心率：随「模拟强度」从 68 升到 165，叠加缓慢起伏与噪声
    const baseline = 68 + intensity * 97;
    const wave = Math.sin(this.phase * 0.35) * (6 + intensity * 10);
    const noise = (Math.random() - 0.5) * (3 + intensity * 7);

    // 偶发冲刺：高强度时更容易触发，模拟游戏里的团战/爆发
    if (now > this.spikeUntil && Math.random() < 0.015 + intensity * 0.05) {
      this.spikeBoost = 12 + Math.random() * (10 + intensity * 26);
      this.spikeUntil = now + 4000 + Math.random() * 6000;
    }
    if (now > this.spikeUntil) this.spikeBoost *= 0.9;

    this.target = baseline + wave + noise + this.spikeBoost;

    // 心率惯性：真实心率不会瞬间跳变
    this.bpm += (this.target - this.bpm) * 0.32;
    this.bpm = Math.max(52, Math.min(196, this.bpm));

    const bpm = Math.round(this.bpm);
    if (this.onSample) {
      this.onSample({
        bpm,
        ts: now,
        zone: zoneOf(bpm, settings.maxHeartRate, settings.zoneThresholds, settings.zoneBoundaries),
      });
    }
  }
}

module.exports = { MockHeartRateSource, zoneOf };
