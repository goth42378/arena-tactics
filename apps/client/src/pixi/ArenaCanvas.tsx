import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type {
  CombatResult,
  CombatUnitSnapshot,
  ConstructType,
  MechanicalConstructChoice,
  UnitInstance,
} from '@arena/shared';
import { CHAMPION_BY_ID, ITEM_BY_ID, MECHANICAL_CONSTRUCTS, combineComponents, isComponent } from '@arena/content';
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
  onHoverUnit?: (info: { unit: UnitInstance; team: 0 | 1; clientX: number; clientY: number } | null) => void;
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

function traceOctagonPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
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
}

/**
 * Pure HiDPI Canvas2D procedural 2D fantasy champion sprite renderer.
 * Zero WebGL/WebGPU driver fragility, zero GPU texture leaks, crisp at 60fps on every Windows browser.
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
  const costCol = COST_COLORS[spec.cost] ?? '#94a3b8';
  const s = radius * 0.72;

  ctx.save();
  ctx.translate(cx, cy);
  if (spec.reviving) ctx.globalAlpha = 0.52;

  // Ground shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.62)';
  ctx.beginPath();
  ctx.ellipse(0, s * 0.66, s * 0.86, s * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing golden item-equip target halo when player is holding an item
  if (spec.itemTargetGlow) {
    const pulse = 0.6 + 0.4 * Math.sin(nowMs / 180);
    ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -s * 0.06, s * 1.04, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Team ring
  ctx.strokeStyle = spec.selected ? '#fde047' : spec.team === 0 ? '#38bdf8' : '#f43f5e';
  ctx.lineWidth = spec.selected ? 3 : 2;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.60, s * 0.88, s * 0.36, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Outer octagonal pedestal
  const yOff = -s * 0.08;
  traceOctagonPath(ctx, 0, yOff, s * 0.82);
  ctx.fillStyle = secondary;
  ctx.fill();
  ctx.strokeStyle = costCol;
  ctx.lineWidth = spec.star === 3 ? 3.2 : 2.2;
  ctx.stroke();

  // Inner armor crest
  traceOctagonPath(ctx, 0, yOff, s * 0.64);
  ctx.fillStyle = primary;
  ctx.fill();

  // Bespoke 2D fantasy weapon/role silhouette
  const sil = spec.constructType ? 'mech_frame' : (def?.visual.silhouette ?? 'shield_knight');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (sil === 'shield_knight') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.34, yOff - s * 0.24);
    ctx.lineTo(s * 0.34, yOff - s * 0.24);
    ctx.lineTo(s * 0.28, yOff + s * 0.24);
    ctx.lineTo(0, yOff + s * 0.44);
    ctx.lineTo(-s * 0.28, yOff + s * 0.24);
    ctx.closePath();
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, yOff - s * 0.16);
    ctx.lineTo(0, yOff + s * 0.32);
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (sil === 'twin_blade') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, yOff + s * 0.34);
    ctx.lineTo(s * 0.42, yOff - s * 0.34);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.42, yOff + s * 0.34);
    ctx.lineTo(-s * 0.42, yOff - s * 0.34);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  } else if (sil === 'mage_staff') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.34, yOff + s * 0.40);
    ctx.lineTo(s * 0.30, yOff - s * 0.32);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.30, yOff - s * 0.48);
    ctx.lineTo(s * 0.46, yOff - s * 0.28);
    ctx.lineTo(s * 0.30, yOff - s * 0.08);
    ctx.lineTo(s * 0.14, yOff - s * 0.28);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (sil === 'archer') {
    ctx.beginPath();
    ctx.arc(-s * 0.08, yOff, s * 0.42, -1.1, 1.1);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.38, yOff);
    ctx.lineTo(s * 0.46, yOff);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (sil === 'gunner') {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-s * 0.42, yOff - s * 0.15, s * 0.70, s * 0.28, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(s * 0.28, yOff - s * 0.08, s * 0.22, s * 0.14);
  } else if (sil === 'assassin_cloak') {
    ctx.beginPath();
    ctx.moveTo(0, yOff - s * 0.44);
    ctx.lineTo(s * 0.40, yOff + s * 0.36);
    ctx.lineTo(-s * 0.40, yOff + s * 0.36);
    ctx.closePath();
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, yOff - s * 0.06);
    ctx.lineTo(-s * 0.04, yOff - s * 0.02);
    ctx.moveTo(s * 0.16, yOff - s * 0.06);
    ctx.lineTo(s * 0.04, yOff - s * 0.02);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (sil === 'mech_frame') {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-s * 0.38, yOff - s * 0.34, s * 0.76, s * 0.68, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, yOff, s * 0.21, 0, Math.PI * 2);
    ctx.fill();
  } else if (sil === 'priest_orb') {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, yOff - s * 0.04, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, yOff - s * 0.04, s * 0.44, 0, Math.PI * 2);
    ctx.stroke();
  } else if (sil === 'necro_crown') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.40, yOff + s * 0.14);
    ctx.lineTo(-s * 0.30, yOff - s * 0.30);
    ctx.lineTo(-s * 0.10, yOff - s * 0.04);
    ctx.lineTo(0, yOff - s * 0.40);
    ctx.lineTo(s * 0.10, yOff - s * 0.04);
    ctx.lineTo(s * 0.30, yOff - s * 0.30);
    ctx.lineTo(s * 0.40, yOff + s * 0.14);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else if (sil === 'alchemist') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.14, yOff - s * 0.38);
    ctx.lineTo(s * 0.14, yOff - s * 0.38);
    ctx.lineTo(s * 0.36, yOff + s * 0.34);
    ctx.lineTo(-s * 0.36, yOff + s * 0.34);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    // beast_brawler
    ctx.beginPath();
    ctx.moveTo(-s * 0.40, yOff - s * 0.10);
    ctx.lineTo(-s * 0.22, yOff - s * 0.40);
    ctx.lineTo(0, yOff - s * 0.16);
    ctx.lineTo(s * 0.22, yOff - s * 0.40);
    ctx.lineTo(s * 0.40, yOff - s * 0.10);
    ctx.lineTo(s * 0.32, yOff + s * 0.34);
    ctx.lineTo(-s * 0.32, yOff + s * 0.34);
    ctx.closePath();
    ctx.fillStyle = secondary;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // HP + Shield + Mana Bars
  const barW = s * 1.95;
  const barH = 6;
  const barY = -s * 1.18;
  ctx.fillStyle = 'rgba(5, 8, 15, 0.92)';
  ctx.fillRect(-barW / 2, barY, barW, barH);
  const hpClamped = Math.max(0, Math.min(1, spec.hpRatio));
  if (hpClamped > 0) {
    ctx.fillStyle = spec.team === 0 ? '#10b981' : '#f43f5e';
    ctx.fillRect(-barW / 2 + 0.5, barY + 0.5, (barW - 1) * hpClamped, barH - 1);
  }
  if (spec.shieldRatio > 0) {
    const sw = Math.min(barW - 1, (barW - 1) * spec.shieldRatio);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.fillRect(-barW / 2 + 0.5, barY + 0.5, sw, 2.5);
  }
  // Mana bar
  ctx.fillStyle = 'rgba(5, 8, 15, 0.88)';
  ctx.fillRect(-barW / 2, barY + barH + 1, barW, 3);
  const manaClamped = Math.max(0, Math.min(1, spec.manaRatio));
  if (manaClamped > 0) {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-barW / 2 + 0.5, barY + barH + 1.5, (barW - 1) * manaClamped, 2);
  }

  // Equipped item pips (up to 3)
  if (spec.items.length > 0) {
    const pip = 7.5;
    const totalW = spec.items.length * (pip + 2) - 2;
    for (let i = 0; i < spec.items.length; i++) {
      const it = ITEM_BY_ID[spec.items[i]];
      const px = -totalW / 2 + i * (pip + 2);
      const py = s * 0.44;
      ctx.fillStyle = it?.color ?? '#e5b857';
      ctx.strokeStyle = '#05080f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px, py, pip, pip, 1.5);
      ctx.fill();
      ctx.stroke();
    }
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
}

interface ActiveVfx {
  kind: 'slash' | 'projectile' | 'ring' | 'float_text';
  startT: number;
  endT: number;
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  color: string;
  text?: string;
  radius?: number;
  isCrit?: boolean;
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

  // Combat playback refs
  const combatTimeRef = useRef(0);
  const eventCursorRef = useRef(0);
  const actorsRef = useRef<Map<string, LiveCombatActor>>(new Map());
  const vfxRef = useRef<ActiveVfx[]>([]);
  const overtimeRef = useRef(false);
  const completedSentRef = useRef(false);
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
    overtimeRef.current = false;
    completedSentRef.current = false;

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
      });
    }
    actorsRef.current = map;
  }, [props.mode, props.combatResult]);

  // Continuous 60fps Canvas2D animation loop (zero GPU texture leaks, zero WebGL context loss!)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (nowMs: number) => {
      const dtMs = Math.min(80, Math.max(0, nowMs - lastTs));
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

          // 1. Advance combat simulation playback if active
          if (p.mode === 'combat' && p.combatResult) {
            const cr = p.combatResult;
            if (!p.combatPaused) {
              const dtSec = (dtMs / 1000) * (p.combatSpeed ?? 1);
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
                actor.moveEndT = ev.t + 0.25;
                actor.snap = { ...actor.snap, row: ev.toRow, col: ev.toCol };
              } else if (ev.kind === 'attack' && actor && target) {
                actor.mana = Math.min(actor.maxMana, actor.mana + 10);
                if (!p.simplifiedVfx) {
                  vfxRef.current.push({
                    kind: 'slash',
                    startT: ev.t,
                    endT: ev.t + 0.22,
                    x0: actor.x,
                    y0: actor.y,
                    x1: target.x,
                    y1: target.y,
                    color: actor.snap.team === 0 ? '#fde047' : '#fb7185',
                  });
                }
              } else if (ev.kind === 'projectile' && actor && target) {
                vfxRef.current.push({
                  kind: 'projectile',
                  startT: ev.t,
                  endT: ev.t + 0.26,
                  x0: actor.x,
                  y0: actor.y,
                  x1: target.x,
                  y1: target.y,
                  color: actor.snap.team === 0 ? '#38bdf8' : '#f43f5e',
                });
              } else if (ev.kind === 'damage' && target && ev.amount) {
                let dmg = ev.amount;
                if (target.shield > 0) {
                  const abs = Math.min(target.shield, dmg);
                  target.shield -= abs;
                  dmg -= abs;
                }
                target.hp = Math.max(0, target.hp - dmg);
                const col = ev.damageType === 'true' ? '#f8fafc' : ev.damageType === 'magic' ? '#38bdf8' : '#fb923c';
                vfxRef.current.push({
                  kind: 'float_text',
                  startT: ev.t,
                  endT: ev.t + 0.65,
                  x0: target.x + Math.sin(ev.t * 37) * 10,
                  y0: target.y - layout.radius * 0.72,
                  color: ev.isCrit ? '#fde047' : col,
                  text: `${ev.isCrit ? '暴!' : '-'}${Math.round(ev.amount)}`,
                  isCrit: ev.isCrit,
                });
              } else if (ev.kind === 'heal' && target && ev.amount) {
                target.hp = Math.min(target.maxHp, target.hp + ev.amount);
                vfxRef.current.push({
                  kind: 'float_text',
                  startT: ev.t,
                  endT: ev.t + 0.6,
                  x0: target.x,
                  y0: target.y - layout.radius * 0.75,
                  color: '#34d399',
                  text: `+${Math.round(ev.amount)}`,
                });
              } else if (ev.kind === 'shield' && target && ev.amount) {
                target.shield += ev.amount;
                if (!p.simplifiedVfx) {
                  vfxRef.current.push({
                    kind: 'ring',
                    startT: ev.t,
                    endT: ev.t + 0.4,
                    x0: target.x,
                    y0: target.y,
                    color: '#e2e8f0',
                    radius: layout.radius * 0.85,
                  });
                }
              } else if ((ev.kind === 'cast' || ev.kind === 'trait_proc') && actor) {
                if (ev.kind === 'cast') actor.mana = 0;
                const cx = ev.toRow !== undefined && ev.toCol !== undefined ? hexCenter(layout, ev.toRow, ev.toCol).x : actor.x;
                const cy = ev.toRow !== undefined && ev.toCol !== undefined ? hexCenter(layout, ev.toRow, ev.toCol).y : actor.y;
                vfxRef.current.push({
                  kind: 'ring',
                  startT: ev.t,
                  endT: ev.t + 0.48,
                  x0: cx,
                  y0: cy,
                  color: ev.kind === 'trait_proc' ? '#f59e0b' : '#38bdf8',
                  radius: layout.radius * 1.45,
                });
                if (ev.label) {
                  vfxRef.current.push({
                    kind: 'float_text',
                    startT: ev.t,
                    endT: ev.t + 0.75,
                    x0: cx,
                    y0: cy - layout.radius * 0.9,
                    color: '#fde047',
                    text: ev.label,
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
                });
              } else if (ev.kind === 'revive_start' && actor) {
                actor.reviving = true;
                actor.hp = actor.maxHp * 0.05;
                vfxRef.current.push({
                  kind: 'ring',
                  startT: ev.t,
                  endT: ev.t + 1.2,
                  x0: actor.x,
                  y0: actor.y,
                  color: '#818cf8',
                  radius: layout.radius * 1.1,
                });
              } else if (ev.kind === 'revive_complete' && actor) {
                actor.reviving = false;
                actor.alive = true;
                actor.hp = Number(ev.amount ?? actor.maxHp * 0.35);
              } else if (ev.kind === 'death' && actor) {
                actor.alive = false;
                actor.hp = 0;
              } else if (ev.kind === 'overtime') {
                overtimeRef.current = true;
              }
            }

            // Recompute interpolated positions cleanly even across container resizes
            for (const a of actors.values()) {
              if (t < a.moveEndT && a.moveEndT > a.moveStartT) {
                const frac = Math.max(0, Math.min(1, (t - a.moveStartT) / (a.moveEndT - a.moveStartT)));
                a.x = a.fromX + (a.toX - a.fromX) * frac;
                a.y = a.fromY + (a.toY - a.fromY) * frac;
              } else {
                const c = hexCenter(layout, a.snap.row, a.snap.col);
                a.x = c.x;
                a.y = c.y;
              }
            }

            if (t >= cr.durationSec + 0.55 && !completedSentRef.current) {
              completedSentRef.current = true;
              p.onCombatComplete?.();
            }
          }

          // 2. Render 8x7 Hex Board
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

          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              const { x, y } = hexCenter(layout, r, c);
              const isPlayerSide = r >= 4;
              const isHovered = hover && hover.row === r && hover.col === c;
              traceHexPath(ctx, x, y, layout.radius - 2);

              if (isPlayerSide) {
                ctx.fillStyle = isHovered
                  ? 'rgba(56, 189, 248, 0.28)'
                  : highlightBottomHexes
                    ? 'rgba(22, 46, 76, 0.88)'
                    : 'rgba(19, 34, 56, 0.78)';
              } else {
                ctx.fillStyle = isHovered ? 'rgba(168, 85, 247, 0.26)' : 'rgba(29, 23, 46, 0.76)';
              }
              ctx.fill();

              ctx.strokeStyle = isHovered
                ? '#fde047'
                : overtimeRef.current && p.mode === 'combat'
                  ? 'rgba(244, 63, 94, 0.72)'
                  : isPlayerSide
                    ? highlightBottomHexes
                      ? 'rgba(56, 189, 248, 0.78)'
                      : 'rgba(56, 189, 248, 0.42)'
                    : 'rgba(168, 85, 247, 0.36)';
              ctx.lineWidth = isHovered ? 2.5 : 1.25;
              ctx.stroke();
            }
          }

          // Golden midline between Enemy half (top 4) and Player half (bottom 4)
          const midY = (hexCenter(layout, 3, 0).y + hexCenter(layout, 4, 0).y) / 2;
          ctx.beginPath();
          ctx.moveTo(layout.originX - layout.radius, midY);
          ctx.lineTo(layout.originX + COLS * layout.hexW, midY);
          ctx.strokeStyle = 'rgba(229, 184, 87, 0.45)';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // 3. Render Units
          if (p.mode === 'combat' && p.combatResult) {
            for (const a of actorsRef.current.values()) {
              if (!a.alive && !a.reviving) continue;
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
                  shieldRatio: a.shield / Math.max(1, a.maxHp),
                  manaRatio: a.maxMana < 900 ? a.mana / Math.max(1, a.maxMana) : 0,
                  items: a.snap.items,
                  isSummon: a.snap.isSummon,
                  constructType: a.snap.constructType,
                  reviving: a.reviving,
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

          // 4. Render Active Combat VFX
          if (p.mode === 'combat' && vfxRef.current.length > 0) {
            const t = combatTimeRef.current;
            vfxRef.current = vfxRef.current.filter((v) => v.endT > t);
            for (const v of vfxRef.current) {
              const prog = Math.max(0, Math.min(1, (t - v.startT) / Math.max(0.05, v.endT - v.startT)));
              const alpha = 1 - prog;
              ctx.save();
              ctx.globalAlpha = alpha;
              if (v.kind === 'slash' && v.x1 !== undefined && v.y1 !== undefined) {
                ctx.beginPath();
                ctx.moveTo(v.x0, v.y0);
                ctx.lineTo(v.x1, v.y1);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 3.2 * alpha;
                ctx.stroke();
                const mx = (v.x0 + v.x1) / 2;
                const my = (v.y0 + v.y1) / 2;
                ctx.beginPath();
                ctx.arc(mx, my, 8 * prog + 3, 0, Math.PI * 2);
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.stroke();
              } else if (v.kind === 'projectile' && v.x1 !== undefined && v.y1 !== undefined) {
                const px = v.x0 + (v.x1 - v.x0) * prog;
                const py = v.y0 + (v.y1 - v.y0) * prog;
                ctx.fillStyle = v.color;
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(px, py, 5.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              } else if (v.kind === 'ring') {
                const r = (v.radius ?? 40) * (0.35 + prog * 0.75);
                ctx.strokeStyle = v.color;
                ctx.lineWidth = 3 * alpha;
                ctx.beginPath();
                ctx.arc(v.x0, v.y0, r, 0, Math.PI * 2);
                ctx.stroke();
              } else if (v.kind === 'float_text' && v.text) {
                ctx.font = `900 ${v.isCrit ? 15 : 12}px "Microsoft YaHei UI", sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.strokeStyle = '#05080f';
                ctx.lineWidth = 3;
                ctx.strokeText(v.text, v.x0, v.y0 - prog * 26);
                ctx.fillStyle = v.color;
                ctx.fillText(v.text, v.x0, v.y0 - prog * 26);
              }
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
        let bestD2 = (layout.radius * 0.95) ** 2;
        for (const a of actorsRef.current.values()) {
          if (!a.alive && !a.reviving) continue;
          const d2 = (pt.x - a.x) ** 2 + (pt.y - a.y) ** 2;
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
      let bestD2 = (layout.radius * 0.95) ** 2;
      for (const a of actorsRef.current.values()) {
        if (!a.alive && !a.reviving) continue;
        const d2 = (pt.x - a.x) ** 2 + (pt.y - a.y) ** 2;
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
