import { useEffect, useRef, useState } from 'react';
import {
  AnalysisAlgorithmInfo, GameState, HeartRateState, Report, Sample, SessionState, Settings, SkinInfo,
} from '../shared/types';
import { DEFAULT_ZONE_LABELS, ZONES, formatDuration, zoneLabelOf, zoneMeta } from '../shared/zones';
import { EMOTION_COLORS, emotionLabel } from '../shared/emotions';
import './panel.css';

const FALLBACK: Settings = {
  maxHeartRate: 195,
  zoneThresholds: [50, 60, 75, 88],
  zoneMode: 'percent',
  zoneBoundaries: [98, 117, 146, 172],
  zoneLabels: [...DEFAULT_ZONE_LABELS],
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

function LiveChart({ values, color }: { values: number[]; color: string }) {
  const width = 520;
  const height = 120;
  if (values.length < 2) {
    return <svg className="live-chart" viewBox={`0 0 ${width} ${height}`} />;
  }
  const max = Math.min(220, Math.max(...values) + 12);
  const min = Math.max(40, Math.min(...values) - 12);
  const span = Math.max(24, max - min);
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - 10 - ((value - min) / span) * (height - 20);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg className="live-chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id="liveFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polyline
        points={`0,${height} ${points.join(' ')} ${width},${height}`}
        fill="url(#liveFill)"
        stroke="none"
      />
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Switch({ label, hint, checked, onChange }: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="switch-row">
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        {hint && <span className="switch-hint">{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch-track" aria-hidden><span className="switch-thumb" /></span>
    </label>
  );
}

function Slider({ label, value, min, max, step, suffix, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="slider-row">
      <div className="slider-head">
        <span>{label}</span>
        <strong>{suffix === '%' ? `${Math.round(value * 100)}%` : `${value}${suffix}`}</strong>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

export default function PanelWindow() {
  const [settings, setSettings] = useState<Settings>(FALLBACK);
  const [sample, setSample] = useState<Sample>({ bpm: 72, ts: Date.now(), zone: 0 });
  const [history, setHistory] = useState<number[]>([]);
  const [game, setGame] = useState<GameState>({ active: false, title: '', process: '' });
  const [session, setSession] = useState<SessionState | null>(null);
  const [lastReport, setLastReport] = useState<Report | null>(null);
  const [toast, setToast] = useState('');
  const [thresholds, setThresholds] = useState<string[]>(['50', '60', '75', '88']);
  const [boundaries, setBoundaries] = useState<string[]>(['98', '117', '146', '172']);
  const [labels, setLabels] = useState<string[]>([...DEFAULT_ZONE_LABELS]);
  const [skins, setSkins] = useState<SkinInfo[]>([]);
  const [algorithms, setAlgorithms] = useState<AnalysisAlgorithmInfo[]>([]);
  const [hrOpen, setHrOpen] = useState(false);
  const [hudOpen, setHudOpen] = useState(false);
  const [specialOpen, setSpecialOpen] = useState(false);
  const [transformOpen, setTransformOpen] = useState(false);
  // const [keyAdjustOpen, setKeyAdjustOpen] = useState(false);
  const [recordingKey, setRecordingKey] = useState<'special' | 'transform' | null>(null);
  const [hrState, setHrState] = useState<HeartRateState | null>(null);
  const [bleConnecting, setBleConnecting] = useState(false);
  const [bleDevices, setBleDevices] = useState<{ id: string; name: string }[]>([]);
  const [scanning, setScanning] = useState(false);
  const [bleError, setBleError] = useState('');
  const chosenDevice = useRef<BluetoothDevice | null>(null);
  // 用户主动断开后，禁止自动重连把它拉回来
  const manualStop = useRef(false);

  const pendingRef = useRef<Partial<Settings>>({});
  // 关掉调试模式时，恢复到之前用的真实来源
  const lastRealSource = useRef<'ble' | 'relay' | 'hyperate'>('ble');
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.api.getSettings().then((next) => {
      setSettings(next);
      setThresholds(next.zoneThresholds.map(String));
      setBoundaries(next.zoneBoundaries.map(String));
      setLabels(next.zoneLabels);
    });
    window.api.sessionState().then(setSession);
    window.api.latestReport().then(setLastReport);
    window.api.listSkins().then(setSkins).catch(() => setSkins([]));
    window.api.listAlgorithms().then(setAlgorithms).catch(() => setAlgorithms([]));
    window.api.heartRateState().then(setHrState).catch(() => setHrState(null));
    const offs = [
      window.api.onBleDevices(setBleDevices),
      window.api.onHeartSource(setHrState),
      window.api.onSettings((next) => {
        setSettings(next);
        setThresholds(next.zoneThresholds.map(String));
        setBoundaries(next.zoneBoundaries.map(String));
        setLabels(next.zoneLabels);
      }),
      window.api.onSample((next) => {
        setSample(next);
        setHistory((prev) => [...prev.slice(-119), next.bpm]);
      }),
      window.api.onGame(setGame),
      window.api.onSession(setSession),
      window.api.onReport(setLastReport),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  useEffect(() => {
    if (!session?.recording) return undefined;
    const timer = window.setInterval(() => {
      window.api.sessionState().then(setSession);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session?.recording]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const patch = (next: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...next }));
    pendingRef.current = { ...pendingRef.current, ...next };
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const payload = pendingRef.current;
      pendingRef.current = {};
      window.api.updateSettings(payload);
    }, 120);
  };

  // 录制特殊动作或独立变身热键：键名与全局监听保持一致
  useEffect(() => {
    if (!recordingKey) return undefined;
    // 录制按键只用于设置，不得让全局监听把桌宠切到输入状态
    window.api.setHotkeyRecording(true);
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Escape') {
        setRecordingKey(null);
        return;
      }
      let name = event.code;
      if (name.startsWith('Key')) name = name.slice(3);
      else if (name.startsWith('Digit')) name = name.slice(5);
      patch(recordingKey === 'special' ? { specialKey: name } : { transformKey: name });
      setRecordingKey(null);
    };
    const cancel = () => setRecordingKey(null);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', cancel);
      window.api.setHotkeyRecording(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingKey]);

  const commitThresholds = () => {
    const parsed = thresholds
      .map((value) => Number(value))
      .map((value) => (Number.isFinite(value) ? Math.min(95, Math.max(30, Math.round(value))) : 50))
      .sort((a, b) => a - b);
    setThresholds(parsed.map(String));
    patch({ zoneThresholds: parsed });
  };

  // 固定 BPM 边界：直接写「多少心率开始算下一档」
  const commitBoundaries = () => {
    const parsed = boundaries
      .map((value) => Number(value))
      .map((value) => (Number.isFinite(value) ? Math.min(240, Math.max(60, Math.round(value))) : 100))
      .sort((a, b) => a - b);
    setBoundaries(parsed.map(String));
    patch({ zoneBoundaries: parsed });
  };

  const meta = zoneMeta(sample.zone);
  const zoneText = zoneLabelOf(labels, sample.zone);
  const percent = Math.min(100, Math.round((sample.bpm / (settings.maxHeartRate * 1.05)) * 100));
  const ringLength = 2 * Math.PI * 46;

  const updateLabel = (index: number, value: string) => {
    const next = [...labels];
    next[index] = value;
    setLabels(next);
    patch({ zoneLabels: next });
  };

  // 连接后先按标准服务取，取不到就遍历所有服务找 0x2A37，并回报设备实际暴露的服务
  const resolveHeartRate = async (server: BluetoothRemoteGATTServer) => {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const attempt = async () => {
      const service = await server.getPrimaryService('heart_rate');
      return service.getCharacteristic('heart_rate_measurement');
    };

    // Windows 的服务发现有时会慢半拍，重试几次再判定失败
    for (let index = 0; index < 3; index += 1) {
      try {
        return await attempt();
      } catch {
        await wait(400);
      }
    }

    let discovered: string[] = [];
    try {
      const services = await server.getPrimaryServices();
      discovered = services.map((service) => service.uuid.slice(4, 8));
      for (const service of services) {
        try {
          const characteristics = await service.getCharacteristics();
          const match = characteristics.find((item) => item.uuid.toLowerCase().includes('2a37'));
          if (match) return match;
        } catch {
          /* 单个服务读取失败不影响其它 */
        }
      }
    } catch (err) {
      throw new Error(`no-hr:枚举服务失败（${(err as Error).message}）`);
    }
    throw new Error(`no-hr:${discovered.length ? discovered.join(', ') : '设备未暴露可访问服务'}`);
  };

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // 建立连接 + 订阅心率通知；手环可能秒断，调用方负责重试
  const subscribeHeartRate = async (device: BluetoothDevice) => {
    const server = await device.gatt?.connect();
    if (!server) throw new Error('无法建立 GATT 连接');
    const characteristic = await resolveHeartRate(server);
    await characteristic.startNotifications();
    characteristic.addEventListener('characteristicvaluechanged', (event) => {
      const view = (event.target as BluetoothRemoteGATTCharacteristic).value;
      if (!view) return;
      const flags = view.getUint8(0);
      window.api.pushHeartRate((flags & 0x01) ? view.getUint16(1, true) : view.getUint8(1));
    });
    return server;
  };

  const watchDisconnect = (device: BluetoothDevice) => {
    device.addEventListener('gattserverdisconnected', async () => {
      window.api.setBleStatus({ connected: false, name: '' });
      // 手环常在空闲时断链，这里自动重连
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await wait(1500);
        if (manualStop.current) return;
        try {
          await subscribeHeartRate(device);
          window.api.setBleStatus({ connected: true, name: device.name || '心率设备' });
          setBleError('');
          return;
        } catch {
          /* 继续重试 */
        }
      }
      setBleError('连接已断开，自动重连失败。请确认手环亮屏、心率广播开启，并重新选择设备。');
    });
  };

  // 手环常在建立连接后秒断，多试几次兴许能稳住
  const attemptConnect = async (device: BluetoothDevice) => {
    let lastError = '';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await subscribeHeartRate(device);
        return '';
      } catch (err) {
        lastError = (err as Error).message || '连接失败';
        try { device.gatt?.disconnect(); } catch { /* 忽略 */ }
        await wait(800);
      }
    }
    return lastError;
  };

  const markConnected = (device: BluetoothDevice) => {
    const info = { connected: true, name: device.name || '心率设备' };
    window.api.setBleStatus(info);
    watchDisconnect(device);
    setBleError('');
    setToast(`已连接 ${info.name}`);
  };

  const reconnectBle = async () => {
    const device = chosenDevice.current;
    if (!device) {
      await connectBle();
      return;
    }
    manualStop.current = false;
    setBleConnecting(true);
    setBleError('');
    const error = await attemptConnect(device);
    setBleConnecting(false);
    if (error) {
      setBleError(error);
      return;
    }
    markConnected(device);
  };

  const disconnectBle = () => {
    manualStop.current = true;
    try { chosenDevice.current?.gatt?.disconnect(); } catch { /* 忽略 */ }
    window.api.setBleStatus({ connected: false, name: '' });
    setBleError('');
    setToast('已断开连接');
  };

  // BLE 直连：扫描全部设备让用户选，再订阅标准心率服务 0x180D
  const connectBle = async () => {
    if (!navigator.bluetooth) {
      setToast('当前环境不支持 Web Bluetooth');
      return;
    }
    setBleDevices([]);
    setBleError('');
    manualStop.current = false;
    setScanning(true);
    setBleConnecting(true);
    let chosen: BluetoothDevice | null = null;
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['heart_rate', 'battery_service', 'device_information', 'generic_access'],
      });
      chosen = device;
      chosenDevice.current = device;
      setScanning(false);

      const lastError = await attemptConnect(device);
      if (lastError) throw new Error(lastError);
      markConnected(device);
    } catch (err) {
      setScanning(false);
      const message = (err as Error).message || '';
      if (/cancel/i.test(message)) {
        setToast('已取消选择设备');
      } else if (message.startsWith('no-hr:')) {
        setBleError(`没取到心率服务。设备实际服务：${message.slice(6)}`);
        setToast('没取到心率服务，详情见下方常驻提示');
        try { await chosen?.forget?.(); } catch { /* 忽略 */ }
      } else {
        setBleError(message);
        setToast('连接失败，详情见下方常驻提示');
      }
      try { chosen?.gatt?.disconnect(); } catch { /* 忽略释放失败 */ }
    } finally {
      setBleConnecting(false);
      setBleDevices([]);
    }
  };

  const cancelScan = () => {
    window.api.cancelBluetooth();
    setScanning(false);
    setBleDevices([]);
  };

  const source = settings.heartRateSource;
  const sourceStatus = (() => {
    if (source === 'mock') return '调试模式：模拟心率，用于预览皮肤与算法效果';
    if (source === 'ble') {
      if (hrState?.ble.connected) return `已连接 ${hrState.ble.name}`;
      return '未连接 · 点右侧按钮搜索心率设备';
    }
    if (source === 'hyperate') {
      if (!settings.hyperateId || !settings.hyperateToken) return '等待填写凭据';
      return hrState?.hyperate?.running ? '云端已连接' : '连接中…';
    }
    if (!hrState?.relay.running) return '中转服务未启动';
    return `中转地址 ${hrState.relay.url} · 已连接 ${hrState.relay.clients} 端`;
  })();

  const hyperateStatus = (() => {
    const info = hrState?.hyperate;
    if (!info) return '未连接';
    if (info.error) return info.error;
    if (info.running) return `已连接设备 ${info.deviceId}`;
    return '未连接 · 填写 Device ID 与 API Token 后自动连接';
  })();

  // 旧独立游戏键位选择已隐藏，以下计算一并保留：
  // const selectedSkin = skins.find((skin) => skin.id === settings.skin);
  // const skinKeyboard = selectedSkin && selectedSkin.kind !== 'builtin'
  //   ? selectedSkin.manifest.keyboard
  //   : undefined;
  // const hasSkinKeyboard = Boolean(skinKeyboard && (skinKeyboard.basic || skinKeyboard.extended));
  // const effectiveKeyboardLayout = skinKeyboard?.[settings.keyboardLayout]
  //   ? settings.keyboardLayout
  //   : skinKeyboard?.basic ? 'basic' : 'extended';

  return (
    <div className="panel-root">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">♥</span>
          <div>
            <h1>PulsePet</h1>
            <p>游戏心率桌宠 · 手环式游戏模式</p>
          </div>
        </div>
        <div className="topbar-actions">
          <span className={`status-chip${game.active ? ' live' : ''}`}>
            <i />
            {game.active ? `全屏游戏：${game.title || game.process}` : '桌面模式'}
          </span>
          <button className="btn ghost" onClick={() => window.api.togglePet(!settings.petVisible)}>
            {settings.petVisible ? '隐藏桌宠' : '显示桌宠'}
          </button>
          <button className="btn" onClick={() => window.api.openReport()}>对局报告</button>
        </div>
      </header>

      <main className="grid">
        <section className="card live-card">
          <div className="card-head">
            <h2>实时心率</h2>
            <span className="source-tag">
              {source === 'mock' ? '模拟数据源' : source === 'ble' ? 'BLE 直连' : '手机中转'}
            </span>
          </div>
          <div className="live-body">
            <div className="ring-wrap">
              <svg viewBox="0 0 120 120">
                <circle cx="60" cy="60" r="46" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke={meta.color}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={`${(percent / 100) * ringLength} ${ringLength}`}
                  transform="rotate(-90 60 60)"
                  style={{ transition: 'stroke-dasharray 400ms ease-out, stroke 300ms linear' }}
                />
              </svg>
              <div className="ring-center">
                <strong style={{ color: meta.color }}>{sample.bpm}</strong>
                <span>BPM</span>
              </div>
            </div>
            <div className="live-info">
              <div className="zone-line">
                <span className="zone-dot" style={{ background: meta.color }} />
                <strong style={{ color: meta.color }}>{zoneText}</strong>
                <span className="zone-hint">{meta.hint}</span>
              </div>
              <LiveChart values={history} color={meta.color} />
              <div className="live-foot">
                <span>最大心率 {settings.maxHeartRate}</span>
                <span>告警阈值 {settings.alertBpm}</span>
                <span className={session?.recording ? 'rec on' : 'rec'}>
                  {session?.recording ? `记录中 ${formatDuration(session.elapsedSec)}` : '未记录'}
                </span>
              </div>
              <div className="source-line">
                <span className="source-title">心率来源</span>
                <select
                  value={source}
                  onChange={(event) => patch({ heartRateSource: event.target.value as Settings['heartRateSource'] })}
                >
                  {source === 'mock' && <option value="mock">模拟数据（调试）</option>}
                  <option value="ble">BLE 直连</option>
                  <option value="relay">手机中转</option>
                  <option value="hyperate">HypeRate 云端</option>
                </select>
                {source === 'ble' && (
                  <>
                    {hrState?.ble.connected ? (
                      <button className="btn ghost small" onClick={disconnectBle}>
                        断开
                      </button>
                    ) : (
                      <button className="btn ghost small" onClick={connectBle} disabled={bleConnecting}>
                        {bleConnecting ? '连接中…' : '连接设备'}
                      </button>
                    )}
                    {chosenDevice.current && !hrState?.ble.connected && (
                      <button className="btn ghost small" onClick={reconnectBle} disabled={bleConnecting}>
                        重连上次设备
                      </button>
                    )}
                  </>
                )}
                <span className="source-status">{sourceStatus}</span>
              </div>
              {source === 'hyperate' && (
                <div className="hy-row">
                  <input
                    placeholder="Device ID（如 YTP）"
                    value={settings.hyperateId}
                    onChange={(event) => patch({ hyperateId: event.target.value.trim() })}
                  />
                  <input
                    placeholder="HypeRate API Token"
                    value={settings.hyperateToken}
                    onChange={(event) => patch({ hyperateToken: event.target.value.trim() })}
                  />
                  <span className="source-status">{hyperateStatus}</span>
                </div>
              )}
              {source === 'ble' && bleError && (
                <div className="ble-error">
                  <span>{bleError}</span>
                  <button
                    className="btn ghost small"
                    onClick={() => navigator.clipboard?.writeText(bleError)}
                  >
                    复制
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="card settings-card">
          <div className="card-head">
            <h2>联动与外观</h2>
            <select
              className="zoom-select"
              title="桌宠大小"
              value={settings.petScale}
              onChange={(event) => patch({ petScale: Number(event.target.value) })}
            >
              {[0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4].map((value) => (
                <option key={value} value={value}>桌宠 {Math.round(value * 100)}%</option>
              ))}
            </select>
          </div>
          <div className="switch-list">
            <Switch label="键盘敲击联动" hint="敲键盘时左右爪子跟着按" checked={settings.typingMotion} onChange={(v) => patch({ typingMotion: v })} />
            <Switch label="显示按键提示" hint="在角色素材内的键盘、鼠标和手柄按键上亮灯" checked={settings.showKeycaps} onChange={(v) => patch({ showKeycaps: v })} />
            <Switch label="鼠标点击联动" hint="鼠标左右键驱动右爪与右手鼠标灯效" checked={settings.clickMotion} onChange={(v) => patch({ clickMotion: v })} />
            <Switch label="鼠标视线跟随" hint="眼珠跟随鼠标移动方向" checked={settings.mouseFollow} onChange={(v) => patch({ mouseFollow: v })} />
            <Switch label="Xbox 手柄联动" hint="手持手柄全按键亮灯，左摇杆递手柄、右摇杆控视线" checked={settings.gamepad} onChange={(v) => patch({ gamepad: v })} />
            <Switch label="游戏时低占用" hint="全屏游戏时暂停动画，只留 BPM" checked={settings.lowPowerInGame} onChange={(v) => patch({ lowPowerInGame: v })} />
            <Switch label="静息状态" hint="无输入且心率平静后进入静息，可设置 1～300 秒" checked={settings.idleMotion !== false} onChange={(v) => patch({ idleMotion: v })} />
            {settings.idleMotion !== false && (
              <Slider label="静息等待时间" value={settings.idleTimeout || 45} min={1} max={300} step={1} suffix=" 秒" onChange={(v) => patch({ idleTimeout: v })} />
            )}
            <Switch label="按键文字提示" hint="控制帧内键鼠与全部手柄按键文字；关闭后仍保留亮灯" checked={settings.showKeyLabels} onChange={(v) => patch({ showKeyLabels: v })} />
            <Switch label="心率告警提示音" hint="超过阈值时响一声" checked={settings.soundAlert} onChange={(v) => patch({ soundAlert: v })} />
          </div>
          <div className="hr-group">
            <button className="hr-toggle" onClick={() => setHudOpen((open) => !open)}>
              <span>心率胶囊</span>
              <em>
                {settings.showHud ? '显示' : '隐藏'} · {Math.round((settings.hudScale || 1) * 100)}%
              </em>
              <i>{hudOpen ? '收起' : '展开'}</i>
            </button>
            {hudOpen && (
              <>
                <Switch
                  label="显示心率胶囊"
                  hint="独立小窗口：可单独拖动、单独缩放，不跟桌宠一起动"
                  checked={settings.showHud}
                  onChange={(v) => patch({ showHud: v })}
                />
                <Switch
                  label="显示心率曲线"
                  hint="胶囊下方的小折线，显示最近 40 个采样"
                  checked={settings.showSparkline !== false}
                  onChange={(v) => patch({ showSparkline: v })}
                />
                <div className="skin-row hud-layout-row">
                  <span>排列方式</span>
                  <select
                    value={settings.hudLayout || 'column'}
                    onChange={(event) => patch({ hudLayout: event.target.value as 'row' | 'column' })}
                  >
                    <option value="column">上下两排</option>
                    <option value="row">左右一排</option>
                  </select>
                </div>
                <div className="slider-list">
                  <Slider label="胶囊大小" value={settings.hudScale || 1} min={0.7} max={1.8} step={0.05} suffix="x" onChange={(v) => patch({ hudScale: v })} />
                </div>
              </>
            )}
          </div>
          <div className="hr-group">
            <button className="hr-toggle" onClick={() => setHrOpen((open) => !open)}>
              <span>心率参数</span>
              <em>最大 {settings.maxHeartRate} · 静息 {settings.restHeartRate} · 告警 {settings.alertBpm}</em>
              <i>{hrOpen ? '收起' : '展开'}</i>
            </button>
            {hrOpen && (
              <>
                <div className="slider-list">
                  <Slider label="最大心率" value={settings.maxHeartRate} min={150} max={220} step={1} suffix="" onChange={(v) => patch({ maxHeartRate: v })} />
                  <Slider label="静息心率" value={settings.restHeartRate} min={40} max={90} step={1} suffix=" BPM" onChange={(v) => patch({ restHeartRate: v })} />
                  <Slider label="告警阈值" value={settings.alertBpm} min={120} max={200} step={1} suffix=" BPM" onChange={(v) => patch({ alertBpm: v })} />
                </div>
                <p className="slider-note">
                  最大心率决定百分比区间与算法强度，静息心率是算法基线，告警阈值超过时响铃并让桌宠进入告警表现；
                  三者对所有心率来源生效，只有「模拟强度」是模拟数据专用。
                </p>
              </>
            )}
          </div>
          <div className="hr-group">
            <button className="hr-toggle" onClick={() => setSpecialOpen((open) => !open)}>
              <span>特殊动作</span>
              <em>
                {settings.specialKey || '未设键'} · {settings.specialPadButton || '未设手柄'}
              </em>
              <i>{specialOpen ? '收起' : '展开'}</i>
            </button>
            {specialOpen && (
              <>
                <div className="skin-row">
                  <span>键盘触发键</span>
                  <button
                    className="btn ghost small"
                    onClick={() => setRecordingKey((value) => value === 'special' ? null : 'special')}
                  >
                    {recordingKey === 'special' ? '请按下一个键…' : (settings.specialKey || '录制按键')}
                  </button>
                  {settings.specialKey && (
                    <button className="btn ghost small" onClick={() => patch({ specialKey: '' })}>清除</button>
                  )}
                </div>
                <div className="skin-row">
                  <span>手柄触发键</span>
                  <select
                    value={settings.specialPadButton || ''}
                    onChange={(event) => patch({ specialPadButton: event.target.value })}
                  >
                    <option value="">未设置</option>
                    {['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LeftStick', 'RightStick', 'DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight'].map((key) => (
                      <option key={key} value={key}>{key}</option>
                    ))}
                  </select>
                </div>
                <p className="slider-note">
                  特殊动作按静息、键盘、手柄分别使用 `restSpecial / keyboardSpecial / gamepadSpecial`；
                  启用变身后使用对应的 `armorRestSpecial / armorKeyboardSpecial / armorGamepadSpecial`；同一形态的三个输入状态必须保持动作一贯性，变身前后则可以采用不同动作。
                  每次约 1.6 秒，键盘触发不受「键盘敲击联动」开关影响，热键本身的键盘灯效仍然保留。
                </p>
              </>
            )}
          </div>
          <div className="hr-group">
            <button className="hr-toggle" onClick={() => setTransformOpen((open) => !open)}>
              <span>独立变身键</span>
              <em>
                {settings.transformKey || '未设键'} · {settings.transformPadButton || '未设手柄'}
              </em>
              <i>{transformOpen ? '收起' : '展开'}</i>
            </button>
            {transformOpen && (
              <>
                <div className="skin-row">
                  <span>键盘变身键</span>
                  <button
                    className="btn ghost small"
                    onClick={() => setRecordingKey((value) => value === 'transform' ? null : 'transform')}
                  >
                    {recordingKey === 'transform' ? '请按下一个键…' : (settings.transformKey || '录制按键')}
                  </button>
                  {settings.transformKey && (
                    <button className="btn ghost small" onClick={() => patch({ transformKey: '' })}>清除</button>
                  )}
                </div>
                <div className="skin-row">
                  <span>手柄变身键</span>
                  <select
                    value={settings.transformPadButton || ''}
                    onChange={(event) => patch({ transformPadButton: event.target.value })}
                  >
                    <option value="">未设置</option>
                    {['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LeftStick', 'RightStick', 'DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight'].map((key) => (
                      <option key={key} value={key}>{key}</option>
                    ))}
                  </select>
                </div>
                <p className="slider-note">
                  仅静息状态可进入或退出变身；输入状态中不变身，但键盘按键反馈仍保留。静息变身不进入输入模式、不重设计时，
                  约 1.2 秒内重复按键会被忽略。变身可设计为铠甲、化形、妖怪等任意形象，形态动作是设计师可选项，未提供时沿用普通版本。
                </p>
              </>
            )}
          </div>
          <div className="skin-row">
            <span>宠物形象</span>
            <select
              value={settings.skin}
              onChange={(event) => patch({ skin: event.target.value })}
            >
              {skins.map((skin) => (
                <option key={skin.id} value={skin.id}>{skin.name}</option>
              ))}
              {!skins.some((skin) => skin.id === settings.skin) && (
                <option value={settings.skin}>内置小猫</option>
              )}
            </select>
            <button className="btn ghost small" onClick={() => window.api.openSkinFolder()}>皮肤目录</button>
            <button className="btn ghost small" onClick={() => window.api.listSkins().then(setSkins)}>刷新</button>
          </div>
          {/* 旧独立游戏键位选择暂时隐藏，配置保留以便以后恢复：
          {hasSkinKeyboard && skinKeyboard && (
            <div className="skin-row">
              <span>游戏键位</span>
              <select
                value={effectiveKeyboardLayout}
                onChange={(event) => patch({ keyboardLayout: event.target.value as 'basic' | 'extended' })}
              >
                {skinKeyboard.basic && <option value="basic">基础 · WASD/QER/Shift/空格</option>}
                {skinKeyboard.extended && <option value="extended">扩展 · 增加 12345</option>}
              </select>
            </div>
          )}
          */}
          {/* 键位微调随独立键位组一起隐藏，保留代码以便以后恢复：
          <div className="hr-group">
            <button className="hr-toggle" onClick={() => setKeyAdjustOpen((open) => !open)}>
              <span>键位微调</span>
              <em>
                {Math.round(settings.keyboardScale * 100)}% · X {settings.keyboardX} · Y {settings.keyboardY}
              </em>
              <i>{keyAdjustOpen ? '收起' : '展开'}</i>
            </button>
            {keyAdjustOpen && (
              <>
                <Slider label="键盘大小" value={settings.keyboardScale} min={0.6} max={1.6} step={0.05} suffix="%" onChange={(value) => patch({ keyboardScale: value })} />
                <Slider label="左右位置" value={settings.keyboardX} min={-80} max={180} step={2} suffix="px" onChange={(value) => patch({ keyboardX: value })} />
                <Slider label="上下位置" value={settings.keyboardY} min={-60} max={120} step={2} suffix="px" onChange={(value) => patch({ keyboardY: value })} />
                <p className="slider-note">左右位置正数向右，上下位置正数向上；到达窗口边缘会自动限位，避免键位裁切。微调只影响旧独立键位组，帧内灯效始终跟随角色素材。</p>
              </>
            )}
          </div>
          */}
          <div className="debug-row">
            <Switch
              label="皮肤调试：模拟心率"
              hint="不用连设备，用模拟曲线预览各心率下的表现"
              checked={settings.heartRateSource === 'mock'}
              onChange={(on) => {
                if (on) {
                  if (settings.heartRateSource !== 'mock') lastRealSource.current = settings.heartRateSource;
                  patch({ heartRateSource: 'mock' });
                } else {
                  patch({ heartRateSource: lastRealSource.current });
                }
              }}
            />
            {settings.heartRateSource === 'mock' && (
              <Slider label="模拟强度" value={settings.mockIntensity} min={0} max={1} step={0.05} suffix="%" onChange={(v) => patch({ mockIntensity: v })} />
            )}
          </div>
        </section>

        <section className="card zones-card">
          <div className="card-head">
            <h2>心率区间</h2>
            <button
              className="source-tag mode-toggle"
              onClick={() => patch({ zoneMode: settings.zoneMode === 'bpm' ? 'percent' : 'bpm' })}
              title="切换按百分比还是按固定心率切分"
            >
              {settings.zoneMode === 'bpm' ? '按固定 BPM' : '按最大心率百分比'}
            </button>
          </div>
          <div className="zone-legend">
            {ZONES.map((zone, index) => {
              const bpmMode = settings.zoneMode === 'bpm';
              const bounds = settings.zoneBoundaries;
              const low = index === 0
                ? 0
                : bpmMode
                  ? bounds[index - 1]
                  : Math.round((settings.zoneThresholds[index - 1] / 100) * settings.maxHeartRate);
              const high = index === 4
                ? null
                : bpmMode
                  ? bounds[index]
                  : Math.round((settings.zoneThresholds[index] / 100) * settings.maxHeartRate);
              const range = index === 0
                ? `< ${high} BPM`
                : high === null ? `${low}+ BPM` : `${low} - ${high} BPM`;
              return (
                <div key={zone.label} className={`legend-row${sample.zone === index ? ' active' : ''}`}>
                  <span className="legend-dot" style={{ background: zone.color }} />
                  <input
                    className="legend-input"
                    value={labels[index] ?? ''}
                    maxLength={8}
                    placeholder={zone.label}
                    onChange={(event) => updateLabel(index, event.target.value)}
                  />
                  <span className="legend-range">{range}</span>
                </div>
              );
            })}
          </div>
          <div className="thresholds">
            <span>{settings.zoneMode === 'bpm' ? '区间边界 BPM' : '区间阈值 %'}</span>
            <div className="threshold-inputs">
              {(settings.zoneMode === 'bpm' ? boundaries : thresholds).map((value, index) => (
                <input
                  key={index}
                  value={value}
                  inputMode="numeric"
                  onChange={(event) => {
                    const raw = event.target.value.replace(/[^\d]/g, '');
                    if (settings.zoneMode === 'bpm') {
                      const next = [...boundaries];
                      next[index] = raw;
                      setBoundaries(next);
                    } else {
                      const next = [...thresholds];
                      next[index] = raw;
                      setThresholds(next);
                    }
                  }}
                  onBlur={settings.zoneMode === 'bpm' ? commitBoundaries : commitThresholds}
                />
              ))}
            </div>
          </div>
          <div className="source-line algo-line">
            <span className="source-title">分析算法</span>
            <select
              value={settings.analysisAlgorithm}
              onChange={(event) => patch({ analysisAlgorithm: event.target.value })}
            >
              {algorithms.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
            <button
              className="btn ghost small"
              onClick={async () => {
                await window.api.openAlgorithmFolder();
                setAlgorithms(await window.api.reloadAlgorithms());
              }}
            >
              算法目录
            </button>
          </div>
        </section>

        <section className="card session-card">
          <div className="card-head">
            <h2>心率记录</h2>
            <span className={`source-tag${session?.recording ? ' live' : ''}`}>
              {session?.recording ? '记录中' : '已停止'}
            </span>
          </div>
          {session?.recording ? (
            <div className="session-live">
              <div className="session-clock">{formatDuration(session.elapsedSec)}</div>
              <p>
                已采集 {session.sampleCount} 个心率点。软件打开后会自动记录，随时可以手动停止；
                停止或退出时会把这段时间的心率表存进「历史记录」文件夹。
              </p>
              <button
                className="btn"
                onClick={async () => {
                  const report = await window.api.sessionStop();
                  if (report) {
                    setLastReport(report);
                    window.api.openReport();
                  }
                }}
              >
                停止并查看报告
              </button>
            </div>
          ) : (
            <div className="session-idle">
              <p>当前没有在记录。切换到真实心率来源（BLE / 手机中转 / HypeRate）后会自动开始，模拟数据不记录。</p>
              <div className="session-buttons">
                <button
                  className="btn"
                  onClick={async () => {
                    await window.api.sessionStart();
                    setToast('已开始记录');
                  }}
                >
                  开始记录
                </button>
                <button className="btn ghost" onClick={() => window.api.openReport()}>查看报告</button>
                <button className="btn ghost" onClick={() => window.api.openSessions()}>历史记录文件夹</button>
              </div>
            </div>
          )}
          {session?.recording && (
            <div className="session-buttons session-extra">
              <button className="btn ghost" onClick={() => window.api.openReport()}>查看报告</button>
              <button className="btn ghost" onClick={() => window.api.openSessions()}>历史记录文件夹</button>
            </div>
          )}
          {lastReport && (
            <div className="last-report">
              <span>上次记录</span>
              <strong>{formatDuration(lastReport.durationSec)}</strong>
              <span>均值 {lastReport.avg}</span>
              <span>峰值 {lastReport.max}</span>
              {lastReport.dominantEmotion ? (
                <span style={{ color: EMOTION_COLORS[lastReport.dominantEmotion] }}>
                  主要情绪 {emotionLabel(lastReport.dominantEmotion)}
                </span>
              ) : (
                <span style={{ color: ZONES[lastReport.dominantZone].color }}>
                  主要区间 {zoneLabelOf(lastReport.zoneLabels ?? labels, lastReport.dominantZone)}
                </span>
              )}
            </div>
          )}
        </section>
      </main>

      {scanning && (
        <div className="ble-overlay">
          <div className="ble-dialog">
            <h3>选择心率设备</h3>
            <p className="ble-hint">
              选择设备前请确认：手环屏幕亮着、心率广播已开启、手机端 App 暂时断开（手环一般只允许一个连接）。
              小米手环需要手动打开「心率广播」。
            </p>
            <div className="ble-list">
              {bleDevices.length === 0 && <div className="ble-empty">搜索中…</div>}
              {bleDevices.map((device) => (
                <button
                  key={device.id}
                  className="ble-item"
                  onClick={() => window.api.pickBluetooth(device.id)}
                >
                  <span className="ble-name">{device.name}</span>
                  <span className="ble-action">连接</span>
                </button>
              ))}
            </div>
            <div className="ble-foot">
              <span>已发现 {bleDevices.length} 个设备</span>
              <button className="btn ghost small" onClick={cancelScan}>取消</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
