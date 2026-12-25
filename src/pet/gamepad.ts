/**
 * Xbox 手柄支持（Chromium Gamepad API）。
 *
 * 说明：Gamepad API 依赖窗口所在进程能拿到设备状态。桌宠窗口是覆盖层，
 * 全屏游戏时通常没有焦点，Chromium 在 Windows 上会继续上报已连接的设备，
 * 若你的环境读不到，可在面板里关掉手柄联动，或点一下桌宠让其获得焦点。
 */

type Side = 'left' | 'right';

interface GamepadBinding {
  key: string;
  side: Side;
}

// Xbox 标准布局按钮索引
const BUTTONS: Record<number, GamepadBinding> = {
  0: { key: 'A', side: 'right' },
  1: { key: 'B', side: 'right' },
  2: { key: 'X', side: 'right' },
  3: { key: 'Y', side: 'right' },
  4: { key: 'LB', side: 'left' },
  5: { key: 'RB', side: 'right' },
  6: { key: 'LT', side: 'left' },
  7: { key: 'RT', side: 'right' },
  8: { key: 'View', side: 'left' },
  9: { key: 'Menu', side: 'right' },
  10: { key: 'LeftStick', side: 'left' },
  11: { key: 'RightStick', side: 'right' },
  12: { key: 'DPadUp', side: 'left' },
  13: { key: 'DPadDown', side: 'left' },
  14: { key: 'DPadLeft', side: 'left' },
  15: { key: 'DPadRight', side: 'right' },
};

export interface GamepadOptions {
  onPress: (binding: { key: string; side: Side }) => void;
  /** 当前实际按住的手柄按钮；只来自 Gamepad API，不与键鼠状态混用 */
  onButtons: (keys: string[]) => void;
  /** 右摇杆：眼神方向 */
  onLook: (vector: { x: number; y: number }) => void;
  /** 左摇杆：宠物把手柄往这个方向递出去 */
  onStick: (vector: { x: number; y: number }) => void;
  /** 连接 / 断开 */
  onConnected: (connected: boolean) => void;
  /** 用户指定的特殊动作键（如 A / X / LB），命中时不再走普通按键 */
  specialButton?: string;
  onSpecial?: (binding: { key: string; side: Side }) => void;
  /** 独立变身键；优先于特殊键，不进入普通输入，也不显示按钮灯效 */
  transformButton?: string;
  onTransform?: (binding: { key: string; side: Side }) => void;
}

export function startGamepad({
  onPress, onButtons, onLook, onStick, onConnected, specialButton, onSpecial, transformButton, onTransform,
}: GamepadOptions): () => void {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return () => {};
  }

  let previous = new Set<string>();
  let lastLook = { x: 0, y: 0 };
  let lastStick = { x: 0, y: 0 };
  let isConnected = false;
  let timer = 0;

  const poll = () => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const connected = Array.from(pads).filter((pad): pad is Gamepad => Boolean(pad && pad.connected));
    const pressed = new Set<string>();
    let look = { x: 0, y: 0 };
    let stick = { x: 0, y: 0 };

    const dead = 0.25;
    connected.forEach((pad) => {
      pad.buttons.forEach((button, index) => {
        const binding = BUTTONS[index];
        if (!binding) return;
        if (!button.pressed) return;
        pressed.add(binding.key);
        if (!previous.has(binding.key)) {
          if (transformButton && binding.key === transformButton) onTransform?.(binding);
          else if (specialButton && binding.key === specialButton && onSpecial) onSpecial(binding);
          else onPress(binding);
        }
      });

      // 右摇杆（axes 2/3）控制视线，左摇杆（axes 0/1）控制递手柄方向
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (Math.abs(rx) > dead || Math.abs(ry) > dead) look = { x: rx, y: ry };

      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      if (Math.abs(lx) > dead || Math.abs(ly) > dead) stick = { x: lx, y: ly };
    });

    const nowConnected = connected.length > 0;
    if (nowConnected !== isConnected) {
      isConnected = nowConnected;
      onConnected(nowConnected);
    }

    if (Math.abs(look.x - lastLook.x) > 0.02 || Math.abs(look.y - lastLook.y) > 0.02) {
      lastLook = look;
      onLook(look);
    }
    if (Math.abs(stick.x - lastStick.x) > 0.02 || Math.abs(stick.y - lastStick.y) > 0.02) {
      lastStick = stick;
      onStick(stick);
    }

    const buttonsChanged = pressed.size !== previous.size
      || Array.from(pressed).some((key) => !previous.has(key));
    if (buttonsChanged) {
      onButtons(Array.from(pressed).filter((key) => key !== transformButton));
    }
    previous = pressed;
    timer = window.setTimeout(poll, 40);
  };

  poll();
  return () => window.clearTimeout(timer);
}
