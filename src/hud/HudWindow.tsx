import { CSSProperties, useEffect, useState } from 'react';
import { Sample, Settings } from '../shared/types';
import { zoneLabelOf, zoneMeta } from '../shared/zones';
import { EMOTION_COLORS, EMOTION_LABELS } from '../shared/emotions';
import './hud.css';

const FALLBACK: Partial<Settings> = {
  zoneLabels: ['待机', '进入状态', '战斗中', '白热化', '爆表'],
  hudScale: 1,
  hudLayout: 'column',
  showHud: true,
  showSparkline: true,
};

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <svg className="hud-spark" viewBox="0 0 96 30" />;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const mid = (max + min) / 2;
  const span = Math.max(6, (max - min) / 2);
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 96;
      const y = 16 - ((value - mid) / span) * 11;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg className="hud-spark" viewBox="0 0 96 30">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * 独立的心率胶囊窗口：和桌宠分开，自己调大小、自己拖位置。
 */
export default function HudWindow() {
  const [settings, setSettings] = useState<Partial<Settings>>(FALLBACK);
  const [sample, setSample] = useState<Sample>({ bpm: 72, ts: Date.now(), zone: 0 });
  const [history, setHistory] = useState<number[]>([]);

  useEffect(() => {
    window.api.getSettings().then((next) => setSettings(next)).catch(() => {});
    const offs = [
      window.api.onSettings((next) => setSettings(next)),
      window.api.onSample((next) => {
        setSample(next);
        setHistory((prev) => [...prev.slice(-39), next.bpm]);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  // 松手 / 失焦就结束拖动，否则窗口会一直粘着光标
  useEffect(() => {
    const stop = () => window.api.petDragEnd();
    window.addEventListener('mouseup', stop);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
    };
  }, []);

  const meta = zoneMeta(sample.zone);
  const zoneText = zoneLabelOf(settings.zoneLabels, sample.zone);
  const scale = settings.hudScale || 1;

  const styleVars = {
    '--zone': meta.color,
    transform: `scale(${scale})`,
    transformOrigin: 'top left',
  } as CSSProperties;
  const layout = settings.hudLayout === 'row' ? 'row' : 'column';

  return (
    <div
      className={`hud-root ${layout}`}
      style={styleVars}
      title="按住拖动心率胶囊"
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        window.api.petDragStart();
      }}
    >
      <div className="hud-pill">
        <span className="hud-heart" aria-hidden>♥</span>
        <span className="hud-bpm">{sample.bpm}</span>
        <span className="hud-unit">BPM</span>
        <span className="hud-zone">{zoneText}</span>
        {sample.emotion && (
          <span className="hud-meta">
            <span className="hud-emotion" style={{ color: EMOTION_COLORS[sample.emotion] }}>
              {EMOTION_LABELS[sample.emotion]}
            </span>
            <span className="hud-stress">{Math.round(Number(sample.stress) || 0)}</span>
          </span>
        )}
      </div>
      {settings.showSparkline !== false && (
        <div className="hud-spark-box">
          <Sparkline values={history} color={meta.color} />
        </div>
      )}
    </div>
  );
}
