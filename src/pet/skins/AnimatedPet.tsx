import { useEffect, useRef, useState } from 'react';
import { Mood } from '../../shared/zones';
import { AnimatedAnimation, AnimatedManifest, GamepadSkinConfig, InputLightMap } from '../../shared/types';
import { InputMode, PetForm, resolveSkinAnimation } from './shared';
import InputLights from './InputLights';

interface Props {
  skinId: string;
  manifest: AnimatedManifest;
  mood: Mood;
  lowPower: boolean;
  width?: number;
  pose?: string;
  inputMode: InputMode;
  form: PetForm;
  stick: { x: number; y: number };
  keyboardSkin?: InputLightMap;
  mouseSkin?: InputLightMap;
  gamepadSkin?: GamepadSkinConfig;
  activeKeys?: string[];
  mouseActiveKeys?: string[];
  padActiveKeys?: string[];
  showInputLabels?: boolean;
}

/**
 * 原生 IMG 负责 GIF/APNG/WebP 播放；部分 Chromium 中 drawImage(动图) 永远只取首帧，
 * 因此不能靠 canvas 逐帧抽图。canvas 只在一轮结束/低占用时显示首帧。
 */
export default function AnimatedPet({
  skinId, manifest, mood, lowPower, width, pose, inputMode, form,
  keyboardSkin, mouseSkin, gamepadSkin, activeKeys = [], mouseActiveKeys = [], padActiveKeys = [], showInputLabels = false,
}: Props) {
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [restart, setRestart] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [playing, setPlaying] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animations = manifest.animations ?? {};
  const resolved = resolveSkinAnimation(animations, pose, mood, inputMode, form);
  const selected = resolved?.animation;
  const file = typeof selected === 'string' ? selected : selected?.file;
  const options: AnimatedAnimation = typeof selected === 'object' ? selected : { file: file || '' };
  const cacheKey = file ? `${skinId}:${file}` : '';
  const source = cacheKey ? assets[cacheKey] : undefined;

  useEffect(() => {
    if (!file || !cacheKey || assets[cacheKey]) return undefined;
    let alive = true;
    window.api.skinAsset(skinId, file).then((data) => {
      if (alive && data) setAssets((prev) => ({ ...prev, [cacheKey]: data }));
    });
    return () => { alive = false; };
  }, [skinId, file, cacheKey, assets]);

  // 动作重新触发时从头播放；情绪图不被每次采样重启
  useEffect(() => {
    setRestart((value) => value + 1);
  }, [pose]);

  const displayWidth = width || manifest.width || 300;
  const displayHeight = manifest.height || displayWidth;
  const durationSec = Number(options.durationSec) || 0;
  const minLoopSec = Number(options.minLoopSec ?? 2) || 0;
  const loop = options.loop || 'loop';
  const frozen = lowPower || !playing;
  const mousePose = Boolean(pose?.startsWith('mouse'));
  const inputPose = !pose || mousePose;

  // 用原生 IMG 播放一轮；短循环结束后回首帧停留，再重新挂载 IMG 开始下一轮
  useEffect(() => {
    setPlaying(!lowPower);
    if (!source || lowPower || !durationSec) return undefined;
    let holdTimer = 0;
    const playTimer = window.setTimeout(() => {
      if (loop === 'once') {
        setPlaying(false);
        return;
      }
      setPlaying(false);
      const holdMs = Math.max(0, Math.max(durationSec, minLoopSec) * 1000 - durationSec * 1000);
      holdTimer = window.setTimeout(() => {
        setCycle((value) => value + 1);
        setPlaying(true);
      }, Math.max(16, holdMs));
    }, durationSec * 1000);
    return () => {
      window.clearTimeout(playTimer);
      window.clearTimeout(holdTimer);
    };
  }, [source, restart, cycle, lowPower, durationSec, minLoopSec, loop]);

  // 暂停/回正时只画首帧；这一步不需要持续抽帧，所以不会触发 GIF drawImage 的缺陷
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frozen || !source) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    let alive = true;
    const image = new Image();
    image.onload = () => {
      if (!alive || !image.naturalWidth) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(displayWidth * dpr);
      canvas.height = Math.round(displayHeight * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, displayWidth, displayHeight);
      const scale = Math.min(displayWidth / image.naturalWidth, displayHeight / image.naturalHeight);
      const w = image.naturalWidth * scale;
      const h = image.naturalHeight * scale;
      context.drawImage(image, (displayWidth - w) / 2, (displayHeight - h) / 2, w, h);
    };
    image.src = source;
    return () => { alive = false; image.onload = null; };
  }, [source, frozen, displayWidth, displayHeight]);

  return (
    <div
      className="animated-pet"
      data-hit
      data-animation={resolved?.key}
      data-input-mode={inputMode}
      data-form={form}
      style={{ width: displayWidth, height: displayHeight }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: displayWidth, height: displayHeight, display: frozen ? 'block' : 'none' }}
      />
      {!frozen && source && (
        <img
          key={`${cacheKey}:${restart}:${cycle}`}
          src={source}
          alt=""
          draggable={false}
        />
      )}
      {keyboardSkin && inputMode === 'keyboard' && inputPose && (
        <InputLights
          config={keyboardSkin}
          activeKeys={activeKeys}
          showLabels={showInputLabels}
          frameWidth={manifest.width || 300}
          frameHeight={manifest.height || manifest.width || 300}
          className="keyboard-lights"
        />
      )}
      {mouseSkin && inputMode !== 'gamepad' && inputPose && (inputMode === 'keyboard' || mousePose) && (
        <InputLights
          config={mouseSkin}
          activeKeys={mouseActiveKeys}
          showLabels={showInputLabels}
          frameWidth={manifest.width || 300}
          frameHeight={manifest.height || manifest.width || 300}
          className="mouse-lights"
        />
      )}
      {gamepadSkin && inputMode === 'gamepad' && /^(?:armor)?gamepad/i.test(resolved?.key ?? '') && (
        <InputLights
          config={gamepadSkin}
          activeKeys={padActiveKeys}
          showLabels={showInputLabels}
          frameWidth={manifest.width || 300}
          frameHeight={manifest.height || manifest.width || 300}
          className="gamepad-lights"
        />
      )}
    </div>
  );
}
