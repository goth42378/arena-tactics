import React from 'react';
import type { TraitId, UnitInstance } from '@arena/shared';
import {
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  TRAIT_BY_ID,
  combineComponents,
  getActiveBreakpoint,
  getSellValue,
  isComponent,
} from '@arena/content';
import { COST_COLORS } from '../state/settings';
import { ChampionArt } from './ChampionArt';

export type HoverPayload =
  | { kind: 'unit'; unit: UnitInstance; team: 0 | 1; isOwn: boolean; heldItemId?: string | null; x: number; y: number }
  | { kind: 'shop'; championId: string; x: number; y: number }
  | { kind: 'item'; itemId: string; x: number; y: number }
  | { kind: 'trait'; traitId: TraitId; count: number; x: number; y: number };

const STAR_HP_MULT: Record<1 | 2 | 3, number> = { 1: 1.0, 2: 1.8, 3: 3.24 };
const STAR_AD_MULT: Record<1 | 2 | 3, number> = { 1: 1.0, 2: 1.55, 3: 2.4 };

export function computeDisplayUnitStats(unit: UnitInstance) {
  const def = CHAMPION_BY_ID[unit.championId];
  if (!def) return null;
  let hp = Math.round(def.stats.hp * STAR_HP_MULT[unit.star]);
  let ad = Math.round(def.stats.ad * STAR_AD_MULT[unit.star]);
  let ap = 100;
  let as = def.stats.as;
  let armor = def.stats.armor;
  let mr = def.stats.mr;
  let startMana = def.stats.startMana;
  if (unit.growth?.kind === 'taiwei_pvp_survive_hp') hp += unit.growth.bonusValue;
  if (unit.growth?.kind === 'chiyu_takedown_ad') ad += unit.growth.bonusValue;

  let asBonus = 0;
  for (const iid of unit.items) {
    const it = ITEM_BY_ID[iid];
    if (!it) continue;
    if (it.stats.hp) hp += it.stats.hp;
    if (it.stats.ad) ad += it.stats.ad;
    if (it.stats.ap) ap += it.stats.ap;
    if (it.stats.as) asBonus += it.stats.as;
    if (it.stats.armor) armor += it.stats.armor;
    if (it.stats.mr) mr += it.stats.mr;
    if (it.stats.startMana) startMana += it.stats.startMana;
  }
  as = Number((as * (1 + asBonus)).toFixed(2));
  return { hp, ad, ap, as, armor, mr, startMana, maxMana: def.stats.maxMana, range: def.stats.range };
}

interface FloatingTooltipProps {
  payload: HoverPayload | null;
}

