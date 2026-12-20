import React, { useEffect, useRef, useState } from 'react';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type {
  CombatResult,
  CombatUnitSnapshot,
  ConstructType,
  MechanicalConstructChoice,
  UnitInstance,
} from '@arena/shared';
import { CHAMPION_BY_ID, ITEM_BY_ID, MECHANICAL_CONSTRUCTS } from '@arena/content';
import { COST_COLORS } from '../state/settings';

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
  selectedItemIndex?: number | null;
  allowDrag?: boolean;
  onSelectUnit?: (unit: UnitInstance | null, team: 0 | 1) => void;
  onHexClick?: (arenaRow: number, col: number) => void;
  onMoveUnit?: (instanceId: string, ownRow: number, col: number) => void;
  onDropBenchUnit?: (instanceId: string, ownRow: number, col: number) => void;
  onDropItemOnUnit?: (itemIndex: number, targetInstanceId: string) => void;
  onCombatProgress?: (currentSec: number, totalSec: number) => void;
  onCombatComplete?: () => void;
}

const ROWS = 8;
const COLS = 7;

function hexColorNum(hex: string | undefined, fallback = 0x94a3b8): number {
  if (!hex) return fallback;
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return Number.isNaN(n) ? fallback : n;
}

interface HexLayout {
  radius: number;
  hexW: number;
  hexH: number;
  originX: number;
  originY: number;
}

function computeLayout(width: number, height: number): HexLayout {
  const padX = 28;
  const padY = 26;
  const availW = Math.max(240, width - padX * 2);
  const availH = Math.max(220, height - padY * 2);
  const rByW = availW / (Math.sqrt(3) * (COLS + 0.55));
  const rByH = availH / (1.5 * ROWS + 0.55);
  const radius = Math.max(20, Math.min(46, Math.min(rByW, rByH)));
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
  let bestD2 = (layout.radius * 1.05) ** 2;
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

function drawPointyHex(g: Graphics, cx: number, cy: number, r: number): void {
  const pts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
  }
  g.poly(pts);
}

/**
 * Draw bespoke procedural 2D fantasy sprite directly onto a PixiJS Graphics instance.
 * ZERO emojis, ZERO plain colored circles — distinct silhouette + weapon + faction rim!
 */
