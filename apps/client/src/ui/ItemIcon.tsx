import React, { useMemo } from 'react';
import { ITEM_BY_ID } from '@arena/content';
import { getItemPixelSprite } from '../art/itemSprites';
import { getSpriteSvgRects } from '../art/spriteRenderer';

interface ItemIconProps {
  itemId: string;
  size?: number;
  highlightColor?: string;
  style?: React.CSSProperties;
}

/**
 * Crisp 16x16 pixel-art item icon inside a tier-styled frame.
 * Zero text inside the icon — instantly recognizable at 14px..48px across board, tray, codex, and tooltips.
 */
export const ItemIcon: React.FC<ItemIconProps> = ({ itemId, size = 32, highlightColor, style }) => {
  const def = ITEM_BY_ID[itemId];
  const { key, def: spriteDef } = useMemo(() => getItemPixelSprite(itemId), [itemId]);
  const rects = useMemo(() => getSpriteSvgRects(key, spriteDef), [key, spriteDef]);

  const accent = highlightColor ?? def?.color ?? '#94a3b8';
  const kind = def?.kind ?? 'crafted';
  const isCrafted = kind === 'crafted';
  const isEmblem = kind === 'emblem';
  const isConsumable = kind === 'consumable';

  const bgTop = isCrafted
    ? '#1f1a10'
    : isEmblem
      ? '#161428'
      : isConsumable
        ? '#0f1f26'
        : '#111827';
  const bgBot = '#070b14';
  const gradId = `itbg_${itemId}`;
  const glowId = `itgl_${itemId}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      style={{ flexShrink: 0, display: 'block', imageRendering: 'pixelated', ...style }}
      aria-label={def?.name ?? itemId}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={bgTop} />
          <stop offset="100%" stopColor={bgBot} />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="48%" r="52%">
          <stop offset="0%" stopColor={accent} stopOpacity={isCrafted || isEmblem ? '0.42' : '0.26'} />
          <stop offset="100%" stopColor={bgBot} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Outer frame */}
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        rx={isEmblem ? '9' : '6'}
        fill={`url(#${gradId})`}
        stroke={highlightColor ?? (isCrafted ? '#eab308' : accent)}
        strokeWidth={isCrafted || isEmblem || highlightColor ? '2.2' : '1.6'}
        strokeDasharray={isConsumable ? '4 2' : undefined}
      />

      {/* Inner radial glow */}
      <rect x="3.5" y="3.5" width="33" height="33" rx={isEmblem ? '7' : '4.5'} fill={`url(#${glowId})`} />

      {/* Subtle gold corners on crafted sacred artifacts & emblems */}
      {(isCrafted || isEmblem) && (
        <path
          d="M5,9 L5,5 L9,5 M31,5 L35,5 L35,9 M5,31 L5,35 L9,35 M31,35 L35,35 L35,31"
          fill="none"
          stroke={isEmblem ? accent : '#fde047'}
          strokeWidth="1.3"
          strokeOpacity="0.85"
        />
      )}

      {/* Crisp 16x16 pixel-art item icon centered at 2x scale (32x32 inside 40x40) */}
      <g transform="translate(4, 4) scale(2)" shapeRendering="crispEdges">
        {rects.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={1.04} fill={r.fill} />
        ))}
      </g>
    </svg>
  );
};