export const FloatingTooltip: React.FC<FloatingTooltipProps> = ({ payload }) => {
  if (!payload) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const cardW = 290;
  const estH = payload.kind === 'unit' ? 255 : payload.kind === 'trait' ? 210 : 175;

  let left = payload.x + 18;
  if (left + cardW > vw - 12) left = payload.x - cardW - 18;
  left = Math.max(10, Math.min(vw - cardW - 10, left));

  let top = payload.y - 20;
  if (top + estH > vh - 12) top = vh - estH - 12;
  top = Math.max(10, top);

  const style: React.CSSProperties = {
    position: 'fixed',
    left,
    top,
    width: cardW,
    zIndex: 95,
    pointerEvents: 'none',
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid var(--border-gold)',
    background: 'rgba(11, 17, 30, 0.96)',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.72)',
    fontSize: 12,
    lineHeight: 1.45,
  };

  if (payload.kind === 'unit') {
    const def = CHAMPION_BY_ID[payload.unit.championId];
    const stats = computeDisplayUnitStats(payload.unit);
    if (!def || !stats) return null;

    let combinePreview: string | null = null;
    if (payload.heldItemId && isComponent(payload.heldItemId)) {
      const existingComp = payload.unit.items.find((id) => isComponent(id));
      if (existingComp) {
        const crafted = combineComponents(existingComp, payload.heldItemId);
        if (crafted) combinePreview = `放入立即合成：${crafted.name}（${crafted.description}）`;
      }
    }

    return (
      <div style={{ ...style, borderColor: COST_COLORS[def.cost] }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <ChampionArt championId={def.id} size={40} star={payload.unit.star} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ color: '#fef08a', fontSize: 14 }}>
                {def.name} {'★'.repeat(payload.unit.star)}
              </b>
              <span style={{ color: COST_COLORS[def.cost], fontWeight: 800 }}>{def.cost}费</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--cyan)' }}>
              {TRAIT_BY_ID[def.faction]?.name} · {def.classes.map((c) => TRAIT_BY_ID[c]?.name).join('/')}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '3px 6px',
            padding: '5px 7px',
            borderRadius: 6,
            background: 'rgba(30, 41, 59, 0.65)',
            fontSize: 11,
            marginBottom: 6,
          }}
        >
          <span>生命 <b style={{ color: '#34d399' }}>{stats.hp}</b></span>
          <span>攻击 <b style={{ color: '#fb923c' }}>{stats.ad}</b></span>
          <span>攻速 <b>{stats.as}</b></span>
          <span>护甲 <b>{stats.armor}</b></span>
          <span>魔抗 <b>{stats.mr}</b></span>
          <span>蓝量 <b style={{ color: '#38bdf8' }}>{stats.startMana}/{stats.maxMana}</b></span>
        </div>

        <div style={{ fontSize: 11, color: '#cbd5e1', marginBottom: 5 }}>
          <b style={{ color: '#fde047' }}>{def.ability.name}：</b>
          {def.ability.description}
        </div>

        {payload.unit.growth && (
          <div style={{ fontSize: 11, color: '#fde047', background: 'rgba(245,158,11,0.16)', padding: '3px 6px', borderRadius: 5, marginBottom: 5 }}>
            单局成长：+{payload.unit.growth.bonusValue} / +{payload.unit.growth.maxBonus}（进度 {payload.unit.growth.progress}）
          </div>
        )}

        {payload.unit.items.length > 0 && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 5 }}>
            {payload.unit.items.map((iid, idx) => (
              <span key={`${iid}_${idx}`} className="pill" style={{ borderLeft: `3px solid ${ITEM_BY_ID[iid]?.color}` }}>
                {ITEM_BY_ID[iid]?.name ?? iid}
              </span>
            ))}
          </div>
        )}

        {combinePreview && (
          <div style={{ fontSize: 11, color: '#34d399', fontWeight: 700, marginBottom: 5 }}>{combinePreview}</div>
        )}

        <div style={{ fontSize: 10, color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)', paddingTop: 4 }}>
          {payload.isOwn
            ? `右键查看完整面板 · 拖拽换位 · W上下阵 · E出售(+${getSellValue(def.cost, payload.unit.star)}g)`
            : '右键固定查看该敌方棋子完整详情'}
        </div>
      </div>
    );
  }

  if (payload.kind === 'shop') {
    const def = CHAMPION_BY_ID[payload.championId];
    if (!def) return null;
    return (
      <div style={{ ...style, borderColor: COST_COLORS[def.cost] }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <b style={{ color: '#fef08a', fontSize: 14 }}>
            {def.name} · {def.title}
          </b>
          <span style={{ color: COST_COLORS[def.cost], fontWeight: 800 }}>{def.cost}费</span>
        </div>
        <div style={{ fontSize: 11, color: 'var(--cyan)', marginBottom: 5 }}>
          {TRAIT_BY_ID[def.faction]?.name} / {def.classes.map((c) => TRAIT_BY_ID[c]?.name).join('·')} · 射程 {def.stats.range}格
        </div>
        <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 5 }}>
          生命 {def.stats.hp} · 攻击 {def.stats.ad} · 攻速 {def.stats.as} · 双抗 {def.stats.armor}/{def.stats.mr} · 法力 {def.stats.startMana}/{def.stats.maxMana}
        </div>
        <div style={{ fontSize: 11, color: '#e2e8f0' }}>
          <b style={{ color: '#fde047' }}>{def.ability.name}：</b>
          {def.ability.description}
        </div>
        {def.permanentGrowth && (
          <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 4 }}>[永久成长] {def.permanentGrowth.description}</div>
        )}
      </div>
    );
  }

  if (payload.kind === 'item') {
    const it = ITEM_BY_ID[payload.itemId];
    if (!it) return null;
    return (
      <div style={{ ...style, borderColor: it.color }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <b style={{ color: '#fef08a', fontSize: 14 }}>{it.name}</b>
          <span className="pill">
            {it.kind === 'component' ? '基础散件' : it.kind === 'emblem' ? '羁绊纹章' : it.kind === 'consumable' ? '消耗品' : '合成成装'}
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#e2e8f0', marginBottom: 6 }}>{it.description}</div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)', paddingTop: 4 }}>
          左键拖拽至棋子或点击选中后点发光友军即可穿戴{it.kind === 'component' ? '（遇散件自动合成成装）' : ''}
        </div>
      </div>
    );
  }

  // Trait hover card
  const tr = TRAIT_BY_ID[payload.traitId];
  if (!tr) return null;
  const activeBp = getActiveBreakpoint(payload.traitId, payload.count);
  return (
    <div style={{ ...style, borderColor: tr.color }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <b style={{ color: tr.color, fontSize: 15 }}>{tr.name}</b>
        <span className="pill">当前 {payload.count}</span>
      </div>
      <div style={{ fontSize: 11, color: '#cbd5e1', marginBottom: 6 }}>{tr.description}</div>
      {tr.breakpoints.map((bp) => {
        const isCurrent = activeBp?.count === bp.count;
        return (
          <div
            key={bp.count}
            style={{
              fontSize: 11,
              padding: '2px 5px',
              borderRadius: 4,
              marginBottom: 2,
              background: isCurrent ? `${tr.color}28` : 'transparent',
              color: isCurrent ? '#fef08a' : '#94a3b8',
              fontWeight: isCurrent ? 700 : 400,
            }}
          >
            ({bp.count}) {bp.summary}
          </div>
        );
      })}
    </div>
  );
};
