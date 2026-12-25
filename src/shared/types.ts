export interface Settings {
  maxHeartRate: number;
  zoneThresholds: number[];
  zoneLabels: string[];
  /** percent：按最大心率百分比切分；bpm：按固定心率值切分 */
  zoneMode: 'percent' | 'bpm';
  /** 固定切分时的 4 个边界值（BPM） */
  zoneBoundaries: number[];
  alertBpm: number;
  soundAlert: boolean;
  petScale: number;
  /** 心率胶囊（HUD）单独缩放，和宠物本体分开 */
  hudScale: number;
  /** 是否显示心率胶囊 */
  showHud: boolean;
  /** 心率胶囊的排列方式 */
  hudLayout: 'row' | 'column';
  showSparkline: boolean;
  typingMotion: boolean;
  clickMotion: boolean;
  mouseFollow: boolean;
  gamepad: boolean;
  lowPowerInGame: boolean;
  /** 无输入且心率平静时是否进入静息状态 */
  idleMotion: boolean;
  /** 进入静息前的等待秒数，范围 1～300 */
  idleTimeout: number;
  /** 特殊动作触发键（键盘），键名与皮肤文档一致，如 F8 / Q / Space，空表示未设置 */
  specialKey: string;
  /** 特殊动作触发键（手柄），如 A / X / LB / RT，空表示未设置 */
  specialPadButton: string;
  /** 独立变身键（键盘），仅在静息状态响应，空表示未设置 */
  transformKey: string;
  /** 独立变身键（手柄），仅在静息状态响应，空表示未设置 */
  transformPadButton: string;
  mockIntensity: number;
  petVisible: boolean;
  skin: string;
  showKeycaps: boolean;
  /** 是否显示按键文字；关闭时只亮对应键位灯 */
  showKeyLabels: boolean;
  /** 旧独立键位模板：基础版或增加 12345 的扩展版 */
  keyboardLayout: 'basic' | 'extended';
  /** 键位组的用户微调，独立于皮肤自身尺寸 */
  keyboardScale: number;
  keyboardX: number;
  keyboardY: number;
  heartRateSource: 'mock' | 'ble' | 'relay' | 'hyperate';
  hyperateId: string;
  hyperateToken: string;
  analysisAlgorithm: string;
  restHeartRate: number;
}

export interface HeartRateState {
  source: 'mock' | 'ble' | 'relay' | 'hyperate';
  relay: { running: boolean; url: string; clients: number };
  ble: { connected: boolean; name: string };
  hyperate: { running: boolean; deviceId: string; error: string };
}

export type EmotionId = 'excited' | 'focus' | 'tense' | 'relaxed';

export interface Sample {
  bpm: number;
  ts: number;
  zone: number;
  /** 0~100，由分析算法给出 */
  stress?: number;
  emotion?: EmotionId;
  scores?: Partial<Record<EmotionId, number>>;
}

export interface GameState {
  active: boolean;
  title: string;
  process: string;
}

export interface SessionState {
  recording: boolean;
  startedAt: number;
  /** 最后一个采样点的绝对时间，用于报告的时间段截取 */
  endedAt: number;
  elapsedSec: number;
  sampleCount: number;
}

export interface ZoneStat {
  zone: number;
  seconds: number;
  percent: number;
}

export interface EmotionStat {
  id: EmotionId;
  label: string;
  seconds: number;
  percent: number;
}

export interface StressBucket {
  label: string;
  seconds: number;
  percent: number;
}

export interface AnalysisAlgorithmInfo {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
}

export interface Report {
  id: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  maxHeartRate: number;
  zoneThresholds: number[];
  zoneLabels?: string[];
  algorithm?: string;
  avg: number;
  max: number;
  min: number;
  peakAtSec: number;
  dominantZone: number;
  zoneStats: ZoneStat[];
  emotionStats?: EmotionStat[];
  dominantEmotion?: EmotionId;
  stressAvg?: number;
  stressPeak?: number;
  stressPeakAtSec?: number;
  stressBuckets?: StressBucket[];
  timeline: { t: number; bpm: number; zone: number; stress?: number; emotion?: EmotionId }[];
}

