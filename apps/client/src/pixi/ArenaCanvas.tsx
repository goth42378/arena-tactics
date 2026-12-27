import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type {
  CombatResult,
  CombatUnitSnapshot,
  ConstructType,
  MechanicalConstructChoice,
  UnitInstance,
} from '@arena/shared';
import { CHAMPION_BY_ID, ITEM_BY_ID, MECHANICAL_CONSTRUCTS, TRAIT_BY_ID, combineComponents, isComponent, starStats, combatDamageMultiplier } from '@arena/content';
import { getPixelSprite } from '../art/pixelSprites';
import { getItemPixelSprite } from '../art/itemSprites';
import { getSpriteCanvas, getSpriteWhiteFlashCanvas } from '../art/spriteRenderer';
import { soundEngine } from '../audio/soundEngine';
import { COST_COLORS } from '../state/settings';

export interface ArenaCanvasHandle {
  hitTestClientPoint: (clientX: number, clientY: number) => {
    inside: boolean;
    hex: { row: number; col: number } | null;
    friendlyUnit: UnitInstance | null;
  };
}

export interface ArenaCanvasProps {
  mode: 'planning' | 'combat' | 'sandbox';
  friendlyUnits: UnitInstance[];
  enemyUnits?: UnitInstance[];
  constructChoice?: MechanicalConstructChoice;
  showConstruct?: boolean;
  combatResult?: CombatResult | null;
  combatSpeed?: number;
  combatPaused?: boolean;
  simplifiedVfx?: boolean;
  selectedUnitId?: string | null;
  selectedItemId?: string | null;
  selectedItemIndex?: number | null;
  externalDragKind?: 'unit' | 'item' | null;
  externalDragPoint?: { x: number; y: number } | null;
  allowDrag?: boolean;
  onSelectUnit?: (unit: UnitInstance | null, team: 0 | 1) => void;
  onHoverUnit?: (info: {
    unit: UnitInstance;
    team: 0 | 1;
    clientX: number;
    clientY: number;
    liveStats?: { hp: number; maxHp: number; shield: number; mana: number; maxMana: number };
  } | null) => void;
  onRightClickUnit?: (unit: UnitInstance, team: 0 | 1) => void;
  onHexClick?: (arenaRow: number, col: number) => void;
  onMoveUnit?: (instanceId: string, ownRow: number, col: number) => void;
  onDropBenchUnit?: (instanceId: string, ownRow: number, col: number) => void;
  onDropItemOnUnit?: (itemIndex: number, targetInstanceId: string) => void;
  onDragUnitOutside?: (instanceId: string, clientX: number, clientY: number) => void;
  onCombatProgress?: (currentSec: number, totalSec: number) => void;
  onCombatComplete?: () => void;
}

const ROWS = 8;
const COLS = 7;

interface HexLayout {
  radius: number;
  hexW: number;
  hexH: number;
  originX: number;
  originY: number;
}

function computeLayout(width: number, height: number): HexLayout {
  const padX = 24;
  const padY = 22;
  const availW = Math.max(240, width - padX * 2);
  const availH = Math.max(220, height - padY * 2);
  const rByW = availW / (Math.sqrt(3) * (COLS + 0.55));
  const rByH = availH / (1.5 * ROWS + 0.55);
  const radius = Math.max(20, Math.min(48, Math.min(rByW, rByH)));
  const hexW = Math.sqrt(3) * radius;
  const hexH = 2 * radius;
  const totalW = hexW * (COLS + 0.5);
  const totalH = radius * (1.5 * (ROWS - 1) + 2);
  return {
    radius,
    hexW,
    hexH,
    originX: (width - totalW) / 2 + hexW * 0.5,
    originY: (height - totalH) / 2 + radius,
  };
}

function hexCenter(layout: HexLayout, row: number, col: number): { x: number; y: number } {
  const offset = (row & 1) === 1 ? layout.hexW * 0.5 : 0;
  return {
    x: layout.originX + col * layout.hexW + offset,
    y: layout.originY + row * layout.radius * 1.5,
  };
}

function pixelToNearestHex(layout: HexLayout, px: number, py: number): { row: number; col: number } | null {
  let best: { row: number; col: number } | null = null;
  let bestD2 = (layout.radius * 1.12) ** 2;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const { x, y } = hexCenter(layout, r, c);
      const d2 = (px - x) ** 2 + (py - y) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { row: r, col: c };
      }
    }
  }
  return best;
}

function traceHexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

interface DrawUnitSpec {
  championId: string;
  name: string;
  star: 1 | 2 | 3;
  cost: number;
  team: 0 | 1;
  hpRatio: number;
  maxHp?: number;
  shieldRatio: number;
  manaRatio: number;
  items: string[];
  isSummon?: boolean;
  constructType?: ConstructType;
  selected?: boolean;
  itemTargetGlow?: boolean;
  combineLabel?: string | null;
  reviving?: boolean;
  hasGrowth?: boolean;
  growthBonus?: number;
  hitFlash?: number; // 0..1
  castGlow?: number; // 0..1
  scaleBoost?: number; // e.g. 1.0..1.14
}

/**
 * Crisp HiDPI Canvas2D standing 16x16 pixel-art champion sprite renderer.
 * Every champion has a unique pixel-art character standing on a faction/cost pedestal with
 * segmented HP bars, idle breathing bob, team facing, attack/cast/hit animations at locked 60fps.
 */
