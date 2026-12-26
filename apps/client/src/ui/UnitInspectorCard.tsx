import React from 'react';
import type { UnitInstance } from '@arena/shared';
import { CHAMPION_BY_ID, ITEM_BY_ID, TRAIT_BY_ID } from '@arena/content';
import { COST_COLORS } from '../state/settings';
import { ChampionArt } from './ChampionArt';
import { ItemIcon } from './ItemIcon';
import { computeDisplayUnitStats } from './FloatingTooltip';
import { ROLE_TAG_STYLE, getItemHumanGuide } from './itemTags';

interface UnitInspectorCardProps {
  unit: UnitInstance;
  team: 0 | 1;
  onClose: () => void;
}

/**
 * Reusable read-only Right-Click Unit Detail Card for Replay, AI Spectator & Sandbox modes.
 * Displays identical stats, ability, and full item details + role recommendations as solo play.
 */
export const UnitInspectorCard: React.FC<UnitInspectorCardProps> = ({ unit, team, onClose }) => {
  const def = CHAMPION_BY_ID[unit.championId];
  const stats = computeDisplayUnitStats(unit);
  if (!def || !stats) return null;

  return (
    <div
      className="panel unit-inspector"
      style={{
        width: 296,
        borderColor: team === 0 ? 'var(--cyan)' : 'var(--crimson)',
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
        <ChampionArt championId={def.id} size={46} star={unit.star} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, color: '#fef08a', fontSize: 14 }}>
            {def.name} {'★'.repeat(unit.star)}{' '}
            <span style={{ fontSize: 11, color: COST_COLORS[def.cost] }}>{def.cost}费</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--cyan)' }}>
            {TRAIT_BY_ID[def.faction]?.name} · {def.classes.map((c) => TRAIT_BY_ID[c]?.name).join('/')}
          </div>
          <div style={{ fontSize: 10, color: team === 0 ? '#7dd3fc' : '#fda4af' }}>
            {team === 0 ? '蓝方(下)' : '红方(上)'}
          </div>
        </div>
        <button className="btn btn-sm" onClick={onClose}>
          ×
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '3px 6px',
          padding: '5px 7px',
          borderRadius: 6,
          background: 'rgba(30, 41, 59, 0.72)',
          fontSize: 11,
          marginBottom: 6,
        }}
      >
        <span>生命 <b style={{ color: '#34d399' }}>{stats.hp}</b></span>
        <span>攻击 <b style={{ color: '#fb923c' }}>{stats.ad}</b></span>
        <span>攻速 <b>{stats.as}</b></span>
        <span>护甲 <b>{stats.armor}</b></span>
        <span>魔抗 <b>{stats.mr}</b></span>
        <span>射程 <b>{stats.range}格</b></span>
      </div>

      <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.45, marginBottom: 6 }}>
        <b style={{ color: '#fde047' }}>{def.ability.name}</b>（法力 {stats.startMana}/{stats.maxMana}）：
        {def.ability.description}
      </div>

      {unit.items.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {unit.items.map((iid, idx) => {
            const it = ITEM_BY_ID[iid];
            const guide = getItemHumanGuide(iid);
            return (
              <div
                key={`${iid}_${idx}`}
                style={{
                  fontSize: 10,
                  padding: '4px 6px',
                  borderRadius: 5,
                  background: 'rgba(15, 23, 42, 0.88)',
                  borderLeft: `3px solid ${it?.color ?? '#94a3b8'}`,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 6,
                }}
              >
                <ItemIcon itemId={iid} size={26} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginBottom: 1 }}>
                    <b style={{ color: '#fef08a' }}>{it?.name ?? iid}</b>
                    {guide.roles.slice(0, 2).map((r) => (
                      <span
                        key={r}
                        style={{
                          fontSize: 9,
                          padding: '0 4px',
                          borderRadius: 3,
                          color: ROLE_TAG_STYLE[r].color,
                          background: ROLE_TAG_STYLE[r].bg,
                        }}
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                  <div style={{ color: '#cbd5e1' }}>{it?.description}</div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>当前未穿戴装备</div>
      )}
    </div>
  );
};
