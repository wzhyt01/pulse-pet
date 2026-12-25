'use strict';

/**
 * 全屏游戏检测：轮询前台窗口，尺寸与某块显示器（物理像素）一致即视为全屏游戏。
 * 只用于「游戏时低占用」——软件读不到对局开始/结束，所以不再联动记录。
 */

// 桌面/开发工具即使占满屏幕也不算游戏，避免误进游戏模式
const EXCLUDED_PROCESSES = new Set([
  'explorer', 'shellexperiencehost', 'searchhost', 'startmenuexperiencehost',
  'trae cn', 'code', 'cursor', 'devenv', 'idea64', 'webstorm64', 'pycharm64',
]);

const ACTIVATE_POLLS = 2;

class GameWatch {
  constructor(send, getPhysicalDisplays) {
    this.send = send;
    this.getPhysicalDisplays = getPhysicalDisplays;
    this.activeWindow = null;
    this.timer = null;
    this.state = { active: false, title: '', process: '' };
    this.polling = false;
    this.candidate = 0;
  }

  async init() {
    try {
      const mod = await import('get-windows');
      this.activeWindow = mod.activeWindow;
      return true;
    } catch (err) {
      console.warn('[game] 前台窗口检测不可用：', err.message);
      return false;
    }
  }

  start() {
    if (!this.activeWindow || this.timer) return Boolean(this.activeWindow);
    this.poll();
    this.timer = setInterval(() => this.poll(), 2500);
    return true;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  isFullscreen(win) {
    if (!win || !win.bounds) return false;
    if (win.owner && win.owner.processId === process.pid) return false;
    if (win.owner && EXCLUDED_PROCESSES.has(String(win.owner.name).toLowerCase().replace(/\.exe$/, ''))) {
      return false;
    }
    const { width, height } = win.bounds;
    return this.getPhysicalDisplays().some(
      (d) => Math.abs(d.width - width) <= 8 && Math.abs(d.height - height) <= 8,
    );
  }

  async poll() {
    if (this.polling) return;
    this.polling = true;
    try {
      const win = await this.activeWindow();
      const hit = this.isFullscreen(win);
      // 连续两次命中才认定进入游戏，避免 Alt-Tab 抖动
      this.candidate = hit ? this.candidate + 1 : 0;
      const active = this.candidate >= ACTIVATE_POLLS;
      const next = {
        active,
        title: active ? win.title || '' : '',
        process: active && win.owner ? win.owner.name : '',
      };
      const changed = next.active !== this.state.active
        || next.title !== this.state.title
        || next.process !== this.state.process;
      this.state = next;
      if (changed) this.send(next);
    } catch (err) {
      if (this.state.active) {
        this.state = { active: false, title: '', process: '' };
        this.send(this.state);
      }
    } finally {
      this.polling = false;
    }
  }
}

module.exports = { GameWatch };