/** 外部皮肤：雪碧图 + manifest.json，放在 userData/skins/<id>/ 下 */
export interface KeyLayoutSkin {
  /** 自定义键位底图；省略则用软件默认键帽 */
  file?: string;
  /** 整套键位的显示倍率，默认 1 */
  scale?: number;
  /** 皮肤自带的键位位置微调，与玩家微调叠加 */
  offsetX?: number;
  offsetY?: number;
  /** 按下时的高亮色，默认跟随心率区间色 */
  activeColor?: string;
  /** 是否由软件绘制键名，自定义底图已带键名时设为 false */
  labels?: boolean;
}

export interface InputLight {
  /** 灯光区域在角色设计图中的左上角坐标 */
  x: number;
  y: number;
  width?: number;
  height?: number;
  /** 可选的临时文字提醒 */
  label?: string;
  activeColor?: string;
}

export interface InputLightMap {
  /** 灯光坐标设计尺寸，默认使用角色单帧或动图画布尺寸 */
  width?: number;
  height?: number;
  activeColor?: string;
  /** 是否允许显示临时按键文字，默认 true */
  labels?: boolean;
  /** 键名到角色画面内灯光区域的映射；不绘制额外外设本体 */
  keys?: Record<string, InputLight>;
}

export interface KeyboardSkinConfig extends InputLightMap {
  /** 旧独立悬浮键位组已停用，仅保留配置和代码以便以后恢复 */
  basic?: KeyLayoutSkin;
  extended?: KeyLayoutSkin;
}

export interface MouseSkinConfig extends InputLightMap {
  /** 以下旧独立鼠标图层字段已停用，仅保留给注释中的旧实现 */
  file?: string;
  leftFile?: string;
  rightFile?: string;
  bothFile?: string;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  always?: boolean;
}

/** 角色旁独立正面手柄浮层：正面底图 + 全按钮反馈区域（角色手中的手柄一律画背面） */
export interface GamepadSkinConfig extends InputLightMap {
  /** 浮层的手柄正面底图；必须与角色手中的背面手柄明确区分 */
  file?: string;
  /** 必须为 false：只在有按钮按下时出现，全部松开后隐藏 */
  always?: boolean;
}

export interface SpriteAnimation {
  file: string;
  frames: number;
  /** 每秒帧数；与 durationSec 二选一，durationSec 优先 */
  fps?: number;
  /** 直接指定一圈的时长（秒），例如 3.2 表示一次呼吸 3.2 秒 */
  durationSec?: number;
  /** 指定每一帧停留的毫秒数，用于关键帧停顿（长度不足时用默认帧时长） */
  holds?: number[];
  /** 短循环播完后，在第一帧停留到这一时长（秒），避免不到一秒就高速重复 */
  minLoopSec?: number;
  /** 摇杆方向直接对应帧号；设置后按住摇杆会保持对应姿势 */
  stickFrames?: {
    neutral?: number;
    left?: number;
    right?: number;
    up?: number;
    down?: number;
  };
  /** 这张图每行帧数，可覆盖 manifest 的全局 columns */
  columns?: number;
  /** loop：循环（默认）；once：播完停在最后一帧；pingpong 已废弃，按 loop 处理 */
  loop?: 'loop' | 'pingpong' | 'once';
}

export interface SpriteManifest {
  name: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  offsetX?: number;
  offsetY?: number;
  /** 键为情绪（calm/happy/excited/strain/panic），缺省时回落到 default */
  animations: Record<string, SpriteAnimation>;
  keyboard?: KeyboardSkinConfig;
  mouse?: MouseSkinConfig;
  gamepad?: GamepadSkinConfig;
}

