import React, { useMemo } from 'react';
import { CHAMPION_BY_ID, TRAIT_BY_ID } from '@arena/content';
import { getPixelSprite } from '../art/pixelSprites';
import { getSpriteSvgRects } from '../art/spriteRenderer';
import { COST_COLORS } from '../state/settings';

interface ChampionArtProps {
  championId: string;
  size?: number;
  star?: 1 | 2 | 3;
}

/**
 * Crisp 16x16 pixel-art hero portrait inside a sleek cost-tiered dark-fantasy frame.
 * Shares the exact same per-champion pixel sprite bank used on the live Arena hex board.
 */
export const ChampionArt: React.FC<ChampionArtProps> = ({ championId, size = 44, star }) => {
  const def = CHAMPION_BY_ID[championId];
  const { key: spriteKey, def: spriteDef } = useMemo(() => getPixelSprite(championId), [championId]);
  const rects = useMemo(() => getSpriteSvgRects(spriteKey, spriteDef), [spriteKey, spriteDef]);

  if (!def) return null;

  const factionColor = TRAIT_BY_ID[def.faction]?.color ?? def.visual.primaryColor;
  const border = star === 3 ? '#fde047' : (COST_COLORS[def.cost] ?? '#94a3b8');
  const gradId = `pxbg_${championId}`;
  const glowId = `pxgl_${championId}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      style={{ flexShrink: 0, display: 'block', imageRendering: 'pixelated' }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={def.visual.secondaryColor} stopOpacity="0.96" />
          <stop offset="100%" stopColor="#070b14" stopOpacity="1" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="46%" r="54%">
          <stop offset="0%" stopColor={factionColor} stopOpacity="0.52" />
          <stop offset="68%" stopColor={def.visual.primaryColor} stopOpacity="0.16" />
          <stop offset="100%" stopColor="#05080f" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Rounded chamfered portrait frame */}
      <rect x="2" y="2" width="60" height="60" rx="9" fill={`url(#${gradId})`} stroke={border} strokeWidth="2.8" />
      <rect x="5" y="5" width="54" height="54" rx="6.5" fill={`url(#${glowId})`} />

      {/* Subtle corner metallic ticks for 4-cost & 5-cost heroes */}
      {def.cost >= 4 && (
        <path
          d="M8,14 L8,8 L14,8 M50,8 L56,8 L56,14 M8,50 L8,56 L14,56 M50,56 L56,56 L56,50"
          fill="none"
          stroke={def.cost === 5 ? '#fde047' : '#d8b4fe'}
          strokeWidth="1.6"
          strokeOpacity="0.85"
        />
      )}

      {/* Ground pedestal shadow inside frame */}
      <ellipse cx="32" cy="54" rx="18" ry="4.5" fill="rgba(2, 6, 23, 0.72)" />

      {/* Crisp 16x16 pixel-art hero scaled 3.125x (50x50 centered in 64x64) */}
      <g transform="translate(7, 8) scale(3.125)" shapeRendering="crispEdges">
        {rects.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={1.04} fill={r.fill} />
        ))}
      </g>

      {/* Star Crown Overlay */}
      {star && (
        <text
          x="32"
          y="14"
          textAnchor="middle"
          fontSize="12"
          fontWeight="900"
          fill={star === 3 ? '#fde047' : star === 2 ? '#f8fafc' : '#d97706'}
          stroke="#05080f"
          strokeWidth="3"
          paintOrder="stroke"
        >
          {'★'.repeat(star)}
        </text>
      )}
    </svg>
  );
};
