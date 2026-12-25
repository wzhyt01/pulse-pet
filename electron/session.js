'use strict';

/**
 * 对局记录：按秒采样心率，结束后生成报告（均值/峰值/区间分布/曲线）。
 * 报告数据只保存在内存 + userData/last-report.json，是否导出由用户决定。
 */

const fs = require('fs');
const path = require('path');

const MAX_POINTS = 900;

class SessionStore {
  constructor(userDataDir, getSettings) {
    this.file = path.join(userDataDir, 'last-report.json');
    this.dir = path.join(userDataDir, 'sessions');
    this.getSettings = getSettings;
    this.recording = false;
    this.startedAt = 0;
    this.samples = [];
    this.latest = this.load();
  }

  load() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return null;
    }
  }

  state() {
    return {
      recording: this.recording,
      startedAt: this.startedAt,
      endedAt: this.startedAt && this.samples.length
        ? this.samples[this.samples.length - 1].t + this.startedAt
        : 0,
      elapsedSec: this.recording ? Math.round((Date.now() - this.startedAt) / 1000) : 0,
      sampleCount: this.samples.length,
    };
  }

  start() {
    if (this.recording) return this.state();
    this.recording = true;
    this.startedAt = Date.now();
    this.samples = [];
    return this.state();
  }

  add(sample) {
    if (!this.recording) return;
    this.samples.push({
      t: sample.ts - this.startedAt,
      bpm: sample.bpm,
      zone: sample.zone,
      stress: sample.stress,
      emotion: sample.emotion,
    });
  }

  stop() {
    if (!this.recording) return null;
    this.recording = false;
    const report = this.build();
    if (report) {
      this.latest = report;
      try {
        fs.writeFileSync(this.file, JSON.stringify(report), 'utf8');
      } catch (err) {
        console.warn('[session] 报告写入失败', err.message);
      }
    }
    return report;
  }

  /**
   * 从已记录的数据里截取任意时间段生成报告（不改动原始数据）
   */
  reportRange(fromTs, toTs) {
    if (!this.samples.length) return null;
    const base = this.startedAt;
    const subset = this.samples.filter((s) => s.t + base >= fromTs && s.t + base <= toTs);
    if (subset.length < 2) return null;
    const keepSamples = this.samples;
    const keepStart = this.startedAt;
    this.samples = subset.map((s) => ({ ...s, t: s.t + base - fromTs }));
    this.startedAt = fromTs;
    const report = this.build();
    this.samples = keepSamples;
    this.startedAt = keepStart;
    // 报告页当前展示/导出的就是这段截取结果
    if (report) this.latest = report;
    return report;
  }

  /**
   * 退出时把本次心率流水存到 sessions 目录，供以后查看
   */
  exportHistory() {
    if (!this.samples.length) return null;
    try {
      if (!fs.existsSync(this.dir)) fs.mkdirSync(this.dir, { recursive: true });
      const at = new Date(this.startedAt || Date.now());
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
      const jsonFile = path.join(this.dir, `hr-${stamp}.json`);
      const csvFile = path.join(this.dir, `hr-${stamp}.csv`);
      fs.writeFileSync(jsonFile, JSON.stringify({
        startedAt: this.startedAt,
        endedAt: this.startedAt + this.samples[this.samples.length - 1].t,
        samples: this.samples,
      }), 'utf8');
      const rows = ['offsetMs,bpm,zone,stress,emotion'];
      this.samples.forEach((s) => {
        rows.push([s.t, s.bpm, s.zone, s.stress ?? '', s.emotion ?? ''].join(','));
      });
      fs.writeFileSync(csvFile, rows.join('\n'), 'utf8');
      return jsonFile;
    } catch (err) {
      console.warn('[session] 历史记录写入失败', err.message);
      return null;
    }
  }

  dirPath() {
    return this.dir;
  }

  build() {
    if (!this.samples.length) return null;
    const settings = this.getSettings();
    const bpms = this.samples.map((s) => s.bpm);
    const avg = Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length);
    const max = Math.max(...bpms);
    const min = Math.min(...bpms);
    const peakSample = this.samples.find((s) => s.bpm === max);

    const zoneSeconds = [0, 0, 0, 0, 0];
    this.samples.forEach((s) => { zoneSeconds[s.zone] += 1; });
    const total = this.samples.length;
    const zoneStats = zoneSeconds.map((seconds, zone) => ({
      zone,
      seconds,
      percent: Math.round((seconds / total) * 1000) / 10,
    }));
    const dominantZone = zoneSeconds.indexOf(Math.max(...zoneSeconds));

    const step = Math.max(1, Math.ceil(this.samples.length / MAX_POINTS));
    const timeline = this.samples.filter((_, i) => i % step === 0);

    // ---- 压力 / 情绪分布（由分析算法逐条算出） ----
    const EMOTION_META = [
      { id: 'excited', label: '兴奋' },
      { id: 'focus', label: '专注' },
      { id: 'tense', label: '紧张' },
      { id: 'relaxed', label: '轻松' },
    ];
    const emotionSeconds = { excited: 0, focus: 0, tense: 0, relaxed: 0 };
    const stressBuckets = [
      { label: '轻度', min: 0, max: 34, seconds: 0 },
      { label: '中度', min: 34, max: 67, seconds: 0 },
      { label: '重度', min: 67, max: 101, seconds: 0 },
    ];
    const stressValues = [];
    this.samples.forEach((sample) => {
      if (emotionSeconds[sample.emotion] !== undefined) emotionSeconds[sample.emotion] += 1;
      const stress = Number(sample.stress);
      if (Number.isFinite(stress)) {
        stressValues.push(stress);
        const bucket = stressBuckets.find((item) => stress >= item.min && stress < item.max);
        if (bucket) bucket.seconds += 1;
      }
    });

    const sampleTotal = this.samples.length || 1;
    const emotionStats = EMOTION_META.map((meta) => ({
      id: meta.id,
      label: meta.label,
      seconds: emotionSeconds[meta.id],
      percent: Math.round((emotionSeconds[meta.id] / sampleTotal) * 1000) / 10,
    }));
    const dominantEmotion = emotionStats.reduce(
      (best, item) => (item.seconds > best.seconds ? item : best),
      emotionStats[0],
    );

    const stressAvg = stressValues.length
      ? Math.round(stressValues.reduce((a, b) => a + b, 0) / stressValues.length)
      : 0;
    const stressPeak = stressValues.length ? Math.max(...stressValues) : 0;
    const stressPeakSample = this.samples.find((sample) => Number(sample.stress) === stressPeak);

    // 结束时间取最后一个采样点，截取时间段时曲线的时间轴才不会变形
    const lastT = this.samples[this.samples.length - 1].t;

    return {
      id: String(this.startedAt),
      startedAt: this.startedAt,
      endedAt: this.startedAt + lastT,
      durationSec: Math.round(lastT / 1000),
      maxHeartRate: settings.maxHeartRate,
      zoneThresholds: settings.zoneThresholds,
      zoneLabels: settings.zoneLabels,
      algorithm: settings.analysisAlgorithm || 'default',
      avg,
      max,
      min,
      peakAtSec: peakSample ? Math.round(peakSample.t / 1000) : 0,
      dominantZone,
      zoneStats,
      emotionStats,
      dominantEmotion: dominantEmotion ? dominantEmotion.id : 'relaxed',
      stressAvg,
      stressPeak,
      stressPeakAtSec: stressPeakSample ? Math.round(stressPeakSample.t / 1000) : 0,
      stressBuckets: stressBuckets.map((item) => ({
        label: item.label,
        seconds: item.seconds,
        percent: Math.round((item.seconds / sampleTotal) * 1000) / 10,
      })),
      timeline,
    };
  }
}

module.exports = { SessionStore };