export interface AnimatedAnimation {
  file: string;
  /** 动图实际一轮时长；需要短循环停留或 once 时填写 */
  durationSec?: number;
  /** 播完一轮后停留到这一时长，默认最少 2 秒 */
  minLoopSec?: number;
  /** once 播完后停留，loop 按节奏重新播放 */
  loop?: 'loop' | 'once';
}

/** 动图皮肤：每个状态直接对应一张 GIF / APNG / 动态 WebP */
export interface AnimatedManifest {
  type: 'animated';
  name: string;
  width?: number;
  height?: number;
  animations: Record<string, string | AnimatedAnimation>;
  keyboard?: KeyboardSkinConfig;
  mouse?: MouseSkinConfig;
  gamepad?: GamepadSkinConfig;
}

export type SkinInfo = {
  id: string;
  name: string;
} & (
  | { kind: 'builtin'; manifest?: never }
  | { kind: 'sprite'; manifest: SpriteManifest }
  | { kind: 'animated'; manifest: AnimatedManifest }
);

export interface ExportResult {
  ok: boolean;
  reason?: string;
  filePath?: string;
}

export interface PetApi {
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  onSettings(cb: (settings: Settings) => void): () => void;
  onSample(cb: (sample: Sample) => void): () => void;
  onKey(cb: (payload: {
    side: 'left' | 'right';
    key: string;
    source?: 'keyboard' | 'mouse' | 'gamepad';
    /** 只显示按键反馈，不刷新输入计时或切换设备状态 */
    feedbackOnly?: boolean;
  }) => void): () => void;
  onMove(cb: (payload: { dx: number; dy: number }) => void): () => void;
  onSpecial(cb: (payload: { source: 'keyboard' | 'gamepad'; key: string }) => void): () => void;
  onTransform(cb: (payload: { source: 'keyboard' | 'gamepad'; key: string }) => void): () => void;
  setHotkeyRecording(recording: boolean): void;
  onGame(cb: (state: GameState) => void): () => void;
  onSession(cb: (state: SessionState) => void): () => void;
  onReport(cb: (report: Report) => void): () => void;
  onCursor(cb: (payload: { x: number; y: number } | null) => void): () => void;
  petHover(hovering: boolean): void;
  togglePet(visible: boolean): void;
  openPanel(): void;
  openReport(): void;
  quit(): void;
  windowAction(action: 'minimize' | 'close'): void;
  sessionStart(): Promise<SessionState | null>;
  sessionStop(): Promise<Report | null>;
  sessionState(): Promise<SessionState | null>;
  /** 从已记录的心率流水里截取任意时间段生成报告 */
  sessionRange(fromTs: number, toTs: number): Promise<Report | null>;
  /** 打开历史心率记录文件夹 */
  openSessions(): Promise<boolean>;
  latestReport(): Promise<Report | null>;
  exportReport(format: 'png' | 'json'): Promise<ExportResult>;
  listSkins(): Promise<SkinInfo[]>;
  skinAsset(skinId: string, file: string): Promise<string | null>;
  openSkinFolder(): Promise<void>;
  heartRateState(): Promise<HeartRateState>;
  pushHeartRate(bpm: number): Promise<boolean>;
  setBleStatus(status: { connected: boolean; name: string }): Promise<{ connected: boolean; name: string }>;
  onHeartSource(cb: (state: HeartRateState) => void): () => void;
  onBleDevices(cb: (devices: { id: string; name: string }[]) => void): () => void;
  pickBluetooth(deviceId: string): void;
  cancelBluetooth(): void;
  listAlgorithms(): Promise<AnalysisAlgorithmInfo[]>;
  reloadAlgorithms(): Promise<AnalysisAlgorithmInfo[]>;
  openAlgorithmFolder(): Promise<string>;
  petDragStart(): void;
  petDragEnd(): void;
}

declare global {
  interface Window {
    api: PetApi;
  }
}
