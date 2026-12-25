import type { EmotionId } from './types';

export const EMOTIONS: { id: EmotionId; label: string; color: string; hint: string }[] = [
  { id: 'excited', label: '兴奋', color: '#ff7d9c', hint: '心率高且还在往上冲' },
  { id: 'focus', label: '专注', color: '#5ad1ff', hint: '心率偏高但很稳' },
  { id: 'tense', label: '紧张', color: '#ffb020', hint: '心率高且忽上忽下' },
  { id: 'relaxed', label: '轻松', color: '#5be49b', hint: '心率接近静息' },
];

export const EMOTION_LABELS: Record<EmotionId, string> = {
  excited: '兴奋',
  focus: '专注',
  tense: '紧张',
  relaxed: '轻松',
};

export const EMOTION_COLORS: Record<EmotionId, string> = {
  excited: '#ff7d9c',
  focus: '#5ad1ff',
  tense: '#ffb020',
  relaxed: '#5be49b',
};

export function emotionLabel(id?: EmotionId): string {
  return id ? EMOTION_LABELS[id] || id : '—';
}
