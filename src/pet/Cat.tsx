import { ReactElement } from 'react';
import { Mood } from '../shared/zones';
import { normalizeInputKey, PetForm } from './skins/shared';

interface CatProps {
  mood: Mood;
  look: { x: number; y: number };
  press: { left: boolean; right: boolean };
  lowPower: boolean;
  danger: boolean;
  activeKeys: string[];
  mouseButtons: { left: boolean; right: boolean };
  padButtons: string[];
  showInputLights: boolean;
  showInputLabels: boolean;
  /** 动作动画：心率 / 特殊热键 / 变身 / 静息及其设备过渡 / 回正 */
  pose?: 'normal' | 'heartbeat' | 'clutch' | 'faint' | 'special' | 'restSpecial' | 'idle' | 'return'
    | 'keyboardEnter' | 'gamepadEnter' | 'keyboardLeave' | 'gamepadLeave' | 'transformIn' | 'transformOut';
  /** 普通或变身形态；内置小猫以铠甲图层为例，可与任意动作组合 */
  form?: PetForm;
  /** 是否拿着手柄 */
  holding?: boolean;
  /** 键盘模式下鼠标移动或点击时，角色右手（画面左侧）搭在鼠标上 */
  mouseHand?: boolean;
  /** 左摇杆方向，手柄会往这个方向递 */
  stick?: { x: number; y: number };
}

type KeyDef = string | [string, number];

