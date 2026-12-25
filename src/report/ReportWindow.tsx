import { useEffect, useRef, useState } from 'react';
import { Report, SessionState } from '../shared/types';
import { ZONES, formatClock, formatDuration, zoneLabelOf } from '../shared/zones';
import { EMOTION_COLORS, emotionLabel } from '../shared/emotions';
import './report.css';

const STRESS_COLORS: Record<string, string> = {
  轻度: '#5be49b',
  中度: '#ffb020',
  重度: '#ff5c7a',
};

const CHART = { width: 920, height: 280, left: 48, right: 20, top: 20, bottom: 32 };

function HeartChart({ report }: { report: Report }) {
  const points = report.timeline.length ? report.timeline : [{ t: 0, bpm: report.avg, zone: 0 }];
  const durationMs = Math.max(1000, report.endedAt - report.startedAt);
  const bpms = points.map((point) => point.bpm);
  const yMin = Math.max(40, Math.min(report.min, ...bpms) - 12);
  const yMax = Math.max(report.max, ...bpms) + 12;
  const innerW = CHART.width - CHART.left - CHART.right;
  const innerH = CHART.height - CHART.top - CHART.bottom;

  const x = (t: number) => CHART.left + (Math.min(t, durationMs) / durationMs) * innerW;
  const y = (bpm: number) => CHART.top + (1 - (bpm - yMin) / (yMax - yMin)) * innerH;

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.t).toFixed(1)} ${y(point.bpm).toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${x(durationMs).toFixed(1)} ${CHART.top + innerH} L ${CHART.left} ${CHART.top + innerH} Z`;

  const gridValues = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(yMin + (yMax - yMin) * ratio));
  const timeMarks = [0, 0.25, 0.5, 0.75, 1];
  const thresholdLines = report.zoneThresholds
    .map((pct, index) => ({
      bpm: Math.round((pct / 100) * report.maxHeartRate),
      color: ZONES[index + 1].color,
    }))
    .filter((item) => item.bpm > yMin && item.bpm < yMax);

  return (
    <svg className="heart-chart" viewBox={`0 0 ${CHART.width} ${CHART.height}`}>
      <defs>
        <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7d9c" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#ff7d9c" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {gridValues.map((value) => (
        <g key={value}>
          <line
            x1={CHART.left}
            x2={CHART.width - CHART.right}
            y1={y(value)}
            y2={y(value)}
            stroke="rgba(255,255,255,0.07)"
            strokeWidth="1"
          />
          <text x={CHART.left - 10} y={y(value) + 4} textAnchor="end" className="axis-text">{value}</text>
        </g>
      ))}

      {thresholdLines.map((item) => (
        <g key={item.bpm}>
          <line
            x1={CHART.left}
            x2={CHART.width - CHART.right}
            y1={y(item.bpm)}
            y2={y(item.bpm)}
            stroke={item.color}
            strokeWidth="1"
            strokeDasharray="5 6"
            opacity="0.5"
          />
          <text x={CHART.width - CHART.right - 4} y={y(item.bpm) - 5} textAnchor="end" className="axis-threshold" fill={item.color}>
            {item.bpm}
          </text>
        </g>
      ))}

      <path d={area} fill="url(#areaFill)" />
      <path d={line} fill="none" stroke="#ff7d9c" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />

      <circle cx={x(report.peakAtSec * 1000)} cy={y(report.max)} r="5" fill="#fff" stroke="#ff5c7a" strokeWidth="3" />
      <text x={x(report.peakAtSec * 1000)} y={y(report.max) - 12} textAnchor="middle" className="peak-text">
        峰值 {report.max}
      </text>

      {timeMarks.map((ratio) => (
        <text
          key={ratio}
          x={CHART.left + innerW * ratio}
          y={CHART.height - 10}
          textAnchor={ratio === 0 ? 'start' : ratio === 1 ? 'end' : 'middle'}
          className="axis-text"
        >
          {formatDuration(report.durationSec * ratio)}
        </text>
      ))}
    </svg>
  );
}

export default function ReportWindow() {
  const [report, setReport] = useState<Report | null>(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<SessionState | null>(null);
  const [fromSec, setFromSec] = useState(0);
  const [toSec, setToSec] = useState(0);
  // 用户拖动过滑块后，就不再跟着录制进度自动扩展
  const trimTouched = useRef(false);

  useEffect(() => {
    window.api.latestReport().then((next) => {
      setReport(next);
      setLoading(false);
    });
    const off = window.api.onReport(setReport);

    const applySession = (next: SessionState | null) => {
      setSession(next);
      if (!next || !next.startedAt || next.endedAt <= next.startedAt) return;
      if (trimTouched.current) return;
      setFromSec(0);
      setToSec(Math.round((next.endedAt - next.startedAt) / 1000));
    };
    window.api.sessionState().then(applySession);
    const offSession = window.api.onSession(applySession);

    return () => {
      off();
      offSession();
    };
  }, []);

  const totalSec = session && session.startedAt
    ? Math.max(0, Math.round((session.endedAt - session.startedAt) / 1000))
    : 0;
  const canTrim = totalSec >= 2 && session !== null;

  const trim = async (from = fromSec, to = toSec) => {
    if (!session || to - from < 2) {
      setStatus('请至少截取 2 秒');
      return;
    }
    const fromTs = session.startedAt + from * 1000;
    const toTs = session.startedAt + to * 1000;
    const next = await window.api.sessionRange(fromTs, toTs);
    if (next) {
      setReport(next);
      setStatus(`已截取 ${formatClock(fromTs)} - ${formatClock(toTs)} · ${formatDuration(to - from)}`);
    } else {
      setStatus('这段时间里没有有效采样，换一段再试');
    }
  };

  const resetTrim = () => {
    trimTouched.current = false;
    setFromSec(0);
    setToSec(totalSec);
  };

  const exportAs = async (format: 'png' | 'json') => {
    setStatus('正在导出…');
    const result = await window.api.exportReport(format);
    if (result.ok) setStatus(`已保存到 ${result.filePath}`);
    else if (result.reason === 'canceled') setStatus('已取消导出');
    else setStatus('导出失败，请重试');
  };

  useEffect(() => {
    if (!session?.recording) return undefined;
    const timer = window.setInterval(() => {
      window.api.sessionState().then((next) => {
        setSession(next);
        if (!trimTouched.current && next && next.endedAt > next.startedAt) {
          setToSec(Math.round((next.endedAt - next.startedAt) / 1000));
        }
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [session?.recording]);

  return (
    <div className="report-root">
      <header className="report-top">
        <div>
          <h1>对局报告</h1>
          <p>
            {report
              ? `${formatClock(report.startedAt)} · 时长 ${formatDuration(report.durationSec)}`
              : '暂无记录'}
          </p>
        </div>
        <div className="report-actions">
          {report && (
            <>
              <button className="btn" onClick={() => exportAs('png')}>导出图片</button>
              <button className="btn ghost" onClick={() => exportAs('json')}>导出数据</button>
            </>
          )}
          <button className="btn ghost" onClick={() => window.api.openPanel()}>控制面板</button>
        </div>
      </header>

      {session && canTrim && (
        <section className="card trim-card">
          <div className="card-head">
            <h2>截取时间段</h2>
            <span className="legend-note">
              本次记录 {formatClock(session.startedAt)} 起 · 共 {formatDuration(totalSec)}
            </span>
          </div>
          <div className="trim-row">
            <span className="trim-label">开始</span>
            <input
              type="range"
              min={0}
              max={Math.max(1, totalSec - 1)}
              step={1}
              value={fromSec}
              onChange={(event) => {
                trimTouched.current = true;
                setFromSec(Math.min(Number(event.target.value), toSec - 1));
              }}
            />
            <span className="trim-value">{formatClock(session.startedAt + fromSec * 1000)}</span>
          </div>
          <div className="trim-row">
            <span className="trim-label">结束</span>
            <input
              type="range"
              min={1}
              max={totalSec}
              step={1}
              value={toSec}
              onChange={(event) => {
                trimTouched.current = true;
                setToSec(Math.max(Number(event.target.value), fromSec + 1));
              }}
            />
            <span className="trim-value">{formatClock(session.startedAt + toSec * 1000)}</span>
          </div>
          <div className="trim-actions">
            <span className="trim-duration">截取 {formatDuration(Math.max(0, toSec - fromSec))}</span>
            <button className="btn" onClick={() => trim()}>生成报告</button>
            <button
              className="btn ghost"
              onClick={() => {
                resetTrim();
                trim(0, totalSec);
              }}
            >
              用整段
            </button>
          </div>
        </section>
      )}

      {loading ? (
        <div className="empty">读取中…</div>
      ) : !report ? (
        <div className="empty">
          <strong>还没有记录</strong>
          <span>软件打开后会自动记录心率；停止记录后可以在这里查看，也可以截取任意时间段生成报告。</span>
        </div>
      ) : (
        <>
          <section className="stat-row">
            <div className="stat">
              <span>平均心率</span>
              <strong>{report.avg}</strong>
              <em>BPM</em>
            </div>
            <div className="stat">
              <span>峰值心率</span>
              <strong style={{ color: '#ff8fa5' }}>{report.max}</strong>
              <em>第 {formatDuration(report.peakAtSec)}</em>
            </div>
            <div className="stat">
              <span>最低心率</span>
              <strong style={{ color: '#6ee7b7' }}>{report.min}</strong>
              <em>BPM</em>
            </div>
            <div className="stat">
              <span>记录时长</span>
              <strong>{formatDuration(report.durationSec)}</strong>
              <em>{report.timeline.length} 个采样点</em>
            </div>
            <div className="stat">
              <span>主要情绪</span>
              <strong style={{
                color: report.dominantEmotion
                  ? EMOTION_COLORS[report.dominantEmotion]
                  : ZONES[report.dominantZone].color,
              }}
              >
                {report.dominantEmotion
                  ? emotionLabel(report.dominantEmotion)
                  : zoneLabelOf(report.zoneLabels, report.dominantZone)}
              </strong>
              <em>
                {report.emotionStats
                  ? `${report.emotionStats.find((item) => item.id === report.dominantEmotion)?.percent ?? 0}% 时间`
                  : `${report.zoneStats[report.dominantZone].percent}% 时间`}
              </em>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>心率曲线</h2>
              <span className="legend-note">虚线为各区间阈值</span>
            </div>
            <HeartChart report={report} />
          </section>

          <section className="card">
            <div className="card-head">
              <h2>区间分布</h2>
              <span className="legend-note">按停留时间统计</span>
            </div>
            <div className="stack-bar">
              {report.zoneStats.map((stat) => (
                stat.percent > 0 && (
                  <span
                    key={stat.zone}
                    style={{ width: `${stat.percent}%`, background: ZONES[stat.zone].color }}
                    title={`${zoneLabelOf(report.zoneLabels, stat.zone)} ${stat.percent}%`}
                  />
                )
              ))}
            </div>
            <div className="zone-stats">
              {report.zoneStats.map((stat) => (
                <div key={stat.zone} className="zone-stat">
                  <span className="dot" style={{ background: ZONES[stat.zone].color }} />
                  <span className="name">{zoneLabelOf(report.zoneLabels, stat.zone)}</span>
                  <span className="bar">
                    <i style={{ width: `${stat.percent}%`, background: ZONES[stat.zone].color }} />
                  </span>
                  <span className="value">{stat.percent}%</span>
                  <span className="time">{formatDuration(stat.seconds)}</span>
                </div>
              ))}
            </div>
          </section>

          {report.emotionStats && (
            <section className="card">
              <div className="card-head">
                <h2>情绪分布</h2>
                <span className="legend-note">由分析算法逐秒判定</span>
              </div>
              <div className="stack-bar">
                {report.emotionStats.map((item) => (
                  item.percent > 0 && (
                    <span
                      key={item.id}
                      style={{ width: `${item.percent}%`, background: EMOTION_COLORS[item.id] }}
                      title={`${item.label} ${item.percent}%`}
                    />
                  )
                ))}
              </div>
              <div className="zone-stats">
                {report.emotionStats.map((item) => (
                  <div key={item.id} className="zone-stat">
                    <span className="dot" style={{ background: EMOTION_COLORS[item.id] }} />
                    <span className="name">{item.label}</span>
                    <span className="bar">
                      <i style={{ width: `${item.percent}%`, background: EMOTION_COLORS[item.id] }} />
                    </span>
                    <span className="value">{item.percent}%</span>
                    <span className="time">{formatDuration(item.seconds)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {report.stressBuckets && (
            <section className="card">
              <div className="card-head">
                <h2>压力分布</h2>
                <span className="legend-note">
                  均值 {report.stressAvg ?? 0} · 峰值 {report.stressPeak ?? 0}
                </span>
              </div>
              <div className="zone-stats">
                {report.stressBuckets.map((item) => (
                  <div key={item.label} className="zone-stat">
                    <span className="dot" style={{ background: STRESS_COLORS[item.label] || '#8b98ac' }} />
                    <span className="name">{item.label}</span>
                    <span className="bar">
                      <i
                        style={{ width: `${item.percent}%`, background: STRESS_COLORS[item.label] || '#8b98ac' }}
                      />
                    </span>
                    <span className="value">{item.percent}%</span>
                    <span className="time">{formatDuration(item.seconds)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {status && <div className="status">{status}</div>}
    </div>
  );
}
