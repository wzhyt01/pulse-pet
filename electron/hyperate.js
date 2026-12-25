'use strict';

/**
 * HypeRate 云端心率：Apple Watch / Wear OS / Garmin 等设备把心率传到 HypeRate 云，
 * 我们通过它的 Phoenix Channel WebSocket 订阅。
 *
 * 需要两样东西（都在 HypeRate 官网免费拿到）：
 *   - API Token：账号设置里的 API access token
 *   - Device ID：HypeRate App 显示的设备 ID（如 YTP）
 *
 * 协议（Phoenix v2，消息是数组）：[join_ref, ref, topic, event, payload]
 */

const WebSocket = require('ws');

const SOCKET = 'wss://app.hyperate.io/socket/websocket?vsn=2.0.0&token=';

class HyperateClient {
  constructor(onSample) {
    this.onSample = onSample;
    this.socket = null;
    this.deviceId = '';
    this.token = '';
    this.retryTimer = null;
    this.heartbeatTimer = null;
    this.retries = 0;
    this.error = '';
    this.onChange = null;
    this.connected = false;
    this.fatal = false;
  }

  state() {
    return { running: this.connected, deviceId: this.deviceId, error: this.error };
  }

  start(deviceId, token) {
    this.stop();
    this.deviceId = (deviceId || '').trim();
    this.token = (token || '').trim();
    if (!this.deviceId || !this.token) {
      this.error = '请填写 Device ID 与 API Token';
      return false;
    }
    this.error = '';
    this.fatal = false;
    this.open();
    return true;
  }

  open() {
    const socket = new WebSocket(SOCKET + encodeURIComponent(this.token));
    this.socket = socket;
    const deviceId = this.deviceId;

    socket.on('open', () => {
      this.retries = 0;
      this.connected = true;
      this.error = '';
      socket.send(JSON.stringify(['1', '1', `heartbeat:${deviceId}`, 'phx_join', {}]));
      this.heartbeatTimer = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify([null, '2', 'phoenix', 'heartbeat', {}]));
        }
      }, 30000);
      if (this.onChange) this.onChange();
    });

    socket.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const payload = message && message[4];
      const hr = payload && payload.hr;
      if (typeof hr === 'number' && hr > 0) this.onSample(hr);
    });

    socket.on('error', (err) => {
      const message = err.message || '连接失败';
      // Token 无效时不必无限重连
      if (/\b401\b/.test(message)) {
        this.fatal = true;
        this.error = 'API Token 无效，请到 HypeRate 账号页重新获取';
      } else {
        this.error = message;
      }
      if (this.onChange) this.onChange();
    });

    socket.on('close', () => {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
      this.connected = false;
      if (this.socket === socket) this.socket = null;
      if (this.onChange) this.onChange();
      if (!this.deviceId || this.fatal) return;
      this.retries = Math.min(this.retries + 1, 6);
      this.retryTimer = setTimeout(() => this.open(), 800 * this.retries);
    });
  }

  stop() {
    clearTimeout(this.retryTimer);
    clearInterval(this.heartbeatTimer);
    this.retryTimer = null;
    this.heartbeatTimer = null;
    this.connected = false;
    this.fatal = false;
    const socket = this.socket;
    this.socket = null;
    this.deviceId = '';
    this.retries = 0;
    if (socket) {
      try {
        socket.removeAllListeners();
        socket.close();
      } catch {
        /* 忽略 */
      }
    }
  }
}

module.exports = { HyperateClient };