function drawUnitToken(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  spec: DrawUnitSpec,
  nowMs: number
): void {
  const def = CHAMPION_BY_ID[spec.championId];
  const primary = def?.visual.primaryColor ?? (spec.team === 0 ? '#0ea5e9' : '#e11d48');
  const secondary = def?.visual.secondaryColor ?? '#1e293b';
  const accent = def?.visual.accentColor ?? '#fde047';
  const factionCol = def ? (TRAIT_BY_ID[def.faction]?.color ?? primary) : primary;
  const costCol = COST_COLORS[spec.cost] ?? '#94a3b8';
  const s = radius * 0.72 * (spec.scaleBoost ?? 1);

  // Subtle idle breathing bob (seeded per champion so units don't bob in robotic lockstep)
  const phaseSeed = (def?.code ?? 7) * 1.37 + (spec.team === 0 ? 0 : 2.1);
  const bobY = Math.sin(nowMs / 410 + phaseSeed) * 1.9;

  ctx.save();
  ctx.translate(cx, cy);
  if (spec.reviving) ctx.globalAlpha = 0.52;

  // Soft faction floor aura under pedestal (brighter for 4/5-cost legends & 3★ units)
  const auraAlpha = spec.star === 3 ? 0.44 : spec.cost >= 5 ? 0.36 : spec.cost === 4 ? 0.24 : 0.16;
  const auraGrad = ctx.createRadialGradient(0, s * 0.52, s * 0.1, 0, s * 0.52, s * 1.24);
  auraGrad.addColorStop(0, spec.star === 3 ? 'rgba(253, 224, 71, 0.54)' : `${factionCol}66`);
  auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.globalAlpha = Math.min(1, auraAlpha * 2.1);
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.56, s * 1.20, s * 0.54, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Radiant rotating ground rune halo for 5-cost legends & 3★ units
  if (spec.star === 3 || spec.cost >= 5) {
    const rot = (nowMs / 1500) * (spec.star === 3 ? 1.6 : 0.9);
    const haloR = s * (spec.star === 3 ? 1.12 : 1.02);
    ctx.save();
    ctx.translate(0, s * 0.56);
    ctx.scale(1, 0.46);
    ctx.rotate(rot);
    ctx.strokeStyle = spec.star === 3 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(245, 158, 11, 0.62)';
    ctx.lineWidth = spec.star === 3 ? 3.2 : 2.4;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Cast wind-up radiant aura behind hero
  if (spec.castGlow && spec.castGlow > 0.02) {
    const cg = ctx.createRadialGradient(0, -s * 0.22, s * 0.18, 0, -s * 0.22, s * 1.5);
    cg.addColorStop(0, `rgba(253, 224, 71, ${(spec.castGlow * 0.82).toFixed(2)})`);
    cg.addColorStop(0.52, `${accent}70`);
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, -s * 0.22, s * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pulsing golden item-equip target halo when player is holding an item
  if (spec.itemTargetGlow) {
    const pulse = 0.6 + 0.4 * Math.sin(nowMs / 180);
    ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -s * 0.16, s * 1.08, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground shadow + metallic cost-rimmed standing pedestal + team ring
  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.beginPath();
  ctx.ellipse(0, s * 0.64, s * 0.92, s * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  const pedGrad = ctx.createLinearGradient(0, s * 0.30, 0, s * 0.84);
  pedGrad.addColorStop(0, secondary);
  pedGrad.addColorStop(1, '#070b14');
  ctx.fillStyle = pedGrad;
  ctx.strokeStyle = spec.star === 3 ? '#fde047' : costCol;
  ctx.lineWidth = spec.star === 3 ? 2.6 : spec.cost >= 5 ? 2.2 : 1.7;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.54, s * 0.78, s * 0.30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Team ring around outer pedestal
  ctx.strokeStyle = spec.selected ? '#fde047' : spec.team === 0 ? '#38bdf8' : '#fb7185';
  ctx.lineWidth = spec.selected ? 3.2 : 2.1;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.56, s * 0.92, s * 0.37, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp standing 16x16 pixel-art hero sprite (faces right for blue ally, left for red enemy)
  const { key: spriteKey, def: spriteDef } = getPixelSprite(spec.championId, spec.constructType, spec.isSummon);
  const spriteCanvas = getSpriteCanvas(spriteKey, spriteDef);
  const spriteSize = Math.round(s * 1.84);
  const footY = s * 0.62 + bobY;

  ctx.save();
  ctx.translate(0, footY);
  if (spec.team === 1) {
    ctx.scale(-1, 1);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.shadowColor = spec.star === 3 ? '#fde047' : spec.cost >= 5 ? '#f59e0b' : factionCol;
  ctx.shadowBlur = spec.star === 3 ? 11 : spec.cost >= 5 ? 8 : 4;
  ctx.drawImage(spriteCanvas, -spriteSize / 2, -spriteSize, spriteSize, spriteSize);
  ctx.shadowBlur = 0;

  // Authentic pixel-silhouette white hit flash when taking damage
  if (spec.hitFlash && spec.hitFlash > 0.02) {
    const flashCanvas = getSpriteWhiteFlashCanvas(spriteKey, spriteDef);
    ctx.globalAlpha = Math.min(1, spec.hitFlash * 0.78);
    ctx.drawImage(flashCanvas, -spriteSize / 2, -spriteSize, spriteSize, spriteSize);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // HP + Shield + Mana Bars (with TFT-style 400 HP segmentation ticks)
  const barW = s * 2.02;
  const barH = 7;
  const barY = -s * 1.30 + bobY * 0.35;
  ctx.fillStyle = 'rgba(5, 8, 15, 0.94)';
  ctx.fillRect(-barW / 2 - 0.5, barY - 0.5, barW + 1, barH + 1);
  const hpClamped = Math.max(0, Math.min(1, spec.hpRatio));
  if (hpClamped > 0) {
    const hpGrad = ctx.createLinearGradient(0, barY, 0, barY + barH);
    if (spec.team === 0) {
      hpGrad.addColorStop(0, '#34d399');
      hpGrad.addColorStop(1, '#059669');
    } else {
      hpGrad.addColorStop(0, '#fb7185');
      hpGrad.addColorStop(1, '#e11d48');
    }
    ctx.fillStyle = hpGrad;
    ctx.fillRect(-barW / 2 + 0.5, barY + 0.5, (barW - 1) * hpClamped, barH - 1);
  }
  if (spec.shieldRatio > 0) {
    const sw = Math.min(barW - 1, (barW - 1) * spec.shieldRatio);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
    ctx.fillRect(-barW / 2 + 0.5, barY + 0.5, sw, 2.8);
  }
  // 400-HP segment tick marks
  const maxHp = spec.maxHp ?? (def ? Math.round(def.stats.hp * starStats(def.cost, spec.star).hp) : 1000);
  const ticks = Math.min(12, Math.floor(maxHp / 400));
  if (ticks >= 1) {
    ctx.fillStyle = 'rgba(5, 8, 15, 0.55)';
    for (let k = 1; k <= ticks; k++) {
      const tx = -barW / 2 + (barW * (k * 400)) / maxHp;
      if (tx < barW / 2 - 1) ctx.fillRect(tx, barY + 0.5, 1, barH - 1);
    }
  }

  // Mana bar (glows bright gold-cyan when >= 85% full)
  ctx.fillStyle = 'rgba(5, 8, 15, 0.9)';
  ctx.fillRect(-barW / 2 - 0.5, barY + barH + 1, barW + 1, 3.5);
  const manaClamped = Math.max(0, Math.min(1, spec.manaRatio));
  if (manaClamped > 0) {
    ctx.fillStyle = manaClamped >= 0.85 ? '#7dd3fc' : '#38bdf8';
    ctx.fillRect(-barW / 2 + 0.5, barY + barH + 1.5, (barW - 1) * manaClamped, 2.5);
  }

  // Equipped crisp pixel-art item icons (up to 3) rendered cleanly below unit feet
  if (spec.items.length > 0) {
    const iconBox = Math.max(13, Math.min(17, Math.round(radius * 0.42)));
    const gap = 2;
    const totalW = spec.items.length * (iconBox + gap) - gap;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < spec.items.length; i++) {
      const iid = spec.items[i];
      const it = ITEM_BY_ID[iid];
      const { key: iKey, def: iDef } = getItemPixelSprite(iid);
      const iCanvas = getSpriteCanvas(iKey, iDef);
      const px = Math.round(-totalW / 2 + i * (iconBox + gap));
      const py = Math.round(s * 0.38);

      // Dark beveled micro-frame behind crisp pixel item sprite
      ctx.fillStyle = '#070b14';
      ctx.strokeStyle = it?.kind === 'crafted' ? '#eab308' : (it?.color ?? '#94a3b8');
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(px, py, iconBox, iconBox, 2.5);
      ctx.fill();
      ctx.stroke();

      ctx.drawImage(iCanvas, px + 1, py + 1, iconBox - 2, iconBox - 2);
    }
    ctx.imageSmoothingEnabled = prevSmooth;
  }

  // Permanent growth golden spark badge
  if (spec.hasGrowth && (spec.growthBonus ?? 0) > 0) {
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(s * 0.72, -s * 0.56, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Star emblem above HP bar
  const starFont = Math.max(10, Math.round(radius * 0.30));
  ctx.font = `900 ${starFont}px "Microsoft YaHei UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const starStr = spec.isSummon ? (spec.constructType ? '械' : '召') : '★'.repeat(spec.star);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#05080f';
  ctx.strokeText(starStr, 0, barY - 1);
  ctx.fillStyle = spec.star === 3 ? '#fde047' : spec.star === 2 ? '#e2e8f0' : '#f59e0b';
  ctx.fillText(starStr, 0, barY - 1);

  // Champion name label below pedestal
  const nameFont = Math.max(10, Math.round(radius * 0.28));
  ctx.font = `700 ${nameFont}px "Microsoft YaHei UI", sans-serif`;
  ctx.textBaseline = 'top';
  ctx.strokeStyle = '#05080f';
  ctx.lineWidth = 3;
  ctx.strokeText(spec.name, 0, s * 0.76);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(spec.name, 0, s * 0.76);

  // Live item-combine badge above star crown when hovering/selecting a compatible component!
  if (spec.combineLabel) {
    ctx.font = '800 10px "Microsoft YaHei UI", sans-serif';
    const w = ctx.measureText(spec.combineLabel).width + 10;
    const by = barY - starFont - 18;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.94)';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-w / 2, by, w, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#05080f';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.combineLabel, 0, by + 8);
  }

  ctx.restore();
}

interface LiveCombatActor {
  uid: string;
  snap: CombatUnitSnapshot;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  moveStartT: number;
  moveEndT: number;
  hp: number;
  maxHp: number;
  shield: number;
  mana: number;
  maxMana: number;
  alive: boolean;
  reviving: boolean;
  lungeStartT: number;
  lungeEndT: number;
  lungeDx: number;
  lungeDy: number;
  hitFlashUntil: number;
  castGlowUntil: number;
}

interface ActiveVfx {
  kind:
    | 'slash'
    | 'projectile'
    | 'ring'
    | 'float_text'
    | 'vfx_shield_dome'
    | 'vfx_heal_aura'
    | 'vfx_whirlwind'
    | 'vfx_slam'
    | 'vfx_blast'
    | 'vfx_poison_cloud'
    | 'vfx_volley'
    | 'vfx_cards'
    | 'vfx_cc_bind'
    | 'spell_dark'
    | 'spell_astral'
    | 'spell_banner'
    | 'spell_moon'
    | 'spell_beam'
    | 'spell_shadow'
    | 'spell_nature'
    | 'spell_mech';
  startT: number;
  endT: number;
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  color: string;
  secondaryColor?: string;
  text?: string;
  radius?: number;
  isCrit?: boolean;
  isBig?: boolean;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface AmbientMote {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  speedY: number;
  driftX: number;
  size: number;
  phase: number;
  color: string;
}

function createAmbientMotes(): AmbientMote[] {
  const palette = ['#fde047', '#38bdf8', '#c084fc', '#34d399', '#e5b857'];
  const out: AmbientMote[] = [];
  for (let i = 0; i < 32; i++) {
    out.push({
      x: ((i * 37.3) % 100) / 100,
      y: ((i * 61.7) % 100) / 100,
      speedY: 0.012 + (i % 5) * 0.004,
      driftX: 0.006 + (i % 4) * 0.003,
      size: 1.2 + (i % 3) * 0.9,
      phase: i * 1.13,
      color: palette[i % palette.length],
    });
  }
  return out;
}

export const ArenaCanvas = forwardRef<ArenaCanvasHandle, ArenaCanvasProps>((props, ref) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [size, setSize] = useState({ width: 820, height: 520 });
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const hoverHexRef = useRef<{ row: number; col: number } | null>(null);
  const dragRef = useRef<{
    instanceId: string;
    startX: number;
    startY: number;
    px: number;
    py: number;
    moved: boolean;
  } | null>(null);

  // Combat playback & VFX refs
  const combatTimeRef = useRef(0);
  const eventCursorRef = useRef(0);
  const actorsRef = useRef<Map<string, LiveCombatActor>>(new Map());
  const vfxRef = useRef<ActiveVfx[]>([]);
  const particlesRef = useRef<SparkParticle[]>([]);
  const motesRef = useRef<AmbientMote[]>(createAmbientMotes());
  const shakeMagRef = useRef(0);
  const overtimeRef = useRef(false);
  const completedSentRef = useRef(false);
  const endBannerAtRef = useRef<number | null>(null);
  const lastCombatHashRef = useRef<string | null>(null);

  // Expose pixel-accurate hit testing for custom pointer-drag of items and bench units!
  useImperativeHandle(ref, () => ({
    hitTestClientPoint: (clientX: number, clientY: number) => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return { inside: false, hex: null, friendlyUnit: null };
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const inside = px >= 0 && px <= rect.width && py >= 0 && py <= rect.height;
      if (!inside) return { inside: false, hex: null, friendlyUnit: null };

      const layout = computeLayout(rect.width, rect.height);
      const hex = pixelToNearestHex(layout, px, py);

      // Generous snap radius (1.35 * radius) to nearest friendly unit so item drops NEVER miss by a few pixels!
      let bestUnit: UnitInstance | null = null;
      let bestD2 = (layout.radius * 1.35) ** 2;
      for (const fu of propsRef.current.friendlyUnits) {
        const c = hexCenter(layout, 4 + fu.row, fu.col);
        const d2 = (px - c.x) ** 2 + (py - c.y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestUnit = fu;
        }
      }
      return { inside: true, hex, friendlyUnit: bestUnit };
    },
  }));

  // Observe wrapper resize cleanly
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Re-initialize combat actors whenever a new CombatResult arrives
  useEffect(() => {
    const cr = props.combatResult;
    if (props.mode !== 'combat' || !cr) {
      lastCombatHashRef.current = null;
      return;
    }
    if (lastCombatHashRef.current === cr.stateHash) return;
    lastCombatHashRef.current = cr.stateHash;
    combatTimeRef.current = 0;
    eventCursorRef.current = 0;
    vfxRef.current = [];
    particlesRef.current = [];
    shakeMagRef.current = 0;
    overtimeRef.current = false;
    completedSentRef.current = false;
    endBannerAtRef.current = null;

    const layout = computeLayout(sizeRef.current.width, sizeRef.current.height);
    const map = new Map<string, LiveCombatActor>();
    for (const u of cr.initialUnits) {
      const c = hexCenter(layout, u.row, u.col);
      map.set(u.uid, {
        uid: u.uid,
        snap: u,
        x: c.x,
        y: c.y,
        fromX: c.x,
        fromY: c.y,
        toX: c.x,
        toY: c.y,
        moveStartT: 0,
        moveEndT: 0,
        hp: u.maxHp,
        maxHp: u.maxHp,
        shield: u.shield,
        mana: u.mana,
        maxMana: u.maxMana,
        alive: true,
        reviving: false,
        lungeStartT: -1,
        lungeEndT: -1,
        lungeDx: 0,
        lungeDy: 0,
        hitFlashUntil: -1,
        castGlowUntil: -1,
      });
    }
    actorsRef.current = map;
    soundEngine.play('combat_start');
  }, [props.mode, props.combatResult]);

  // Continuous 60fps Canvas2D animation loop (zero GPU texture leaks, zero WebGL context loss!)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const spawnBurst = (x: number, y: number, color: string, count: number, speed = 85, size = 3.2) => {
      if (propsRef.current.simplifiedVfx) return;
      const arr = particlesRef.current;
      for (let i = 0; i < count; i++) {
        if (arr.length >= 240) arr.shift();
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
        const spd = speed * (0.45 + Math.random() * 0.75);
        arr.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 12,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.32,
          size: size * (0.7 + Math.random() * 0.6),
          color,
        });
      }
    };

    const renderFrame = (nowMs: number) => {
      const dtMs = Math.min(80, Math.max(0, nowMs - lastTs));
      const dtRealSec = dtMs / 1000;
      lastTs = nowMs;

      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (canvas && wrap) {
        const rect = wrap.getBoundingClientRect();
        const w = Math.max(240, Math.floor(rect.width || sizeRef.current.width));
        const h = Math.max(220, Math.floor(rect.height || sizeRef.current.height));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const targetW = Math.floor(w * dpr);
        const targetH = Math.floor(h * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);

          const p = propsRef.current;
          const layout = computeLayout(w, h);

          // 0. Atmospheric Ancient Relic Arena Backdrop
          const midY = (hexCenter(layout, 3, 0).y + hexCenter(layout, 4, 0).y) / 2;
          const centerX = layout.originX + (COLS - 0.5) * layout.hexW * 0.5;
          const bgGrad = ctx.createRadialGradient(centerX, midY, layout.radius * 0.6, centerX, midY, Math.max(w, h) * 0.72);
          bgGrad.addColorStop(0, overtimeRef.current && p.mode === 'combat' ? 'rgba(159, 18, 57, 0.24)' : 'rgba(24, 42, 74, 0.45)');
          bgGrad.addColorStop(0.55, 'rgba(9, 15, 29, 0.22)');
          bgGrad.addColorStop(1, 'rgba(4, 7, 15, 0.05)');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, w, h);

          // Territory aura glow (Enemy purple-crimson top, Player sapphire-cyan bottom)
          const topGlow = ctx.createRadialGradient(centerX, midY - layout.radius * 3.4, 10, centerX, midY - layout.radius * 3.4, layout.hexW * 4.2);
          topGlow.addColorStop(0, 'rgba(168, 85, 247, 0.14)');
          topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = topGlow;
          ctx.fillRect(0, 0, w, midY);

          const botGlow = ctx.createRadialGradient(centerX, midY + layout.radius * 3.4, 10, centerX, midY + layout.radius * 3.4, layout.hexW * 4.2);
          botGlow.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
          botGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = botGlow;
          ctx.fillRect(0, midY, w, h - midY);

          // Subtle ambient energy motes floating across the ancient arena
          if (!p.simplifiedVfx) {
            ctx.save();
            for (const m of motesRef.current) {
              m.y -= m.speedY * dtRealSec;
              if (m.y < -0.02) m.y = 1.02;
              const mx = (m.x + Math.sin(nowMs / 1900 + m.phase) * m.driftX) * w;
              const my = m.y * h;
              const pulse = 0.22 + 0.28 * Math.sin(nowMs / 900 + m.phase);
              ctx.globalAlpha = pulse;
              ctx.fillStyle = m.color;
              ctx.beginPath();
              ctx.arc(mx, my, m.size, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }

          // Decay & apply subtle combat micro screen shake
          if (shakeMagRef.current > 0.05 && !p.simplifiedVfx) {
            const sx = (Math.random() * 2 - 1) * shakeMagRef.current;
            const sy = (Math.random() * 2 - 1) * shakeMagRef.current;
            ctx.translate(sx, sy);
            shakeMagRef.current *= Math.pow(0.06, dtRealSec);
          } else {
            shakeMagRef.current = 0;
          }

          // 1. Advance combat simulation playback if active
          if (p.mode === 'combat' && p.combatResult) {
            const cr = p.combatResult;
            if (!p.combatPaused) {
              const dtSec = dtRealSec * (p.combatSpeed ?? 1);
              combatTimeRef.current = Math.min(cr.durationSec + 0.65, combatTimeRef.current + dtSec);
            }
            const t = combatTimeRef.current;
            p.onCombatProgress?.(Math.min(t, cr.durationSec), cr.durationSec);

            const actors = actorsRef.current;
            while (eventCursorRef.current < cr.events.length && cr.events[eventCursorRef.current].t <= t) {
              const ev = cr.events[eventCursorRef.current++];
              const actor = ev.actorUid ? actors.get(ev.actorUid) : undefined;
              const target = ev.targetUid ? actors.get(ev.targetUid) : undefined;

              if (ev.kind === 'move' && actor && ev.toRow !== undefined && ev.toCol !== undefined) {
                const dst = hexCenter(layout, ev.toRow, ev.toCol);
                actor.fromX = actor.x;
                actor.fromY = actor.y;
                actor.toX = dst.x;
                actor.toY = dst.y;
                actor.moveStartT = ev.t;
                actor.moveEndT = ev.t + 0.24;
                actor.snap = { ...actor.snap, row: ev.toRow, col: ev.toCol };
              } else if (ev.kind === 'attack' && actor && target) {
                actor.mana = Math.min(actor.maxMana, actor.mana + 10);
                // Physical lunge impulse toward target
                const dx = target.x - actor.x;
                const dy = target.y - actor.y;
                const dist = Math.max(1, Math.hypot(dx, dy));
                actor.lungeStartT = ev.t;
                actor.lungeEndT = ev.t + 0.18;
                actor.lungeDx = (dx / dist) * Math.min(14, layout.radius * 0.34);
                actor.lungeDy = (dy / dist) * Math.min(14, layout.radius * 0.34);
                soundEngine.play('attack_melee', { intensity: actor.snap.cost >= 4 ? 1.15 : 0.9 });
                if (!p.simplifiedVfx) {
                  const fCol = TRAIT_BY_ID[actor.snap.faction]?.color ?? (actor.snap.team === 0 ? '#fde047' : '#fb7185');
                  vfxRef.current.push({
                    kind: 'slash',
                    startT: ev.t,
                    endT: ev.t + 0.24,
                    x0: actor.x,
                    y0: actor.y,
                    x1: target.x,
                    y1: target.y,
                    color: actor.snap.team === 0 ? '#fde047' : fCol,
                  });
                }
              } else if (ev.kind === 'projectile' && actor && target) {
                actor.mana = Math.min(actor.maxMana, actor.mana + 10);
                const dx = target.x - actor.x;
                const dy = target.y - actor.y;
                const dist = Math.max(1, Math.hypot(dx, dy));
                // Subtle ranged recoil
                actor.lungeStartT = ev.t;
                actor.lungeEndT = ev.t + 0.14;
                actor.lungeDx = -(dx / dist) * 5;
                actor.lungeDy = -(dy / dist) * 5;
                soundEngine.play('attack_ranged', { intensity: actor.snap.cost >= 4 ? 1.1 : 0.85 });
                const fCol = TRAIT_BY_ID[actor.snap.faction]?.color ?? (actor.snap.team === 0 ? '#38bdf8' : '#f43f5e');
                vfxRef.current.push({
                  kind: 'projectile',
                  startT: ev.t,
                  endT: ev.t + 0.26,
                  x0: actor.x,
                  y0: actor.y,
                  x1: target.x,
                  y1: target.y,
                  color: fCol,
                  secondaryColor: actor.snap.team === 0 ? '#e0f2fe' : '#ffe4e6',
                });
              } else if (ev.kind === 'damage' && target && ev.amount) {
                let dmg = ev.amount;
                if (target.shield > 0) {
                  const abs = Math.min(target.shield, dmg);
                  target.shield -= abs;
                  dmg -= abs;
                }
                target.hp = Math.max(0, target.hp - dmg);
                target.hitFlashUntil = ev.t + 0.14;
                const col = ev.damageType === 'true' ? '#f8fafc' : ev.damageType === 'magic' ? '#38bdf8' : '#fb923c';
                const isHuge = ev.amount >= 520;
                if (ev.isCrit || isHuge) {
                  soundEngine.play('hit_crit', { intensity: isHuge ? 1.25 : 1.0 });
                  spawnBurst(target.x, target.y, ev.isCrit ? '#fde047' : col, isHuge ? 9 : 5, 95, isHuge ? 3.5 : 2.6);
                  if (isHuge && !p.simplifiedVfx) shakeMagRef.current = Math.min(5, Math.max(shakeMagRef.current, 2.4));
                }
                vfxRef.current.push({
                  kind: 'float_text',
                  startT: ev.t,
                  endT: ev.t + (ev.isCrit || isHuge ? 0.8 : 0.62),
                  x0: target.x + Math.sin(ev.t * 37 + target.x) * 12,
                  y0: target.y - layout.radius * 0.72,
                  color: ev.isCrit ? '#fde047' : col,
                  text: `${ev.isCrit ? '暴!' : '-'}${Math.round(ev.amount)}`,
                  isCrit: ev.isCrit || isHuge,
                });
              } else if (ev.kind === 'heal' && target && ev.amount) {
                target.hp = Math.min(target.maxHp, target.hp + ev.amount);
                spawnBurst(target.x, target.y, '#34d399', 5, 52, 2.5);
                if (!p.simplifiedVfx && ev.amount >= 60) {
                  vfxRef.current.push({
                    kind: 'vfx_heal_aura',
                    startT: ev.t,
                    endT: ev.t + 0.52,
                    x0: target.x,
                    y0: target.y,
                    color: '#34d399',
                    secondaryColor: '#bbf7d0',
                    radius: layout.radius * 0.95,
                  });
                }
                vfxRef.current.push({
                  kind: 'float_text',
                  startT: ev.t,
                  endT: ev.t + 0.62,
                  x0: target.x + 8,
                  y0: target.y - layout.radius * 0.75,
                  color: '#34d399',
                  text: `+${Math.round(ev.amount)}`,
                });
              } else if (ev.kind === 'shield' && target && ev.amount) {
                target.shield += ev.amount;
                if (!p.simplifiedVfx) {
                  vfxRef.current.push({
                    kind: 'vfx_shield_dome',
                    startT: ev.t,
                    endT: ev.t + 0.52,
                    x0: target.x,
                    y0: target.y,
                    color: '#7dd3fc',
                    secondaryColor: '#f8fafc',
                    radius: layout.radius * 0.88,
                  });
                }
              } else if ((ev.kind === 'cast' || ev.kind === 'trait_proc') && actor) {
                if (ev.kind === 'cast') {
                  actor.mana = 0;
                  actor.castGlowUntil = ev.t + 0.45;
                }
                const cx = ev.toRow !== undefined && ev.toCol !== undefined ? hexCenter(layout, ev.toRow, ev.toCol).x : actor.x;
                const cy = ev.toRow !== undefined && ev.toCol !== undefined ? hexCenter(layout, ev.toRow, ev.toCol).y : actor.y;
                const cid = actor.snap.championId;
                const ctype = actor.snap.constructType;
                const lbl = ev.label ?? '';
                const isLegend = actor.snap.cost >= 5 || actor.snap.star === 3;

                // Clear semantic ability VFX archetype routing across all 40 Xiyou-Fengshen heroes & 3 constructs
                if (cid === 'minghuang' || lbl.includes('生死簿') || lbl.includes('亡魂')) {
                  soundEngine.play('cast_dark', { intensity: 1.3 });
                  vfxRef.current.push({
                    kind: 'spell_dark',
                    startT: ev.t,
                    endT: ev.t + 0.82,
                    x0: cx,
                    y0: cy,
                    color: '#818cf8',
                    secondaryColor: '#c084fc',
                    radius: layout.radius * 2.55,
                  });
                  spawnBurst(cx, cy, '#a855f7', 16, 125, 3.6);
                  shakeMagRef.current = Math.min(5.2, Math.max(shakeMagRef.current, 4.2));
                } else if (cid === 'xingzhu' || lbl.includes('封神') || lbl.includes('星落') || lbl.includes('天劫')) {
                  soundEngine.play('cast_magic', { intensity: 1.3 });
                  vfxRef.current.push({
                    kind: 'spell_astral',
                    startT: ev.t,
                    endT: ev.t + 0.84,
                    x0: cx,
                    y0: cy,
                    x1: actor.x,
                    y1: actor.y,
                    color: '#38bdf8',
                    secondaryColor: '#fde047',
                    radius: layout.radius * 2.5,
                  });
                  spawnBurst(cx, cy, '#7dd3fc', 16, 130, 3.4);
                  shakeMagRef.current = Math.min(5.2, Math.max(shakeMagRef.current, 3.8));
                } else if (cid === 'zhanwang' || lbl.includes('大闹天宫') || lbl.includes('齐天')) {
                  soundEngine.play('cast_physical', { intensity: 1.3 });
                  vfxRef.current.push({
                    kind: 'spell_banner',
                    startT: ev.t,
                    endT: ev.t + 0.78,
                    x0: actor.x,
                    y0: actor.y,
                    color: '#f43f5e',
                    secondaryColor: '#fde047',
                    radius: layout.radius * 2.3,
                  });
                  spawnBurst(actor.x, actor.y, '#fb923c', 15, 118, 3.5);
                  shakeMagRef.current = Math.min(5.2, Math.max(shakeMagRef.current, 3.6));
                } else if (cid === 'yueshi' || lbl.includes('月落')) {
                  soundEngine.play('cast_magic', { intensity: 1.15 });
                  vfxRef.current.push({
                    kind: 'spell_moon',
                    startT: ev.t,
                    endT: ev.t + 0.74,
                    x0: cx,
                    y0: cy,
                    color: '#6366f1',
                    secondaryColor: '#e879f9',
                    radius: layout.radius * 2.35,
                  });
                  spawnBurst(cx, cy, '#c084fc', 12, 108, 3.0);
                  shakeMagRef.current = Math.min(4.5, Math.max(shakeMagRef.current, 2.8));
                } else if (cid === 'chuanyun' || cid === 'liuguang' || lbl.includes('天眼') || lbl.includes('仙光')) {
                  soundEngine.play(cid === 'chuanyun' ? 'cast_physical' : 'cast_magic', { intensity: 1.18 });
                  vfxRef.current.push({
                    kind: 'spell_beam',
                    startT: ev.t,
                    endT: ev.t + 0.48,
                    x0: actor.x,
                    y0: actor.y,
                    x1: cx,
                    y1: cy,
                    color: cid === 'chuanyun' ? '#fbbf24' : '#38bdf8',
                    secondaryColor: cid === 'chuanyun' ? '#fef9c3' : '#f472b6',
                  });
                  spawnBurst(cx, cy, cid === 'chuanyun' ? '#fde047' : '#67e8f9', 11, 105, 2.9);
                } else if (
                  cid === 'tielei' ||
                  cid === 'yanmu' ||
                  cid === 'maoding' ||
                  cid === 'guzu' ||
                  cid === 'hundeng' ||
                  cid === 'yinling' ||
                  ctype === 'heavy_bastion'
                ) {
                  // 护盾 / 守护穹顶类 (Shield Dome Archetype)
                  soundEngine.play('cast_support', { intensity: 0.95 });
                  const sCol =
                    cid === 'yanmu'
                      ? '#34d399'
                      : cid === 'maoding' || ctype === 'heavy_bastion'
                        ? '#f59e0b'
                        : cid === 'guzu' || cid === 'hundeng'
                          ? '#818cf8'
                          : '#38bdf8';
                  vfxRef.current.push({
                    kind: 'vfx_shield_dome',
                    startT: ev.t,
                    endT: ev.t + 0.72,
                    x0: actor.x,
                    y0: actor.y,
                    color: sCol,
                    secondaryColor: '#f8fafc',
                    radius: layout.radius * 1.28,
                  });
                  spawnBurst(actor.x, actor.y, sCol, 8, 65, 2.5);
                } else if (cid === 'luming' || cid === 'taiwei' || cid === 'shuishou' || cid === 'lianjinshi') {
                  // 治疗 / 生命光环 / 药剂类 (Healing Cross & Pool Archetype)
                  soundEngine.play('cast_support', { intensity: cid === 'lianjinshi' ? 1.15 : 0.95 });
                  const isGold = cid === 'lianjinshi' || cid === 'shuishou';
                  vfxRef.current.push({
                    kind: 'vfx_heal_aura',
                    startT: ev.t,
                    endT: ev.t + 0.78,
                    x0: cid === 'lianjinshi' ? cx : actor.x,
                    y0: cid === 'lianjinshi' ? cy : actor.y,
                    x1: cid === 'luming' ? cx : undefined,
                    y1: cid === 'luming' ? cy : undefined,
                    color: isGold ? '#facc15' : '#10b981',
                    secondaryColor: isGold ? '#fef08a' : '#86efac',
                    radius: layout.radius * (cid === 'lianjinshi' ? 2.15 : 1.35),
                  });
                  spawnBurst(actor.x, actor.y, isGold ? '#fde047' : '#34d399', 10, 75, 2.8);
                } else if (cid === 'gushu') {
                  // 东海龙王呼风唤雨: 兴云降雨 + 群疗甘霖法阵
                  soundEngine.play('cast_support', { intensity: 1.2 });
                  vfxRef.current.push({
                    kind: 'spell_nature',
                    startT: ev.t,
                    endT: ev.t + 0.82,
                    x0: actor.x,
                    y0: actor.y,
                    color: '#10b981',
                    secondaryColor: '#fde047',
                    radius: layout.radius * 2.2,
                  });
                  spawnBurst(actor.x, actor.y, '#34d399', 14, 95, 3.0);
                } else if (cid === 'tiexue' || cid === 'tongquan') {
                  // 重击震地裂纹 + 嘲讽震波 (Seismic Slam Archetype)
                  soundEngine.play('cast_physical', { intensity: cid === 'tiexue' ? 1.15 : 1.0 });
                  vfxRef.current.push({
                    kind: 'vfx_slam',
                    startT: ev.t,
                    endT: ev.t + 0.68,
                    x0: cid === 'tongquan' ? cx : actor.x,
                    y0: cid === 'tongquan' ? cy : actor.y,
                    color: cid === 'tiexue' ? '#f59e0b' : '#ea580c',
                    secondaryColor: '#fef08a',
                    radius: layout.radius * (cid === 'tiexue' ? 2.1 : 1.35),
                  });
                  if (cid === 'tiexue') {
                    vfxRef.current.push({
                      kind: 'vfx_shield_dome',
                      startT: ev.t,
                      endT: ev.t + 0.68,
                      x0: actor.x,
                      y0: actor.y,
                      color: '#f59e0b',
                      secondaryColor: '#fef08a',
                      radius: layout.radius * 1.32,
                    });
                  }
                  spawnBurst(cx, cy, '#fbbf24', 12, 110, 3.2);
                  shakeMagRef.current = Math.min(4.6, Math.max(shakeMagRef.current, 2.8));
                } else if (cid === 'chiyu' || cid === 'fenfeng' || cid === 'fengxing' || cid === 'huiya') {
                  // 近战顺劈 / 旋风斩类 (Whirlwind Cleave Archetype)
                  soundEngine.play('cast_physical', { intensity: cid === 'fenfeng' ? 1.12 : 0.95 });
                  const wCol = cid === 'fengxing' ? '#06b6d4' : cid === 'fenfeng' ? '#f97316' : '#f43f5e';
                  vfxRef.current.push({
                    kind: 'vfx_whirlwind',
                    startT: ev.t,
                    endT: ev.t + 0.56,
                    x0: actor.x,
                    y0: actor.y,
                    color: wCol,
                    secondaryColor: cid === 'fengxing' ? '#e0f2fe' : '#fde047',
                    radius: layout.radius * (cid === 'fenfeng' ? 1.65 : 1.35),
                  });
                  spawnBurst(actor.x, actor.y, wCol, 10, 105, 2.8);
                } else if (cid === 'huochong' || cid === 'huoyao') {
                  // 火焰爆破 / 榴弹冲击波类 (Fiery Explosion Archetype)
                  soundEngine.play('cast_physical', { intensity: 1.08 });
                  vfxRef.current.push({
                    kind: 'vfx_blast',
                    startT: ev.t,
                    endT: ev.t + 0.62,
                    x0: cx,
                    y0: cy,
                    color: '#f97316',
                    secondaryColor: '#fef08a',
                    radius: layout.radius * 1.65,
                  });
                  spawnBurst(cx, cy, '#fb923c', 13, 125, 3.2);
                  shakeMagRef.current = Math.min(4.0, Math.max(shakeMagRef.current, 2.2));
                } else if (cid === 'duya') {
                  // 剧毒迷雾毒云类 (Bubbling Poison Cloud Archetype)
                  soundEngine.play('cast_dark', { intensity: 0.95 });
                  vfxRef.current.push({
                    kind: 'vfx_poison_cloud',
                    startT: ev.t,
                    endT: ev.t + 0.85,
                    x0: cx,
                    y0: cy,
                    color: '#84cc16',
                    secondaryColor: '#a855f7',
                    radius: layout.radius * 1.75,
                  });
                  spawnBurst(cx, cy, '#a3e635', 10, 70, 2.8);
                } else if (cid === 'dutu') {
                  // 赵公明定海三宝 (Fate Orbs/Coins Fan Archetype)
                  soundEngine.play('cast_magic', { intensity: 1.0 });
                  vfxRef.current.push({
                    kind: 'vfx_cards',
                    startT: ev.t,
                    endT: ev.t + 0.56,
                    x0: actor.x,
                    y0: actor.y,
                    x1: cx,
                    y1: cy,
                    color: '#fde047',
                    secondaryColor: '#f43f5e',
                  });
                  spawnBurst(cx, cy, '#fde047', 9, 95, 2.8);
                } else if (cid === 'qingzhi' || cid === 'bailing' || cid === 'yenu' || cid === 'xinghuo' || ctype === 'auto_turret') {
                  // 多重箭雨 / 狙击 / 奥术连发类 (Ranged Volley Archetype)
                  soundEngine.play(cid === 'xinghuo' ? 'cast_magic' : 'attack_ranged', { intensity: 1.1 });
                  const vCol =
                    cid === 'qingzhi'
                      ? '#4ade80'
                      : cid === 'yenu'
                        ? '#e879f9'
                        : cid === 'xinghuo'
                          ? '#38bdf8'
                          : ctype === 'auto_turret'
                            ? '#fb923c'
                            : '#67e8f9';
                  vfxRef.current.push({
                    kind: 'vfx_volley',
                    startT: ev.t,
                    endT: ev.t + 0.44,
                    x0: actor.x,
                    y0: actor.y,
                    x1: cx,
                    y1: cy,
                    color: vCol,
                    secondaryColor: '#ffffff',
                  });
                  spawnBurst(cx, cy, vCol, 8, 95, 2.5);
                } else if (cid === 'xingfu' || cid === 'zhougu') {
                  // 控制禁锢 / 诅咒法阵类 (CC Gravity Bind / Curse Archetype)
                  soundEngine.play('cast_dark', { intensity: 1.05 });
                  vfxRef.current.push({
                    kind: 'vfx_cc_bind',
                    startT: ev.t,
                    endT: ev.t + 0.72,
                    x0: cx,
                    y0: cy,
                    color: cid === 'xingfu' ? '#60a5fa' : '#a855f7',
                    secondaryColor: cid === 'xingfu' ? '#e0e7ff' : '#c084fc',
                    radius: layout.radius * (cid === 'zhougu' ? 1.6 : 1.25),
                  });
                  spawnBurst(cx, cy, cid === 'xingfu' ? '#818cf8' : '#c084fc', 10, 85, 2.7);
                } else if (cid === 'yexiao' || cid === 'feisun' || cid === 'shuangya' || cid === 'heiyu' || cid === 'fengji') {
                  // 刺客突袭 / 影刃交叉瞬斩类 (Assassin Shadow Cross-Slash Archetype)
                  soundEngine.play('cast_physical', { intensity: cid === 'yexiao' ? 1.25 : 1.0 });
                  const aCol =
                    cid === 'feisun'
                      ? '#38bdf8'
                      : cid === 'fengji'
                        ? '#4ade80'
                        : cid === 'shuangya'
                          ? '#f43f5e'
                          : '#c084fc';
                  vfxRef.current.push({
                    kind: 'spell_shadow',
                    startT: ev.t,
                    endT: ev.t + 0.54,
                    x0: actor.x,
                    y0: actor.y,
                    x1: cx,
                    y1: cy,
                    color: aCol,
                    secondaryColor: cid === 'yexiao' ? '#fde047' : '#ffffff',
                    radius: layout.radius * 1.2,
                  });
                  spawnBurst(cx, cy, aCol, 11, 120, 3.0);
                } else if (cid === 'tiangong' || cid === 'cihe' || ctype === 'energy_nexus') {
                  // 电磁脉冲 / 机械超载雷弧类 (Clockwork EMP Lightning Archetype)
                  soundEngine.play('cast_magic', { intensity: cid === 'tiangong' ? 1.18 : 1.02 });
                  vfxRef.current.push({
                    kind: 'spell_mech',
                    startT: ev.t,
                    endT: ev.t + 0.64,
                    x0: cx,
                    y0: cy,
                    color: '#f59e0b',
                    secondaryColor: '#38bdf8',
                    radius: layout.radius * (cid === 'tiangong' ? 2.15 : 1.65),
                  });
                  spawnBurst(cx, cy, '#38bdf8', 12, 105, 2.9);
                } else {
                  soundEngine.play(actor.snap.role === 'caster' || actor.snap.role === 'support' ? 'cast_magic' : 'cast_physical', { intensity: 0.9 });
                  const fCol = TRAIT_BY_ID[actor.snap.faction]?.color ?? '#38bdf8';
                  vfxRef.current.push({
                    kind: 'ring',
                    startT: ev.t,
                    endT: ev.t + 0.48,
                    x0: cx,
                    y0: cy,
                    color: ev.kind === 'trait_proc' ? '#f59e0b' : fCol,
                    radius: layout.radius * 1.45,
                  });
                }

                if (ev.label) {
                  vfxRef.current.push({
                    kind: 'float_text',
                    startT: ev.t,
                    endT: ev.t + 0.85,
                    x0: actor.x,
                    y0: actor.y - layout.radius * 1.08,
                    color: isLegend ? '#fef08a' : '#fde047',
                    text: ev.label,
                    isBig: isLegend || actor.snap.cost >= 4,
                  });
                }
              } else if (ev.kind === 'summon' && ev.actorUid && ev.toRow !== undefined && ev.toCol !== undefined) {
                const pos = hexCenter(layout, ev.toRow, ev.toCol);
                const teamVal = (ev.extra?.team === 1 ? 1 : 0) as 0 | 1;
                actors.set(ev.actorUid, {
                  uid: ev.actorUid,
                  snap: {
                    uid: ev.actorUid,
                    instanceId: ev.actorUid,
                    championId: 'summon',
                    name: ev.label ?? '召唤物',
                    team: teamVal,
                    star: 1,
                    cost: 1,
                    faction: 'nether_court',
                    classes: ['vanguard'],
                    role: 'tank',
                    isSummon: true,
                    row: ev.toRow,
                    col: ev.toCol,
                    maxHp: Number(ev.amount ?? 400),
                    hp: Number(ev.amount ?? 400),
                    shield: 0,
                    maxMana: 100,
                    mana: 0,
                    items: [],
                    alive: true,
                    reviving: false,
                  },
                  x: pos.x,
                  y: pos.y,
                  fromX: pos.x,
                  fromY: pos.y,
                  toX: pos.x,
                  toY: pos.y,
                  moveStartT: ev.t,
                  moveEndT: ev.t,
                  hp: Number(ev.amount ?? 400),
                  maxHp: Number(ev.amount ?? 400),
                  shield: 0,
                  mana: 0,
                  maxMana: 100,
                  alive: true,
                  reviving: false,
                  lungeStartT: -1,
                  lungeEndT: -1,
                  lungeDx: 0,
                  lungeDy: 0,
                  hitFlashUntil: -1,
                  castGlowUntil: -1,
                });
                spawnBurst(pos.x, pos.y, '#818cf8', 10, 70, 3);
              } else if (ev.kind === 'revive_start' && actor) {
                actor.reviving = true;
                actor.hp = actor.maxHp * 0.05;
                soundEngine.play('cast_dark', { intensity: 0.9 });
                vfxRef.current.push({
                  kind: 'spell_dark',
                  startT: ev.t,
                  endT: ev.t + 1.2,
                  x0: actor.x,
                  y0: actor.y,
                  color: '#818cf8',
                  secondaryColor: '#e0e7ff',
                  radius: layout.radius * 1.25,
                });
              } else if (ev.kind === 'revive_complete' && actor) {
                actor.reviving = false;
                actor.alive = true;
                actor.hp = Number(ev.amount ?? actor.maxHp * 0.48);
                soundEngine.play('cast_support', { intensity: 1.1 });
                spawnBurst(actor.x, actor.y, '#a5b4fc', 14, 100, 3.2);
              } else if (ev.kind === 'death' && actor) {
                actor.alive = false;
                actor.hp = 0;
                const fCol = TRAIT_BY_ID[actor.snap.faction]?.color ?? '#f43f5e';
                soundEngine.play('unit_death', { intensity: actor.snap.cost >= 4 ? 1.2 : 0.85 });
                spawnBurst(actor.x, actor.y, fCol, actor.snap.cost >= 4 ? 16 : 10, 125, actor.snap.cost >= 4 ? 3.8 : 2.8);
                if (actor.snap.cost >= 5 && !p.simplifiedVfx) {
                  shakeMagRef.current = Math.min(5, Math.max(shakeMagRef.current, 3.2));
                }
              } else if (ev.kind === 'overtime') {
                overtimeRef.current = true;
                soundEngine.play('overtime');
                shakeMagRef.current = Math.min(5, Math.max(shakeMagRef.current, 3.5));
              } else if (ev.kind === 'end') {
                endBannerAtRef.current = ev.t;
                soundEngine.play(cr.winner === 0 ? 'combat_win' : 'combat_loss');
              }
            }

            // Recompute interpolated positions + attack lunges cleanly even across container resizes
            for (const a of actors.values()) {
              let bx: number;
              let by: number;
              if (t < a.moveEndT && a.moveEndT > a.moveStartT) {
                const frac = Math.max(0, Math.min(1, (t - a.moveStartT) / (a.moveEndT - a.moveStartT)));
                // Smooth ease-out cubic
                const eased = 1 - Math.pow(1 - frac, 3);
                bx = a.fromX + (a.toX - a.fromX) * eased;
                by = a.fromY + (a.toY - a.fromY) * eased;
              } else {
                const c = hexCenter(layout, a.snap.row, a.snap.col);
                bx = c.x;
                by = c.y;
              }
              if (t >= a.lungeStartT && t < a.lungeEndT && a.lungeEndT > a.lungeStartT) {
                const lp = (t - a.lungeStartT) / (a.lungeEndT - a.lungeStartT);
                const pulse = Math.sin(lp * Math.PI);
                bx += a.lungeDx * pulse;
                by += a.lungeDy * pulse;
              }
              a.x = bx;
              a.y = by;
            }

            if (t >= cr.durationSec + 0.55 && !completedSentRef.current) {
              completedSentRef.current = true;
              p.onCombatComplete?.();
            }
          }

          // 2. Render 8x7 Ancient Relic Hex Board
          let hover = hoverHexRef.current;
          if (p.externalDragPoint && wrap) {
            const rExt = wrap.getBoundingClientRect();
            const ex = p.externalDragPoint.x - rExt.left;
            const ey = p.externalDragPoint.y - rExt.top;
            if (ex >= 0 && ex <= rExt.width && ey >= 0 && ey <= rExt.height) {
              hover = pixelToNearestHex(layout, ex, ey);
            }
          }
          const highlightBottomHexes =
            p.mode === 'planning' &&
            Boolean(p.allowDrag) &&
            (Boolean(p.selectedUnitId) || Boolean(dragRef.current?.moved) || p.externalDragKind === 'unit');

          // Decorative relic frame corners around the 8x7 hex arena
          const boardLeft = layout.originX - layout.radius * 1.15;
          const boardRight = layout.originX + COLS * layout.hexW + layout.radius * 0.25;
          const boardTop = layout.originY - layout.radius * 1.15;
          const boardBot = layout.originY + (ROWS - 1) * layout.radius * 1.5 + layout.radius * 1.15;
          ctx.save();
          ctx.strokeStyle = overtimeRef.current && p.mode === 'combat' ? 'rgba(244, 63, 94, 0.55)' : 'rgba(229, 184, 87, 0.28)';
          ctx.lineWidth = 2;
          const corner = 18;
          const corners: Array<[number, number, number, number]> = [
            [boardLeft, boardTop, 1, 1],
            [boardRight, boardTop, -1, 1],
            [boardLeft, boardBot, 1, -1],
            [boardRight, boardBot, -1, -1],
          ];
          for (const [x, y, sx, sy] of corners) {
            ctx.beginPath();
            ctx.moveTo(x + sx * corner, y);
            ctx.lineTo(x, y);
            ctx.lineTo(x, y + sy * corner);
            ctx.stroke();
          }
          ctx.restore();

          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              const { x, y } = hexCenter(layout, r, c);
              const isPlayerSide = r >= 4;
              const isHovered = hover && hover.row === r && hover.col === c;
              traceHexPath(ctx, x, y, layout.radius - 2);

              if (isPlayerSide) {
                ctx.fillStyle = isHovered
                  ? 'rgba(56, 189, 248, 0.32)'
                  : highlightBottomHexes
                    ? 'rgba(22, 48, 82, 0.88)'
                    : 'rgba(16, 30, 52, 0.82)';
              } else {
                ctx.fillStyle = isHovered ? 'rgba(168, 85, 247, 0.30)' : 'rgba(26, 20, 44, 0.80)';
              }
              ctx.fill();

              ctx.strokeStyle = isHovered
                ? '#fde047'
                : overtimeRef.current && p.mode === 'combat'
                  ? 'rgba(244, 63, 94, 0.72)'
                  : isPlayerSide
                    ? highlightBottomHexes
                      ? 'rgba(56, 189, 248, 0.80)'
                      : 'rgba(56, 189, 248, 0.42)'
                    : 'rgba(168, 85, 247, 0.36)';
              ctx.lineWidth = isHovered ? 2.5 : 1.25;
              ctx.stroke();

              // Subtle inner carved stone bevel
              if (!p.simplifiedVfx) {
                traceHexPath(ctx, x, y, layout.radius - 6);
                ctx.strokeStyle = isPlayerSide ? 'rgba(125, 211, 252, 0.08)' : 'rgba(216, 180, 254, 0.07)';
                ctx.lineWidth = 0.8;
                ctx.stroke();
              }
            }
          }

          // Golden energy midline + central ancient relic compass emblem
          const lineGrad = ctx.createLinearGradient(boardLeft, midY, boardRight, midY);
          lineGrad.addColorStop(0, 'rgba(229, 184, 87, 0.05)');
          lineGrad.addColorStop(0.5, overtimeRef.current && p.mode === 'combat' ? 'rgba(244, 63, 94, 0.85)' : 'rgba(253, 224, 71, 0.65)');
          lineGrad.addColorStop(1, 'rgba(229, 184, 87, 0.05)');
          ctx.beginPath();
          ctx.moveTo(boardLeft, midY);
          ctx.lineTo(boardRight, midY);
          ctx.strokeStyle = lineGrad;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          if (!p.simplifiedVfx) {
            const runePulse = 0.32 + 0.14 * Math.sin(nowMs / 750);
            ctx.save();
            ctx.translate(centerX, midY);
            ctx.strokeStyle = overtimeRef.current && p.mode === 'combat'
              ? `rgba(244, 63, 94, ${(runePulse + 0.25).toFixed(2)})`
              : `rgba(229, 184, 87, ${runePulse.toFixed(2)})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(0, 0, layout.radius * 0.55, 0, Math.PI * 2);
            ctx.stroke();
            ctx.rotate(nowMs / 4500);
            ctx.strokeRect(-layout.radius * 0.34, -layout.radius * 0.34, layout.radius * 0.68, layout.radius * 0.68);
            ctx.restore();
          }

          // 3. Render Units
          if (p.mode === 'combat' && p.combatResult) {
            const t = combatTimeRef.current;
            for (const a of actorsRef.current.values()) {
              if (!a.alive && !a.reviving) continue;
              const hitFlash = a.hitFlashUntil > t ? Math.min(1, (a.hitFlashUntil - t) / 0.14) : 0;
              const castGlow = a.castGlowUntil > t ? Math.min(1, (a.castGlowUntil - t) / 0.45) : 0;
              drawUnitToken(
                ctx,
                a.x,
                a.y,
                layout.radius,
                {
                  championId: a.snap.championId,
                  name: a.snap.name,
                  star: a.snap.star,
                  cost: a.snap.cost,
                  team: a.snap.team,
                  hpRatio: a.hp / Math.max(1, a.maxHp),
                  maxHp: a.maxHp,
                  shieldRatio: a.shield / Math.max(1, a.maxHp),
                  manaRatio: a.maxMana < 900 ? a.mana / Math.max(1, a.maxMana) : 0,
                  items: a.snap.items,
                  isSummon: a.snap.isSummon,
                  constructType: a.snap.constructType,
                  reviving: a.reviving,
                  hitFlash,
                  castGlow,
                  scaleBoost: castGlow > 0 ? 1 + castGlow * 0.09 : 1,
                },
                nowMs
              );
            }
          } else {
            // Enemy units (top 4 mirrored)
            for (const eu of p.enemyUnits ?? []) {
              const def = CHAMPION_BY_ID[eu.championId];
              if (!def) continue;
              const { x, y } = hexCenter(layout, 3 - eu.row, 6 - eu.col);
              drawUnitToken(
                ctx,
                x,
                y,
                layout.radius,
                {
                  championId: eu.championId,
                  name: def.name,
                  star: eu.star,
                  cost: def.cost,
                  team: 1,
                  hpRatio: 1,
                  shieldRatio: 0,
                  manaRatio: def.stats.startMana / Math.max(1, def.stats.maxMana),
                  items: eu.items,
                  selected: p.selectedUnitId === eu.instanceId,
                  hasGrowth: Boolean(eu.growth),
                  growthBonus: eu.growth?.bonusValue,
                },
                nowMs
              );
            }

            // Clockwork Forge Construct preview
            if (p.showConstruct && p.constructChoice) {
              const cSpec = MECHANICAL_CONSTRUCTS[p.constructChoice.type];
              const { x, y } = hexCenter(layout, 4 + p.constructChoice.row, p.constructChoice.col);
              drawUnitToken(
                ctx,
                x,
                y,
                layout.radius,
                {
                  championId: 'maoding',
                  name: cSpec.name,
                  star: 2,
                  cost: 5,
                  team: 0,
                  hpRatio: 1,
                  shieldRatio: 0.25,
                  manaRatio: 0,
                  items: [],
                  isSummon: true,
                  constructType: p.constructChoice.type,
                },
                nowMs
              );
            }

            // Friendly units (bottom 4 rows); draw dragged unit last on top
            const drag = dragRef.current;
            const heldItemId = p.selectedItemId ?? null;
            const holdingItem =
              (p.selectedItemIndex !== null && p.selectedItemIndex !== undefined) || p.externalDragKind === 'item';

            const ordered = [...p.friendlyUnits].sort((a, b) =>
              drag?.instanceId === a.instanceId ? 1 : drag?.instanceId === b.instanceId ? -1 : 0
            );

            for (const fu of ordered) {
              const def = CHAMPION_BY_ID[fu.championId];
              if (!def) continue;
              const isDragged = Boolean(drag && drag.moved && drag.instanceId === fu.instanceId);
              const pos = isDragged ? { x: drag!.px, y: drag!.py } : hexCenter(layout, 4 + fu.row, fu.col);

              let combineLabel: string | null = null;
              if (holdingItem && heldItemId && isComponent(heldItemId)) {
                const existingComp = fu.items.find((id) => isComponent(id));
                if (existingComp) {
                  const crafted = combineComponents(existingComp, heldItemId);
                  if (crafted) combineLabel = `→${crafted.name}`;
                }
              }

              drawUnitToken(
                ctx,
                pos.x,
                pos.y,
                isDragged ? layout.radius * 1.1 : layout.radius,
                {
                  championId: fu.championId,
                  name: def.name,
                  star: fu.star,
                  cost: def.cost,
                  team: 0,
                  hpRatio: 1,
                  shieldRatio: 0,
                  manaRatio: def.stats.startMana / Math.max(1, def.stats.maxMana),
                  items: fu.items,
                  selected: p.selectedUnitId === fu.instanceId,
                  itemTargetGlow: holdingItem && (fu.items.length < 3 || Boolean(combineLabel)),
                  combineLabel,
                  hasGrowth: Boolean(fu.growth),
                  growthBonus: fu.growth?.bonusValue,
                },
                nowMs
              );
            }
          }

          // 4. Render Active Spark Particles (death bursts, hit sparks, heal motes)
          if (particlesRef.current.length > 0) {
            const pDt = p.combatPaused ? 0 : dtRealSec * Math.min(2, p.combatSpeed ?? 1);
            const nextParticles: SparkParticle[] = [];
            for (const pt of particlesRef.current) {
              pt.life += pDt;
              if (pt.life >= pt.maxLife) continue;
              pt.x += pt.vx * pDt;
              pt.y += pt.vy * pDt;
              pt.vx *= 0.94;
              pt.vy *= 0.94;
              const pa = 1 - pt.life / pt.maxLife;
              ctx.save();
              ctx.globalAlpha = pa;
              ctx.fillStyle = pt.color;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, pt.size * (0.4 + pa * 0.6), 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
              nextParticles.push(pt);
            }
            particlesRef.current = nextParticles;
          }

          // 5. Render Active Signature Combat VFX
          if (p.mode === 'combat' && vfxRef.current.length > 0) {
            const t = combatTimeRef.current;
            vfxRef.current = vfxRef.current.filter((v) => v.endT > t);
            for (const v of vfxRef.current) {
              const prog = Math.max(0, Math.min(1, (t - v.startT) / Math.max(0.05, v.endT - v.startT)));
              const alpha = 1 - prog;
              ctx.save();
              ctx.globalAlpha = alpha;

              if (v.kind === 'slash' && v.x1 !== undefined && v.y1 !== undefined) {
                // Sweeping curved melee blade arc at target impact point
                const ang = Math.atan2(v.y1 - v.y0, v.x1 - v.x0);
                const r = layout.radius * (0.55 + prog * 0.35);
                ctx.translate(v.x1, v.y1);
                ctx.rotate(ang);
                ctx.beginPath();
                ctx.arc(-r * 0.35, 0, r, -1.05 + prog * 0.4, 1.05 + prog * 0.4);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 4.2 * alpha;
                ctx.lineCap = 'round';
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(-r * 0.35, 0, r * 0.85, -0.75 + prog * 0.4, 0.75 + prog * 0.4);
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.8 * alpha;
                ctx.stroke();
              } else if (v.kind === 'projectile' && v.x1 !== undefined && v.y1 !== undefined) {
                const px = v.x0 + (v.x1 - v.x0) * prog;
                const py = v.y0 + (v.y1 - v.y0) * prog;
                const tailP = Math.max(0, prog - 0.28);
                const tx = v.x0 + (v.x1 - v.x0) * tailP;
                const ty = v.y0 + (v.y1 - v.y0) * tailP;
                const tg = ctx.createLinearGradient(tx, ty, px, py);
                tg.addColorStop(0, 'rgba(255,255,255,0)');
                tg.addColorStop(1, v.color);
                ctx.strokeStyle = tg;
                ctx.lineWidth = 5;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(tx, ty);
                ctx.lineTo(px, py);
                ctx.stroke();

                ctx.fillStyle = v.secondaryColor ?? '#ffffff';
                ctx.beginPath();
                ctx.arc(px, py, 4.8, 0, Math.PI * 2);
                ctx.fill();
              } else if (v.kind === 'vfx_shield_dome') {
                // 护盾类：六边形能量护罩穹顶 + 顶部盾牌徽纹
                const r = (v.radius ?? 46) * (0.78 + prog * 0.28);
                ctx.save();
                ctx.translate(v.x0, v.y0 - layout.radius * 0.14);
                traceHexPath(ctx, 0, 0, r);
                const sg = ctx.createRadialGradient(0, -r * 0.2, r * 0.1, 0, 0, r);
                sg.addColorStop(0, 'rgba(248, 250, 252, 0.08)');
                sg.addColorStop(0.65, `${v.color}36`);
                sg.addColorStop(1, `${v.color}88`);
                ctx.fillStyle = sg;
                ctx.fill();
                ctx.strokeStyle = v.secondaryColor ?? '#f8fafc';
                ctx.lineWidth = 2.6 * alpha;
                ctx.stroke();
                traceHexPath(ctx, 0, 0, r * 0.72);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 1.4 * alpha;
                ctx.stroke();
                // Ascending shield chevron
                const cyShift = -prog * 14;
                ctx.beginPath();
                ctx.moveTo(-8, cyShift + 4);
                ctx.lineTo(0, cyShift - 4);
                ctx.lineTo(8, cyShift + 4);
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2.4 * alpha;
                ctx.lineCap = 'round';
                ctx.stroke();
                ctx.restore();
              } else if (v.kind === 'vfx_heal_aura') {
                // 治疗/回复类：柔和绿金光柱 + 上升「+」十字星芒 + 可选生命链接线
                const r = (v.radius ?? 56) * (0.5 + prog * 0.58);
                if (v.x1 !== undefined && v.y1 !== undefined) {
                  ctx.strokeStyle = v.color;
                  ctx.lineWidth = 4.5 * alpha;
                  ctx.beginPath();
                  ctx.moveTo(v.x0, v.y0);
                  ctx.lineTo(v.x1, v.y1);
                  ctx.stroke();
                  ctx.strokeStyle = '#ffffff';
                  ctx.lineWidth = 1.8 * alpha;
                  ctx.stroke();
                }
                const hg = ctx.createRadialGradient(v.x0, v.y0, 4, v.x0, v.y0, r);
                hg.addColorStop(0, `${v.color}48`);
                hg.addColorStop(0.7, `${v.color}18`);
                hg.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = hg;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 2.2 * alpha;
                ctx.beginPath();
                ctx.ellipse(v.x0, v.y0 + 10, r * 0.78, r * 0.34, 0, 0, Math.PI * 2);
                ctx.stroke();
                // 4 rising green/gold '+' healing crosses
                const offsets = [
                  [-16, -4],
                  [14, -10],
                  [0, -18],
                  [-8, 6],
                ];
                ctx.strokeStyle = v.secondaryColor ?? '#bbf7d0';
                ctx.lineWidth = 2.4;
                ctx.lineCap = 'round';
                for (let k = 0; k < offsets.length; k++) {
                  const px = v.x0 + offsets[k][0];
                  const py = v.y0 + offsets[k][1] - prog * (28 + k * 6);
                  const arm = 4.5;
                  ctx.beginPath();
                  ctx.moveTo(px - arm, py);
                  ctx.lineTo(px + arm, py);
                  ctx.moveTo(px, py - arm);
                  ctx.lineTo(px, py + arm);
                  ctx.stroke();
                }
              } else if (v.kind === 'vfx_whirlwind') {
                // 近战顺劈/旋风斩类：270°高速双弧刀光旋转
                const r = (v.radius ?? 62) * (0.55 + prog * 0.52);
                ctx.save();
                ctx.translate(v.x0, v.y0);
                ctx.rotate(prog * Math.PI * 2.4);
                for (let k = 0; k < 2; k++) {
                  const baseA = k * Math.PI;
                  ctx.beginPath();
                  ctx.arc(0, 0, r, baseA, baseA + 2.15);
                  ctx.strokeStyle = v.color;
                  ctx.lineWidth = 7 * alpha;
                  ctx.lineCap = 'round';
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.arc(0, 0, r * 0.84, baseA + 0.15, baseA + 1.85);
                  ctx.strokeStyle = v.secondaryColor ?? '#fde047';
                  ctx.lineWidth = 3 * alpha;
                  ctx.stroke();
                }
                ctx.restore();
              } else if (v.kind === 'vfx_slam') {
                // 重击震地类：放射状裂地折线 + 厚重冲击圆环
                const r = (v.radius ?? 76) * (0.32 + prog * 0.78);
                ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 4.5 * alpha;
                ctx.stroke();
                for (let k = 0; k < 7; k++) {
                  const a = (Math.PI * 2 * k) / 7 + 0.2;
                  const midR = r * 0.52;
                  ctx.beginPath();
                  ctx.moveTo(v.x0, v.y0);
                  ctx.lineTo(v.x0 + Math.cos(a + 0.16) * midR, v.y0 + Math.sin(a + 0.16) * midR);
                  ctx.lineTo(v.x0 + Math.cos(a - 0.08) * r * 0.96, v.y0 + Math.sin(a - 0.08) * r * 0.96);
                  ctx.strokeStyle = k % 2 === 0 ? (v.secondaryColor ?? '#fef08a') : v.color;
                  ctx.lineWidth = 2.6 * alpha;
                  ctx.stroke();
                }
              } else if (v.kind === 'vfx_blast') {
                // 火焰爆破/榴弹类：多角烈焰爆裂星芒 + 滚滚热浪环
                const r = (v.radius ?? 74) * (0.28 + prog * 0.82);
                const bg = ctx.createRadialGradient(v.x0, v.y0, 2, v.x0, v.y0, r);
                bg.addColorStop(0, 'rgba(254, 249, 195, 0.85)');
                bg.addColorStop(0.45, 'rgba(249, 115, 22, 0.55)');
                bg.addColorStop(1, 'rgba(185, 28, 28, 0)');
                ctx.fillStyle = bg;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();
                // 8-point fiery starburst
                ctx.beginPath();
                for (let i = 0; i < 16; i++) {
                  const a = (Math.PI * i) / 8 + prog * 0.8;
                  const rr = i % 2 === 0 ? r * 0.95 : r * 0.44;
                  const bx = v.x0 + Math.cos(a) * rr;
                  const by = v.y0 + Math.sin(a) * rr;
                  if (i === 0) ctx.moveTo(bx, by);
                  else ctx.lineTo(bx, by);
                }
                ctx.closePath();
                ctx.strokeStyle = v.secondaryColor ?? '#fef08a';
                ctx.lineWidth = 2.4 * alpha;
                ctx.stroke();
              } else if (v.kind === 'vfx_poison_cloud') {
                // 剧毒迷雾类：荧光绿毒云 + 5个上升膨胀毒泡
                const r = (v.radius ?? 78) * (0.45 + prog * 0.62);
                const pg = ctx.createRadialGradient(v.x0, v.y0, 6, v.x0, v.y0, r);
                pg.addColorStop(0, 'rgba(163, 230, 53, 0.42)');
                pg.addColorStop(0.6, 'rgba(147, 51, 234, 0.28)');
                pg.addColorStop(1, 'rgba(20, 83, 45, 0)');
                ctx.fillStyle = pg;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 2.4 * alpha;
                ctx.setLineDash([7, 6]);
                ctx.stroke();
                ctx.setLineDash([]);
                for (let b = 0; b < 5; b++) {
                  const ba = b * 1.25 + prog * 1.2;
                  const bx = v.x0 + Math.cos(ba) * r * (0.28 + (b % 3) * 0.2);
                  const by = v.y0 + Math.sin(ba) * r * 0.35 - prog * 22;
                  ctx.strokeStyle = '#bef264';
                  ctx.lineWidth = 1.8 * alpha;
                  ctx.beginPath();
                  ctx.arc(bx, by, 4 + (b % 3) * 2.5, 0, Math.PI * 2);
                  ctx.stroke();
                }
              } else if (v.kind === 'vfx_volley' && v.x1 !== undefined && v.y1 !== undefined) {
                // 多重箭雨/奥术飞弹类：3道平行高速发光箭矢/飞弹流
                const ang = Math.atan2(v.y1 - v.y0, v.x1 - v.x0);
                const perpX = -Math.sin(ang);
                const perpY = Math.cos(ang);
                for (let k = -1; k <= 1; k++) {
                  const off = k * 10;
                  const pDelay = Math.max(0, Math.min(1, prog * 1.25 - Math.abs(k) * 0.12));
                  const sx = v.x0 + perpX * off;
                  const sy = v.y0 + perpY * off;
                  const ex = sx + (v.x1 - v.x0) * pDelay;
                  const ey = sy + (v.y1 - v.y0) * pDelay;
                  const tailP = Math.max(0, pDelay - 0.36);
                  const tx = sx + (v.x1 - v.x0) * tailP;
                  const ty = sy + (v.y1 - v.y0) * tailP;
                  ctx.strokeStyle = v.color;
                  ctx.lineWidth = 3.6;
                  ctx.lineCap = 'round';
                  ctx.beginPath();
                  ctx.moveTo(tx, ty);
                  ctx.lineTo(ex, ey);
                  ctx.stroke();
                  ctx.fillStyle = v.secondaryColor ?? '#ffffff';
                  ctx.beginPath();
                  ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
                  ctx.fill();
                }
              } else if (v.kind === 'vfx_cards' && v.x1 !== undefined && v.y1 !== undefined) {
                // 赌徒三色飞牌：金 / 红 / 蓝 3张旋转发光纸牌扇形飞出
                const cardColors = ['#fde047', '#f43f5e', '#38bdf8'];
                const baseAng = Math.atan2(v.y1 - v.y0, v.x1 - v.x0);
                const dist = Math.hypot(v.x1 - v.x0, v.y1 - v.y0);
                for (let k = 0; k < 3; k++) {
                  const spread = (k - 1) * 0.24;
                  const cx = v.x0 + Math.cos(baseAng + spread) * dist * prog;
                  const cy = v.y0 + Math.sin(baseAng + spread) * dist * prog;
                  ctx.save();
                  ctx.translate(cx, cy);
                  ctx.rotate(prog * 8 + k);
                  ctx.fillStyle = cardColors[k];
                  ctx.strokeStyle = '#ffffff';
                  ctx.lineWidth = 1.4;
                  ctx.fillRect(-5, -7, 10, 14);
                  ctx.strokeRect(-5, -7, 10, 14);
                  ctx.restore();
                }
              } else if (v.kind === 'vfx_cc_bind') {
                // 控制禁锢/诅咒类：向心收缩的锁链符文环 + 旋转禁锢四角星
                const r = (v.radius ?? 56) * (1.28 - prog * 0.56);
                ctx.save();
                ctx.translate(v.x0, v.y0);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 3.2 * alpha;
                ctx.setLineDash([8, 5]);
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.rotate(prog * 3.5);
                ctx.strokeStyle = v.secondaryColor ?? '#e0e7ff';
                ctx.lineWidth = 2.2 * alpha;
                ctx.strokeRect(-r * 0.58, -r * 0.58, r * 1.16, r * 1.16);
                ctx.rotate(Math.PI / 4);
                ctx.strokeRect(-r * 0.58, -r * 0.58, r * 1.16, r * 1.16);
                ctx.restore();
              } else if (v.kind === 'spell_dark') {
                // 阎罗王生死簿: swirling dark-violet storm vortex + ghostly spikes
                const r = (v.radius ?? 90) * (0.35 + prog * 0.75);
                const rg = ctx.createRadialGradient(v.x0, v.y0, 4, v.x0, v.y0, r);
                rg.addColorStop(0, 'rgba(192, 132, 252, 0.55)');
                rg.addColorStop(0.55, 'rgba(79, 70, 229, 0.35)');
                rg.addColorStop(1, 'rgba(15, 23, 42, 0)');
                ctx.fillStyle = rg;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();

                ctx.translate(v.x0, v.y0);
                ctx.rotate(prog * 3.4);
                ctx.strokeStyle = v.secondaryColor ?? '#c084fc';
                ctx.lineWidth = 3 * alpha;
                ctx.setLineDash([12, 8]);
                ctx.beginPath();
                ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                for (let k = 0; k < 6; k++) {
                  const ka = (Math.PI * 2 * k) / 6;
                  ctx.beginPath();
                  ctx.moveTo(Math.cos(ka) * r * 0.2, Math.sin(ka) * r * 0.2);
                  ctx.lineTo(Math.cos(ka + 0.35) * r, Math.sin(ka + 0.35) * r);
                  ctx.strokeStyle = k % 2 === 0 ? '#a78bfa' : '#e0e7ff';
                  ctx.lineWidth = 2.2 * alpha;
                  ctx.stroke();
                }
              } else if (v.kind === 'spell_astral') {
                // 姜子牙封神敕令 / 昆仑星落天劫: rotating 6-point golden-cyan Bagua/constellation matrix
                const r = (v.radius ?? 95) * (0.4 + prog * 0.68);
                const rg = ctx.createRadialGradient(v.x0, v.y0, 4, v.x0, v.y0, r);
                rg.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
                rg.addColorStop(0.5, 'rgba(56, 189, 248, 0.32)');
                rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = rg;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();

                ctx.translate(v.x0, v.y0);
                ctx.rotate(-prog * 2.2);
                for (let tri = 0; tri < 2; tri++) {
                  ctx.beginPath();
                  for (let i = 0; i < 3; i++) {
                    const a = (Math.PI * 2 * i) / 3 + (tri * Math.PI) / 3;
                    const tx = Math.cos(a) * r * 0.82;
                    const ty = Math.sin(a) * r * 0.82;
                    if (i === 0) ctx.moveTo(tx, ty);
                    else ctx.lineTo(tx, ty);
                  }
                  ctx.closePath();
                  ctx.strokeStyle = tri === 0 ? '#38bdf8' : '#fde047';
                  ctx.lineWidth = 2.6 * alpha;
                  ctx.stroke();
                }
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.strokeStyle = '#7dd3fc';
                ctx.lineWidth = 2.2 * alpha;
                ctx.stroke();
              } else if (v.kind === 'spell_banner') {
                // 孙悟空大闹天宫 / 牛魔王平天怒吼: fiery shockwave + golden JinGuBang light pillar
                const r = (v.radius ?? 85) * (0.3 + prog * 0.8);
                const rg = ctx.createRadialGradient(v.x0, v.y0, 4, v.x0, v.y0, r);
                rg.addColorStop(0, 'rgba(253, 224, 71, 0.5)');
                rg.addColorStop(0.5, 'rgba(244, 63, 94, 0.28)');
                rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = rg;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = v.color;
                ctx.lineWidth = 4.5 * alpha;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.stroke();
                // Vertical golden war-banner light beam
                const beamW = 14 * alpha;
                ctx.fillStyle = v.secondaryColor ?? '#fde047';
                ctx.fillRect(v.x0 - beamW / 2, v.y0 - 110 * (1 - prog * 0.3), beamW, 110 * (1 - prog * 0.3));
              } else if (v.kind === 'spell_moon') {
                // 嫦娥广寒月落: indigo crescent drop + silence pulse rings
                const r = (v.radius ?? 85) * (0.4 + prog * 0.65);
                ctx.strokeStyle = v.secondaryColor ?? '#e879f9';
                ctx.lineWidth = 3.5 * alpha;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = 'rgba(99, 102, 241, 0.28)';
                ctx.fill();
                // Crescent arc
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r * 0.52, -0.9, 1.9);
                ctx.strokeStyle = '#f5d0fe';
                ctx.lineWidth = 5 * alpha;
                ctx.lineCap = 'round';
                ctx.stroke();
              } else if (v.kind === 'spell_beam' && v.x1 !== undefined && v.y1 !== undefined) {
                // 二郎神天眼贯云 / 太乙仙光折射: full-length piercing divine beam
                const dx = v.x1 - v.x0;
                const dy = v.y1 - v.y0;
                const len = Math.max(1, Math.hypot(dx, dy));
                const ex = v.x0 + (dx / len) * Math.max(len * 1.45, layout.radius * 7);
                const ey = v.y0 + (dy / len) * Math.max(len * 1.45, layout.radius * 7);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 10 * alpha;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(v.x0, v.y0);
                ctx.lineTo(ex, ey);
                ctx.stroke();
                ctx.strokeStyle = v.secondaryColor ?? '#ffffff';
                ctx.lineWidth = 3.5 * alpha;
                ctx.beginPath();
                ctx.moveTo(v.x0, v.y0);
                ctx.lineTo(ex, ey);
                ctx.stroke();
              } else if (v.kind === 'spell_shadow' && v.x1 !== undefined && v.y1 !== undefined) {
                // 金翅大鹏抟风斩杀: golden-violet dash line + X execute slash
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 3 * alpha;
                ctx.setLineDash([6, 4]);
                ctx.beginPath();
                ctx.moveTo(v.x0, v.y0);
                ctx.lineTo(v.x1, v.y1);
                ctx.stroke();
                ctx.setLineDash([]);
                const xr = layout.radius * (0.65 + prog * 0.45);
                ctx.strokeStyle = v.secondaryColor ?? '#fde047';
                ctx.lineWidth = 4.2 * alpha;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(v.x1 - xr, v.y1 - xr);
                ctx.lineTo(v.x1 + xr, v.y1 + xr);
                ctx.moveTo(v.x1 + xr, v.y1 - xr);
                ctx.lineTo(v.x1 - xr, v.y1 + xr);
                ctx.stroke();
              } else if (v.kind === 'spell_nature') {
                // 东海龙王呼风唤雨 / 太上老君九转金丹: blooming dual rune rings
                const r = (v.radius ?? 75) * (0.35 + prog * 0.72);
                ctx.fillStyle = v.color === '#facc15' ? 'rgba(250, 204, 21, 0.18)' : 'rgba(16, 185, 129, 0.20)';
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 3.2 * alpha;
                ctx.stroke();
                ctx.strokeStyle = v.secondaryColor ?? '#bbf7d0';
                ctx.lineWidth = 1.8 * alpha;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r * 0.65, 0, Math.PI * 2);
                ctx.stroke();
              } else if (v.kind === 'spell_mech') {
                // 鲁班鬼斧超载 / 金角紫金吸纳: electric cyan EMP shockwave + lightning bolts
                const r = (v.radius ?? 75) * (0.35 + prog * 0.72);
                ctx.strokeStyle = v.secondaryColor ?? '#38bdf8';
                ctx.lineWidth = 3.2 * alpha;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.stroke();
                for (let k = 0; k < 5; k++) {
                  const a = (Math.PI * 2 * k) / 5 + prog * 2;
                  const midR = r * 0.55;
                  ctx.beginPath();
                  ctx.moveTo(v.x0, v.y0);
                  ctx.lineTo(v.x0 + Math.cos(a + 0.25) * midR, v.y0 + Math.sin(a + 0.25) * midR);
                  ctx.lineTo(v.x0 + Math.cos(a) * r, v.y0 + Math.sin(a) * r);
                  ctx.strokeStyle = k % 2 === 0 ? '#7dd3fc' : v.color;
                  ctx.lineWidth = 2 * alpha;
                  ctx.stroke();
                }
              } else if (v.kind === 'ring') {
                const r = (v.radius ?? 40) * (0.35 + prog * 0.75);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 3 * alpha;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.stroke();
              } else if (v.kind === 'float_text' && v.text) {
                const fSize = v.isBig ? 16 : v.isCrit ? 15 : 12;
                ctx.font = `900 ${fSize}px "Microsoft YaHei UI", sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.strokeStyle = '#05080f';
                ctx.lineWidth = 3.5;
                const lift = prog * (v.isBig ? 34 : 26);
                ctx.strokeText(v.text, v.x0, v.y0 - lift);
                ctx.fillStyle = v.color;
                ctx.fillText(v.text, v.x0, v.y0 - lift);
              }
              ctx.restore();
            }
          }

          // 6. Crisp Overtime & End-of-Round Victory/Defeat Banner
          if (p.mode === 'combat' && p.combatResult) {
            const t = combatTimeRef.current;
            const damageBonus = Math.round((combatDamageMultiplier(t) - 1) * 100);
            if (damageBonus > 0 && endBannerAtRef.current === null) {
              const overtime = overtimeRef.current;
              const pulse = overtime ? 0.75 + 0.25 * Math.sin(nowMs / 180) : 0.92;
              ctx.save();
              ctx.globalAlpha = pulse;
              ctx.fillStyle = overtime ? 'rgba(159, 18, 57, 0.85)' : '#352817';
              ctx.strokeStyle = overtime ? '#fda4af' : '#d4a64d';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.roundRect(centerX - 66, boardTop - 4, 132, 24, 12);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = '#fff1f2';
              ctx.font = '800 12px "Microsoft YaHei UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(`${overtime ? '加时' : '久战'} · 双方伤害 +${damageBonus}%`, centerX, boardTop + 8);
              ctx.restore();
            }
            if (endBannerAtRef.current !== null && t >= endBannerAtRef.current) {
              const cr = p.combatResult;
              const fade = Math.min(1, (t - endBannerAtRef.current) / 0.22);
              const label = cr.winner === 0 ? '蓝方获胜 · VICTORY' : cr.winner === 1 ? '红方获胜 · DEFEAT' : '平局 · DRAW';
              const accentCol = cr.winner === 0 ? '#38bdf8' : cr.winner === 1 ? '#fb7185' : '#fde047';
              const sub = `存活 ${cr.survivingTeam0} : ${cr.survivingTeam1} · 耗时 ${cr.durationSec.toFixed(1)}s`;
              ctx.save();
              ctx.globalAlpha = fade;
              ctx.fillStyle = 'rgba(7, 11, 20, 0.84)';
              ctx.strokeStyle = accentCol;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.roundRect(centerX - 135, midY - 30, 270, 60, 12);
              ctx.fill();
              ctx.stroke();
              ctx.font = '900 18px "Microsoft YaHei UI", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = accentCol;
              ctx.fillText(label, centerX, midY - 7);
              ctx.font = '600 12px "Microsoft YaHei UI", sans-serif';
              ctx.fillStyle = '#e2e8f0';
              ctx.fillText(sub, centerX, midY + 15);
              ctx.restore();
            }
          }

          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const getRelativePoint = (e: React.PointerEvent | React.MouseEvent | React.DragEvent) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, rect };
  };

  const getCurrentLayout = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 40 ? rect.width : size.width;
    const h = rect && rect.height > 40 ? rect.height : size.height;
    return computeLayout(w, h);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return; // handled by onContextMenu
    if (props.mode === 'combat') return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    const layout = getCurrentLayout();
    const hex = pixelToNearestHex(layout, pt.x, pt.y);
    if (!hex) {
      props.onSelectUnit?.(null, 0);
      return;
    }

    if (hex.row >= 4) {
      const ownR = hex.row - 4;
      const fu = props.friendlyUnits.find((u) => u.row === ownR && u.col === hex.col);

      // 1. If holding an item and clicking a friendly unit -> immediately equip/combine!
      if (fu && props.selectedItemIndex !== null && props.selectedItemIndex !== undefined) {
        props.onDropItemOnUnit?.(props.selectedItemIndex, fu.instanceId);
        return;
      }

      // 2. If another unit (e.g. from bench!) was already selected -> clicking ANY bottom hex moves/swaps it here!
      if (props.selectedUnitId && (!fu || fu.instanceId !== props.selectedUnitId) && props.mode === 'planning' && props.allowDrag) {
        props.onHexClick?.(hex.row, hex.col);
        return;
      }

      if (fu) {
        props.onSelectUnit?.(fu, 0);
        if (props.allowDrag !== false) {
          dragRef.current = { instanceId: fu.instanceId, startX: pt.x, startY: pt.y, px: pt.x, py: pt.y, moved: false };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }
        return;
      }
    } else {
      const ownR = 3 - hex.row;
      const ownC = 6 - hex.col;
      const eu = (props.enemyUnits ?? []).find((u) => u.row === ownR && u.col === ownC);
      if (eu) {
        props.onSelectUnit?.(eu, 1);
        return;
      }
    }

    props.onHexClick?.(hex.row, hex.col);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const pt = getRelativePoint(e);
    if (!pt) return;
    const layout = getCurrentLayout();
    const hex = pixelToNearestHex(layout, pt.x, pt.y);
    hoverHexRef.current = hex;

    if (dragRef.current) {
      dragRef.current.px = pt.x;
      dragRef.current.py = pt.y;
      if (Math.hypot(pt.x - dragRef.current.startX, pt.y - dragRef.current.startY) > 6) {
        dragRef.current.moved = true;
        props.onHoverUnit?.(null);
      }
      return;
    }

    // Hover unit detection (works in planning, sandbox, AND live combat!)
    if (props.onHoverUnit) {
      if (props.mode === 'combat' && props.combatResult) {
        let hit: LiveCombatActor | null = null;
        let bestD2 = (layout.radius * 1.12) ** 2;
        for (const a of actorsRef.current.values()) {
          if (!a.alive && !a.reviving) continue;
          const d2 = (pt.x - a.x) ** 2 + (pt.y - (a.y - layout.radius * 0.22)) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            hit = a;
          }
        }
        if (hit && CHAMPION_BY_ID[hit.snap.championId]) {
          props.onHoverUnit({
            unit: {
              instanceId: hit.snap.instanceId,
              championId: hit.snap.championId,
              star: hit.snap.star,
              items: hit.snap.items,
              location: 'board',
              row: hit.snap.row,
              col: hit.snap.col,
              benchSlot: -1,
            },
            team: hit.snap.team,
            clientX: e.clientX,
            clientY: e.clientY,
            liveStats: {
              hp: hit.hp,
              maxHp: hit.maxHp,
              shield: hit.shield,
              mana: hit.mana,
              maxMana: hit.maxMana,
            },
          });
        } else {
          props.onHoverUnit(null);
        }
      } else if (hex) {
        if (hex.row >= 4) {
          const fu = props.friendlyUnits.find((u) => u.row === hex.row - 4 && u.col === hex.col);
          props.onHoverUnit(fu ? { unit: fu, team: 0, clientX: e.clientX, clientY: e.clientY } : null);
        } else {
          const eu = (props.enemyUnits ?? []).find((u) => u.row === 3 - hex.row && u.col === 6 - hex.col);
          props.onHoverUnit(eu ? { unit: eu, team: 1, clientX: e.clientX, clientY: e.clientY } : null);
        }
      } else {
        props.onHoverUnit(null);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !drag.moved) return;

    const pt = getRelativePoint(e);
    if (!pt) return;
    const inside = pt.x >= 0 && pt.x <= pt.rect.width && pt.y >= 0 && pt.y <= pt.rect.height;
    if (!inside) {
      // Dropped outside canvas (e.g. onto Bench or Sell zone!)
      props.onDragUnitOutside?.(drag.instanceId, e.clientX, e.clientY);
      return;
    }

    const layout = getCurrentLayout();
    const hex = pixelToNearestHex(layout, pt.x, pt.y);
    if (hex && hex.row >= 4) {
      props.onMoveUnit?.(drag.instanceId, hex.row - 4, hex.col);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const pt = getRelativePoint(e);
    if (!pt) return;
    const layout = getCurrentLayout();

    if (props.mode === 'combat' && props.combatResult) {
      let hit: LiveCombatActor | null = null;
      let bestD2 = (layout.radius * 1.12) ** 2;
      for (const a of actorsRef.current.values()) {
        if (!a.alive && !a.reviving) continue;
        const d2 = (pt.x - a.x) ** 2 + (pt.y - (a.y - layout.radius * 0.22)) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          hit = a;
        }
      }
      if (hit && CHAMPION_BY_ID[hit.snap.championId]) {
        props.onRightClickUnit?.(
          {
            instanceId: hit.snap.instanceId,
            championId: hit.snap.championId,
            star: hit.snap.star,
            items: hit.snap.items,
            location: 'board',
            row: hit.snap.row,
            col: hit.snap.col,
            benchSlot: -1,
          },
          hit.snap.team
        );
      }
      return;
    }

    const hex = pixelToNearestHex(layout, pt.x, pt.y);
    if (!hex) return;
    if (hex.row >= 4) {
      const fu = props.friendlyUnits.find((u) => u.row === hex.row - 4 && u.col === hex.col);
      if (fu) props.onRightClickUnit?.(fu, 0);
    } else {
      const eu = (props.enemyUnits ?? []).find((u) => u.row === 3 - hex.row && u.col === 6 - hex.col);
      if (eu) props.onRightClickUnit?.(eu, 1);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (props.mode === 'combat') return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    const hex = pixelToNearestHex(getCurrentLayout(), pt.x, pt.y);
    if (!hex || hex.row < 4) return;
    const ownR = hex.row - 4;

    const unitId = e.dataTransfer.getData('application/x-arena-unit');
    if (unitId) {
      props.onDropBenchUnit?.(unitId, ownR, hex.col);
      return;
    }
    const itemIdxStr = e.dataTransfer.getData('application/x-arena-item');
    if (itemIdxStr !== '') {
      const target = props.friendlyUnits.find((u) => u.row === ownR && u.col === hex.col);
      if (target) {
        props.onDropItemOnUnit?.(Number(itemIdxStr), target.instanceId);
      }
    }
  };

  return (
    <div
      ref={wrapRef}
      className="arena-canvas-wrap"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onContextMenu={handleContextMenu}
      onPointerLeave={() => {
        hoverHexRef.current = null;
        props.onHoverUnit?.(null);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        const pt = getRelativePoint(e);
        if (pt) hoverHexRef.current = pixelToNearestHex(getCurrentLayout(), pt.x, pt.y);
      }}
      onDrop={handleDrop}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block', cursor: dragRef.current?.moved ? 'grabbing' : 'pointer' }}
      />
    </div>
  );
});
