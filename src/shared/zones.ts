export type Mood = 'calm' | 'happy' | 'excited' | 'strain' | 'panic';

export interface ZoneMeta {
  label: string;
  mood: Mood;
  color: string;
  hint: string;
}

/** 五档心率区间：与主进程 zoneOf() 的 0~4 一一对应 */
export const ZONES: ZoneMeta[] = [
  { label: '待机', mood: 'calm', color: '#4ade80', hint: '还没进入状态，小猫在打盹' },
  { label: '进入状态', mood: 'happy', color: '#38bdf8', hint: '开始热手，尾巴摇起来了' },
  { label: '战斗中', mood: 'excited', color: '#facc15', hint: '打起来了，小猫很兴奋' },
  { label: '白热化', mood: 'strain', color: '#fb923c', hint: '强度很高，开始冒汗' },
  { label: '爆表', mood: 'panic', color: '#f43f5e', hint: '心率爆表，快撑不住了' },
];

export const DEFAULT_ZONE_LABELS = ZONES.map((zone) => zone.label);

export function zoneMeta(zone: number): ZoneMeta {
  return ZONES[Math.max(0, Math.min(4, zone))] ?? ZONES[0];
}

/** 区间名字允许用户在面板里改，取不到时回落到默认名 */
export function zoneLabelOf(labels: string[] | undefined, zone: number): string {
  const index = Math.max(0, Math.min(4, zone));
  const custom = labels && labels[index];
  return custom && custom.trim() ? custom : ZONES[index].label;
}

export function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}小时${m}分`;
  if (m > 0) return `${m}分${s}秒`;
  return `${s}秒`;
}

export function formatClock(value: number): string {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
