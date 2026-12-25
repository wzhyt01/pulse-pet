'use strict';

/**
 * 手机中转：局域网 WebSocket / HTTP 服务。
 *
 * 手机（或任何能读心率的设备/自动化 App）把 BPM 发过来即可：
 *   ws://<PC IP>:8765/hr   {"type":"hr","bpm":120}
 *   POST http://<PC IP>:8765/hr   {"bpm":120}
 *   GET  http://<PC IP>:8765/hr?bpm=120
 * 浏览器打开 http://<PC IP>:8765 可以看到中转页与自己的连接状态。
 */

const http = require('http');
const os = require('os');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PULSEPET_RELAY_PORT) || 8765;

function lanAddress() {
  const nets = os.networkInterfaces();
  const candidates = [];
  Object.values(nets).forEach((list) => {
    (list || []).forEach((net) => {
      if (net.family !== 'IPv4' || net.internal) return;
      if (net.address.startsWith('169.254')) return;
      candidates.push(net.address);
    });
  });
  return candidates[0] || '127.0.0.1';
}

const PAGE = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>PulsePet 心率中转</title>
<style>
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:#0b0f17; color:#e8eef8;
         font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif; }
  .card { width:min(420px,88vw); padding:26px 22px; border-radius:18px; background:#141c29;
          border:1px solid rgba(255,255,255,.08); box-shadow:0 20px 50px rgba(0,0,0,.4); }
  h1 { margin:0 0 6px; font-size:19px; }
  p { margin:6px 0; font-size:12px; line-height:1.7; color:#8b98ac; }
  button { margin-top:14px; width:100%; padding:11px; border:none; border-radius:12px; font-size:14px;
           font-weight:600; color:#fff; background:linear-gradient(135deg,#ff7d9c,#7c5cff); }
  #bpm { margin-top:14px; font-size:46px; font-weight:700; text-align:center; color:#ff8fa5; }
  #bpm small { font-size:12px; color:#8b98ac; font-weight:500; }
  code { color:#c7d2e4; }
  #warn { display:none; margin-top:12px; padding:10px 12px; border-radius:12px; font-size:12px; line-height:1.7;
          color:#ffd7dd; background:rgba(244,63,94,.14); border:1px solid rgba(244,63,94,.35); }
</style>
</head>
<body>
  <div class="card">
    <h1>PulsePet 心率中转</h1>
    <p>保持本页开着，桌宠就会实时显示手机推来的心率。</p>
    <div id="bpm">-- <small>BPM</small></div>
    <button id="connect">连接心率设备（Web Bluetooth）</button>
    <p id="warn"></p>
    <p id="status">正在连接电脑…</p>
    <p>也可以让任意 App 直接推送：<br /><code>POST /hr {"bpm":120}</code></p>
  </div>
<script>
  const statusEl = document.getElementById('status');
  const bpmEl = document.getElementById('bpm');
  let ws = null;
  function connect() {
    ws = new WebSocket('ws://' + location.host + '/hr');
    ws.onopen = () => { statusEl.textContent = '已连接电脑，等待心率…'; };
    ws.onclose = () => { statusEl.textContent = '连接断开，重试中…'; setTimeout(connect, 2000); };
  }
  connect();
  function show(bpm) {
    bpmEl.innerHTML = bpm + ' <small>BPM</small>';
  }
  function send(bpm) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'hr', bpm }));
  }

  const warnEl = document.getElementById('warn');
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // 蓝牙不可用时直接在页面上说明原因，不用点按钮才发现
  function warnIfUnsupported() {
    if (navigator.bluetooth) return false;
    warnEl.style.display = 'block';
    if (isIOS) {
      warnEl.innerHTML = 'iPhone 的 Safari 不支持 Web Bluetooth，本页在手机上读不到手环。可行做法：<br>'
        + '① 装 Bluefy 浏览器（App Store 免费），用它打开本页；<br>'
        + '② 或直接在电脑上用「BLE 直连」，已经可用。';
    } else if (!window.isSecureContext) {
      warnEl.innerHTML = '当前地址不是安全上下文，浏览器已禁用蓝牙。二选一：<br>'
        + '① Chrome 打开 chrome://flags/#unsafely-treat-insecure-origin-as-secure，填入 ' + location.origin
        + ' 并启用，重启浏览器后重开本页<br>'
        + '② 电脑执行 adb reverse tcp:8765 tcp:8765，手机改用 http://localhost:8765';
    } else {
      warnEl.innerHTML = '当前浏览器不支持 Web Bluetooth，请改用安卓 Chrome。';
    }
    return true;
  }
  warnIfUnsupported();

  // 先按标准 0x180D 取，取不到就遍历服务找 0x2A37
  async function findCharacteristic(server) {
    try {
      const service = await server.getPrimaryService('heart_rate');
      return await service.getCharacteristic('heart_rate_measurement');
    } catch (err) { /* 继续枚举 */ }
    const services = await server.getPrimaryServices();
    for (const service of services) {
      try {
        const list = await service.getCharacteristics();
        const hit = list.find((item) => item.uuid.toLowerCase().includes('2a37'));
        if (hit) return hit;
      } catch (err) { /* 跳过 */ }
    }
    return null;
  }

  async function listen(device) {
    const server = await device.gatt.connect();
    const characteristic = await findCharacteristic(server);
    if (!characteristic) throw new Error('该设备没有心率测量特征（0x2A37）');
    await characteristic.startNotifications();
    characteristic.addEventListener('characteristicvaluechanged', (event) => {
      const view = event.target.value;
      const flags = view.getUint8(0);
      const bpm = (flags & 0x01) ? view.getUint16(1, true) : view.getUint8(1);
      show(bpm);
      send(bpm);
      statusEl.textContent = (device.name || '设备') + ' 已连接';
    });
  }

  document.getElementById('connect').addEventListener('click', async () => {
    if (warnIfUnsupported()) return;
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['heart_rate', 'battery_service', 'device_information', 'generic_access'],
      });
      statusEl.textContent = '正在连接 ' + (device.name || '设备') + '…';
      await listen(device);
      device.addEventListener('gattserverdisconnected', () => {
        statusEl.textContent = '已断开，正在重连…';
        setTimeout(() => listen(device).catch(() => {}), 1500);
      });
    } catch (err) {
      statusEl.textContent = '连接失败：' + err.message;
    }
  });
