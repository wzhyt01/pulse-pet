import { CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import Cat from './Cat';
import SpritePet from './skins/SpritePet';
// 方案 B（独立动图）暂时停用，保留渲染器以便以后恢复：
// import AnimatedPet from './skins/AnimatedPet';
// 旧独立外设图层已停用，保留实现以便以后恢复：
// import GameKeyboard from './skins/GameKeyboard';
// import MouseSkin from './skins/MouseSkin';
import { InputMode, PetForm, stickDirection } from './skins/shared';
import { startGamepad } from './gamepad';
import { GameState, Sample, Settings, SkinInfo } from '../shared/types';
import { Mood, zoneMeta } from '../shared/zones';
import './pet.css';

const PET_BASE = { width: 380, height: 480 };
const TRANSFORM_MS = 1200;
type Device = 'keyboard' | 'gamepad';
type TransitionPose = `${Device}Enter` | `${Device}Leave`;
type TransformPose = 'transformIn' | 'transformOut';

const FALLBACK_SETTINGS: Settings = {
  maxHeartRate: 195,
  zoneThresholds: [50, 60, 75, 88],
  zoneMode: 'percent',
  zoneBoundaries: [98, 117, 146, 172],
  zoneLabels: ['待机', '进入状态', '战斗中', '白热化', '爆表'],
  alertBpm: 165,
  soundAlert: true,
  petScale: 1,
  hudScale: 1,
  showHud: true,
  hudLayout: 'column',
  showSparkline: true,
  typingMotion: true,
  clickMotion: true,
  mouseFollow: true,
  gamepad: true,
  lowPowerInGame: true,
  idleMotion: true,
  idleTimeout: 45,
  specialKey: '',
  specialPadButton: '',
  transformKey: '',
  transformPadButton: '',
  mockIntensity: 0.35,
  petVisible: true,
  skin: 'builtin-cat',
  showKeycaps: true,
  showKeyLabels: false,
  keyboardLayout: 'basic',
  keyboardScale: 1,
  keyboardX: 0,
  keyboardY: 0,
  heartRateSource: 'mock',
  hyperateId: '',
  hyperateToken: '',
  analysisAlgorithm: 'default',
  restHeartRate: 60,
};

const KEY_LABELS: Record<string, string> = {
  Space: 'SPACE',
  Enter: 'ENTER',
  Backspace: '⌫',
  Tab: 'TAB',
  Escape: 'ESC',
  CapsLock: 'CAPS',
  Shift: 'SHIFT',
  ShiftRight: 'SHIFT',
  Ctrl: 'CTRL',
  CtrlRight: 'CTRL',
  Alt: 'ALT',
  AltRight: 'ALT',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  MouseLeft: '左键',
  MouseRight: '右键',
  MouseMiddle: '中键',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
};

function keyLabel(key: string) {
  return KEY_LABELS[key] ?? key;
}

export default function PetWindow() {
  const [settings, setSettings] = useState<Settings>(FALLBACK_SETTINGS);
  const [sample, setSample] = useState<Sample>({ bpm: 72, ts: Date.now(), zone: 0 });
  const [press, setPress] = useState({ left: false, right: false });
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const [inputMode, setInputMode] = useState<InputMode>('rest');
  const [form, setForm] = useState<PetForm>('normal');
  const formRef = useRef<PetForm>('normal');
  const [transform, setTransform] = useState<TransformPose | ''>('');
  const transformingRef = useRef(false);
  const [pose, setPose] = useState<'normal' | 'heartbeat' | 'clutch' | 'faint'>('normal');
  // 情绪区间做去抖：心率在边界反复跳时不要把动画每秒打断一次
  const [stableZone, setStableZone] = useState(0);
  const pendingZone = useRef({ zone: -1, count: 0 });
  // 静息状态：等待时间由用户设置，进入和离开都有独立过渡动作
  const [idle, setIdle] = useState(false);
  const idleRef = useRef(false);
  const [transition, setTransition] = useState<TransitionPose | ''>('');
  const transitionTimer = useRef(0);
  const lastDevice = useRef<Device | null>(null);
  const lastInput = useRef(Date.now());
  const lastKeyboard = useRef(0);
  const inputModeRef = useRef<InputMode>('rest');
  // 鼠标在静息模式下仍可触发左右动作；键盘打字不再抢情绪动画
  const [hitPose, setHitPose] = useState('');
  // 自定义热键触发的特殊动作（皮肤里的 special）
  const [special, setSpecial] = useState(false);
  const [returning, setReturning] = useState(false);
  const hitPoseRef = useRef('');
  const [mouseButtons, setMouseButtons] = useState({ left: false, right: false });
  const mouseButtonsRef = useRef({ left: false, right: false });
  const mouseTimers = useRef<{ left?: number; right?: number }>({});
  // 键盘模式下鼠标有移动或点击时，角色右手会搭到鼠标上，停手约 1.4 秒后收回
  const [mouseHand, setMouseHand] = useState(false);
  const mouseHandTimer = useRef(0);
  const [padButtons, setPadButtons] = useState<string[]>([]);
  const skinRef = useRef<SkinInfo | null>(null);
  const specialTimer = useRef(0);
  const transformTimer = useRef(0);
  const returnTimer = useRef(0);
  const previousBasePose = useRef<string | undefined>(undefined);
  const previousInputMode = useRef<InputMode>('rest');
  const hotSince = useRef(0);
  const [game, setGame] = useState<GameState>({ active: false, title: '', process: '' });
  const [hovered, setHovered] = useState(false);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [keycaps, setKeycaps] = useState({ left: '', right: '' });
  const [skin, setSkin] = useState<SkinInfo | null>(null);

  const pressTimers = useRef<{ left?: number; right?: number }>({});
  const keyTimers = useRef<Record<string, number>>({});
  const hoverRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);
  const lastBeepRef = useRef(0);
  const stateRef = useRef({ lowPower: false, showKeycaps: true });

  const beginTransition = useCallback((action: TransitionPose) => {
    setTransition(action);
    window.clearTimeout(transitionTimer.current);
    transitionTimer.current = window.setTimeout(() => setTransition(''), 900);
  }, []);

  // 鼠标活动计时：键盘模式下右手搭到鼠标上，停手后自动收回
  const pokeMouseHand = useCallback(() => {
    setMouseHand(true);
    window.clearTimeout(mouseHandTimer.current);
    mouseHandTimer.current = window.setTimeout(() => setMouseHand(false), 1400);
  }, []);

  const activateDevice = useCallback((device: Device) => {
    const now = Date.now();
    const shouldEnter = idleRef.current || inputModeRef.current !== device;
    lastInput.current = now;
    lastDevice.current = device;
    if (device === 'keyboard') lastKeyboard.current = now;
    if (idleRef.current) {
      idleRef.current = false;
      setIdle(false);
    }
    if (shouldEnter) beginTransition(`${device}Enter`);
    inputModeRef.current = device;
    setInputMode(device);
  }, [beginTransition]);

  const triggerKey = useCallback((
    side: 'left' | 'right',
    key: string,
    source: 'keyboard' | 'mouse' | 'gamepad' = 'keyboard',
    feedbackOnly = false,
  ) => {
    // 变身/特殊热键只补按键反馈时，不改变静息计时和设备状态
    if (!feedbackOnly) {
      lastInput.current = Date.now();
      if (source === 'keyboard') activateDevice('keyboard');
      else if (source === 'gamepad') activateDevice('gamepad');
    }
    const mouseAllowed = source !== 'mouse' || inputModeRef.current !== 'gamepad';
    // 鼠标放在角色右手边；键盘模式下点击就说明右手在鼠标上
    if (source === 'mouse' && inputModeRef.current === 'keyboard') pokeMouseHand();
    if (mouseAllowed) {
      // 鼠标左右键都由画面左侧那只手（角色右手）反馈
      const pawSide = source === 'mouse' ? 'left' : side;
      setPress((prev) => ({ ...prev, [pawSide]: true }));
      window.clearTimeout(pressTimers.current[pawSide]);
      pressTimers.current[pawSide] = window.setTimeout(() => {
        setPress((prev) => ({ ...prev, [pawSide]: false }));
      }, 110);
    }

    // 鼠标左右键各自计时；重叠期间同时亮灯，并可播放 mouseBoth
    if (source === 'mouse' && inputModeRef.current !== 'gamepad') {
      const button = key === 'MouseRight' ? 'right' : key === 'MouseLeft' ? 'left' : '';
      if (button) {
        const applyButtons = (next: { left: boolean; right: boolean }, preferred: 'left' | 'right') => {
          mouseButtonsRef.current = next;
          setMouseButtons(next);

          const currentSkin = skinRef.current;
          const animations = currentSkin && currentSkin.kind !== 'builtin'
            ? currentSkin.manifest.animations
            : null;
          const supports = (action: string) => {
            // 经典小猫直接使用 mouseButtons，不需要额外切动作或触发回正
            if (!animations) return false;
            const has = (key: string) => {
              const armorKey = `armor${key.charAt(0).toUpperCase()}${key.slice(1)}`;
              return Boolean(animations[key] || (formRef.current === 'armor' && animations[armorKey]));
            };
            const modeAction = `${inputModeRef.current}${action.charAt(0).toUpperCase()}${action.slice(1)}`;
            if (has(action) || has(modeAction)) return true;
            if (action === 'mouseLeft') return has('pressLeft');
            if (action === 'mouseRight') return has('pressRight');
            return false;
          };

          let action = '';
          if (next.left && next.right) {
            if (supports('mouseBoth')) action = 'mouseBoth';
            else {
              const preferredAction = preferred === 'left' ? 'mouseLeft' : 'mouseRight';
              const otherAction = preferred === 'left' ? 'mouseRight' : 'mouseLeft';
              action = supports(preferredAction) ? preferredAction : supports(otherAction) ? otherAction : '';
            }
          } else if (next.left && supports('mouseLeft')) action = 'mouseLeft';
          else if (next.right && supports('mouseRight')) action = 'mouseRight';

          if (hitPoseRef.current !== action) {
            hitPoseRef.current = action;
            setHitPose(action);
          }
        };

        const next = { ...mouseButtonsRef.current, [button]: true };
        applyButtons(next, button);
        window.clearTimeout(mouseTimers.current[button]);
        mouseTimers.current[button] = window.setTimeout(() => {
          const remaining = { ...mouseButtonsRef.current, [button]: false };
          applyButtons(remaining, button === 'left' ? 'right' : 'left');
        }, 450);
      }
    }

    // 手柄按键走 gamepad 状态，不再冒充键盘字母或鼠标键帽
    if (source === 'gamepad' || !stateRef.current.showKeycaps) return;
    setActiveKeys((prev) => (prev.includes(key) ? prev : [...prev.slice(-13), key]));
    setKeycaps((prev) => ({ ...prev, [side]: key }));

    window.clearTimeout(keyTimers.current[key]);
    keyTimers.current[key] = window.setTimeout(() => {
      setActiveKeys((prev) => prev.filter((item) => item !== key));
      setKeycaps((prev) => (prev[side] === key ? { ...prev, [side]: '' } : prev));
    }, 260);
  }, [activateDevice, pokeMouseHand]);

  // 静息中使用 special 时不唤醒设备；皮肤可用 restSpecial 覆盖通用 special
  const triggerSpecial = useCallback((source: 'keyboard' | 'gamepad' = 'keyboard') => {
    if (transformingRef.current) return;
    if (inputModeRef.current !== 'rest') activateDevice(source);
    setSpecial(true);
    window.clearTimeout(specialTimer.current);
    specialTimer.current = window.setTimeout(() => setSpecial(false), 1600);
  }, [activateDevice]);

  // 变身只改变形态，不调用 activateDevice，也不刷新输入/静息计时
  const triggerTransform = useCallback(() => {
    if (inputModeRef.current !== 'rest' || transformingRef.current) return;
    const action: TransformPose = formRef.current === 'armor' ? 'transformOut' : 'transformIn';
    transformingRef.current = true;
    window.clearTimeout(specialTimer.current);
    window.clearTimeout(transitionTimer.current);
    window.clearTimeout(returnTimer.current);
    setSpecial(false);
    setTransition('');
    setReturning(false);
    setTransform(action);
    window.clearTimeout(transformTimer.current);
    transformTimer.current = window.setTimeout(() => {
      const nextForm: PetForm = action === 'transformIn' ? 'armor' : 'normal';
      formRef.current = nextForm;
      setForm(nextForm);
      setTransform('');
      transformingRef.current = false;
    }, TRANSFORM_MS);
  }, []);

  useEffect(() => {
    window.api.getSettings().then(setSettings);
    const offs = [
      window.api.onSettings(setSettings),
      window.api.onSample((next) => {
        setSample(next);
        }),
      window.api.onGame(setGame),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  useEffect(() => {
    const stop = () => window.api.petDragEnd();
    window.addEventListener('mouseup', stop);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
    };
  }, []);

  useEffect(() => {
    const off = window.api.onKey(({ side, key, source, feedbackOnly }) => (
      triggerKey(side, key, source || 'keyboard', feedbackOnly)
    ));
    return () => {
      off();
      window.clearTimeout(pressTimers.current.left);
      window.clearTimeout(pressTimers.current.right);
      window.clearTimeout(mouseTimers.current.left);
      window.clearTimeout(mouseTimers.current.right);
      window.clearTimeout(transitionTimer.current);
    };
  }, [triggerKey]);

  // 自定义热键（键盘在 input-hook 里判定，手柄在 gamepad 轮询里判定）
  useEffect(() => {
    const off = window.api.onSpecial(({ source }) => triggerSpecial(source));
    return () => {
      off();
      window.clearTimeout(specialTimer.current);
    };
  }, [triggerSpecial]);

  useEffect(() => {
    const off = window.api.onTransform(() => triggerTransform());
    return () => {
      off();
      window.clearTimeout(transformTimer.current);
      transformingRef.current = false;
    };
  }, [triggerTransform]);

  useEffect(() => {
    if (stableZone !== 4) {
      hotSince.current = 0;
      setPose('normal');
      return undefined;
    }
    if (!hotSince.current) hotSince.current = Date.now();
    // 爆表持续：心跳 → 按住心脏 2 秒 → 仍不降则晕过去
    const timer = window.setInterval(() => {
      const held = Date.now() - hotSince.current;
      if (held > 6500) setPose('faint');
      else if (held > 4200) setPose('clutch');
      else if (held > 1800) setPose('heartbeat');
      else setPose('normal');
    }, 400);
    return () => window.clearInterval(timer);
  }, [stableZone]);

  // 心率在区间边界来回跳时，每来一个采样就换一次情绪会把序列帧反复打回第 0 帧，
  // 看起来就是"来回晃、看不清动作"。连续两次采样都落在新区间才真的切换。
  useEffect(() => {
    if (sample.zone === stableZone) {
      pendingZone.current = { zone: -1, count: 0 };
      return;
    }
    if (pendingZone.current.zone === sample.zone) pendingZone.current.count += 1;
    else pendingZone.current = { zone: sample.zone, count: 1 };
    if (pendingZone.current.count >= 2) {
      setStableZone(sample.zone);
      pendingZone.current = { zone: -1, count: 0 };
    }
  }, [sample.zone, sample.ts, stableZone]);

  // 键盘状态最长保持 5 分钟；静息计时由用户设置，进入/离开均有过渡动作
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (inputModeRef.current === 'keyboard' && now - lastKeyboard.current > 300000) {
        inputModeRef.current = 'rest';
        setInputMode('rest');
      }
      const timeout = Math.max(1, Math.min(300, Number(settings.idleTimeout) || 45));
      const shouldIdle = Boolean(settings.idleMotion)
        && now - lastInput.current >= timeout * 1000
        && stableZone <= 1;
      if (shouldIdle && !idleRef.current) {
        const device = inputModeRef.current === 'rest' ? lastDevice.current : inputModeRef.current;
        if (device) beginTransition(`${device}Leave`);
        idleRef.current = true;
        setIdle(true);
        inputModeRef.current = 'rest';
        setInputMode('rest');
      } else if (!shouldIdle && idleRef.current) {
        idleRef.current = false;
        setIdle(false);
        window.clearTimeout(transitionTimer.current);
        setTransition('');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [settings.idleMotion, settings.idleTimeout, stableZone, beginTransition]);

  // Xbox 手柄：按键和摇杆只进入手柄状态，不再借用键盘/鼠标反馈
  useEffect(() => {
    if (!settings.gamepad) {
      setPadButtons([]);
      if (inputModeRef.current === 'gamepad') setInputMode('rest');
      return undefined;
    }
    const notePadActivity = (vector: { x: number; y: number }) => {
      if (Math.abs(vector.x) < 0.2 && Math.abs(vector.y) < 0.2) return;
      activateDevice('gamepad');
    };
    return startGamepad({
      onPress: ({ side, key }) => triggerKey(side, key, 'gamepad'),
      onButtons: setPadButtons,
      onLook: (vector) => {
        notePadActivity(vector);
        setLook({ x: vector.x, y: vector.y });
      },
      onStick: (vector) => {
        notePadActivity(vector);
        setStick(vector);
      },
      onConnected: (connected) => {
        if (connected) activateDevice('gamepad');
        else if (inputModeRef.current === 'gamepad') {
          inputModeRef.current = 'rest';
          setInputMode('rest');
        }
      },
      specialButton: settings.specialPadButton,
      onSpecial: () => triggerSpecial('gamepad'),
      transformButton: settings.transformPadButton,
      onTransform: () => triggerTransform(),
    });
  }, [settings.gamepad, settings.specialPadButton, settings.transformPadButton, triggerKey, triggerSpecial, triggerTransform, activateDevice]);

  useEffect(() => {
    const off = window.api.onMove(({ dx, dy }) => {
      lastInput.current = Date.now();
      // 键盘模式下移动鼠标，说明角色右手正放在鼠标上
      if (inputModeRef.current === 'keyboard') pokeMouseHand();
      setLook((prev) => ({
        x: Math.max(-1, Math.min(1, prev.x * 0.6 + dx * 0.9)),
        y: Math.max(-1, Math.min(1, prev.y * 0.6 + dy * 0.9)),
      }));
    });
    const decay = window.setInterval(() => {
      setLook((prev) => {
        const x = Math.abs(prev.x) < 0.05 ? 0 : prev.x * 0.72;
        const y = Math.abs(prev.y) < 0.05 ? 0 : prev.y * 0.72;
        return x === prev.x && y === prev.y ? prev : { x, y };
      });
    }, 400);
    return () => {
      off();
      window.clearInterval(decay);
    };
  }, [pokeMouseHand]);

  // 皮肤：内置小猫，或 userData/skins 下的雪碧图 / 独立动图皮肤
  useEffect(() => {
    let alive = true;
    window.api.listSkins()
      .then((list) => {
        if (alive) setSkin(list.find((item) => item.id === settings.skin) ?? null);
      })
      .catch(() => setSkin(null));
    return () => { alive = false; };
  }, [settings.skin]);

  // 鼠标穿透控制：主进程轮询光标位置，这里做命中测试，只有落在猫咪/HUD 上才让窗口接收鼠标
  useEffect(() => {
    const applyHover = (hit: boolean) => {
      if (hit === hoverRef.current) return;
      hoverRef.current = hit;
      setHovered(hit);
      window.api.petHover(hit);
    };

    const offCursor = window.api.onCursor((payload) => {
      if (!payload || stateRef.current.lowPower) {
        applyHover(false);
        return;
      }
      const el = document.elementFromPoint(payload.x, payload.y);
      applyHover(Boolean(el && (el as HTMLElement).closest('[data-hit]')));
    });

    let pending = 0;
    const onMove = (event: MouseEvent) => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const el = document.elementFromPoint(event.clientX, event.clientY);
        applyHover(Boolean(el && (el as HTMLElement).closest('[data-hit]')));
        if (audioRef.current && audioRef.current.state === 'suspended') {
          audioRef.current.resume().catch(() => {});
        }
      });
    };
    window.addEventListener('mousemove', onMove);

    return () => {
      offCursor();
      window.removeEventListener('mousemove', onMove);
      if (pending) cancelAnimationFrame(pending);
      window.api.petHover(false);
    };
  }, []);

  const meta = zoneMeta(stableZone);
  const alert = sample.bpm >= settings.alertBpm;
  const lowPower = settings.lowPowerInGame && game.active;
  const mood: Mood = lowPower && alert ? 'strain' : meta.mood;
  stateRef.current.lowPower = lowPower;
  stateRef.current.showKeycaps = settings.showKeycaps && !lowPower;

  // 特殊热键优先；静息过渡播完后才进入持续 idle，唤醒过渡则覆盖 idle
  const direction = stickDirection(stick);
  const basePose = (() => {
    if (transform) return transform;
    if (special) return 'special';
    if (hitPose) return hitPose;
    if (transition) return transition;
    if (idle) return 'idle';
    if (inputMode === 'gamepad' && direction !== 'neutral') {
      return `gamepad${direction.charAt(0).toUpperCase()}${direction.slice(1)}`;
    }
    return pose === 'normal' ? undefined : pose;
  })();
  const spritePose = basePose || (returning ? 'return' : undefined);
  inputModeRef.current = inputMode;
  formRef.current = form;

  // 所有临时动作结束都经过独立 return，不做倒放；输入模式切换也先回正
  useEffect(() => {
    const previous = previousBasePose.current;
    const actionEnded = Boolean(previous) && !basePose;
    const modeChanged = previousInputMode.current !== inputMode;
    if (actionEnded || modeChanged) {
      setReturning(true);
      window.clearTimeout(returnTimer.current);
      returnTimer.current = window.setTimeout(() => setReturning(false), 900);
    }
    previousBasePose.current = basePose;
    previousInputMode.current = inputMode;
  }, [basePose, inputMode]);

  const keyboard = skin && skin.kind !== 'builtin' ? skin.manifest.keyboard : undefined;
  const hasGameKeyboard = Boolean(keyboard && (keyboard.basic || keyboard.extended));
  const keyboardSkin = settings.showKeycaps && !lowPower ? keyboard : undefined;
  const mouseSkin = settings.showKeycaps && !lowPower && inputMode !== 'gamepad'
    && skin && skin.kind !== 'builtin' ? skin.manifest.mouse : undefined;
  const mouseActiveKeys = [
    mouseButtons.left ? 'MouseLeft' : '',
    mouseButtons.right ? 'MouseRight' : '',
  ].filter(Boolean);
  const gamepadSkin = settings.showKeycaps && !lowPower && skin && skin.kind !== 'builtin'
    ? skin.manifest.gamepad
    : undefined;
  skinRef.current = skin;

  const beep = () => {
    const now = Date.now();
    if (now - lastBeepRef.current < 12000) return;
    lastBeepRef.current = now;
    try {
      if (!audioRef.current) audioRef.current = new AudioContext();
      const ctx = audioRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const start = ctx.currentTime;
      [880, 1174].forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const at = start + index * 0.18;
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.16, at + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.2);
      });
    } catch {
      /* 音频不可用时静默降级 */
    }
  };

  useEffect(() => {
    if (alert && settings.soundAlert) beep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alert, settings.soundAlert]);

  const styleVars = {
    '--zone': meta.color,
    '--beat': `${60 / Math.max(50, sample.bpm)}s`,
    // 窗口尺寸已按倍率放大，这里用 CSS 缩放内容，避免 webContents 缩放串到其它窗口
    width: PET_BASE.width,
    height: PET_BASE.height,
    transform: `scale(${settings.petScale || 1})`,
    transformOrigin: 'top left',
  } as CSSProperties;

  return (
    <div
      className={`pet-root${lowPower ? ' compact' : ''}${hovered ? ' hovered' : ''}`}
      style={styleVars}
      data-input-mode={inputMode}
      data-form={form}
      data-transform={transform || undefined}
    >

      <div
        className="pet-stage"
        title="按住宠物拖动位置"
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          window.api.petDragStart();
        }}
      >
        <div className="pet-chrome" data-hit onMouseDown={(event) => event.stopPropagation()}>
          <button className="chrome-btn" title="打开控制面板" onClick={() => window.api.openPanel()}>⚙</button>
          <button className="chrome-btn" title="隐藏桌宠（软件继续运行）" onClick={() => window.api.togglePet(false)}>–</button>
          <button className="chrome-btn" title="退出 PulsePet（会自动保存心率记录）" onClick={() => window.api.quit()}>✕</button>
        </div>
        {/* 方案 B（独立动图）暂时停用，原渲染入口保留：
        <AnimatedPet
          skinId={skin.id}
          manifest={skin.manifest}
          mood={mood}
          lowPower={lowPower}
          width={300}
          pose={spritePose}
          inputMode={inputMode}
          form={form}
          stick={stick}
          keyboardSkin={keyboardSkin}
          mouseSkin={mouseSkin}
          gamepadSkin={gamepadSkin}
          activeKeys={activeKeys}
          mouseActiveKeys={mouseActiveKeys}
          padActiveKeys={padButtons}
          showInputLabels={settings.showKeyLabels}
        />
        */}
        {skin?.kind === 'sprite' ? (
          <SpritePet
            skinId={skin.id}
            manifest={skin.manifest}
            mood={mood}
            lowPower={lowPower}
            width={300}
            pose={spritePose}
            inputMode={inputMode}
            form={form}
            stick={stick}
            keyboardSkin={keyboardSkin}
            mouseSkin={mouseSkin}
            gamepadSkin={gamepadSkin}
            activeKeys={activeKeys}
            mouseActiveKeys={mouseActiveKeys}
            padActiveKeys={padButtons}
            showInputLabels={settings.showKeyLabels}
          />
        ) : (
          <Cat
            mood={mood}
            look={look}
            press={press}
            lowPower={lowPower}
            danger={alert}
            activeKeys={settings.showKeycaps && !lowPower ? activeKeys : []}
            mouseButtons={mouseButtons}
            padButtons={padButtons}
            showInputLights={settings.showKeycaps && !lowPower}
            showInputLabels={settings.showKeycaps && settings.showKeyLabels && !lowPower}
            pose={transform || (special ? (inputMode === 'rest' ? 'restSpecial' : 'special') : transition || (idle ? 'idle' : returning ? 'return' : pose))}
            form={form}
            holding={settings.gamepad && (inputMode === 'gamepad' || transition === 'gamepadEnter' || transition === 'gamepadLeave')}
            mouseHand={inputMode === 'keyboard' && mouseHand}
            stick={stick}
          />
        )}
      </div>

      {/* 旧独立鼠标图层已停用，保留代码以便以后恢复：
      {settings.showKeycaps && !lowPower
        && inputMode !== 'gamepad' && mouseSkin && skin && skin.kind !== 'builtin' && (
        <MouseSkin skinId={skin.id} config={mouseSkin} buttons={mouseButtons} />
      )}
      */}

      {/* 旧独立游戏键位组已停用，保留代码以便以后恢复：
      {settings.showKeycaps && !lowPower && inputMode === 'keyboard' && hasGameKeyboard && (
        <GameKeyboard
          skinId={skin?.id || 'builtin-cat'}
          config={keyboard || {}}
          layout={settings.keyboardLayout}
          activeKeys={activeKeys}
          userScale={settings.keyboardScale}
          offsetX={settings.keyboardX}
          offsetY={settings.keyboardY}
        />
      )}
      */}

      {settings.showKeycaps && settings.showKeyLabels && !lowPower
        && inputMode !== 'gamepad' && skin?.kind !== 'builtin' && !hasGameKeyboard && (
        <div className="keycaps">
          <span className="keycap-slot">
            {keycaps.left && (
              <span key={`l-${keycaps.left}`} className="keycap">{keyLabel(keycaps.left)}</span>
            )}
          </span>
          <span className="keycap-slot">
            {keycaps.right && (
              <span key={`r-${keycaps.right}`} className="keycap">{keyLabel(keycaps.right)}</span>
            )}
          </span>
        </div>
      )}

      {alert && <div className="pet-alert">心率偏高 · 深呼吸</div>}
      {lowPower && !alert && <div className="pet-mode">游戏模式 · 低占用</div>}
    </div>
  );
}
