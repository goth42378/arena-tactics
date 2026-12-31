import React, { useEffect, useRef } from 'react';
import type { AuctionResult, CombatReplayEvent, CombatUnitSnapshot } from '@arena/shared';
import { getPixelSprite } from '@arena/art/pixelSprites';
import { getItemPixelSprite } from '@arena/art/itemSprites';
import { getSpriteCanvas, getSpriteWhiteFlashCanvas } from '@arena/art/spriteRenderer';
import type { StageCombatPairingData } from '../../shared/types';

interface Props {
  pairing: StageCombatPairingData | null;
  auctionResult: AuctionResult | null;
  roundKey: string;
  combatTimeSec: number;
  nameByPlayerId: Record<string, string>;
}

interface LiveUnitRenderState {
  uid: string;
  championId: string;
  name: string;
  team: 0 | 1;
  star: 1 | 2 | 3;
  cost: number;
  isSummon: boolean;
  constructType?: CombatUnitSnapshot['constructType'];
  items: string[];
  row: number;
  col: number;
  maxHp: number;
  hp: number;
  shield: number;
  maxMana: number;
  mana: number;
  alive: boolean;
  reviving: boolean;
  hitFlash: number; // 0..1
  castPulse: number; // 0..1
  lungeX: number;
  lungeY: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  isCrit: boolean;
}

interface ActiveProjectile {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  color: string;
}

interface ActiveVfxRing {
  x: number;
  y: number;
  progress: number;
  color: string;
  label?: string;
}

function hexCenter(
  row: number,
  col: number,
  boardX: number,
  boardY: number,
  hexR: number
): { x: number; y: number } {
  const hexW = Math.sqrt(3) * hexR;
  const rowStep = hexR * 1.52;
  const offsetX = row % 2 === 1 ? hexW * 0.5 : 0;
  return {
    x: boardX + col * hexW + offsetX + hexW * 0.5,
    y: boardY + row * rowStep + hexR,
  };
}

function drawHexPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    const px = cx + r * Math.cos(angle);
    const py = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function reconstructCombatFrame(
  pairing: StageCombatPairingData,
  tSec: number,
  boardX: number,
  boardY: number,
  hexR: number
): {
  units: LiveUnitRenderState[];
  floats: FloatingText[];
  projectiles: ActiveProjectile[];
  vfxRings: ActiveVfxRing[];
  overtime: boolean;
} {
  const map = new Map<string, LiveUnitRenderState>();
  for (const u of pairing.initialUnits) {
    map.set(u.uid, {
      uid: u.uid,
      championId: u.championId,
      name: u.name,
      team: u.team,
      star: u.star,
      cost: u.cost,
      isSummon: u.isSummon,
      constructType: u.constructType,
      items: [...u.items],
      row: u.row,
      col: u.col,
      maxHp: u.maxHp,
      hp: u.hp,
      shield: u.shield,
      maxMana: u.maxMana,
      mana: u.mana,
      alive: true,
      reviving: false,
      hitFlash: 0,
      castPulse: 0,
      lungeX: 0,
      lungeY: 0,
    });
  }

  const floats: FloatingText[] = [];
  const projectiles: ActiveProjectile[] = [];
  const vfxRings: ActiveVfxRing[] = [];
  let overtime = false;

  const events: CombatReplayEvent[] = pairing.events ?? [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.t > tSec) break;
    const age = tSec - ev.t;

    if (ev.kind === 'overtime') {
      overtime = true;
    } else if (ev.kind === 'move' && ev.actorUid && ev.toRow !== undefined && ev.toCol !== undefined) {
      const u = map.get(ev.actorUid);
      if (u) {
        const moveDur = 0.25;
        if (age < moveDur && ev.fromRow !== undefined && ev.fromCol !== undefined) {
          const frac = Math.max(0, Math.min(1, age / moveDur));
          u.row = ev.fromRow + (ev.toRow - ev.fromRow) * frac;
          u.col = ev.fromCol + (ev.toCol - ev.fromCol) * frac;
        } else {
          u.row = ev.toRow;
          u.col = ev.toCol;
        }
      }
    } else if (ev.kind === 'damage' && ev.targetUid) {
      const target = map.get(ev.targetUid);
      const dmg = ev.amount ?? 0;
      if (target) {
        if (target.shield > 0) {
          const absorbed = Math.min(target.shield, dmg);
          target.shield -= absorbed;
          target.hp = Math.max(0, target.hp - (dmg - absorbed));
        } else {
          target.hp = Math.max(0, target.hp - dmg);
        }
        target.mana = Math.min(target.maxMana, target.mana + 5);
        if (age < 0.18) target.hitFlash = Math.max(target.hitFlash, 1 - age / 0.18);
        if (age < 0.85 && dmg >= 25) {
          const pos = hexCenter(target.row, target.col, boardX, boardY, hexR);
          const color =
            ev.damageType === 'magic'
              ? '#67e8f9'
              : ev.damageType === 'true'
              ? '#fef08a'
              : ev.isCrit
              ? '#fb923c'
              : '#f8fafc';
          floats.push({
            x: pos.x + ((i % 5) - 2) * 8,
            y: pos.y - hexR * 0.65 - age * 34,
            text: `${ev.isCrit ? '暴!' : ''}${Math.round(dmg)}`,
            color,
            age,
            isCrit: Boolean(ev.isCrit),
          });
        }
      }
    } else if (ev.kind === 'heal' && ev.targetUid) {
      const target = map.get(ev.targetUid);
      const amt = ev.amount ?? 0;
      if (target) {
        target.hp = Math.min(target.maxHp, target.hp + amt);
        if (age < 0.8 && amt >= 40) {
          const pos = hexCenter(target.row, target.col, boardX, boardY, hexR);
          floats.push({
            x: pos.x,
            y: pos.y - hexR * 0.7 - age * 28,
            text: `+${Math.round(amt)}`,
            color: '#34d399',
            age,
            isCrit: false,
          });
        }
      }
    } else if (ev.kind === 'shield' && ev.targetUid) {
      const target = map.get(ev.targetUid);
      if (target) {
        target.shield += ev.amount ?? 0;
        if (age < 0.55) {
          const pos = hexCenter(target.row, target.col, boardX, boardY, hexR);
          vfxRings.push({ x: pos.x, y: pos.y, progress: age / 0.55, color: '#38bdf8' });
        }
      }
    } else if (ev.kind === 'attack' && ev.actorUid) {
      const actor = map.get(ev.actorUid);
      const target = ev.targetUid ? map.get(ev.targetUid) : undefined;
      if (actor) {
        actor.mana = Math.min(actor.maxMana, actor.mana + 10);
        if (age < 0.22 && target) {
          const pA = hexCenter(actor.row, actor.col, boardX, boardY, hexR);
          const pT = hexCenter(target.row, target.col, boardX, boardY, hexR);
          const dx = pT.x - pA.x;
          const dy = pT.y - pA.y;
          const len = Math.hypot(dx, dy) || 1;
          const swing = Math.sin((age / 0.22) * Math.PI);
          actor.lungeX = (dx / len) * hexR * 0.32 * swing;
          actor.lungeY = (dy / len) * hexR * 0.32 * swing;
          if (len > hexR * 2.2) {
            projectiles.push({
              fromX: pA.x,
              fromY: pA.y,
              toX: pT.x,
              toY: pT.y,
              progress: age / 0.22,
              color: actor.team === 0 ? '#f59e0b' : '#2dd4bf',
            });
          }
        }
      }
    } else if (ev.kind === 'cast' && ev.actorUid) {
      const actor = map.get(ev.actorUid);
      if (actor) {
        actor.mana = 0;
        if (age < 0.65) {
          actor.castPulse = Math.max(actor.castPulse, 1 - age / 0.65);
          const pos = hexCenter(actor.row, actor.col, boardX, boardY, hexR);
          vfxRings.push({
            x: pos.x,
            y: pos.y,
            progress: age / 0.65,
            color: actor.cost >= 5 ? '#facc15' : actor.team === 0 ? '#fb7185' : '#2dd4bf',
            label: age < 0.55 ? ev.label : undefined,
          });
        }
      }
    } else if (ev.kind === 'death' && ev.targetUid) {
      const u = map.get(ev.targetUid);
      if (u) {
        u.hp = 0;
        u.shield = 0;
        u.alive = false;
      }
    } else if (ev.kind === 'revive_start' && ev.targetUid) {
      const u = map.get(ev.targetUid);
      if (u) u.reviving = true;
    } else if (ev.kind === 'revive_complete' && ev.targetUid) {
      const u = map.get(ev.targetUid);
      if (u) {
        u.reviving = false;
        u.alive = true;
        u.hp = Math.round(u.maxHp * 0.55);
      }
    } else if (ev.kind === 'summon' && ev.targetUid) {
      if (!map.has(ev.targetUid)) {
        map.set(ev.targetUid, {
          uid: ev.targetUid,
          championId: 'bone_wall',
          name: ev.label || '机关造物',
          team: (ev.extra?.team === 1 ? 1 : 0) as 0 | 1,
          star: 1,
          cost: 2,
          isSummon: true,
          row: ev.toRow ?? 3,
          col: ev.toCol ?? 3,
          maxHp: ev.amount ?? 900,
          hp: ev.amount ?? 900,
          shield: 0,
          maxMana: 100,
          mana: 0,
          items: [],
          alive: true,
          reviving: false,
          hitFlash: 0,
          castPulse: 0,
          lungeX: 0,
          lungeY: 0,
        });
      }
    }
  }

  return {
    units: [...map.values()].sort((a, b) => a.row - b.row),
    floats,
    projectiles,
    vfxRings,
    overtime,
  };
}