</script>
</body>
</html>`;

class RelayServer {
  constructor(onSample) {
    this.onSample = onSample;
    this.server = null;
    this.wss = null;
    this.clients = 0;
    this.port = PORT;
    this.address = lanAddress();
  }

  url() {
    return `http://${this.address}:${this.port}`;
  }

  handleBpm(bpm) {
    const value = Math.round(Number(bpm));
    if (!Number.isFinite(value) || value < 25 || value > 250) return false;
    this.onSample(value);
    return true;
  }

  start() {
    if (this.server) return Promise.resolve(true);
    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

        if (req.method === 'GET' && url.pathname === '/') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          res.end(PAGE);
          return;
        }

        if (url.pathname === '/hr') {
          const fromQuery = url.searchParams.get('bpm');
          if (req.method === 'GET' && fromQuery) {
            const ok = this.handleBpm(fromQuery);
            res.writeHead(ok ? 200 : 400, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok }));
            return;
          }
          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk) => { body += chunk; if (body.length > 2048) req.destroy(); });
            req.on('end', () => {
              let bpm = body.trim();
              try {
                const parsed = JSON.parse(body);
                bpm = typeof parsed === 'number' ? parsed : parsed.bpm;
              } catch {
                /* 允许直接发纯数字 */
              }
              const ok = this.handleBpm(bpm);
              res.writeHead(ok ? 200 : 400, {
                'content-type': 'application/json',
                'access-control-allow-origin': '*',
              });
              res.end(JSON.stringify({ ok }));
            });
            return;
          }
        }

        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
      });

      const wss = new WebSocketServer({ server, path: '/hr' });
      // 端口被占用时 http server 和 wss 都会抛 error，必须都兜住，否则整个进程崩
      wss.on('error', (err) => console.warn('[relay] WebSocket 错误', err.message));
      wss.on('connection', (socket) => {
        this.clients += 1;
        if (this.onChange) this.onChange();
        socket.on('close', () => {
          this.clients = Math.max(0, this.clients - 1);
          if (this.onChange) this.onChange();
        });
        socket.on('message', (raw) => {
          const text = raw.toString().trim();
          let bpm = text;
          try {
            const parsed = JSON.parse(text);
            bpm = typeof parsed === 'number' ? parsed : parsed.bpm;
          } catch {
            /* 纯数字也可以 */
          }
          this.handleBpm(bpm);
        });
      });

      let retries = 0;
      const listen = () => server.listen(this.port, '0.0.0.0', () => {
        this.server = server;
        this.wss = wss;
        console.log(`[relay] 心率中转已启动 ${this.url()}`);
        resolve(true);
      });

      server.on('error', (err) => {
        // 刚 stop() 完立刻 start() 时端口可能还没释放，稍等重试
        if (err.code === 'EADDRINUSE' && retries < 4) {
          retries += 1;
          setTimeout(listen, 400);
          return;
        }
        console.warn('[relay] 启动失败', err.message);
        this.server = null;
        resolve(false);
      });

      listen();
    });
  }

  stop() {
    if (this.wss) this.wss.close();
    if (this.server) this.server.close();
    this.wss = null;
    this.server = null;
    this.clients = 0;
  }

  state() {
    return {
      running: Boolean(this.server),
      url: this.url(),
      clients: this.clients,
    };
  }
}

module.exports = { RelayServer };
