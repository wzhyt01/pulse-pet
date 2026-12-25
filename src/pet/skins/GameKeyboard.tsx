import { CSSProperties, useEffect, useState } from 'react';
import { KeyboardSkinConfig, KeyLayoutSkin } from '../../shared/types';
import { normalizeInputKey } from './shared';

interface KeySpec {
  id: string;
  x: number;
  y: number;
  width?: number;
}

interface Props {
  skinId: string;
  config: KeyboardSkinConfig;
  layout: 'basic' | 'extended';
  activeKeys: string[];
  userScale?: number;
  offsetX?: number;
  offsetY?: number;
}

const key = (id: string, x: number, y: number, width?: number): KeySpec => ({ id, x, y, width });

const BASIC_KEYS = [
  key('Q', 6, 4), key('W', 36, 4), key('E', 66, 4), key('R', 96, 4),
  key('A', 18, 34), key('S', 48, 34), key('D', 78, 34),
  key('Shift', 6, 64, 42), key('Space', 54, 64, 96),
];

const EXTENDED_KEYS = [
  key('1', 6, 4), key('2', 36, 4), key('3', 66, 4), key('4', 96, 4), key('5', 126, 4),
  key('Q', 6, 34), key('W', 36, 34), key('E', 66, 34), key('R', 96, 34),
  key('A', 18, 64), key('S', 48, 64), key('D', 78, 64),
  key('Shift', 6, 94, 42), key('Space', 54, 94, 96),
];

function keyLabel(id: string) {
  if (id === 'Shift') return '⇧';
  if (id === 'Space') return '空格';
  return id;
}

const VIEW_WIDTH = 380;
const VIEW_HEIGHT = 480;

/** 旧独立游戏键位组：当前渲染入口已隐藏；帧内反馈统一使用 InputLights */
export default function GameKeyboard({
  skinId, config, layout, activeKeys, userScale = 1, offsetX = 0, offsetY = 0,
}: Props) {
  const effectiveLayout = config[layout] ? layout : config.basic ? 'basic' : 'extended';
  const skin: KeyLayoutSkin = config[effectiveLayout] || {};
  const [background, setBackground] = useState('');

  useEffect(() => {
    let alive = true;
    setBackground('');
    if (!skin.file) return () => { alive = false; };
    window.api.skinAsset(skinId, skin.file).then((data) => {
      if (alive && data) setBackground(data);
    });
    return () => { alive = false; };
  }, [skinId, skin.file]);

  const keys = effectiveLayout === 'extended' ? EXTENDED_KEYS : BASIC_KEYS;
  const activeKeySet = new Set(activeKeys.map(normalizeInputKey));
  const designWidth = 156;
  const designHeight = effectiveLayout === 'extended' ? 124 : 94;
  const scale = Math.max(0.4, Math.min(2.5, (Number(skin.scale) || 1) * userScale));
  const width = designWidth * scale;
  const height = designHeight * scale;
  const rawLeft = 4 + offsetX + (Number(skin.offsetX) || 0);
  const rawBottom = 36 + offsetY + (Number(skin.offsetY) || 0);
  const left = Math.max(0, Math.min(Math.max(0, VIEW_WIDTH - width), rawLeft));
  const bottom = Math.max(0, Math.min(Math.max(0, VIEW_HEIGHT - height), rawBottom));
  const style = { '--key-active': skin.activeColor || 'var(--zone)' } as CSSProperties;

  return (
    <div
      className={`game-keyboard ${background ? 'has-art' : ''} ${skin.labels === false ? 'hide-labels' : ''}`}
      data-layout={effectiveLayout}
      style={{ width, height, left, bottom }}
    >
      <div
        className="game-keyboard-design"
        style={{ ...style, width: designWidth, height: designHeight, transform: `scale(${scale})` }}
      >
        {background && <img className="game-keyboard-art" src={background} alt="" draggable={false} />}
        {keys.map((item) => (
          <span
            key={item.id}
            data-key={item.id}
            className={`game-key ${activeKeySet.has(item.id) ? 'active' : ''}`}
            style={{ left: item.x, top: item.y, width: item.width || 24 }}
          >
            <span className="game-key-label">{keyLabel(item.id)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
