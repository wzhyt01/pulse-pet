export type InputMode = 'rest' | 'keyboard' | 'gamepad';
export type PetForm = 'normal' | 'armor';
export type StickDirection = 'neutral' | 'left' | 'right' | 'up' | 'down';

const INPUT_KEY_ALIAS: Record<string, string> = {
  ShiftRight: 'Shift',
  CtrlRight: 'Ctrl',
  AltRight: 'Alt',
  LeftShift: 'Shift',
  LeftCtrl: 'Ctrl',
  LeftAlt: 'Alt',
};

export function normalizeInputKey(id: string) {
  const numpad = /^Numpad([0-9])$/.exec(id);
  if (numpad) return numpad[1];
  if (id === 'NumpadEnter') return 'Enter';
  if (id === 'NumpadDecimal') return 'Period';
  return INPUT_KEY_ALIAS[id] ?? id;
}

export function stickDirection(stick: { x: number; y: number }): StickDirection {
  const x = Math.abs(stick.x) >= 0.3 ? Math.sign(stick.x) : 0;
  const y = Math.abs(stick.y) >= 0.3 ? Math.sign(stick.y) : 0;
  if (Math.abs(stick.x) >= Math.abs(stick.y)) {
    if (x < 0) return 'left';
    if (x > 0) return 'right';
  }
  if (y < 0) return 'up';
  if (y > 0) return 'down';
  return 'neutral';
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * 两种皮肤共用的选图规则。
 * 变身形态为每个原候选增加 armor 前缀；前缀不限定美术内容，缺失时回落同名普通动作。
 */
export function resolveSkinAnimation<T>(
  animations: Record<string, T>,
  pose: string | undefined,
  mood: string,
  inputMode: InputMode,
  form: PetForm = 'normal',
): { key: string; animation: T } | null {
  const candidates: string[] = [];
  const add = (key: string) => {
    if (!key) return;
    if (form === 'armor') {
      const armorKey = `armor${capitalize(key)}`;
      if (!candidates.includes(armorKey)) candidates.push(armorKey);
    }
    if (!candidates.includes(key)) candidates.push(key);
  };

  if (pose) {
    if (!(inputMode === 'gamepad' && pose.startsWith('gamepad'))) {
      add(`${inputMode}${capitalize(pose)}`);
    }
    add(pose);
    if (pose === 'mouseLeft') add('pressLeft');
    if (pose === 'mouseRight') add('pressRight');
    if (pose.startsWith('gamepad')) add('gamepad');
  }

  add(`${inputMode}${capitalize(mood)}`);
  if (inputMode === 'gamepad') add('gamepad');
  add(mood);
  add(`${inputMode}Default`);
  add('default');

  for (const key of candidates) {
    if (animations[key]) return { key, animation: animations[key] };
  }
  const fallback = Object.entries(animations)[0];
  return fallback ? { key: fallback[0], animation: fallback[1] } : null;
}
