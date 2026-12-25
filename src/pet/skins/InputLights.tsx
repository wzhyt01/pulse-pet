import { CSSProperties } from 'react';
import { InputLightMap } from '../../shared/types';
import { normalizeInputKey } from './shared';

interface Props {
  config: InputLightMap;
  activeKeys: string[];
  showLabels: boolean;
  frameWidth: number;
  frameHeight: number;
  className: string;
}

/** 通用帧内输入灯效：只点亮素材已有区域，不创建外设图层 */
export default function InputLights({
  config, activeKeys, showLabels, frameWidth, frameHeight, className,
}: Props) {
  const active = new Set(activeKeys.map(normalizeInputKey));
  const designWidth = Number(config.width) || frameWidth;
  const designHeight = Number(config.height) || frameHeight;
  const lights = Object.entries(config.keys || {}).filter(([id]) => active.has(normalizeInputKey(id)));

  return (
    <div className={`input-lights ${className}`} aria-hidden="true">
      {lights.map(([id, light]) => {
        const width = Number(light.width) || 4;
        const height = Number(light.height) || 3;
        const style = {
          left: `${(light.x / designWidth) * 100}%`,
          top: `${(light.y / designHeight) * 100}%`,
          width: `${(width / designWidth) * 100}%`,
          height: `${(height / designHeight) * 100}%`,
          '--input-light-active': light.activeColor || config.activeColor || 'var(--zone)',
        } as CSSProperties;
        return (
          <span key={id} data-key={id} className="input-light active" style={style}>
            {showLabels && config.labels !== false && (
              <span className="input-light-label">{light.label ?? id}</span>
            )}
          </span>
        );
      })}
    </div>
  );
}
