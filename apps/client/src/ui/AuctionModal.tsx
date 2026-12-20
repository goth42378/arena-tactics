import React, { useMemo, useState } from 'react';
import type { AuctionLot, AuctionResult, PublicPlayerInfo } from '@arena/shared';
import { ITEM_BY_ID } from '@arena/content';

interface AuctionModalProps {
  roundKey: string;
  lots: AuctionLot[] | null;
  playerGold: number;
  maxInterest: number;
  opponents: PublicPlayerInfo[];
  revealResult: AuctionResult | null;
  onSubmitBid: (lotIndex: number | null, amount: number) => void;
  onCloseReveal: () => void;
}

const RARITY_COLOR: Record<string, string> = {
  common: '#94a3b8',
  rare: '#38bdf8',
  epic: '#c084fc',
  legendary: '#f59e0b',
};

export const AuctionModal: React.FC<AuctionModalProps> = ({
  roundKey,
  lots,
  playerGold,
  maxInterest,
  opponents,
  revealResult,
  onSubmitBid,
  onCloseReveal,
}) => {
  const [selectedLot, setSelectedLot] = useState<number>(0);
  const [bidAmount, setBidAmount] = useState<number>(() => {
    const firstReserve = lots?.[0]?.reservePrice ?? 2;
    return Math.min(playerGold, firstReserve);
  });

  const activeLot = lots?.[selectedLot];
  const curInterest = Math.min(maxInterest, Math.floor(playerGold / 10));
  const afterGold = Math.max(0, playerGold - bidAmount);
  const afterInterest = Math.min(maxInterest, Math.floor(afterGold / 10));

  const rivalSummary = useMemo(
    () => opponents.filter((o) => o.alive).sort((a, b) => b.gold - a.gold),
    [opponents]
  );

  // Reveal Screen after all bids are resolved
  if (revealResult) {
    return (
      <div className="modal-backdrop">
        <div className="modal-card" style={{ maxWidth: 860 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <span className="phase-badge auction">公共拍卖结算 · {revealResult.roundKey}</span>
              <h2 style={{ margin: '6px 0 0', color: 'var(--gold-bright)' }}>暗标次价成交结果公示</h2>
            </div>
            <button className="btn btn-gold" onClick={onCloseReveal}>
              进入下一回合 →
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
            {revealResult.lots.map((res) => (
              <div
                key={res.lotIndex}
                className="panel"
                style={{ padding: 12, borderColor: RARITY_COLOR[res.lot.rarity] }}
              >
                <div style={{ fontSize: 12, color: RARITY_COLOR[res.lot.rarity], fontWeight: 700 }}>
                  拍品 #{res.lotIndex + 1} · 底价 {res.lot.reservePrice}g
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, margin: '4px 0' }}>{res.lot.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', minHeight: 34 }}>{res.lot.description}</div>
                <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                  {res.unsold ? (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>流拍（无人达到底价）</span>
                  ) : (
                    <>
                      <div style={{ color: 'var(--gold-bright)', fontWeight: 800 }}>
                        得主：{res.winnerName}
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2 }}>
                        最高暗标 <b>{res.winningBid}g</b> · 次高 <b>{res.secondHighestBid}g</b> ·{' '}
                        <span style={{ color: '#34d399' }}>实付 {res.paidPrice}g</span>
                        {res.tiedWinnerCount > 1 && <span style={{ color: '#fbbf24' }}> (平票随机)</span>}
                      </div>
                    </>
                  )}
                </div>
                {res.bids.length > 0 && (
                  <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-dim)' }}>
                    全部有效出价：{res.bids.map((b) => `${b.playerName}(${b.amount}g)`).join(' / ')}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
            全员竞价明细：
            {revealResult.allBids
              .map((b) =>
                b.lotIndex === null ? `${b.playerName}: 放弃` : `${b.playerName}: 拍品#${b.lotIndex + 1} (${b.amount}g)`
              )
              .join('  |  ')}
          </div>
        </div>
      </div>
    );
  }

  if (!lots || lots.length === 0) return null;

  const canBidActive = activeLot && playerGold >= activeLot.reservePrice && bidAmount >= activeLot.reservePrice && bidAmount <= playerGold;

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ maxWidth: 900 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <span className="phase-badge auction">阶段 {roundKey} · 公共暗标次价拍卖</span>
            <h2 style={{ margin: '6px 0 2px', color: 'var(--gold-bright)' }}>遗迹珍宝拍卖行</h2>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              每位玩家秘密选择 1 件拍品并出价（或不参与）。出价最高者胜出，实付 = min(自身出价, max(底价, 次高出价+1))；平价随机裁定且支付自身出价。本阶段已冻结其他金币消费。
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0, whiteSpace: 'nowrap' }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>你的可用金币</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: 'var(--gold-bright)', whiteSpace: 'nowrap' }}>{playerGold} g</div>
          </div>
        </div>

        {/* 3 Stage-Tiered Lots */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
          {lots.map((lot) => {
            const isSelected = selectedLot === lot.lotIndex;
            const affordable = playerGold >= lot.reservePrice;
            const itemInfo = ITEM_BY_ID[lot.refId];
            return (
              <div
                key={lot.id}
                onClick={() => {
                  setSelectedLot(lot.lotIndex);
                  setBidAmount(Math.min(playerGold, Math.max(lot.reservePrice, bidAmount)));
                }}
                style={{
                  padding: 14,
                  borderRadius: 10,
                  cursor: 'pointer',
                  border: `2px solid ${isSelected ? '#fde047' : RARITY_COLOR[lot.rarity]}`,
                  background: isSelected ? 'rgba(229, 184, 87, 0.14)' : 'rgba(15, 23, 42, 0.85)',
                  opacity: affordable ? 1 : 0.52,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: RARITY_COLOR[lot.rarity], fontWeight: 800 }}>拍品 #{lot.lotIndex + 1}</span>
                  <span className="pill">底价 {lot.reservePrice}g</span>
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, margin: '8px 0 4px', color: '#f8fafc' }}>{lot.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.45, minHeight: 44 }}>
                  {itemInfo?.description ?? lot.description}
                </div>
                {!affordable && (
                  <div style={{ marginTop: 6, fontSize: 11, color: '#fb7185' }}>金币不足底价</div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bid Controls + Interest Impact Preview */}
        <div className="panel" style={{ padding: 14, marginBottom: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)' }}>
                当前选定：拍品 #{selectedLot + 1} — {activeLot?.name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>
                若以最高出价成交：剩余 <b style={{ color: '#fef08a' }}>{afterGold}g</b>，利息变化：
                <b>{curInterest}g</b> → <b style={{ color: afterInterest < curInterest ? '#fb7185' : '#34d399' }}>{afterInterest}g</b>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                className="btn btn-sm"
                onClick={() => setBidAmount(Math.max(activeLot?.reservePrice ?? 1, bidAmount - 5))}
              >
                -5
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setBidAmount(Math.max(activeLot?.reservePrice ?? 1, bidAmount - 1))}
              >
                -1
              </button>
              <input
                type="number"
                min={0}
                max={playerGold}
                value={bidAmount}
                onChange={(e) => setBidAmount(Math.max(0, Math.min(playerGold, Math.floor(Number(e.target.value) || 0))))}
                style={{
                  width: 72,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--border-gold)',
                  background: '#090f1d',
                  color: '#fde047',
                  fontSize: 16,
                  fontWeight: 800,
                  textAlign: 'center',
                }}
              />
              <button className="btn btn-sm" onClick={() => setBidAmount(Math.min(playerGold, bidAmount + 1))}>
                +1
              </button>
              <button className="btn btn-sm" onClick={() => setBidAmount(Math.min(playerGold, bidAmount + 5))}>
                +5
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setBidAmount(Math.min(playerGold, activeLot?.reservePrice ?? 2))}
              >
                底价
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
            <button className="btn" onClick={() => onSubmitBid(null, 0)}>
              放弃本次竞拍（保留金币）
            </button>
            <button
              className="btn btn-gold"
              disabled={!canBidActive}
              onClick={() => onSubmitBid(selectedLot, bidAmount)}
            >
              确认提交暗标 ({bidAmount}g) 并揭晓结果
            </button>
          </div>
        </div>

        {/* Public Rival Gold Overview */}
        <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
          存活对手公开金币参考：
          {rivalSummary.map((r) => `${r.name}(${r.gold}g)`).join('  ·  ')}
        </div>
      </div>
    </div>
  );
};
