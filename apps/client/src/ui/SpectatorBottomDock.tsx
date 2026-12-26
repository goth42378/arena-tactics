import React, { useMemo } from 'react';
import type { PlayerStateInternal, UnitInstance } from '@arena/shared';
import { CHAMPION_BY_ID } from '@arena/content';
import type { RecordedActionEntry } from '@arena/game-core';
import { COST_COLORS } from '../state/settings';
import { ChampionArt } from './ChampionArt';
import { ItemIcon } from './ItemIcon';
import type { HoverPayload } from './FloatingTooltip';

interface SpectatorBottomDockProps {
  player: PlayerStateInternal | null;
  roundKey: string;
  roundActions: RecordedActionEntry[];
  phaseLabel?: string;
  onHover: (payload: HoverPayload | null) => void;
  onInspectUnit?: (unit: UnitInstance) => void;
}

function actionStyle(type: RecordedActionEntry['action']['type']): { badge: string; color: string; bg: string } {
  switch (type) {
    case 'BUY_SHOP':
      return { badge: '买', color: '#6ee7b7', bg: 'rgba(16,185,129,0.16)' };
    case 'REFRESH_SHOP':
      return { badge: '刷', color: '#fde047', bg: 'rgba(234,179,8,0.16)' };
    case 'BUY_XP':
      return { badge: '经', color: '#7dd3fc', bg: 'rgba(56,189,248,0.16)' };
    case 'SELL_UNIT':
      return { badge: '卖', color: '#fda4af', bg: 'rgba(244,63,94,0.16)' };
    case 'EQUIP_ITEM':
    case 'COMBINE_ITEMS':
    case 'USE_CONSUMABLE':
      return { badge: '装', color: '#d8b4fe', bg: 'rgba(168,85,247,0.16)' };
    case 'CHOOSE_AUGMENT':
      return { badge: '符', color: '#fef08a', bg: 'rgba(250,204,21,0.18)' };
    case 'SUBMIT_AUCTION_BID':
      return { badge: '拍', color: '#e9d5ff', bg: 'rgba(168,85,247,0.18)' };
    case 'REDEEM_MERCHANT':
      return { badge: '兑', color: '#fde047', bg: 'rgba(245,158,11,0.18)' };
    default:
      return { badge: '位', color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' };
  }
}

function fallbackSummary(entry: RecordedActionEntry): string {
  if (entry.summary) return entry.summary;
  const a = entry.action;
  switch (a.type) {
    case 'BUY_SHOP':
      return `买牌 (商店#${a.slotIndex + 1})`;
    case 'REFRESH_SHOP':
      return '刷新商店';
    case 'BUY_XP':
      return '购买经验 (-4g)';
    case 'SELL_UNIT':
      return '出售棋子';
    case 'EQUIP_ITEM':
      return '穿戴装备';
    case 'COMBINE_ITEMS':
      return '合成成装';
    case 'CHOOSE_AUGMENT':
      return `选择符文: ${a.augmentId}`;
    case 'SUBMIT_AUCTION_BID':
      return a.lotIndex === null ? '拍卖放弃' : `拍卖拍品#${a.lotIndex + 1} (${a.amount}g)`;
    default:
      return a.type;
  }
}

export const SpectatorBottomDock: React.FC<SpectatorBottomDockProps> = ({
  player,
  roundKey,
  roundActions,
  phaseLabel,
  onHover,
  onInspectUnit,
}) => {
  const playerActions = useMemo(() => {
    if (!player) return [];
    return roundActions.filter((e) => e.playerId === player.playerId && e.action.type !== 'SET_READY');
  }, [player, roundActions]);

  const counts = useMemo(() => {
    let buy = 0;
    let roll = 0;
    let xp = 0;
    let equip = 0;
    for (const e of playerActions) {
      if (e.action.type === 'BUY_SHOP') buy++;
      else if (e.action.type === 'REFRESH_SHOP') roll++;
      else if (e.action.type === 'BUY_XP') xp++;
      else if (e.action.type === 'EQUIP_ITEM' || e.action.type === 'COMBINE_ITEMS') equip++;
    }
    return { buy, roll, xp, equip };
  }, [playerActions]);

  if (!player) return null;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '305px minmax(0, 1fr) 216px',
        gap: 6,
        height: 132,
        minHeight: 132,
      }}
    >
      {/* Left: This-Round AI Purchase & Economy Action Log */}
      <div className="panel" style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--gold)',
            borderBottom: '1px solid rgba(229,184,87,0.22)',
            paddingBottom: 3,
            marginBottom: 4,
            flexShrink: 0,
          }}
        >
          <span>
            回合 {roundKey} 操作实况 {phaseLabel ? `· ${phaseLabel}` : ''}
          </span>
          <span style={{ fontSize: 10, color: '#a7f3d0', fontWeight: 600 }}>
            买{counts.buy} 刷{counts.roll} 经{counts.xp} 装{counts.equip}
          </span>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
          {playerActions.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', margin: 'auto 0' }}>
              本回合该视角未执行买牌/刷店操作（存钱吃息中）
            </div>
          ) : (
            playerActions.map((entry) => {
              const st = actionStyle(entry.action.type);
              const text = fallbackSummary(entry);
              const isStarUp = text.includes('★') && text.includes('升星');
              return (
                <div
                  key={entry.seq}
                  style={{
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 11,
                    lineHeight: 1.35,
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: isStarUp ? 'rgba(250,204,21,0.22)' : st.bg,
                    color: isStarUp ? '#fef08a' : st.color,
                    fontWeight: isStarUp ? 800 : 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={text}
                >
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 800,
                      padding: '0 4px',
                      borderRadius: 3,
                      background: 'rgba(5, 8, 15, 0.55)',
                      color: isStarUp ? '#fde047' : st.color,
                      flexShrink: 0,
                    }}
                  >
                    {isStarUp ? '星' : st.badge}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Center: AI's 5-Card Shop (marking purchased cards!) + Bench Strip */}
      <div style={{ display: 'grid', gridTemplateRows: '62px 1fr', gap: 5, minHeight: 0 }}>
        {/* 5-Card Shop */}
        <div className="panel" style={{ padding: '4px 6px', display: 'grid', gridTemplateColumns: '64px repeat(5, minmax(0, 1fr))', gap: 5, alignItems: 'center' }}>
          <div style={{ fontSize: 10, color: 'var(--gold)', fontWeight: 800, lineHeight: 1.35 }}>
            <div>AI 商店</div>
            <div style={{ color: 'var(--text-dim)', fontWeight: 600 }}>
              {player.shopLocked ? '🔒已锁' : '5张卡'}
            </div>
          </div>
          {Array.from({ length: 5 }, (_, idx) => {
            const slot = player.shop[idx];
            const def = slot?.championId ? CHAMPION_BY_ID[slot.championId] : null;
            const bought = Boolean(slot?.purchased);
            return (
              <div
                key={idx}
                onMouseMove={(e) => {
                  if (def) onHover({ kind: 'shop', championId: def.id, x: e.clientX, y: e.clientY });
                }}
                onMouseLeave={() => onHover(null)}
                style={{
                  height: 50,
                  borderRadius: 6,
                  padding: '3px 5px',
                  border: `1.5px solid ${bought ? '#10b981' : def ? COST_COLORS[def.cost] : '#334155'}`,
                  background: bought
                    ? 'linear-gradient(160deg, rgba(6,78,59,0.55) 0%, rgba(15,23,42,0.88) 100%)'
                    : 'linear-gradient(160deg, #17233a 0%, #0d1524 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  position: 'relative',
                  overflow: 'hidden',
                  opacity: def ? 1 : 0.4,
                }}
              >
                {def ? (
                  <>
                    <ChampionArt championId={def.id} size={34} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: bought ? '#a7f3d0' : '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {def.name}
                      </div>
                      <div style={{ fontSize: 10, fontWeight: 800, color: bought ? '#34d399' : '#fde047' }}>
                        {bought ? '✓ 已购买' : `${slot.cost}g`}
                      </div>
                    </div>
                  </>
                ) : (
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', margin: 'auto' }}>空</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Bench Strip */}
        <div className="panel" style={{ padding: '4px 6px', display: 'grid', gridTemplateColumns: '64px repeat(10, minmax(0, 1fr))', gap: 4, alignItems: 'center' }}>
          <div style={{ fontSize: 10, color: 'var(--cyan)', fontWeight: 800, lineHeight: 1.35 }}>
            <div>备战席</div>
            <div style={{ color: 'var(--text-dim)', fontWeight: 600 }}>{player.bench.length}/10</div>
          </div>
          {Array.from({ length: 10 }, (_, slotIdx) => {
            const u = player.bench.find((x) => x.benchSlot === slotIdx);
            const def = u ? CHAMPION_BY_ID[u.championId] : null;
            return (
              <div
                key={slotIdx}
                onMouseMove={(e) => {
                  if (u) {
                    onHover({
                      kind: 'unit',
                      unit: u,
                      team: 0,
                      isOwn: false,
                      hintText: 'AI 备战席棋子 · 右键固定详情面板',
                      x: e.clientX,
                      y: e.clientY,
                    });
                  }
                }}
                onMouseLeave={() => onHover(null)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (u && onInspectUnit) {
                    onHover(null);
                    onInspectUnit(u);
                  }
                }}
                style={{
                  height: 46,
                  borderRadius: 6,
                  border: u ? `1.5px solid ${def ? COST_COLORS[def.cost] : '#64748b'}` : '1px dashed rgba(148,163,184,0.22)',
                  background: u ? 'rgba(20,31,52,0.92)' : 'rgba(9,14,25,0.68)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  cursor: u ? 'pointer' : 'default',
                }}
              >
                {u && def ? (
                  <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <ChampionArt championId={def.id} size={28} star={u.star} />
                    {u.items.length > 0 ? (
                      <div style={{ display: 'flex', gap: 1, marginTop: 1 }}>
                        {u.items.map((iid, ii) => (
                          <ItemIcon key={`${iid}_${ii}`} itemId={iid} size={12} />
                        ))}
                      </div>
                    ) : (
                      <span style={{ fontSize: 9, color: '#e2e8f0', lineHeight: 1, marginTop: 1, whiteSpace: 'nowrap' }}>
                        {def.name}
                      </span>
                    )}
                  </div>
                ) : (
                  <span style={{ fontSize: 9, color: 'rgba(148,163,184,0.22)' }}>{slotIdx + 1}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: AI Economy Summary + Item Inventory */}
      <div className="panel" style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 11,
            fontWeight: 800,
            borderBottom: '1px solid rgba(229,184,87,0.22)',
            paddingBottom: 3,
            marginBottom: 5,
          }}
        >
          <span style={{ color: '#7dd3fc' }}>Lv.{player.level} · 人口 {player.board.length}/{player.level}</span>
          <span style={{ color: '#fde047' }}>{player.gold}g</span>
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 4 }}>
          待穿戴装备栏 ({player.itemsInventory.length})
        </div>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: 4, alignContent: 'flex-start' }}>
          {player.itemsInventory.length === 0 ? (
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>装备已全部穿戴或暂无灵材</span>
          ) : (
            player.itemsInventory.map((iid, idx) => (
              <span
                key={`${iid}_${idx}`}
                onMouseMove={(e) => onHover({ kind: 'item', itemId: iid, hideEquipHint: true, x: e.clientX, y: e.clientY })}
                onMouseLeave={() => onHover(null)}
                style={{ cursor: 'help', display: 'inline-flex' }}
              >
                <ItemIcon itemId={iid} size={34} />
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