function drawUnitSprite(
  container: Container,
  spec: {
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
    reviving?: boolean;
    hasGrowth?: boolean;
    growthBonus?: number;
  },
  radius: number
): void {
  const def = CHAMPION_BY_ID[spec.championId];
  const primary = hexColorNum(def?.visual.primaryColor, spec.team === 0 ? 0x0ea5e9 : 0xe11d48);
  const secondary = hexColorNum(def?.visual.secondaryColor, 0x1e293b);
  const accent = hexColorNum(def?.visual.accentColor, 0xfde047);
  const costCol = hexColorNum(COST_COLORS[spec.cost], 0x94a3b8);
  const s = radius * 0.72;

  const g = new Graphics();

  // Team ring & ground shadow
  g.ellipse(0, s * 0.68, s * 0.85, s * 0.34).fill({ color: 0x020617, alpha: 0.58 });
  const teamRingCol = spec.selected ? 0xfde047 : spec.team === 0 ? 0x38bdf8 : 0xf43f5e;
  g.ellipse(0, s * 0.62, s * 0.88, s * 0.36).stroke({
    color: teamRingCol,
    width: spec.selected ? 3 : 2,
    alpha: spec.selected ? 1 : 0.82,
  });

  // Octagonal fantasy crest body
  const oct: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    oct.push(Math.cos(a) * s * 0.82, Math.sin(a) * s * 0.82 - s * 0.08);
  }
  g.poly(oct).fill({ color: secondary, alpha: spec.reviving ? 0.45 : 0.96 });
  g.poly(oct).stroke({ color: costCol, width: spec.star === 3 ? 3 : 2 });

  // Inner colored armor fill
  const innerOct: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    innerOct.push(Math.cos(a) * s * 0.64, Math.sin(a) * s * 0.64 - s * 0.08);
  }
  g.poly(innerOct).fill({ color: primary, alpha: spec.reviving ? 0.38 : 0.86 });

  // Distinct fantasy silhouette motif
  const sil = spec.constructType ? 'mech_frame' : (def?.visual.silhouette ?? 'shield_knight');
  const yOff = -s * 0.08;
  if (sil === 'shield_knight') {
    g.poly([-s * 0.36, yOff - s * 0.25, s * 0.36, yOff - s * 0.25, s * 0.30, yOff + s * 0.28, 0, yOff + s * 0.48, -s * 0.30, yOff + s * 0.28])
      .fill({ color: 0xe2e8f0, alpha: 0.92 })
      .stroke({ color: accent, width: 1.8 });
    g.moveTo(0, yOff - s * 0.18).lineTo(0, yOff + s * 0.34).stroke({ color: primary, width: 2 });
  } else if (sil === 'twin_blade') {
    g.moveTo(-s * 0.44, yOff + s * 0.36).lineTo(s * 0.44, yOff - s * 0.36).stroke({ color: 0xf8fafc, width: 3.2 });
    g.moveTo(s * 0.44, yOff + s * 0.36).lineTo(-s * 0.44, yOff - s * 0.36).stroke({ color: accent, width: 2.8 });
  } else if (sil === 'mage_staff') {
    g.moveTo(-s * 0.35, yOff + s * 0.42).lineTo(s * 0.32, yOff - s * 0.34).stroke({ color: 0xd97706, width: 3 });
    g.poly([s * 0.32, yOff - s * 0.50, s * 0.50, yOff - s * 0.28, s * 0.32, yOff - s * 0.08, s * 0.14, yOff - s * 0.28])
      .fill({ color: accent })
      .stroke({ color: 0xffffff, width: 1.2 });
  } else if (sil === 'archer') {
    g.arc(-s * 0.08, yOff, s * 0.44, -1.1, 1.1).stroke({ color: accent, width: 2.8 });
    g.moveTo(-s * 0.38, yOff).lineTo(s * 0.48, yOff).stroke({ color: 0xfef08a, width: 2.2 });
  } else if (sil === 'gunner') {
    g.roundRect(-s * 0.42, yOff - s * 0.15, s * 0.72, s * 0.28, 3).fill({ color: 0x334155 }).stroke({ color: accent, width: 1.6 });
    g.rect(s * 0.28, yOff - s * 0.08, s * 0.25, s * 0.14).fill({ color: accent });
  } else if (sil === 'assassin_cloak') {
    g.poly([0, yOff - s * 0.46, s * 0.42, yOff + s * 0.38, -s * 0.42, yOff + s * 0.38])
      .fill({ color: 0x0f172a })
      .stroke({ color: accent, width: 1.8 });
    g.moveTo(-s * 0.16, yOff - s * 0.06).lineTo(-s * 0.04, yOff - s * 0.02).stroke({ color: accent, width: 2 });
    g.moveTo(s * 0.16, yOff - s * 0.06).lineTo(s * 0.04, yOff - s * 0.02).stroke({ color: accent, width: 2 });
  } else if (sil === 'mech_frame') {
    g.roundRect(-s * 0.40, yOff - s * 0.36, s * 0.80, s * 0.72, 4).fill({ color: 0x334155 }).stroke({ color: accent, width: 2 });
    g.circle(0, yOff, s * 0.22).fill({ color: accent });
  } else if (sil === 'priest_orb') {
    g.circle(0, yOff - s * 0.04, s * 0.30).fill({ color: accent, alpha: 0.9 }).stroke({ color: 0xffffff, width: 1.6 });
    g.circle(0, yOff - s * 0.04, s * 0.46).stroke({ color: accent, width: 1.2, alpha: 0.65 });
  } else if (sil === 'necro_crown') {
    g.poly([-s * 0.42, yOff + s * 0.14, -s * 0.32, yOff - s * 0.32, -s * 0.10, yOff - s * 0.05, 0, yOff - s * 0.42, s * 0.10, yOff - s * 0.05, s * 0.32, yOff - s * 0.32, s * 0.42, yOff + s * 0.14])
      .fill({ color: accent })
      .stroke({ color: 0x0f172a, width: 1.4 });
  } else if (sil === 'alchemist') {
    g.poly([-s * 0.14, yOff - s * 0.40, s * 0.14, yOff - s * 0.40, s * 0.38, yOff + s * 0.36, -s * 0.38, yOff + s * 0.36])
      .fill({ color: accent, alpha: 0.9 })
      .stroke({ color: 0xfef08a, width: 1.6 });
  } else {
    // beast_brawler
    g.poly([-s * 0.42, yOff - s * 0.10, -s * 0.24, yOff - s * 0.42, 0, yOff - s * 0.18, s * 0.24, yOff - s * 0.42, s * 0.42, yOff - s * 0.10, s * 0.34, yOff + s * 0.36, -s * 0.34, yOff + s * 0.36])
      .fill({ color: secondary })
      .stroke({ color: accent, width: 1.8 });
  }

  // HP + Shield + Mana Bars above sprite
  const barW = s * 1.95;
  const barH = 5.5;
  const barY = -s * 1.18;
  g.rect(-barW / 2, barY, barW, barH).fill({ color: 0x05080f, alpha: 0.9 });
  const clampedHp = Math.max(0, Math.min(1, spec.hpRatio));
  const hpFillCol = spec.team === 0 ? 0x10b981 : 0xf43f5e;
  if (clampedHp > 0) {
    g.rect(-barW / 2 + 0.5, barY + 0.5, (barW - 1) * clampedHp, barH - 1).fill({ color: hpFillCol });
  }
  if (spec.shieldRatio > 0) {
    const sw = Math.min(barW - 1, (barW - 1) * spec.shieldRatio);
    g.rect(-barW / 2 + 0.5, barY + 0.5, sw, 2.2).fill({ color: 0xf8fafc, alpha: 0.92 });
  }
  // Mana Bar
  g.rect(-barW / 2, barY + barH + 1, barW, 3).fill({ color: 0x05080f, alpha: 0.85 });
  const clampedMana = Math.max(0, Math.min(1, spec.manaRatio));
  if (clampedMana > 0) {
    g.rect(-barW / 2 + 0.5, barY + barH + 1.5, (barW - 1) * clampedMana, 2).fill({ color: 0x38bdf8 });
  }

  // Equipped item pips at bottom edge
  if (spec.items.length > 0) {
    const pipSize = 6.5;
    const totalPipW = spec.items.length * (pipSize + 2) - 2;
    for (let i = 0; i < spec.items.length; i++) {
      const it = ITEM_BY_ID[spec.items[i]];
      const px = -totalPipW / 2 + i * (pipSize + 2);
      const py = s * 0.48;
      g.roundRect(px, py, pipSize, pipSize, 1.5)
        .fill({ color: hexColorNum(it?.color, 0xe5b857) })
        .stroke({ color: 0x05080f, width: 1 });
    }
  }

  // Permanent growth golden badge
  if (spec.hasGrowth && (spec.growthBonus ?? 0) > 0) {
    g.circle(s * 0.72, -s * 0.56, 6).fill({ color: 0xf59e0b }).stroke({ color: 0xfef08a, width: 1.2 });
  }

  container.addChild(g);

  // Star emblem text above HP bar
  const starTxt = new Text({
    text: spec.isSummon ? (spec.constructType ? '械' : '召') : '★'.repeat(spec.star),
    style: new TextStyle({
      fontSize: Math.max(9, Math.round(radius * 0.28)),
      fontWeight: '900',
      fill: spec.star === 3 ? '#fde047' : spec.star === 2 ? '#e2e8f0' : '#f59e0b',
      stroke: { color: '#05080f', width: 3 },
    }),
  });
  starTxt.anchor.set(0.5, 1);
  starTxt.position.set(0, barY - 1);
  container.addChild(starTxt);

  // Compact champion name label underneath
  const nameTxt = new Text({
    text: spec.name,
    style: new TextStyle({
      fontSize: Math.max(9, Math.round(radius * 0.26)),
      fontWeight: '700',
      fill: '#f1f5f9',
      stroke: { color: '#05080f', width: 2.8 },
    }),
  });
  nameTxt.anchor.set(0.5, 0);
  nameTxt.position.set(0, s * 0.78);
  container.addChild(nameTxt);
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
  color: number;
  text?: string;
  radius?: number;
  isCrit?: boolean;
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = (props) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [size, setSize] = useState({ width: 760, height: 480 });
  const hoverHexRef = useRef<{ row: number; col: number } | null>(null);
  const draggingUnitRef = useRef<{ instanceId: string; px: number; py: number } | null>(null);

  // Combat playback state refs
  const combatTimeRef = useRef(0);
  const eventCursorRef = useRef(0);
  const actorsRef = useRef<Map<string, LiveCombatActor>>(new Map());
  const vfxRef = useRef<ActiveVfx[]>([]);
  const overtimeRef = useRef(false);
  const completedSentRef = useRef(false);
  const lastCombatHashRef = useRef<string | null>(null);

  // Resize observer
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 50 && rect.height > 50) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Reset combat playback state whenever a new CombatResult arrives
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

    const layout = computeLayout(size.width, size.height);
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
  }, [props.mode, props.combatResult, size.width, size.height]);

  // Initialize PixiJS 8 Application + continuous render loop
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let destroyed = false;
    const app = new Application();

    const boardLayer = new Container();
    const unitLayer = new Container();
    const vfxLayer = new Container();

    const init = async () => {
      const rect = el.getBoundingClientRect();
      const initW = Math.max(320, Math.floor(rect.width || size.width));
      const initH = Math.max(260, Math.floor(rect.height || size.height));
      await app.init({
        width: initW,
        height: initH,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });
      if (destroyed) {
        app.destroy(true);
        return;
      }
      appRef.current = app;
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      app.canvas.style.display = 'block';
      el.innerHTML = '';
      el.appendChild(app.canvas);
      app.stage.addChild(boardLayer, unitLayer, vfxLayer);

      // Re-sync dimensions immediately in case ResizeObserver fired before app.init completed
      const postRect = el.getBoundingClientRect();
      if (postRect.width > 50 && postRect.height > 50) {
        const w = Math.floor(postRect.width);
        const h = Math.floor(postRect.height);
        app.renderer.resize(w, h);
        setSize({ width: w, height: h });
      }

      app.ticker.add((ticker) => {
        if (destroyed) return;
        const p = propsRef.current;
        const w = app.renderer.width / app.renderer.resolution;
        const h = app.renderer.height / app.renderer.resolution;
        const layout = computeLayout(w, h);

        // 1. Advance combat timeline if in combat mode
        if (p.mode === 'combat' && p.combatResult) {
          const cr = p.combatResult;
          if (!p.combatPaused) {
            const dtSec = (ticker.deltaMS / 1000) * (p.combatSpeed ?? 1);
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
                  color: actor.snap.team === 0 ? 0xfde047 : 0xfb7185,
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
                color: actor.snap.team === 0 ? 0x38bdf8 : 0xf43f5e,
              });
            } else if (ev.kind === 'damage' && target && ev.amount) {
              let dmg = ev.amount;
              if (target.shield > 0) {
                const abs = Math.min(target.shield, dmg);
                target.shield -= abs;
                dmg -= abs;
              }
              target.hp = Math.max(0, target.hp - dmg);
              const col = ev.damageType === 'true' ? 0xf8fafc : ev.damageType === 'magic' ? 0x38bdf8 : 0xfb923c;
              vfxRef.current.push({
                kind: 'float_text',
                startT: ev.t,
                endT: ev.t + 0.65,
                x0: target.x + (Math.sin(ev.t * 37) * 10),
                y0: target.y - layout.radius * 0.7,
                color: ev.isCrit ? 0xfde047 : col,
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
                color: 0x34d399,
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
                  color: 0xe2e8f0,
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
                color: ev.kind === 'trait_proc' ? 0xf59e0b : 0x38bdf8,
                radius: layout.radius * 1.45,
              });
              if (ev.label) {
                vfxRef.current.push({
                  kind: 'float_text',
                  startT: ev.t,
                  endT: ev.t + 0.75,
                  x0: cx,
                  y0: cy - layout.radius * 0.9,
                  color: 0xfde047,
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
                color: 0x818cf8,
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

          // Interpolate actor positions smoothly
          for (const a of actors.values()) {
            if (t < a.moveEndT && a.moveEndT > a.moveStartT) {
              const frac = Math.max(0, Math.min(1, (t - a.moveStartT) / (a.moveEndT - a.moveStartT)));
              a.x = a.fromX + (a.toX - a.fromX) * frac;
              a.y = a.fromY + (a.toY - a.fromY) * frac;
            } else if (a.moveEndT > 0) {
              a.x = a.toX;
              a.y = a.toY;
            }
          }

          if (t >= cr.durationSec + 0.55 && !completedSentRef.current) {
            completedSentRef.current = true;
            p.onCombatComplete?.();
          }
        }

        // 2. Render Hex Grid
        boardLayer.removeChildren();
        const gridG = new Graphics();
        const hover = hoverHexRef.current;

        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const { x, y } = hexCenter(layout, r, c);
            const isPlayerSide = r >= 4;
            const isHovered = hover && hover.row === r && hover.col === c;
            const fillCol = isPlayerSide ? 0x132238 : 0x1d172e;
            const strokeCol = isHovered
              ? 0xfde047
              : overtimeRef.current && p.mode === 'combat'
                ? 0xf43f5e
                : isPlayerSide
                  ? 0x38bdf8
                  : 0xa855f7;
            drawPointyHex(gridG, x, y, layout.radius - 2);
            gridG.fill({ color: fillCol, alpha: isHovered ? 0.92 : 0.72 });
            gridG.stroke({ color: strokeCol, width: isHovered ? 2.4 : 1.15, alpha: isHovered ? 0.95 : 0.38 });
          }
        }
        // Subtle midline divider between top 4 enemy rows and bottom 4 friendly rows
        const midY = (hexCenter(layout, 3, 0).y + hexCenter(layout, 4, 0).y) / 2;
        gridG.moveTo(layout.originX - layout.radius, midY)
          .lineTo(layout.originX + COLS * layout.hexW, midY)
          .stroke({ color: 0xe5b857, width: 1.5, alpha: 0.38 });

        boardLayer.addChild(gridG);

        // 3. Render Units
        unitLayer.removeChildren();
        if (p.mode === 'combat' && p.combatResult) {
          for (const a of actorsRef.current.values()) {
            if (!a.alive && !a.reviving) continue;
            const node = new Container();
            node.position.set(a.x, a.y);
            drawUnitSprite(
              node,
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
              layout.radius
            );
            unitLayer.addChild(node);
          }
        } else {
          // Planning / Sandbox mode: render enemy units (top 4 mirrored) & friendly units (bottom 4)
          for (const eu of p.enemyUnits ?? []) {
            const def = CHAMPION_BY_ID[eu.championId];
            if (!def) continue;
            const arenaR = 3 - eu.row;
            const arenaC = 6 - eu.col;
            const { x, y } = hexCenter(layout, arenaR, arenaC);
            const node = new Container();
            node.position.set(x, y);
            drawUnitSprite(
              node,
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
              layout.radius
            );
            unitLayer.addChild(node);
          }

          // Clockwork Forge Construct preview token when trait active
          if (p.showConstruct && p.constructChoice) {
            const cSpec = MECHANICAL_CONSTRUCTS[p.constructChoice.type];
            const { x, y } = hexCenter(layout, 4 + p.constructChoice.row, p.constructChoice.col);
            const node = new Container();
            node.position.set(x, y);
            drawUnitSprite(
              node,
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
              layout.radius
            );
            unitLayer.addChild(node);
          }

          for (const fu of p.friendlyUnits) {
            const def = CHAMPION_BY_ID[fu.championId];
            if (!def) continue;
            const drag = draggingUnitRef.current;
            const isDragged = drag && drag.instanceId === fu.instanceId;
            const pos = isDragged ? { x: drag.px, y: drag.py } : hexCenter(layout, 4 + fu.row, fu.col);
            const node = new Container();
            node.position.set(pos.x, pos.y);
            if (isDragged) node.scale.set(1.1);
            drawUnitSprite(
              node,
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
                hasGrowth: Boolean(fu.growth),
                growthBonus: fu.growth?.bonusValue,
              },
              layout.radius
            );
            unitLayer.addChild(node);
          }
        }

        // 4. Render Active Combat VFX
        vfxLayer.removeChildren();
        if (p.mode === 'combat' && vfxRef.current.length > 0) {
          const t = combatTimeRef.current;
          vfxRef.current = vfxRef.current.filter((v) => v.endT > t);
          const vfxG = new Graphics();

          for (const v of vfxRef.current) {
            const prog = Math.max(0, Math.min(1, (t - v.startT) / Math.max(0.05, v.endT - v.startT)));
            const alpha = 1 - prog;
            if (v.kind === 'slash' && v.x1 !== undefined && v.y1 !== undefined) {
              const mx = (v.x0 + v.x1) / 2;
              const my = (v.y0 + v.y1) / 2;
              vfxG.moveTo(v.x0, v.y0).lineTo(v.x1, v.y1).stroke({ color: v.color, width: 3 * alpha, alpha });
              vfxG.circle(mx, my, 8 * prog + 3).stroke({ color: 0xffffff, width: 1.5, alpha });
            } else if (v.kind === 'projectile' && v.x1 !== undefined && v.y1 !== undefined) {
              const px = v.x0 + (v.x1 - v.x0) * prog;
              const py = v.y0 + (v.y1 - v.y0) * prog;
              vfxG.circle(px, py, 5.5).fill({ color: v.color }).stroke({ color: 0xffffff, width: 1.5 });
            } else if (v.kind === 'ring') {
              const r = (v.radius ?? 40) * (0.35 + prog * 0.75);
              vfxG.circle(v.x0, v.y0, r).stroke({ color: v.color, width: 3 * alpha, alpha });
            } else if (v.kind === 'float_text' && v.text) {
              const txt = new Text({
                text: v.text,
                style: new TextStyle({
                  fontSize: v.isCrit ? 15 : 12,
                  fontWeight: '900',
                  fill: v.color,
                  stroke: { color: '#05080f', width: 3 },
                }),
              });
              txt.anchor.set(0.5);
              txt.position.set(v.x0, v.y0 - prog * 26);
              txt.alpha = alpha;
              vfxLayer.addChild(txt);
            }
          }
          vfxLayer.addChildAt(vfxG, 0);
        }
      });
    };

    init();
    return () => {
      destroyed = true;
      if (appRef.current) {
        appRef.current.destroy(true);
        appRef.current = null;
      }
    };
  }, []);

  // Resize renderer smoothly when container dimensions change
  useEffect(() => {
    if (appRef.current && size.width > 50 && size.height > 50) {
      appRef.current.renderer.resize(size.width, size.height);
    }
  }, [size.width, size.height]);

  const getRelativePoint = (e: React.PointerEvent | React.DragEvent) => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const getCurrentLayout = () => {
    const rect = hostRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 50 ? rect.width : size.width;
    const h = rect && rect.height > 50 ? rect.height : size.height;
    return computeLayout(w, h);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (props.mode === 'combat') return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    const layout = getCurrentLayout();
    const hex = pixelToNearestHex(layout, pt.x, pt.y);
    if (!hex) {
      props.onSelectUnit?.(null, 0);
      return;
    }

    // Check friendly unit hit (rows 4..7)
    if (hex.row >= 4) {
      const ownR = hex.row - 4;
      const fu = props.friendlyUnits.find((u) => u.row === ownR && u.col === hex.col);
      if (fu) {
        // If user selected an item in tray, clicking unit immediately equips it!
        if (props.selectedItemIndex !== null && props.selectedItemIndex !== undefined) {
          props.onDropItemOnUnit?.(props.selectedItemIndex, fu.instanceId);
          return;
        }
        props.onSelectUnit?.(fu, 0);
        if (props.allowDrag !== false) {
          draggingUnitRef.current = { instanceId: fu.instanceId, px: pt.x, py: pt.y };
        }
        return;
      }
    } else {
      // Enemy unit hit (rows 0..3)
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
    const layout = computeLayout(size.width, size.height);
    hoverHexRef.current = pixelToNearestHex(layout, pt.x, pt.y);
    if (draggingUnitRef.current) {
      draggingUnitRef.current.px = pt.x;
      draggingUnitRef.current.py = pt.y;
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const drag = draggingUnitRef.current;
    draggingUnitRef.current = null;
    if (!drag) return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    const layout = getCurrentLayout();
    const hex = pixelToNearestHex(layout, pt.x, pt.y);
    if (hex && hex.row >= 4) {
      props.onMoveUnit?.(drag.instanceId, hex.row - 4, hex.col);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (props.mode === 'combat') return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    const layout = getCurrentLayout();
    const hex = pixelToNearestHex(layout, pt.x, pt.y);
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
      ref={hostRef}
      className="arena-canvas-wrap"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        hoverHexRef.current = null;
        draggingUnitRef.current = null;
      }}
      onDragOver={(e) => {
        e.preventDefault();
        const pt = getRelativePoint(e);
        if (pt) hoverHexRef.current = pixelToNearestHex(getCurrentLayout(), pt.x, pt.y);
      }}
      onDrop={handleDrop}
    />
  );
};
