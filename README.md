# PulsePet · 心率桌宠

把你的实时心率变成桌面上的一只猫：心率越高它越兴奋，打字、点鼠标、握手柄它都有反应，对局结束还能生成一份心率报告。

> 心率算法是可插拔的：内置一套简单可解释的实现，你也可以写自己的算法丢进 `algorithms` 目录，面板里立刻可选。

**中文** · [English](#english)

![桌宠](docs/images/pet-window.png)
![控制面板](docs/images/panel.png)

---

## 这个项目是什么

- 一个 **Windows 桌面宠物 + 心率可视化** 程序（Electron + React + TypeScript）。
- 定位：坐在屏幕角落、始终置顶、不抢焦点，用来「看见」自己在游戏或工作里的心率状态。
- 宠物是**手环式游戏模式**的呈现：5 档心率区间、警戒提醒、对局记录与报告、情绪/压力估算。
- 允许**替换心率分析算法**（`%APPDATA%\pulse-pet\algorithms\*.js`），也可以用雪碧图做自己的皮肤。
- 完全本地运行：不注册账号、不上传数据；只有你主动选择 HypeRate 数据源时才会连接它的服务。

## 功能总览

### 1. 心率接入（4 种数据源）

| 数据源 | 说明 |
| --- | --- |
| 模拟数据（默认） | 生成模拟心率，用于预览皮肤、动作和算法效果 |
| 蓝牙手环直连 | 通过 BLE 心率服务（0x180D）连接手环 / 胸带 |
| 手机局域网中转 | 内置 WebSocket + HTTP 服务，端口默认 `8765`，手机把 BPM 发过来即可 |
| HypeRate.io | 填写 HypeRate 设备 ID 与 API Token，订阅它的实时心率 |

中转服务支持的写法：

```bash
# WebSocket
ws://<电脑IP>:8765/hr        {"type":"hr","bpm":120}
# HTTP POST
curl -X POST http://<电脑IP>:8765/hr -H "Content-Type: application/json" -d "{\"bpm\":120}"
# HTTP GET
curl "http://<电脑IP>:8765/hr?bpm=120"
```

浏览器打开 `http://<电脑IP>:8765` 能看到中转页和当前连接状态；端口可用环境变量 `PULSEPET_RELAY_PORT` 改。

### 2. 心率区间与警戒

- 5 档区间（待机 / 进入状态 / 战斗中 / 白热化 / 爆表），名称可自定义。
- 两种切分方式：**按最大心率百分比**（默认 50 / 60 / 75 / 88%）或**固定 BPM 边界**。
- 警戒阈值可设，超过阈值可选提示音；区间颜色会同步到宠物的键位灯效和 HUD。

### 3. 桌宠联动

- **键盘**：打字时双爪轮流敲击，键盘上对应键位亮灯。
- **鼠标**：左右键点击时爪子反馈、鼠标按键亮灯；键盘模式下移动或点击鼠标，角色右手会搭到鼠标上。
- **手柄**：全按键点亮虚拟手柄，左摇杆推动手柄摇杆，右摇杆触发视线动作。
- **视线跟随**：可选让眼睛跟随鼠标方向。
- 以上联动均可单独关闭。

### 4. 静息模式

- 无输入且心率平静达到设定时间后进入静息（默认 45 秒，可设 **1～300 秒**，也可整体关闭）。
- 进入 / 离开静息各有一段过渡动作（坐在电脑前 ↔ 静息站姿）。
- 静息状态下的特殊动作与输入状态下的特殊动作是**两套**，互不干扰。

### 5. 特殊动作热键

- 可分别绑定键盘键和手柄键。
- 输入状态下按键触发的动作，静息状态下按键触发的动作，两者独立配置。
- 热键本身也保留键位反馈：即使当前状态不允许变身，按键灯仍然会亮。

### 6. 变身系统（可选设计）

- 独立的**变身键**（键盘 / 手柄各可自定义），默认留空即关闭。
- **只有静息状态可以变身**；键盘或手柄输入状态下按变身键不会切换，也不会进入输入模式。
- 变身可以是任何第二形象：穿甲、化形、换装、变成妖怪等，铠甲只是示例。
- 变身前后可以使用不同的动作；所有动作都可以提供变身版本，缺省时自动回落到普通同名动作。
- 皮肤不提供变身素材时，整个功能不出现，不影响正常使用。

### 7. 心率胶囊（HUD）

- 独立的小窗口，可缩放、可横排或纵排、可显示迷你心率曲线。
- 与桌宠一样置顶、不抢焦点，可在托盘里单独显示 / 隐藏。

### 8. 情绪与压力分析

- 内置算法把心率序列翻译成**压力值（0～100）**与**四种情绪**：兴奋 / 专注 / 紧张 / 轻松。
- 算法只有「心率强度 + 短期波动 + 上升趋势」三个因素，结果可解释、可替换。
- 支持**自定义算法插件**，详见下一节。

### 9. 对局记录与报告

- 手动开始 / 结束记录，报告自动保存在本地。
- 报告内容：平均 / 最高 / 最低心率、主区间、主要情绪、心率曲线（含区间阈值虚线）、区间分布、情绪分布、压力分布。
- 支持按时间段截取后再生成报告。
- 可导出 **PNG 图片** 或 **JSON 数据**；历史记录文件夹可从托盘或面板打开。

### 10. 皮肤系统

- 内置「经典小猫」，无需配置即可用。
- 外部皮肤放在 `%APPDATA%\pulse-pet\skins\<皮肤id>\`，用雪碧图 + `manifest.json` 描述动画、键位灯位、鼠标与手柄反馈。
- 完整规范（87 键布局、镜像约定、特殊动作、变身、验收清单）见 [docs/皮肤开发.md](docs/皮肤开发.md)。

**安装外部皮肤：**

皮肤包解压后整个文件夹放到 `%APPDATA%\pulse-pet\skins\<皮肤id>\`（里面要有 `manifest.json`），重启后在控制面板的皮肤下拉里选择。

**预置皮肤：**

仓库的 `skins/` 目录下附带了 5 套制作好的皮肤。它们**不会**随软件自动下载或打包进安装包，需要的请自行从仓库下载后放入上述目录。

> 说明：预置皮肤由 AI 辅助制作，可能仍存在些许动作/显示上的小 BUG，还请见谅。

### 11. 游戏时低占用

- 轮询前台窗口，识别全屏游戏后降低刷新与动作开销，只保留必要的 BPM 显示。
- 只做资源节省，不会因为检测到游戏就自动开始或结束记录。

### 12. 托盘与面板

- 桌宠窗口不占任务栏，托盘是唯一入口：打开控制面板 / 对局报告 / 显示桌宠 / 显示心率胶囊 / 历史记录文件夹 / 退出。
- 设置自动保存到 `%APPDATA%\pulse-pet\settings.json`，重启后保留。

## 如何运行

环境要求：**Windows 10/11**、**Node.js 20+**。

```bash
git clone https://github.com/wzhyt01/pulse-pet.git
cd pulse-pet
npm install
npm run dev     # 开发模式：Vite + Electron 热更新
```

其他命令：

```bash
npm start       # 构建前端后以生产模式启动
npm run pack    # 打包成 Windows 安装包（输出到 release/）
```

## 心率算法插件

### 放在哪里

```
%APPDATA%\pulse-pet\algorithms\
```

放进去的每个 `.js` 都必须是 **CommonJS** 文件（`module.exports = {...}`）。面板「心率区间 → 分析算法」下拉里会出现它旁边的「算法目录」按钮，可以直接打开这个文件夹；切回面板或点重载即可生效。

```powershell
# 快速打开算法目录
explorer "%APPDATA%\pulse-pet\algorithms"
```

### 接口

```js
// %APPDATA%\pulse-pet\algorithms\my-algo.js
module.exports = {
  id: 'my-algo',              // 唯一标识，不能是 'default'
  name: '我的算法',            // 面板里显示的名字
  description: '一句话说明',   // 可选，缺省显示文件名

  analyze(window, settings) {
    // window：最近的样本数组，最后一条是最新样本，最多 30 条
    //   [{ bpm: 128, ts: 1712345678901, zone: 2 }, ...]
    // settings：当前设置，含 maxHeartRate / restHeartRate / zoneThresholds /
    //   zoneBoundaries / zoneMode / alertBpm 等
    return {
      stress: 42,                        // 0～100
      emotion: 'focus',                  // excited | focus | tense | relaxed
      scores: {                          // 可选，0～1，用于报告里的情绪分布
        excited: 0.2,
        focus: 0.7,
        tense: 0.3,
        relaxed: 0.1,
      },
    };
  },
};
```

### 返回值说明

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `stress` | number | 压力值，取值 0～100；会被四舍五入并夹紧到该范围 |
| `emotion` | string | 必须是 `excited` / `focus` / `tense` / `relaxed` 之一；非法值按 `relaxed` 处理 |
| `scores` | object | 四个情绪的分值，0～1，保留两位小数；缺省按 0 处理 |

行为约定：

- `analyze` 抛异常**不会中断主流程**，会自动回退到内置算法，并只在控制台提示一次。
- `id` 重复或缺失、`analyze` 不是函数时，该文件会被跳过并在控制台给出警告。
- 文件被修改后重新加载即可生效，不需要重启应用。

### 一个完整示例：只看心率区间的极简算法

```js
module.exports = {
  id: 'zone-only',
  name: '只看区间',
  description: '用心率区间直接映射压力，适合先跑通流程',
  analyze(window, settings) {
    const last = window[window.length - 1];
    if (!last) return { stress: 0, emotion: 'relaxed' };
    const zone = Number(last.zone) || 0;                 // 0～4
    const stress = Math.min(100, zone * 25);
    const emotion = zone >= 3 ? 'tense' : zone === 2 ? 'focus' : 'relaxed';
    return { stress, emotion, scores: { excited: zone / 4, focus: zone === 2 ? 0.8 : 0.1, tense: zone >= 3 ? 0.8 : 0.1, relaxed: 1 - zone / 4 } };
  },
};
```

## 数据存放位置

| 路径 | 内容 |
| --- | --- |
| `%APPDATA%\pulse-pet\settings.json` | 全部设置 |
| `%APPDATA%\pulse-pet\algorithms\` | 自定义心率算法 |
| `%APPDATA%\pulse-pet\skins\` | 外部皮肤 |
| `%APPDATA%\pulse-pet\sessions\` | 历史记录 JSON |
| `%APPDATA%\pulse-pet\last-report.json` | 最近一份报告 |

删除整个 `pulse-pet` 文件夹即可恢复出厂状态（皮肤和算法会一起删掉，注意备份）。

## 目录结构

```
electron/        主进程：窗口、托盘、心率源、算法注册表、输入钩子、记录与报告
src/pet/         桌宠渲染（内置小猫、雪碧图皮肤、输入联动）
src/panel/       控制面板
src/hud/         心率胶囊窗口
src/report/      对局报告窗口
src/shared/      类型、区间、皮肤动画解析等共享逻辑
docs/            皮肤开发文档
skins/           5 套预置皮肤素材（需手动下载放入皮肤目录，不随软件自动下载）
scripts/         截图等辅助脚本
```

## 说明

- 本项目未附带开源许可证，默认保留所有权利；如需他人复用请自行补充 `LICENSE`。
- 安装包未做代码签名，首次运行 Windows 可能提示 SmartScreen，选择「更多信息 → 仍要运行」即可。
- 心率数据仅用于本地展示与分析，不构成任何医疗建议。
- 预置的 5 套皮肤由 AI 制作，可能存在少量显示或动作 BUG，欢迎自行修改完善。

---

# English

Turn your real-time heart rate into a desktop cat: the higher your BPM, the more excited it gets. It reacts to typing, mouse clicks and gamepad input, and can produce a heart-rate report after a session.

> The analysis algorithm is pluggable: a simple, explainable one ships built in, and you can drop your own into the `algorithms` folder — it shows up in the panel immediately.

![Desktop pet](docs/images/pet-window.png)
![Control panel](docs/images/panel.png)

## What this project is

- A **Windows desktop pet + heart-rate visualizer** built with Electron, React and TypeScript.
- It sits in a corner of your screen, always on top and click-through, so you can *see* your heart rate while gaming or working.
- The pet is a "band-style game mode" presentation: 5 heart-rate zones, alerts, session recording and reports, emotion/stress estimation.
- The **analysis algorithm is replaceable** (`%APPDATA%\pulse-pet\algorithms\*.js`), and skins can be authored as sprite sheets.
- Fully local: no account, no upload. It only contacts HypeRate if you explicitly pick that data source.

## Features

### 1. Heart-rate sources (4)

| Source | Notes |
| --- | --- |
| Mock data (default) | Synthetic BPM for previewing skins, animations and algorithms |
| BLE band | Connects to a band/chest strap via the standard Heart Rate Service (0x180D) |
| Phone over LAN | Built-in WebSocket + HTTP server on port `8765`; the phone just posts BPM |
| HypeRate.io | Provide a device ID and API token to subscribe to live BPM |

Relay endpoints:

```bash
ws://<PC-IP>:8765/hr        {"type":"hr","bpm":120}
curl -X POST http://<PC-IP>:8765/hr -H "Content-Type: application/json" -d "{\"bpm\":120}"
curl "http://<PC-IP>:8765/hr?bpm=120"
```

Opening `http://<PC-IP>:8765` in a browser shows a relay page with the current connection state. Override the port with `PULSEPET_RELAY_PORT`.

### 2. Zones and alerts

- 5 zones (Idle / Warming up / In combat / Overdrive / Redline) with editable names.
- Two modes: **percent of max heart rate** (default 50 / 60 / 75 / 88%) or **fixed BPM boundaries**.
- Configurable alert threshold with optional sound; zone colors drive key lights and the HUD.

### 3. Desktop-pet reactions

- **Keyboard**: paws type alternately and the matching key lights up.
- **Mouse**: left/right click feedback, mouse buttons light up; in keyboard mode the character's right hand rests on the mouse while you move or click it.
- **Gamepad**: every button lights the virtual pad, the left stick moves its stick, the right stick triggers gaze actions.
- **Gaze follow**: optional eye tracking toward the cursor.
- Every reaction can be turned off individually.

### 4. Rest mode

- After a configurable period without input and with a calm heart rate (default 45 s, settable **1–300 s**, or disabled), the pet goes to rest.
- Entering and leaving rest each play their own transition animation (sitting at the desk ↔ standing idle).
- Rest and input states use **two separate** special animations.

### 5. Special-action hotkeys

- Separate keyboard and gamepad bindings.
- The action triggered in input state and the one triggered in rest state are configured independently.
- Hotkeys still produce key-light feedback, even when the current state forbids the action (for example transform).

### 6. Transform system (optional)

- A dedicated **transform key** (keyboard / gamepad, both optional and empty by default).
- **Only allowed while resting**; pressing it during keyboard or gamepad input does nothing and does not enter input mode.
- The second form can be anything — armor, a different creature, a costume — armor is just an example.
- Before/after transform may use different animations; every animation can have a transformed variant and falls back to the normal one when omitted.
- If a skin ships no transform assets, the feature simply doesn't appear.

### 7. Heart-rate HUD

- A separate small always-on-top window: scalable, horizontal or vertical layout, optional sparkline.
- Can be shown or hidden independently from the tray.

### 8. Emotion and stress analysis

- The built-in algorithm turns a heart-rate window into a **stress score (0–100)** and one of **four emotions**: excited / focus / tense / relaxed.
- Only three factors are used — intensity, short-term volatility and trend — so results stay explainable and replaceable.
- Custom algorithm plugins are supported (see below).

### 9. Session recording and reports

- Start/stop a session manually; the report is kept locally.
- Contains average / max / min BPM, dominant zone, dominant emotion, a heart-rate curve with zone threshold lines, plus zone, emotion and stress distributions.
- A sub-range can be trimmed before generating the report.
- Export as **PNG** or **JSON**; the history folder is reachable from the tray or the panel.

### 10. Skin system

- Ships with the built-in "classic cat", usable without any configuration.
- External skins live in `%APPDATA%\pulse-pet\skins\<id>\` as sprite sheets plus `manifest.json` describing animations, key-light maps and mouse/gamepad feedback.
- The full spec (87-key layout, mirroring convention, special actions, transform, acceptance list) is in [docs/皮肤开发.md](docs/皮肤开发.md) (Chinese).

**Installing custom skins:**

Unzip the skin pack and place the entire folder into `%APPDATA%\pulse-pet\skins\<skin-id>\` (it must contain `manifest.json`). Restart the app and select it from the skin dropdown in the control panel.

**Prebuilt skins:**

The `skins/` directory in this repository contains 5 ready-made skins. They are **not** downloaded automatically or bundled with the software; download them manually from the repository and place them into the folder above if needed.

> Note: The prebuilt skins were created with AI assistance and may still contain minor animation/display bugs. Apologies for any inconvenience.

### 11. Low overhead while gaming

- Polls the foreground window and, on detecting a fullscreen game, reduces refresh and animation cost while keeping BPM visible.
- It only saves resources — game detection never starts or stops a recording.

### 12. Tray and panel

- The pet window is not in the taskbar, so the tray is the entry point: control panel / report / show pet / show HUD / history folder / quit.
- Settings persist in `%APPDATA%\pulse-pet\settings.json`.

## Getting started

Requirements: **Windows 10/11** and **Node.js 20+**.

```bash
git clone https://github.com/wzhyt01/pulse-pet.git
cd pulse-pet
npm install
npm run dev     # dev mode: Vite + Electron with HMR
```

Other scripts:

```bash
npm start       # build the frontend, then run in production mode
npm run pack    # build a Windows installer into release/
```

## Heart-rate algorithm plugins

### Where to put them

```
%APPDATA%\pulse-pet\algorithms\
```

Every `.js` file must be **CommonJS** (`module.exports = {...}`). It appears in the panel under "Analysis algorithm", next to an "Algorithm folder" button that opens this directory. Reload to apply.

### Interface

```js
// %APPDATA%\pulse-pet\algorithms\my-algo.js
module.exports = {
  id: 'my-algo',              // unique, must not be 'default'
  name: 'My algorithm',       // shown in the panel
  description: 'One-liner',   // optional, defaults to the file name

  analyze(window, settings) {
    // window: recent samples, newest last, at most 30 entries
    //   [{ bpm: 128, ts: 1712345678901, zone: 2 }, ...]
    // settings: current settings (maxHeartRate, restHeartRate, zoneThresholds,
    //   zoneBoundaries, zoneMode, alertBpm, ...)
    return {
      stress: 42,                        // 0–100
      emotion: 'focus',                  // excited | focus | tense | relaxed
      scores: {                          // optional, 0–1, used by report distributions
        excited: 0.2,
        focus: 0.7,
        tense: 0.3,
        relaxed: 0.1,
      },
    };
  },
};
```

### Return values

| Field | Type | Description |
| --- | --- | --- |
| `stress` | number | Stress score, 0–100; rounded and clamped |
| `emotion` | string | One of `excited` / `focus` / `tense` / `relaxed`; anything else falls back to `relaxed` |
| `scores` | object | Per-emotion scores, 0–1, rounded to two decimals; missing keys count as 0 |

Behaviour:

- A throwing `analyze` **never breaks the pipeline**: it falls back to the built-in algorithm and warns once in the console.
- Files with a missing/duplicate `id` or a non-function `analyze` are skipped with a console warning.
- Edit the file and reload — no restart needed.

### Complete example: a minimal zone-only algorithm

```js
module.exports = {
  id: 'zone-only',
  name: 'Zone only',
  description: 'Maps the heart-rate zone straight to stress',
  analyze(window, settings) {
    const last = window[window.length - 1];
    if (!last) return { stress: 0, emotion: 'relaxed' };
    const zone = Number(last.zone) || 0;                 // 0–4
    const stress = Math.min(100, zone * 25);
    const emotion = zone >= 3 ? 'tense' : zone === 2 ? 'focus' : 'relaxed';
    return { stress, emotion, scores: { excited: zone / 4, focus: zone === 2 ? 0.8 : 0.1, tense: zone >= 3 ? 0.8 : 0.1, relaxed: 1 - zone / 4 } };
  },
};
```

## Where data lives

| Path | Contents |
| --- | --- |
| `%APPDATA%\pulse-pet\settings.json` | All settings |
| `%APPDATA%\pulse-pet\algorithms\` | Custom algorithms |
| `%APPDATA%\pulse-pet\skins\` | External skins |
| `%APPDATA%\pulse-pet\sessions\` | Session history (JSON) |
| `%APPDATA%\pulse-pet\last-report.json` | Most recent report |

Deleting the whole `pulse-pet` folder restores defaults (back up your skins and algorithms first).

## Project layout

```
electron/        Main process: windows, tray, heart-rate sources, algorithm registry, input hooks, sessions
src/pet/         Pet rendering (built-in cat, sprite skins, input reactions)
src/panel/       Control panel
src/hud/         Heart-rate HUD window
src/report/      Session report window
src/shared/      Types, zones, skin animation resolution
docs/            Skin authoring docs
skins/           5 prebuilt skins (manual download required; not bundled with the app)
scripts/         Helper scripts (screenshots)
```

## Notes

- No open-source license is bundled, so all rights are reserved by default; add a `LICENSE` if you want others to reuse it.
- The installer is not code-signed, so Windows SmartScreen may warn on first run — choose "More info → Run anyway".
- Heart-rate data is for local display and analysis only and is not medical advice.
- The 5 prebuilt skins under `skins/` were AI-generated and may contain minor visual or animation bugs; feel free to tweak them.