function drawAuctionShowcase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  auction: AuctionResult,
  nameByPlayerId: Record<string, string>
): void {
  // Dramatic Imperial Auction Hall backdrop
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, w * 0.65);
  grad.addColorStop(0, '#2a1f16');
  grad.addColorStop(0.6, '#141722');
  grad.addColorStop(1, '#090c12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#e6b450';
  ctx.font = `700 ${Math.round(Math.min(w, h) * 0.052)}px "Noto Serif SC", serif`;
  ctx.fillText(`🔨 ${auction.roundKey} 暗标次价公共拍卖行`, w * 0.5, h * 0.13);

  ctx.fillStyle = '#a7b1c2';
  ctx.font = `500 ${Math.round(Math.min(w, h) * 0.024)}px "Microsoft YaHei UI", sans-serif`;
  ctx.fillText('密封竞价 · 胜者按次高价付款 · 低血享逆风抵扣券', w * 0.5, h * 0.185);

  const lots = auction.lots.slice(0, 4);
  const cols = w >= h ? 2 : 1;
  const rows = Math.ceil(lots.length / cols);
  const padX = w * 0.06;
  const padTop = h * 0.23;
  const gap = 16;
  const cardW = (w - padX * 2 - gap * (cols - 1)) / cols;
  const cardH = Math.min((h - padTop - h * 0.08 - gap * (rows - 1)) / rows, h * 0.34);

  lots.forEach((lr, idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x = padX + c * (cardW + gap);
    const y = padTop + r * (cardH + gap);

    ctx.fillStyle = lr.bids.length >= 4 ? 'rgba(229, 83, 75, 0.15)' : 'rgba(21, 28, 42, 0.92)';
    ctx.strokeStyle = lr.bids.length >= 4 ? '#e5534b' : 'rgba(230, 180, 80, 0.45)';
    ctx.lineWidth = lr.bids.length >= 4 ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3efe6';
    ctx.font = `700 ${Math.round(cardH * 0.17)}px "Noto Serif SC", serif`;
    ctx.fillText(lr.lot.name, x + 16, y + cardH * 0.27);

    // Bidder badge
    ctx.fillStyle = lr.bids.length >= 4 ? '#e5534b' : '#2dd4bf';
    ctx.font = `700 ${Math.round(cardH * 0.12)}px "Microsoft YaHei UI", sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(`${lr.bids.length} 家出价`, x + cardW - 16, y + cardH * 0.25);

    ctx.textAlign = 'left';
    if (lr.unsold || !lr.winnerId) {
      ctx.fillStyle = '#6f7c91';
      ctx.font = `600 ${Math.round(cardH * 0.14)}px "Microsoft YaHei UI", sans-serif`;
      ctx.fillText('流拍（无人出价）', x + 16, y + cardH * 0.56);
    } else {
      const winnerName = nameByPlayerId[lr.winnerId] ?? lr.winnerName ?? lr.winnerId;
      ctx.fillStyle = '#e6b450';
      ctx.font = `700 ${Math.round(cardH * 0.15)}px "Microsoft YaHei UI", sans-serif`;
      ctx.fillText(`🏆 得主：${winnerName}`, x + 16, y + cardH * 0.54);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = `500 ${Math.round(cardH * 0.12)}px "JetBrains Mono", monospace`;
      const saved = lr.winningBid - lr.paidPrice;
      ctx.fillText(
        `成交 ${lr.paidPrice}g (原标 ${lr.winningBid}g${lr.voucherUsed > 0 ? ` · 券-${lr.voucherUsed}g` : ''}${
          saved >= 4 ? ` · 省${saved}g` : ''
        })`,
        x + 16,
        y + cardH * 0.77
      );
    }
  });
}

export const BroadcastCanvas: React.FC<Props> = ({
  pairing,
  auctionResult,
  roundKey,
  combatTimeSec,
  nameByPlayerId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const w = Math.max(320, Math.floor(parent.clientWidth));
    const h = Math.max(240, Math.floor(parent.clientHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Auction round visual mode
    if (auctionResult && !pairing) {
      drawAuctionShowcase(ctx, w, h, auctionResult, nameByPlayerId);
      ctx.restore();
      return;
    }

    // Background Temple Arena Floor
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
    bg.addColorStop(0, '#192438');
    bg.addColorStop(0.58, '#0f1624');
    bg.addColorStop(1, '#080b12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Compute responsive 8 rows x 7 cols hex geometry
    const maxHexByW = (w * 0.88) / (7.5 * Math.sqrt(3));
    const maxHexByH = (h * 0.84) / (8 * 1.52 + 0.6);
    const hexR = Math.max(16, Math.min(maxHexByW, maxHexByH));
    const hexW = Math.sqrt(3) * hexR;
    const totalW = 7.5 * hexW;
    const totalH = (8 * 1.52 + 0.5) * hexR;
    const boardX = (w - totalW) * 0.5;
    const boardY = (h - totalH) * 0.5 + 4;

    // Subtle sacred center rune circle
    ctx.save();
    ctx.strokeStyle = 'rgba(230, 180, 80, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w * 0.5, boardY + totalH * 0.5, hexR * 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Draw 8x7 Hex Grid
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 7; col++) {
        const { x, y } = hexCenter(row, col, boardX, boardY, hexR);
        drawHexPolygon(ctx, x, y, hexR * 0.94);
        ctx.fillStyle = row < 4 ? 'rgba(13, 148, 136, 0.085)' : 'rgba(229, 83, 75, 0.085)';
        ctx.fill();
        ctx.strokeStyle = row < 4 ? 'rgba(45, 212, 191, 0.22)' : 'rgba(230, 180, 80, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Midline divider between Team 1 (top) and Team 0 (bottom)
    const midY = boardY + 4 * hexR * 1.52 - hexR * 0.25;
    ctx.strokeStyle = 'rgba(230, 180, 80, 0.28)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(boardX, midY);
    ctx.lineTo(boardX + totalW, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!pairing) {
      ctx.fillStyle = '#a7b1c2';
      ctx.textAlign = 'center';
      ctx.font = '600 16px "Microsoft YaHei UI", sans-serif';
      ctx.fillText(`等待载入 ${roundKey} 对战数据...`, w * 0.5, h * 0.5);
      ctx.restore();
      return;
    }

    const frame = reconstructCombatFrame(pairing, combatTimeSec, boardX, boardY, hexR);

    // Overtime pulsing border aura
    if (frame.overtime) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.88)';
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - 74, 10, 148, 26, 999);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = '700 12px "Microsoft YaHei UI", sans-serif';
      ctx.fillText('⚡ 加时增伤开启', w * 0.5, 27);
    }

    // Draw VFX Rings behind/around units
    for (const ring of frame.vfxRings) {
      const radius = hexR * (0.6 + ring.progress * 2.1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - ring.progress);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (ring.label) {
        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'center';
        ctx.font = '700 12px "Noto Serif SC", serif';
        ctx.fillText(ring.label, ring.x, ring.y - hexR * 1.15);
      }
      ctx.restore();
    }

    // Draw Combat Units with Authentic 16x16 Pixel-Art Sprites + Item Icons
    for (const u of frame.units) {
      if (!u.alive && !u.reviving) continue;
      const basePos = hexCenter(u.row, u.col, boardX, boardY, hexR);
      const cx = basePos.x + u.lungeX;
      const cy = basePos.y + u.lungeY;

      // Pedestal ring (Team 0 = cinnabar-gold bottom, Team 1 = jade-cyan top)
      ctx.save();
      ctx.globalAlpha = u.reviving ? 0.45 : 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy + hexR * 0.34, hexR * 0.62, hexR * 0.28, 0, 0, Math.PI * 2);
      ctx.fillStyle = u.team === 0 ? 'rgba(229, 83, 75, 0.35)' : 'rgba(45, 212, 191, 0.35)';
      ctx.fill();
      ctx.strokeStyle = u.star === 3 ? '#facc15' : u.team === 0 ? '#f87171' : '#5eead4';
      ctx.lineWidth = u.star === 3 ? 2.6 : 1.5;
      ctx.stroke();

      // 3-star or 5-cost golden halo
      if (u.star === 3 || u.cost >= 5) {
        ctx.beginPath();
        ctx.arc(cx, cy - 2, hexR * 0.72, 0, Math.PI * 2);
        ctx.strokeStyle = u.star === 3 ? 'rgba(250, 204, 21, 0.75)' : 'rgba(230, 180, 80, 0.42)';
        ctx.lineWidth = u.star === 3 ? 2 : 1.2;
        ctx.stroke();
      }

      // Draw crisp pixel-art sprite
      const { key, def } = getPixelSprite(u.championId, u.constructType, u.isSummon);
      const spriteCanvas = u.hitFlash > 0.35 ? getSpriteWhiteFlashCanvas(key, def) : getSpriteCanvas(key, def);
      const spriteSize = Math.round(hexR * (u.star === 3 ? 1.48 : u.star === 2 ? 1.32 : 1.18));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spriteCanvas, cx - spriteSize * 0.5, cy - spriteSize * 0.58, spriteSize, spriteSize);

      // Draw equipped 16x16 pixel item icons under pedestal
      if (u.items.length > 0) {
        const iconSize = Math.max(10, Math.round(hexR * 0.36));
        const totalItemW = u.items.length * (iconSize + 2) - 2;
        u.items.slice(0, 3).forEach((itemId, idx) => {
          const itemSp = getItemPixelSprite(itemId);
          const ic = getSpriteCanvas(itemSp.key, itemSp.def);
          const ix = cx - totalItemW * 0.5 + idx * (iconSize + 2);
          const iy = cy + hexR * 0.36;
          ctx.fillStyle = 'rgba(8, 11, 18, 0.85)';
          ctx.fillRect(ix - 1, iy - 1, iconSize + 2, iconSize + 2);
          ctx.drawImage(ic, ix, iy, iconSize, iconSize);
        });
      }

      // HP / Shield / Mana Bars above unit
      const barW = hexR * 1.45;
      const barH = 6;
      const bx = cx - barW * 0.5;
      const by = cy - spriteSize * 0.58 - 11;

      ctx.fillStyle = 'rgba(6, 9, 15, 0.92)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 5);

      const hpFrac = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
      ctx.fillStyle = u.team === 0 ? '#ef4444' : '#14b8a6';
      ctx.fillRect(bx, by, barW * hpFrac, barH);

      if (u.shield > 0) {
        const shFrac = Math.min(1, u.shield / Math.max(1, u.maxHp));
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(bx + barW * Math.max(0, hpFrac - shFrac * 0.3), by, barW * shFrac * 0.65, barH);
      }

      const manaFrac = Math.max(0, Math.min(1, u.mana / Math.max(1, u.maxMana)));
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx, by + barH + 1, barW * manaFrac, 2.5);

      // Stars & short hero name
      const stars = '★'.repeat(u.star);
      ctx.textAlign = 'center';
      ctx.font = `700 ${Math.max(9, Math.round(hexR * 0.27))}px "Microsoft YaHei UI", sans-serif`;
      ctx.fillStyle = u.star === 3 ? '#facc15' : u.star === 2 ? '#e2e8f0' : '#cbd5e1';
      ctx.fillText(`${stars}${u.name}`, cx, by - 3);
      ctx.restore();
    }

    // Draw Projectiles
    for (const p of frame.projectiles) {
      const px = p.fromX + (p.toX - p.fromX) * p.progress;
      const py = p.fromY + (p.toY - p.fromY) * p.progress;
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(
        p.fromX + (p.toX - p.fromX) * Math.max(0, p.progress - 0.25),
        p.fromY + (p.toY - p.fromY) * Math.max(0, p.progress - 0.25)
      );
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Floating Damage / Crit / Heal numbers
    for (const fl of frame.floats) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - fl.age / 0.85);
      ctx.textAlign = 'center';
      ctx.font = `800 ${fl.isCrit ? 15 : 12}px "JetBrains Mono", monospace`;
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3;
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }

    // Combat Clock Pill (bottom-right of canvas)
    ctx.fillStyle = 'rgba(9, 13, 21, 0.84)';
    ctx.beginPath();
    ctx.roundRect(w - 118, h - 34, 106, 24, 999);
    ctx.fill();
    ctx.strokeStyle = 'rgba(230, 180, 80, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e6b450';
    ctx.textAlign = 'center';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText(
      `⏱ ${Math.min(combatTimeSec, pairing.durationSec).toFixed(1)}s / ${pairing.durationSec.toFixed(1)}s`,
      w - 65,
      h - 18
    );

    ctx.restore();
  }, [pairing, auctionResult, roundKey, combatTimeSec, nameByPlayerId]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  );
};
