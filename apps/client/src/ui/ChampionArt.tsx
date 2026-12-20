import React from 'react';
import { CHAMPION_BY_ID } from '@arena/content';
import { COST_COLORS } from '../state/settings';

interface ChampionArtProps {
  championId: string;
  size?: number;
  star?: 1 | 2 | 3;
}

/**
 * Custom procedural 2D fantasy vector portrait renderer (ZERO emojis, ZERO plain circles!).
 * Draws distinct silhouettes & weapon motifs matching the PixiJS Arena sprites.
 */
export const ChampionArt: React.FC<ChampionArtProps> = ({ championId, size = 44, star }) => {
  const def = CHAMPION_BY_ID[championId];
  if (!def) return null;
  const { primaryColor, secondaryColor, accentColor, silhouette } = def.visual;
  const border = COST_COLORS[def.cost] ?? '#94a3b8';

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ flexShrink: 0, display: 'block' }}>
      <defs>
        <linearGradient id={`bg_${championId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={primaryColor} stopOpacity="0.92" />
          <stop offset="100%" stopColor={secondaryColor} stopOpacity="1" />
        </linearGradient>
      </defs>
      {/* Octagonal fantasy crest frame */}
      <polygon
        points="16,4 48,4 60,16 60,48 48,60 16,60 4,48 4,16"
        fill={`url(#bg_${championId})`}
        stroke={border}
        strokeWidth="3"
      />
      {/* Subtle inner arcane ring */}
      <polygon
        points="18,9 46,9 55,18 55,46 46,55 18,55 9,46 9,18"
        fill="none"
        stroke={accentColor}
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />

      {/* Distinct Fantasy Silhouette Artwork */}
      {silhouette === 'shield_knight' && (
        <g>
          <path d="M22 20 L32 13 L42 20 L40 31 L32 34 L24 31 Z" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.5" />
          <rect x="27" y="23" width="10" height="3" fill={accentColor} />
          <path d="M18 35 L32 31 L46 35 L43 52 L32 57 L21 52 Z" fill={secondaryColor} stroke={accentColor} strokeWidth="2" />
          <path d="M32 34 L32 53 M25 42 L39 42" stroke={accentColor} strokeWidth="2" />
        </g>
      )}
      {silhouette === 'beast_brawler' && (
        <g>
          <path d="M15 24 L23 14 L27 22 L37 22 L41 14 L49 24 L45 48 L19 48 Z" fill={secondaryColor} stroke={accentColor} strokeWidth="1.8" />
          <circle cx="26" cy="29" r="2.5" fill={accentColor} />
          <circle cx="38" cy="29" r="2.5" fill={accentColor} />
          <path d="M23 39 L32 43 L41 39" stroke="#f8fafc" strokeWidth="2.5" fill="none" />
        </g>
      )}
      {silhouette === 'twin_blade' && (
        <g>
          <path d="M14 48 L46 14 L50 18 L18 52 Z" fill="#e2e8f0" stroke={accentColor} strokeWidth="1.2" />
          <path d="M50 48 L18 14 L14 18 L46 52 Z" fill="#cbd5e1" stroke={accentColor} strokeWidth="1.2" />
          <polygon points="32,19 41,32 32,45 23,32" fill={primaryColor} stroke={accentColor} strokeWidth="1.8" />
        </g>
      )}
      {silhouette === 'mage_staff' && (
        <g>
          <line x1="20" y1="53" x2="43" y2="18" stroke="#d97706" strokeWidth="3.2" strokeLinecap="round" />
          <polygon points="44,10 51,19 44,28 37,19" fill={accentColor} stroke="#fff" strokeWidth="1.4" />
          <circle cx="44" cy="19" r="9" fill="none" stroke={accentColor} strokeDasharray="3 2" strokeWidth="1.3" />
          <path d="M16 46 Q32 28 48 48 L44 54 L20 54 Z" fill={secondaryColor} stroke={accentColor} strokeWidth="1.4" />
        </g>
      )}
      {silhouette === 'archer' && (
        <g>
          <path d="M22 14 Q48 32 22 50" fill="none" stroke={accentColor} strokeWidth="3" />
          <line x1="22" y1="14" x2="22" y2="50" stroke="#e2e8f0" strokeWidth="1.2" />
          <line x1="14" y1="32" x2="50" y2="32" stroke="#fef08a" strokeWidth="2.4" />
          <polygon points="52,32 45,27 45,37" fill="#fef08a" />
        </g>
      )}
      {silhouette === 'gunner' && (
        <g>
          <rect x="14" y="27" width="32" height="10" rx="2" fill="#334155" stroke={accentColor} strokeWidth="1.6" />
          <rect x="44" y="29" width="10" height="6" fill={accentColor} />
          <path d="M20 37 L16 50 L25 50 L28 37 Z" fill={secondaryColor} stroke="#94a3b8" strokeWidth="1.2" />
          <circle cx="30" cy="21" r="6" fill={secondaryColor} stroke={accentColor} strokeWidth="1.6" />
        </g>
      )}
      {silhouette === 'assassin_cloak' && (
        <g>
          <path d="M32 11 L48 27 L44 53 L20 53 L16 27 Z" fill="#0f172a" stroke={accentColor} strokeWidth="1.8" />
          <path d="M24 26 L30 28 M40 26 L34 28" stroke={accentColor} strokeWidth="2.5" strokeLinecap="round" />
          <path d="M14 44 L28 34 M50 44 L36 34" stroke="#e2e8f0" strokeWidth="2.5" />
        </g>
      )}
      {silhouette === 'mech_frame' && (
        <g>
          <rect x="17" y="16" width="30" height="32" rx="4" fill="#334155" stroke={accentColor} strokeWidth="2" />
          <circle cx="32" cy="32" r="8" fill={accentColor} stroke="#0f172a" strokeWidth="2" />
          <rect x="11" y="23" width="6" height="18" rx="2" fill="#64748b" />
          <rect x="47" y="23" width="6" height="18" rx="2" fill="#64748b" />
        </g>
      )}
      {silhouette === 'priest_orb' && (
        <g>
          <circle cx="32" cy="25" r="10" fill={accentColor} fillOpacity="0.85" stroke="#fff" strokeWidth="1.8" />
          <circle cx="32" cy="25" r="15" fill="none" stroke={accentColor} strokeWidth="1.2" strokeDasharray="4 3" />
          <path d="M20 53 Q32 36 44 53 Z" fill={secondaryColor} stroke={accentColor} strokeWidth="1.6" />
        </g>
      )}
      {silhouette === 'necro_crown' && (
        <g>
          <polygon points="16,30 21,14 28,24 32,12 36,24 43,14 48,30" fill={accentColor} stroke="#0f172a" strokeWidth="1.5" />
          <path d="M21 32 L43 32 L40 50 L32 55 L24 50 Z" fill="#1e1b4b" stroke={accentColor} strokeWidth="1.6" />
          <circle cx="28" cy="40" r="2.2" fill="#38bdf8" />
          <circle cx="36" cy="40" r="2.2" fill="#38bdf8" />
        </g>
      )}
      {silhouette === 'alchemist' && (
        <g>
          <path d="M27 14 L37 14 L37 24 L47 46 Q48 52 42 52 L22 52 Q16 52 17 46 L27 24 Z" fill={secondaryColor} stroke={accentColor} strokeWidth="2" />
          <path d="M21 44 L43 44 L45 50 L19 50 Z" fill={accentColor} />
          <circle cx="30" cy="37" r="2.5" fill="#fef08a" />
          <circle cx="36" cy="33" r="1.8" fill="#fef08a" />
        </g>
      )}

      {/* Star Crown Overlay */}
      {star && (
        <text
          x="32"
          y="15"
          textAnchor="middle"
          fontSize="12"
          fontWeight="900"
          fill={star === 3 ? '#fde047' : star === 2 ? '#e2e8f0' : '#cd7f32'}
          stroke="#05080f"
          strokeWidth="2.5"
          paintOrder="stroke"
        >
          {'★'.repeat(star)}
        </text>
      )}
    </svg>
  );
};