// 近似真实键盘布局，便于按下的键在对应位置亮起
const KEY_ROWS: KeyDef[][] = [
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='],
  [['Tab', 1.4], 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', [']', 1.4]],
  [['CapsLock', 1.6], 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", ['Enter', 1.8]],
  [['Shift', 1.9], 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', ['ShiftRight', 1.9]],
  [['Ctrl', 1.3], ['Alt', 1.2], ['Space', 6.4], ['AltRight', 1.2], ['CtrlRight', 1.3]],
];

const KEY_ALIAS: Record<string, string> = {
  ShiftRight: 'Shift',
  CtrlRight: 'Ctrl',
  AltRight: 'Alt',
  LeftShift: 'Shift',
  LeftCtrl: 'Ctrl',
  LeftAlt: 'Alt',
};

function baseKey(key: string) {
  return normalizeInputKey(KEY_ALIAS[key] ?? key);
}

/**
 * 代码绘制的桌宠小猫：分部位 SVG，配合 .mood-* 类切换表情与动作节奏。
 */
export default function Cat({
  mood, look, press, lowPower, danger, activeKeys, mouseButtons, padButtons,
  showInputLights, showInputLabels, pose = 'normal', form = 'normal', holding = false,
  mouseHand = false, stick = { x: 0, y: 0 },
}: CatProps) {
  const shiftX = (look.x * 5).toFixed(2);
  const shiftY = (look.y * 4).toFixed(2);
  const className = [
    'cat',
    `mood-${mood}`,
    `pose-${pose}`,
    `form-${form}`,
    lowPower ? 'low-power' : '',
    danger ? 'danger' : '',
    mouseButtons.left ? 'mouse-left-active' : '',
    mouseButtons.right ? 'mouse-right-active' : '',
  ].filter(Boolean).join(' ');

  const hitKeys = new Set(activeKeys.map(baseKey));
  const padHit = (id: string) => showInputLights && padButtons.includes(id);
  // 键帽统一在键盘内区居中排列，纵向留出边框，和浅色圆润键帽风格一致
  const KEY_LEFT = 36;
  const KEY_AREA = 216;
  const KEY_TOP = 291;
  const KEY_PITCH = 8.6;
  const keys: ReactElement[] = [];
  const keyShades: ReactElement[] = [];
  KEY_ROWS.forEach((row, rowIndex) => {
    const units = row.reduce<number>((sum, item) => sum + (Array.isArray(item) ? item[1] : 1), 0);
    const unit = KEY_AREA / units;
    let cursor = KEY_LEFT;
    row.forEach((item, index) => {
      const label = Array.isArray(item) ? item[0] : item;
      const widthUnits = Array.isArray(item) ? item[1] : 1;
      const x = cursor;
      cursor += widthUnits * unit;
      const width = Math.max(4, widthUnits * unit - 1.3);
      const y = KEY_TOP + rowIndex * KEY_PITCH;
      // 下方一层的深色唇边，做出键帽厚度，不额外增加描边噪点
      keyShades.push(
        <rect key={`s-${rowIndex}-${index}`} x={x} y={y + 1.15} width={width} height={7.4} rx={1.8} />,
      );
      keys.push(
        <rect
          key={`${rowIndex}-${index}`}
          className={`key${hitKeys.has(baseKey(label)) ? ' hit' : ''}`}
          data-key={label}
          x={x}
          y={y}
          width={width}
          height={7.4}
          rx={1.8}
          stroke="#cbc6bd"
          strokeWidth="0.4"
        />,
      );
    });
  });

  return (
    <svg
      className={className}
      viewBox="0 0 360 352"
      data-hit
      data-form={form}
      data-mouse-left={mouseButtons.left ? 'true' : 'false'}
      data-mouse-right={mouseButtons.right ? 'true' : 'false'}
      // 左摇杆：本体跟着手柄方向稍微前倾/侧移，增强"往那边递"的感觉
      style={{
        transform: `translate(${(stick.x * 9).toFixed(1)}px, ${(-stick.y * 5).toFixed(1)}px)`,
      }}
    >
      <defs>
        <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffdcb0" />
          <stop offset="100%" stopColor="#efa75f" />
        </linearGradient>
        <linearGradient id="furDark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8c98f" />
          <stop offset="100%" stopColor="#de8f47" />
        </linearGradient>
        <radialGradient id="glow">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="70%" stopColor="currentColor" stopOpacity="0.1" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        {/* 键盘和鼠标组整体旋转 180°，渐变方向也随之反向，这里用 y1=1→y2=0 保证画面仍是上亮下暗 */}
        <linearGradient id="keyboardBase" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#fbf9f4" />
          <stop offset="100%" stopColor="#d5cfc5" />
        </linearGradient>
        <linearGradient id="keyboardTray" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#efece5" />
          <stop offset="100%" stopColor="#e0dbd1" />
        </linearGradient>
        <linearGradient id="keyCap" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#eeebe4" />
        </linearGradient>
        <linearGradient id="mouseBody" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e2ddd5" />
        </linearGradient>
        <linearGradient id="mousePad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f1eee8" />
          <stop offset="100%" stopColor="#e2ded6" />
        </linearGradient>
      </defs>

      <g className="shake">
        <circle className="aura" cx="180" cy="232" r="118" fill="url(#glow)" />
        <ellipse className="ground" cx="180" cy="334" rx="104" ry="13" fill="#1b1208" opacity="0.16" />

        <g className="tail">
          <path
            d="M 262 264 C 318 272 344 224 314 194"
            fill="none"
            stroke="#e0954c"
            strokeWidth="19"
            strokeLinecap="round"
          />
        </g>

        <ellipse className="body" cx="180" cy="256" rx="92" ry="58" fill="url(#fur)" stroke="#3a2a1e" strokeWidth="4" />
        <ellipse cx="180" cy="268" rx="54" ry="34" fill="#fff1dd" opacity="0.92" />

        <g className="armor armor-body" stroke="#172235" strokeWidth="4" strokeLinejoin="round">
          <path d="M116 222Q180 202 244 222L254 264L221 301H139L106 264Z" fill="#40546d" />
          <path d="M180 216V297M125 237Q180 222 235 237" fill="none" stroke="#91a7bd" strokeWidth="3" />
          <path d="M180 234L193 251L180 269L167 251Z" fill="var(--zone)" />
          <path d="M112 226L88 241L91 267L116 259ZM248 226L272 241L269 267L244 259Z" fill="#62798f" />
        </g>

        <g
          className="keyboard"
          // 键盘整体右移，给角色右手边的鼠标让出位置；旋转仍绕键盘自身中心
          transform="translate(86 0) rotate(180 153 312)"
          style={{ opacity: holding ? 0 : 1 }}
        >
          {/* 组内是旋转坐标系，y 减 3 在画面上是向下 3px 的投影 */}
          <rect x="26" y="282" width="236" height="54" rx="14" fill="#6b6357" opacity="0.12" />
          <rect x="26" y="285" width="236" height="54" rx="14" fill="url(#keyboardBase)" stroke="#a8a196" strokeWidth="2.2" />
          <rect x="31" y="289" width="226" height="46" rx="11" fill="url(#keyboardTray)" stroke="#cdc7bd" strokeWidth="0.8" />
          <g className="key-shades" fill="#c9c3b9">{keyShades}</g>
          <g className="keys" fill="url(#keyCap)">{keys}</g>
        </g>

        {/* 鼠标位于键盘左侧，即角色的右手边；按键与滚轮朝向观众 */}
        <g className="mouse-pad" style={{ opacity: holding ? 0 : 1 }}>
          <rect x="46" y="279" width="64" height="74" rx="14" fill="#6b6357" opacity="0.1" />
          <rect x="46" y="276" width="64" height="74" rx="14" fill="url(#mousePad)" stroke="#d3cec6" strokeWidth="1.2" />
        </g>
        <g
          className="mouse-held"
          transform="rotate(180 78 316)"
          style={{ opacity: holding ? 0 : 1 }}
        >
          <ellipse cx="78" cy="313" rx="28" ry="35" fill="#6b6357" opacity="0.13" />
          <rect x="54" y="284" width="48" height="64" rx="24" fill="url(#mouseBody)" stroke="#b7b1a6" strokeWidth="2.6" />
          <path
            className={`mouse-key mouse-key-left${showInputLights && mouseButtons.left ? ' hit' : ''}`}
            data-mouse-button="left"
            d="M57 313V308C57 294 64 287 76 287V313Z"
            stroke="#d0cabf"
            strokeWidth="0.8"
          />
          <path
            className={`mouse-key mouse-key-right${showInputLights && mouseButtons.right ? ' hit' : ''}`}
            data-mouse-button="right"
            d="M80 287C92 287 99 294 99 308V313H80Z"
            stroke="#d0cabf"
            strokeWidth="0.8"
          />
          <rect x="75" y="292" width="6" height="13" rx="3" fill="#c3bdb2" />
          <path d="M78 314V342" stroke="#cdc7bd" strokeWidth="1.5" />
        </g>
        {/* 文字在旋转组外绘制，避免跟着鼠标翻转成倒字 */}
        {showInputLabels && !holding && (
          <g className="mouse-labels" fontSize="7.5" fontWeight="800" textAnchor="middle" fill="#17202c">
            <text x="89" y="334">左</text>
            <text x="67" y="334">右</text>
          </g>
        )}

        {holding && (
          <g
            className="gamepad-held"
            // 左右方向与玩家一致（摇杆往右推，手柄就往右递）；上下是前后，需取反
            style={{ transform: `translate(${(stick.x * 18).toFixed(1)}px, ${(-36 - stick.y * 10).toFixed(1)}px)` }}
          >
            <path
              d="M137 284H223C235 284 242 292 245 304L250 324C252 333 242 338 235 331L219 316H141L125 331C118 338 108 333 110 324L115 304C118 292 125 284 137 284Z"
              fill="#3b4a63"
              stroke="#182031"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path d="M129 291Q180 282 231 291" fill="none" stroke="#71809a" strokeWidth="2" opacity="0.55" />

            <rect className={`pad-key pad-shoulder${padHit('LT') ? ' hit' : ''}`} data-pad-key="LT" x="143" y="274" width="28" height="8" rx="4" />
            <rect className={`pad-key pad-shoulder${padHit('LB') ? ' hit' : ''}`} data-pad-key="LB" x="143" y="281" width="28" height="8" rx="4" />
            <rect className={`pad-key pad-shoulder${padHit('RT') ? ' hit' : ''}`} data-pad-key="RT" x="191" y="274" width="28" height="8" rx="4" />
            <rect className={`pad-key pad-shoulder${padHit('RB') ? ' hit' : ''}`} data-pad-key="RB" x="191" y="281" width="28" height="8" rx="4" />

            <circle className={`pad-key pad-stick${padHit('LeftStick') ? ' hit' : ''}`} data-pad-key="LeftStick" cx="146" cy="306" r="7.5" />
            <circle className={`pad-key pad-stick${padHit('RightStick') ? ' hit' : ''}`} data-pad-key="RightStick" cx="193" cy="318" r="6.5" />

            <rect className={`pad-key${padHit('DPadUp') ? ' hit' : ''}`} data-pad-key="DPadUp" x="164" y="304" width="6" height="8" rx="1.5" />
            <rect className={`pad-key${padHit('DPadLeft') ? ' hit' : ''}`} data-pad-key="DPadLeft" x="157" y="311" width="8" height="6" rx="1.5" />
            <rect className={`pad-key${padHit('DPadRight') ? ' hit' : ''}`} data-pad-key="DPadRight" x="170" y="311" width="8" height="6" rx="1.5" />
            <rect className={`pad-key${padHit('DPadDown') ? ' hit' : ''}`} data-pad-key="DPadDown" x="164" y="318" width="6" height="8" rx="1.5" />
            <rect x="164" y="311" width="6" height="6" rx="1" fill="#7185a5" />

            <rect className={`pad-key${padHit('View') ? ' hit' : ''}`} data-pad-key="View" x="173" y="291" width="9" height="6" rx="3" />
            <rect className={`pad-key${padHit('Menu') ? ' hit' : ''}`} data-pad-key="Menu" x="184" y="291" width="9" height="6" rx="3" />

            {([
              ['Y', 214, 297], ['X', 204, 306], ['B', 224, 306], ['A', 214, 315],
            ] as const).map(([id, cx, cy]) => (
              <g key={id}>
                <circle className={`pad-key${padHit(id) ? ' hit' : ''}`} data-pad-key={id} cx={cx} cy={cy} r="5.5" />
                {showInputLabels && <text className="pad-label" x={cx} y={cy + 2} textAnchor="middle">{id}</text>}
              </g>
            ))}

            {showInputLabels && (
              <g className="pad-label pad-label-small" textAnchor="middle">
                <text x="157" y="279.5">LT</text>
                <text x="157" y="286.5">LB</text>
                <text x="205" y="279.5">RT</text>
                <text x="205" y="286.5">RB</text>
                <text x="146" y="307.5">L</text>
                <text x="193" y="319.5">R</text>
                <text x="167" y="310">↑</text>
                <text x="161" y="315.5">←</text>
                <text x="174" y="315.5">→</text>
                <text x="167" y="324">↓</text>
                <text x="177.5" y="295">V</text>
                <text x="188.5" y="295">M</text>
              </g>
            )}
          </g>
        )}

        {/* 角色右手（画面左侧）：有鼠标操作时从键盘移到鼠标上 */}
        {mouseHand && !holding ? (
          <g className={`paw-mouse${press.left ? ' pressed' : ''}`}>
            {/* 手直接落在鼠标后半部，靠爪身与身体自然搭接，不额外拉出长手臂 */}
            <rect x="50" y="280" width="58" height="40" rx="20" fill="url(#fur)" stroke="#3a2a1e" strokeWidth="4" />
            <ellipse cx="78" cy="306" rx="13" ry="8.5" fill="#ffb3b8" />
            <circle cx="67" cy="294" r="3.4" fill="#ffb3b8" />
            <circle cx="78" cy="290" r="3.4" fill="#ffb3b8" />
            <circle cx="89" cy="294" r="3.4" fill="#ffb3b8" />
          </g>
        ) : (
          <g transform={holding ? 'translate(-22 0)' : undefined}>
            <g className={`paw paw-left${press.left ? ' pressed' : ''}`}>
              <rect x="90" y="254" width="62" height="46" rx="21" fill="url(#fur)" stroke="#3a2a1e" strokeWidth="4" />
              <ellipse cx="121" cy="284" rx="15" ry="10" fill="#ffb3b8" />
              <circle cx="109" cy="270" r="3.6" fill="#ffb3b8" />
              <circle cx="121" cy="266" r="3.6" fill="#ffb3b8" />
              <circle cx="133" cy="270" r="3.6" fill="#ffb3b8" />
            </g>
          </g>
        )}
        <g transform={holding ? 'translate(-14 12)' : undefined}>
          <g className={`paw paw-right${press.right ? ' pressed' : ''}`}>
            <rect x="246" y="242" width="58" height="42" rx="20" fill="url(#fur)" stroke="#3a2a1e" strokeWidth="4" />
            <ellipse cx="275" cy="270" rx="14" ry="9" fill="#ffb3b8" />
            <circle cx="263" cy="259" r="3.4" fill="#ffb3b8" />
            <circle cx="275" cy="255" r="3.4" fill="#ffb3b8" />
            <circle cx="287" cy="259" r="3.4" fill="#ffb3b8" />
          </g>
        </g>

        <g className="head-group">
          <g className="ears">
            <path d="M 132 122 L 112 56 L 176 88 Z" fill="url(#furDark)" stroke="#3a2a1e" strokeWidth="5" strokeLinejoin="round" />
            <path d="M 138 110 L 126 74 L 160 92 Z" fill="#ffb3b8" />
            <path d="M 228 122 L 248 56 L 184 88 Z" fill="url(#furDark)" stroke="#3a2a1e" strokeWidth="5" strokeLinejoin="round" />
            <path d="M 222 110 L 234 74 L 200 92 Z" fill="#ffb3b8" />
          </g>
          <circle cx="180" cy="152" r="70" fill="url(#fur)" stroke="#3a2a1e" strokeWidth="4" />
          <path
            className="forehead"
            d="M 168 96 q 4 9 0 17 M 180 92 q 4 9 0 17 M 192 96 q 4 9 0 17"
            stroke="#d98f45"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
            opacity="0.75"
          />
          <ellipse cx="180" cy="180" rx="46" ry="30" fill="#fff3e2" />

          <g className="eye-track" style={{ transform: `translate(${shiftX}px, ${shiftY}px)` }}>
            <g className="eyes eyes-normal">
              <ellipse cx="152" cy="150" rx="10" ry="12.5" fill="#2b2118" />
              <circle cx="155.5" cy="145" r="3.4" fill="#fff" opacity="0.92" />
              <ellipse cx="208" cy="150" rx="10" ry="12.5" fill="#2b2118" />
              <circle cx="211.5" cy="145" r="3.4" fill="#fff" opacity="0.92" />
            </g>
            <g className="eyes eyes-happy">
              <path d="M 140 153 Q 152 137 164 153" stroke="#2b2118" strokeWidth="6" fill="none" strokeLinecap="round" />
              <path d="M 196 153 Q 208 137 220 153" stroke="#2b2118" strokeWidth="6" fill="none" strokeLinecap="round" />
            </g>
            <g className="eyes eyes-wide">
              <ellipse cx="152" cy="150" rx="13" ry="15" fill="#fff" stroke="#2b2118" strokeWidth="3" />
              <ellipse cx="208" cy="150" rx="13" ry="15" fill="#fff" stroke="#2b2118" strokeWidth="3" />
              <circle cx="152" cy="151" r="6" fill="#2b2118" />
              <circle cx="208" cy="151" r="6" fill="#2b2118" />
            </g>
            <g className="eyes eyes-dizzy">
              <path d="M 143 141 L 161 159 M 161 141 L 143 159" stroke="#2b2118" strokeWidth="5" strokeLinecap="round" />
              <path d="M 199 141 L 217 159 M 217 141 L 199 159" stroke="#2b2118" strokeWidth="5" strokeLinecap="round" />
            </g>
          </g>

          <ellipse className="blush" cx="134" cy="176" rx="13" ry="7.5" fill="#ff8f9c" />
          <ellipse className="blush" cx="226" cy="176" rx="13" ry="7.5" fill="#ff8f9c" />

          <path d="M 172 169 L 188 169 L 180 176 Z" fill="#e8837e" />
          <path
            className="mouth-smile"
            d="M 168 182 Q 180 192 192 182"
            stroke="#3a2a1e"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse className="mouth-open" cx="180" cy="188" rx="13" ry="10" fill="#93414a" />

          <g className="whiskers" stroke="#c99a63" strokeWidth="3" strokeLinecap="round" fill="none">
            <path d="M 122 172 L 92 164 M 122 180 L 88 180 M 122 188 L 92 196" />
            <path d="M 238 172 L 268 164 M 238 180 L 272 180 M 238 188 L 268 196" />
          </g>

          <g className="armor armor-head" stroke="#172235" strokeWidth="4" strokeLinejoin="round">
            <path d="M124 126Q180 91 236 126L229 105Q180 77 131 105Z" fill="#40546d" />
            <path d="M180 80L195 108L180 123L165 108Z" fill="#62798f" />
            <path d="M180 91L187 106L180 114L173 106Z" fill="var(--zone)" stroke="none" />
            <path d="M124 128L113 161L126 181L134 164L131 137ZM236 128L247 161L234 181L226 164L229 137Z" fill="#526a82" />
          </g>
        </g>

        <g className="sweat">
          <path className="drop drop-a" d="M 262 104 q -9 14 0 19 q 9 -5 0 -19 Z" fill="#7dd3fc" />
          <path className="drop drop-b" d="M 98 118 q -9 14 0 19 q 9 -5 0 -19 Z" fill="#7dd3fc" />
        </g>

        <g className="hearts" fill="#ff7d9c">
          <path
            className="float-heart h1"
            d="M 266 92 C 258 82 246 86 246 96 C 246 106 258 112 266 121 C 274 112 286 106 286 96 C 286 86 274 82 266 92 Z"
          />
          <path
            className="float-heart h2"
            d="M 96 84 C 90 77 81 80 81 87 C 81 94 90 98 96 105 C 102 98 111 94 111 87 C 111 80 102 77 96 84 Z"
          />
        </g>
      </g>
    </svg>
  );
}
