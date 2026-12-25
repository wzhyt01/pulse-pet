import { useEffect, useRef, useState } from 'react';
import { Mood } from '../../shared/zones';
import { GamepadSkinConfig, InputLightMap, SpriteAnimation, SpriteManifest } from '../../shared/types';
import { InputMode, PetForm, resolveSkinAnimation, stickDirection } from './shared';
import InputLights from './InputLights';

interface Props {
  skinId: string;
  manifest: SpriteManifest;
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

function totalFrames(anim: SpriteAnimation | undefined) {
  return Math.max(1, (anim && anim.frames) || 1);
}

/** 每帧默认停留时长：durationSec 优先，其次 fps */
function baseFrameMs(anim: SpriteAnimation, total: number) {
  if (Number(anim.durationSec) > 0) return (Number(anim.durationSec) * 1000) / total;
  const fps = Math.max(0.2, Math.min(30, Number(anim.fps) || 8));
  return 1000 / fps;
}

/** 雪碧图皮肤：输入模式决定情绪组，动作只负责临时覆盖，摇杆可直接选帧。 */
export default function SpritePet({
  skinId, manifest, mood, lowPower, width = 300, pose, inputMode, form, stick,
  keyboardSkin, mouseSkin, gamepadSkin, activeKeys = [], mouseActiveKeys = [], padActiveKeys = [], showInputLabels = false,
}: Props) {
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [pos, setPos] = useState(0);
  const cycleStarted = useRef(false);

  const animations = manifest.animations ?? {};
  const resolved = resolveSkinAnimation(animations, pose, mood, inputMode, form);
  const anim = resolved?.animation;
  const total = totalFrames(anim);
  const safePos = pos % total;
  const direction = stickDirection(stick);
  const canFollowStick = Boolean(
    anim?.stickFrames && inputMode === 'gamepad' && (!pose || pose.startsWith('gamepad')),
  );
  const requestedStickFrame = canFollowStick
    ? anim?.stickFrames?.[direction] ?? anim?.stickFrames?.neutral
    : undefined;
  const directFrame = requestedStickFrame !== undefined
    && requestedStickFrame >= 0 && requestedStickFrame < total
    ? Math.floor(requestedStickFrame)
    : undefined;
  const frame = directFrame ?? Math.min(safePos, total - 1);

  useEffect(() => {
    let alive = true;
    const files = Array.from(new Set([
      ...Object.values(animations).map((item) => item.file),
      ...(gamepadSkin?.file ? [gamepadSkin.file] : []),
    ]));
    Promise.all(
      files.map(async (file) => [file, await window.api.skinAsset(skinId, file)] as const),
    ).then((entries) => {
      if (!alive) return;
      setAssets(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry[1]))));
    });
    return () => { alive = false; };
  }, [skinId, animations, gamepadSkin?.file]);

  useEffect(() => {
    if (!anim || lowPower || directFrame !== undefined) return undefined;
    if (anim.loop === 'once' && safePos >= total - 1) return undefined;

    const defaultMs = baseFrameMs(anim, total);
    const cycleMs = Array.from({ length: total }, (_, index) => (
      Number(anim.holds?.[index]) > 0 ? Number(anim.holds?.[index]) : defaultMs
    )).reduce((sum, value) => sum + value, 0);
    const temporary = pose === 'special' || pose === 'return' || pose?.startsWith('press')
      || pose?.startsWith('transform') || pose?.endsWith('Enter') || pose?.endsWith('Leave');
    const minLoopMs = Math.max(0, Number(anim.minLoopSec ?? 2) * 1000);
    const loopPadding = cycleStarted.current && !temporary && anim.loop !== 'once' && cycleMs < minLoopMs
      ? minLoopMs - cycleMs
      : 0;
    const ownHold = Number(anim.holds?.[frame]) > 0 ? Number(anim.holds?.[frame]) : defaultMs;
    // 短循环在第一帧停留到最低周期，不加帧、不降低原动画帧率，也不倒放
    const dwell = ownHold + (frame === 0 ? loopPadding : 0);
    const timer = window.setTimeout(() => {
      setPos((prev) => {
        const next = (prev + 1) % total;
        if (next === 0) cycleStarted.current = true;
        return next;
      });
    }, Math.max(16, dwell));
    return () => window.clearTimeout(timer);
  }, [safePos, frame, total, lowPower, directFrame, anim, pose]);

  // 动作类动画从头播；情绪切换保持帧位置，避免采样把动画反复重置
  useEffect(() => {
    cycleStarted.current = false;
    setPos(0);
  }, [pose]);

  const scale = width / manifest.frameWidth;
  const columns = Math.max(1, anim?.columns || manifest.columns || 1);
  const column = frame % columns;
  const row = Math.floor(frame / columns);
  const source = anim ? assets[anim.file] : undefined;
  const mousePose = Boolean(pose?.startsWith('mouse'));
  const inputPose = !pose || mousePose;

  if (!source) {
    return <div className="sprite-pet" data-hit data-animation={resolved?.key} data-input-mode={inputMode} data-form={form} style={{ width, height: manifest.frameHeight * scale }} />;
  }

  return (
    <div className="sprite-pet" data-hit data-animation={resolved?.key} data-input-mode={inputMode} data-form={form} data-frame={frame} style={{ width, height: manifest.frameHeight * scale }}>
      <div
        className="sprite-frame"
        style={{
          width: manifest.frameWidth,
          height: manifest.frameHeight,
          backgroundImage: `url(${source})`,
          backgroundPosition: `${-column * manifest.frameWidth}px ${-row * manifest.frameHeight}px`,
          transform: `scale(${scale})`,
        }}
      />
      {keyboardSkin && inputMode === 'keyboard' && inputPose && (
        <InputLights
          config={keyboardSkin}
          activeKeys={activeKeys}
          showLabels={showInputLabels}
          frameWidth={manifest.frameWidth}
          frameHeight={manifest.frameHeight}
          className="keyboard-lights"
        />
      )}
      {mouseSkin && inputMode !== 'gamepad' && inputPose && (inputMode === 'keyboard' || mousePose) && (
        <InputLights
          config={mouseSkin}
          activeKeys={mouseActiveKeys}
          showLabels={showInputLabels}
          frameWidth={manifest.frameWidth}
          frameHeight={manifest.frameHeight}
          className="mouse-lights"
        />
      )}
      {gamepadSkin && inputMode === 'gamepad' && /^(?:armor)?gamepad/i.test(resolved?.key ?? '') && (
        gamepadSkin.file
          ? (gamepadSkin.always !== false || padActiveKeys.length > 0) && (
            <div className="gamepad-floater" aria-hidden="true">
              {assets[gamepadSkin.file] && (
                <img className="gamepad-floater-art" src={assets[gamepadSkin.file]} alt="" />
              )}
              <InputLights
                config={gamepadSkin}
                activeKeys={padActiveKeys}
                showLabels={showInputLabels}
                frameWidth={manifest.frameWidth}
                frameHeight={manifest.frameHeight}
                className="gamepad-lights"
              />
            </div>
          )
          : (
            <InputLights
              config={gamepadSkin}
              activeKeys={padActiveKeys}
              showLabels={showInputLabels}
              frameWidth={manifest.frameWidth}
              frameHeight={manifest.frameHeight}
              className="gamepad-lights"
            />
          )
      )}
    </div>
  );
}
