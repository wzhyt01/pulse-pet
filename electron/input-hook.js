'use strict';

/**
 * 全局键鼠监听（Windows/macOS/Linux，基于 uiohook-napi）。
 * 把底层事件压缩成桌宠动画需要的两个信号：
 *   - input:key   { side: 'left' | 'right' }   键盘/鼠标点击 -> 对应爪子按下
 *   - input:move  { dx, dy }                   鼠标相对位移 -> 眼珠跟随 (-1 ~ 1)
 */

let uiohook = null;
let UiohookKey = null;
try {
  const mod = require('uiohook-napi');
  uiohook = mod.uIOhook;
  UiohookKey = mod.UiohookKey;
} catch (err) {
  console.warn('[input] 全局键鼠监听不可用：', err.message);
}

const LEFT_KEYS = new Set(
  [
    'Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'X', 'C', 'V', 'B',
    '1', '2', '3', '4', '5', 'Tab', 'Escape', 'Shift', 'Ctrl', 'Alt', 'CapsLock', 'Backquote',
  ].map((name) => UiohookKey && UiohookKey[name]).filter((v) => v !== undefined),
);

// 反查表：键码 -> 键名，用于把「按了哪个键」显示到桌宠上
const KEY_BY_CODE = new Map();
if (UiohookKey) {
  Object.entries(UiohookKey).forEach(([name, code]) => {
    if (typeof code === 'number' && !KEY_BY_CODE.has(code)) {
      KEY_BY_CODE.set(code, name);
    }
  });
}

function keyName(code) {
  const name = KEY_BY_CODE.get(code);
  if (!name) return 'Key';
  return name;
}

const RIGHT_KEYS = new Set(
  [
    'Y', 'U', 'I', 'O', 'P', 'H', 'J', 'K', 'L', 'N', 'M',
    '6', '7', '8', '9', '0', 'Space', 'Enter', 'Backspace',
    'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown',
    'Semicolon', 'Quote', 'BracketLeft', 'BracketRight', 'Backslash',
    'Comma', 'Period', 'Slash', 'Minus', 'Equal',
    'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4',
    'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9',
    'ShiftRight', 'CtrlRight', 'AltRight',
    'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
  ].map((name) => UiohookKey && UiohookKey[name]).filter((v) => v !== undefined),
);

class InputHook {
  constructor(send, isEnabled, isCapturing = () => false) {
    this.send = send;
    this.isEnabled = isEnabled;
    this.isCapturing = isCapturing;
    this.running = false;
    this.lastMoveSent = 0;
    this.lastPos = null;
    this.keyBudget = { count: 0, resetAt: 0 };
    this.altSide = false;

    this.onKeyDown = this.onKeyDown.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
  }

  get available() {
    return Boolean(uiohook);
  }

  start() {
    if (!uiohook || this.running) return this.available;
    uiohook.on('keydown', this.onKeyDown);
    uiohook.on('mousedown', this.onMouseDown);
    uiohook.on('mousemove', this.onMouseMove);
    uiohook.start();
    this.running = true;
    return true;
  }

  stop() {
    if (!uiohook || !this.running) return;
    uiohook.off('keydown', this.onKeyDown);
    uiohook.off('mousedown', this.onMouseDown);
    uiohook.off('mousemove', this.onMouseMove);
    uiohook.stop();
    this.running = false;
  }

  // 防止长按/高频输入把渲染进程刷爆
  withinKeyBudget() {
    const now = Date.now();
    if (now > this.keyBudget.resetAt) {
      this.keyBudget = { count: 0, resetAt: now + 1000 };
    }
    this.keyBudget.count += 1;
    return this.keyBudget.count <= 24;
  }

  onKeyDown(event) {
    if (this.isCapturing()) return;
    const name = keyName(event.keycode);
    const settings = this.isEnabled();
    let side;
    if (LEFT_KEYS.has(event.keycode)) side = 'left';
    else if (RIGHT_KEYS.has(event.keycode)) side = 'right';
    else {
      this.altSide = !this.altSide;
      side = this.altSide ? 'left' : 'right';
    }
    // 热键动作与灯效分开发送；feedbackOnly 保证静息时不会因此进入输入模式
    const feedback = { side, key: name, source: 'keyboard', feedbackOnly: true };
    const transformKey = String(settings.transformKey || '');
    if (transformKey && name === transformKey) {
      this.send('input:key', feedback);
      this.send('input:transform', { source: 'keyboard', key: name });
      return;
    }
    // 特殊动作热键独立于「键盘敲击联动」，同样保留对应键位灯效
    const specialKey = String(settings.specialKey || '');
    if (specialKey && name === specialKey) {
      this.send('input:key', feedback);
      this.send('input:special', { source: 'keyboard', key: name });
      return;
    }
    if (!settings.typingMotion) return;
    if (!this.withinKeyBudget()) return;
    this.send('input:key', { side, key: name, source: 'keyboard' });
  }

  onMouseDown(event) {
    if (!this.isEnabled().clickMotion) return;
    const key = event.button === 2 ? 'MouseRight' : event.button === 3 ? 'MouseMiddle' : 'MouseLeft';
    this.send('input:key', { side: event.button === 2 ? 'right' : 'left', key, source: 'mouse' });
  }

  onMouseMove(event) {
    if (!this.isEnabled().mouseFollow) return;
    const now = Date.now();
    if (now - this.lastMoveSent < 60) return;
    if (!this.lastPos) {
      this.lastPos = { x: event.x, y: event.y };
      return;
    }
    const dx = event.x - this.lastPos.x;
    const dy = event.y - this.lastPos.y;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    this.lastPos = { x: event.x, y: event.y };
    this.lastMoveSent = now;
    const clamp = (v) => Math.max(-1, Math.min(1, v / 90));
    this.send('input:move', { dx: clamp(dx), dy: clamp(dy) });
  }
}

module.exports = { InputHook };
