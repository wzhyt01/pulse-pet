import { useEffect, useState } from 'react';
import { MouseSkinConfig } from '../../shared/types';

interface Props {
  skinId: string;
  config: MouseSkinConfig;
  buttons: { left: boolean; right: boolean };
}

/** 游戏场景的独立鼠标层：左右键独立计时，可同时反馈 */
export default function MouseSkin({ skinId, config, buttons }: Props) {
  const [assets, setAssets] = useState<Record<string, string>>({});
  const both = buttons.left && buttons.right;
  const activeFile = both
    ? config.bothFile
    : buttons.left ? config.leftFile : buttons.right ? config.rightFile : undefined;
  const file = activeFile || config.file;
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

  if (!config.always && !buttons.left && !buttons.right) return null;
  const scale = Math.max(0.4, Math.min(2.5, Number(config.scale) || 1));
  const classes = [
    'mouse-skin',
    buttons.left ? 'mouse-left-down' : '',
    buttons.right ? 'mouse-right-down' : '',
    both ? 'mouse-both-down' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      style={{
        right: 12 - (Number(config.offsetX) || 0),
        bottom: 80 + (Number(config.offsetY) || 0),
        transform: `scale(${scale})`,
      }}
    >
      {source ? (
        <>
          <img src={source} alt="" draggable={false} />
          {buttons.left && !activeFile && <span className="mouse-art-active left" />}
          {buttons.right && !activeFile && <span className="mouse-art-active right" />}
        </>
      ) : (
        <svg className="mouse-default" viewBox="0 0 48 70" aria-hidden="true">
          <rect x="5" y="3" width="38" height="64" rx="19" fill="#f8fafc" stroke="#8795a7" strokeWidth="1.5" />
          <path className="mouse-button-left" d="M6 29V22C6 11 13 4 23 3v26H6Z" />
          <path className="mouse-button-right" d="M25 3c10 1 17 8 17 19v7H25V3Z" />
          <rect x="21.5" y="12" width="5" height="12" rx="2.5" fill="#536175" />
          <path d="M24 32v29" stroke="#c2cbd6" strokeWidth="1" />
        </svg>
      )}
    </div>
  );
}
