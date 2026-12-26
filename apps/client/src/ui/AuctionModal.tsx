import React, { useMemo, useState } from 'react';
import type { AuctionLot, AuctionResult, PublicPlayerInfo } from '@arena/shared';
import { CHAMPION_BY_ID, ITEM_BY_ID } from '@arena/content';
import { ChampionArt } from './ChampionArt';
import { ItemIcon } from './ItemIcon';

interface AuctionModalProps {
  roundKey: string;
  lots: AuctionLot[] | null;
  playerId: string;
  playerGold: number;
  playerVoucher: number;
  vouchersByPlayer: Record<string, number> | null;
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
  playerVoucher,
  vouchersByPlayer,
  maxInterest,
  opponents,
  revealResult,
  onSubmitBid,
  onCloseReveal,
}) => {
  const maxBudget = playerGold + playerVoucher;
  const [selectedLot, setSelectedLot] = useState<number>(0);
  const [bidAmount, setBidAmount] = useState<number>(() => {
    const firstReserve = lots?.[0]?.reservePrice ?? 2;
    return Math.min(maxBudget, Math.max(firstReserve, playerVoucher));
  });

  const activeLot = lots?.[selectedLot];
  const estVoucherUsed = Math.min(playerVoucher, bidAmount);
  const estCashCost = Math.max(0, bidAmount - estVoucherUsed);
  const curInterest = Math.min(maxInterest, Math.floor(playerGold / 10));
  const afterGold = Math.max(0, playerGold - estCashCost);
  const afterInterest = Math.min(maxInterest, Math.floor(afterGold / 10));

  const rivalSummary = useMemo(
    () => opponents.filter((o) => o.alive).sort((a, b) => a.hp - b.hp),
    [opponents]
  );

  // Reveal Screen after all bids are resolved
  if (revealResult) {
    return (
      <div className="modal-backdrop">
        <div className="modal-card" style={{ maxWidth: 880 }}>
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
                        {res.tieBreakReason === 'lower_hp' && (
                          <span className="pill" style={{ marginLeft: 6, color: '#34d399', border: '1px solid #10b981' }}>
                            低血平票胜出
                          </span>
                        )}
                        {res.tieBreakReason === 'random' && (
                          <span className="pill" style={{ marginLeft: 6, color: '#fbbf24' }}>同血随机</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 3 }}>
                        最高标 <b>{res.winningBid}g</b> · 次高 <b>{res.secondHighestBid}g</b> · 成交 <b>{res.paidPrice}g</b>
                      </div>
                      <div style={{ fontSize: 11, color: '#34d399', marginTop: 2 }}>
                        {res.voucherUsed > 0
                          ? `逆风抵扣券 -${res.voucherUsed}g，实扣金币 ${res.cashPaid}g`
                          : `实扣金币 ${res.cashPaid}g`}
                      </div>
                    </>
                  )}
                </div>
                {res.bids.length > 0 && (
                  <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-dim)' }}>
                    全部有效出价：{res.bids.map((b) => `${b.playerName}(${b.amount}g/${b.hp}血)`).join(' / ')}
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

  const canBidActive =
    activeLot && maxBudget >= activeLot.reservePrice && bidAmount >= activeLot.reservePrice && bidAmount <= maxBudget;

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ maxWidth: 920 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 16 }}>
          <div>
            <span className="phase-badge auction">阶段 {roundKey} · 公共暗标次价拍卖</span>
            {playerVoucher > 0 && (
              <span
                className="phase-badge"
                style={{ marginLeft: 8, borderColor: '#10b981', background: 'rgba(16,185,129,0.2)', color: '#34d399' }}
              >
                逆风仙宝抵扣券 +{playerVoucher}g（仅限本轮抵扣）
              </span>
            )}
            <h2 style={{ margin: '6px 0 2px', color: 'var(--gold-bright)' }}>仙宝阁珍宝拍卖行</h2>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              每位玩家秘密选择 1 件拍品出价（或不参与）。出价最高者胜出，实付 = min(自身出价, max(底价, 次高出价+1))；<b>同价平票时低血量一方直接胜出</b>；逆风低血玩家享有一次性拍卖抵扣券（优先抵扣、不折现）。
            </div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0, whiteSpace: 'nowrap' }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              金币 {playerGold}g {playerVoucher > 0 ? `+ 抵扣券 ${playerVoucher}g` : ''}
            </div>
            <div style={{ fontSize: 28, fontWeight: 900, color: 'var(--gold-bright)', whiteSpace: 'nowrap' }}>
              {maxBudget} g
            </div>
          </div>
        </div>

        {/* 3 Stage-Tiered Lots */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
          {lots.map((lot) => {
            const isSelected = selectedLot === lot.lotIndex;
            const affordable = maxBudget >= lot.reservePrice;
            const itemInfo = ITEM_BY_ID[lot.refId];
            return (
              <div
                key={lot.id}
                onClick={() => {
                  setSelectedLot(lot.lotIndex);
                  setBidAmount(Math.min(maxBudget, Math.max(lot.reservePrice, bidAmount)));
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 0 6px' }}>
                  {itemInfo ? (
                    <ItemIcon itemId={itemInfo.id} size={44} />
                  ) : CHAMPION_BY_ID[lot.refId] ? (
                    <ChampionArt championId={lot.refId} size={44} />
                  ) : null}
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc', lineHeight: 1.25 }}>{lot.name}</div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.45, minHeight: 44 }}>
                  {itemInfo?.description ?? lot.description}
                </div>
                {!affordable && (
                  <div style={{ marginTop: 6, fontSize: 11, color: '#fb7185' }}>总预算不足底价</div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bid Controls + Voucher & Interest Impact Preview */}
        <div className="panel" style={{ padding: 14, marginBottom: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)' }}>
                当前选定：拍品 #{selectedLot + 1} — {activeLot?.name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>
                若以最高标成交：
                {estVoucherUsed > 0 && <b style={{ color: '#34d399' }}> 抵扣券 -{estVoucherUsed}g + </b>}
                实扣金币 <b style={{ color: '#fef08a' }}>{estCashCost}g</b> → 剩余 <b>{afterGold}g</b>，利息：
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
                max={maxBudget}
                value={bidAmount}
                onChange={(e) => setBidAmount(Math.max(0, Math.min(maxBudget, Math.floor(Number(e.target.value) || 0))))}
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
              <button className="btn btn-sm" onClick={() => setBidAmount(Math.min(maxBudget, bidAmount + 1))}>
                +1
              </button>
              <button className="btn btn-sm" onClick={() => setBidAmount(Math.min(maxBudget, bidAmount + 5))}>
                +5
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setBidAmount(Math.min(maxBudget, activeLot?.reservePrice ?? 2))}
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
              确认提交暗标 ({bidAmount}g{estVoucherUsed > 0 ? `，含${estVoucherUsed}g券` : ''}) 并揭晓
            </button>
          </div>
        </div>

        {/* Public Rival HP, Gold & Comeback Voucher Overview */}
        <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
          存活对手公开状态（按血量由低到高）：
          {rivalSummary
            .map((r) => {
              const v = vouchersByPlayer?.[r.playerId] ?? 0;
              return `${r.name}(${r.hp}血/${r.gold}g${v > 0 ? `+${v}券` : ''})`;
            })
            .join('  ·  ')}
        </div>
      </div>
    </div>
  );
};
