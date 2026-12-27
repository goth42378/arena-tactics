import { describe, expect, it } from 'vitest';
import type { AuctionLot } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { getSellValue } from '@arena/content';
import {
  SharedChampionPool,
  computeAuctionVouchers,
  resolveSealedBidAuction,
  settleRoundEconomy,
  tryAutoStarUp,
  verifyLedgerIntegrity,
} from '@arena/economy-engine';
import { MatchEngine } from '@arena/game-core';
import { exportMatchReplay, verifyAndReplayMatch } from '@arena/replay';

function createTestMatch(seed = 20260101): MatchEngine {
  return new MatchEngine({
    matchId: `test_match_${seed}`,
    seed,
    recordCombatEvents: false,
    players: Array.from({ length: 8 }, (_, i) => ({
      playerId: `p${i}`,
      name: `玩家${i + 1}`,
      isHuman: i === 0,
      botId: `bot_${i}`,
    })),
  });
}

describe('Test 6: Public Sealed-Bid Second-Price Auction', () => {
  it('enforces second-price payment, sole-bidder reserve, tie-break full bid, unsold pass, and pool conservation', () => {
    const match = createTestMatch(6001);
    for (const p of match.players) {
      p.gold = 30;
    }

    const lots: AuctionLot[] = [
      { lotIndex: 0, id: 'l0', kind: 'component', refId: 'iron_blade', name: '铁刃', description: '', rarity: 'common', reservePrice: 2, amount: 1 },
      { lotIndex: 1, id: 'l1', kind: 'crafted_item', refId: 'titans_greatsword', name: '霸王重剑', description: '', rarity: 'epic', reservePrice: 5, amount: 1 },
      { lotIndex: 2, id: 'l2', kind: 'champion', refId: 'zhanwang', name: '战王', description: '', rarity: 'legendary', reservePrice: 6, amount: 1 },
    ];

    // Lot 0: p0 bids 15, p1 bids 8 -> p0 wins and pays 8 + 1 = 9!
    // Lot 1: p2 (60 HP) & p3 (85 HP) tie at 12 -> lower-HP p2 wins deterministically!
    // Lot 2: p4 is sole valid bidder at 14 -> p4 pays reservePrice = 6!
    match.getPlayer('p2')!.hp = 60;
    match.getPlayer('p3')!.hp = 85;
    let seq = 1000;
    const res = resolveSealedBidAuction({
      stage: 4,
      roundKey: '4-4',
      lots,
      players: match.players,
      vouchersByPlayer: {}, // explicitly test zero-voucher pure price rules first
      bids: [
        { playerId: 'p0', lotIndex: 0, amount: 15 },
        { playerId: 'p1', lotIndex: 0, amount: 8 },
        { playerId: 'p2', lotIndex: 1, amount: 12 },
        { playerId: 'p3', lotIndex: 1, amount: 12 },
        { playerId: 'p4', lotIndex: 2, amount: 14 },
        { playerId: 'p5', lotIndex: null, amount: 0 },
      ],
      pool: match.pool,
      rng: new SeededRng(999),
      createUnitId: () => `auc_u_${seq++}`,
    });

    // Lot 0 check
    expect(res.lots[0].winnerId).toBe('p0');
    expect(res.lots[0].winningBid).toBe(15);
    expect(res.lots[0].secondHighestBid).toBe(8);
    expect(res.lots[0].paidPrice).toBe(9);
    expect(res.lots[0].cashPaid).toBe(9);
    expect(match.getPlayer('p0')!.gold).toBe(21);
    expect(match.getPlayer('p0')!.itemsInventory).toContain('iron_blade');

    // Lot 1 lower-HP tie-break check!
    expect(res.lots[1].winnerId).toBe('p2');
    expect(res.lots[1].tiedWinnerCount).toBe(2);
    expect(res.lots[1].tieBreakReason).toBe('lower_hp');
    expect(res.lots[1].paidPrice).toBe(12);

    // Lot 2 sole bidder check + pool conservation!
    expect(res.lots[2].winnerId).toBe('p4');
    expect(res.lots[2].paidPrice).toBe(6);
    expect(match.getPlayer('p4')!.gold).toBe(24);
    expect(match.pool.verifyConservation(match.players).ok).toBe(true);

    // Unsold lot check (below reservePrice)
    const resUnsold = resolveSealedBidAuction({
      stage: 2,
      roundKey: '2-4',
      lots: [lots[0]],
      players: match.players,
      bids: [{ playerId: 'p5', lotIndex: 0, amount: 1 }], // reserve is 2
      pool: match.pool,
      rng: new SeededRng(1000),
      createUnitId: () => `auc_u_${seq++}`,
    });
    expect(resUnsold.lots[0].unsold).toBe(true);
    expect(resUnsold.lots[0].winnerId).toBeNull();
  });

  it('freezes non-auction gold actions during Stage 2-4 auction phase', () => {
    const match = createTestMatch(6002);
    // Advance through Stage 1 (3 PvE) + 2-1, 2-2, 2-3 to reach 2-4 auction
    while (match.phase !== 'auction' && !match.isFinished()) {
      if (match.phase === 'augment_select') match.resolveAugmentPhase();
      else match.resolveCombatPhase();
    }
    expect(match.roundKey).toBe('2-4');
    expect(match.phase).toBe('auction');
    expect(match.auctionLots).toHaveLength(3);

    // Non-auction gold actions MUST be rejected
    expect(match.applyAction('p0', { type: 'REFRESH_SHOP' }).ok).toBe(false);
    expect(match.applyAction('p0', { type: 'BUY_XP' }).ok).toBe(false);
    expect(match.applyAction('p0', { type: 'BUY_SHOP', slotIndex: 0 }).ok).toBe(false);

    // Valid sealed bid MUST be accepted
    const bidRes = match.applyAction('p0', { type: 'SUBMIT_AUCTION_BID', lotIndex: 0, amount: Math.min(3, match.getPlayer('p0')!.gold) });
    expect(bidRes.ok).toBe(true);

    const auctionResult = match.resolveAuctionPhase();
    expect(auctionResult.roundKey).toBe('2-4');
    expect(match.roundKey).toBe('2-5');
    expect(match.pool.verifyConservation(match.players).ok).toBe(true);
  });

  it('allocates comeback auction vouchers (+4/+3/+2) strictly to lowest-HP players and deducts vouchers before cash', () => {
    const match = createTestMatch(6003);
    const hps = [32, 48, 55, 70, 78, 85, 92, 100];
    match.players.forEach((p, idx) => {
      p.hp = hps[idx];
      p.gold = 5;
      p.ledger = [{ roundKey: '1-1', seq: 1, delta: -1, balanceAfter: 5, reason: 'setup' }];
    });

    const vouchers = computeAuctionVouchers(match.players);
    expect(vouchers.p0).toBe(4);
    expect(vouchers.p1).toBe(3);
    expect(vouchers.p2).toBe(2);
    expect(vouchers.p3).toBe(0);
    expect(vouchers.p7).toBe(0);

    const lot: AuctionLot = {
      lotIndex: 0,
      id: 'l_voucher',
      kind: 'crafted_item',
      refId: 'titans_greatsword',
      name: '霸王重剑',
      description: '',
      rarity: 'epic',
      reservePrice: 5,
      amount: 1,
    };

    // p0 (32 HP, 5g + 4 voucher = 9g budget) bids 8g vs p7 (100 HP, 5g + 0 voucher) bids 5g
    // p0 wins with paidPrice = 5 + 1 = 6g -> voucherUsed = 4g, cashPaid = 2g -> p0 ends with 3g!
    let seq = 2000;
    const res = resolveSealedBidAuction({
      stage: 3,
      roundKey: '3-4',
      lots: [lot],
      players: match.players,
      vouchersByPlayer: vouchers,
      bids: [
        { playerId: 'p0', lotIndex: 0, amount: 8 },
        { playerId: 'p7', lotIndex: 0, amount: 5 },
      ],
      pool: match.pool,
      rng: new SeededRng(42),
      createUnitId: () => `v_u_${seq++}`,
    });

    expect(res.lots[0].winnerId).toBe('p0');
    expect(res.lots[0].paidPrice).toBe(6);
    expect(res.lots[0].voucherUsed).toBe(4);
    expect(res.lots[0].cashPaid).toBe(2);
    expect(match.getPlayer('p0')!.gold).toBe(3);
    // p1 had a 3g voucher and did NOT win -> gold MUST stay 5g (unused voucher never turns into cash!)
    expect(match.getPlayer('p1')!.gold).toBe(5);
    expect(verifyLedgerIntegrity(match.getPlayer('p0')!).ok).toBe(true);
    expect(verifyLedgerIntegrity(match.getPlayer('p1')!).ok).toBe(true);
  });
});

describe('Test 7: Single-Match Permanent Growth (Chiyu & Taiwei)', () => {
  it('inherits MAX growth on star-up (never sums), ignores bench, and respects strict caps', () => {
    const match = createTestMatch(7001);
    const p0 = match.getPlayer('p0')!;
    p0.board = [
      {
        instanceId: 'c1',
        championId: 'chiyu',
        star: 1,
        items: ['iron_blade'],
        location: 'board',
        row: 0,
        col: 2,
        benchSlot: -1,
        growth: { kind: 'chiyu_takedown_ad', progress: 9, bonusValue: 6, maxBonus: 40, sourceLog: 'test' },
      },
    ];
    p0.bench = [
      {
        instanceId: 'c2',
        championId: 'chiyu',
        star: 1,
        items: ['short_bow'],
        location: 'bench',
        row: -1,
        col: -1,
        benchSlot: 0,
        growth: { kind: 'chiyu_takedown_ad', progress: 15, bonusValue: 10, maxBonus: 40, sourceLog: 'test' },
      },
      {
        instanceId: 'c3',
        championId: 'chiyu',
        star: 1,
        items: [],
        location: 'bench',
        row: -1,
        col: -1,
        benchSlot: 1,
        growth: { kind: 'chiyu_takedown_ad', progress: 3, bonusValue: 2, maxBonus: 40, sourceLog: 'test' },
      },
    ];

    const upgrades = tryAutoStarUp(p0);
    expect(upgrades).toHaveLength(1);
    expect(p0.board).toHaveLength(1);
    expect(p0.board[0].star).toBe(2);
    // Must be MAX(6, 10, 2) = 10, NEVER sum 18!
    expect(p0.board[0].growth?.bonusValue).toBe(10);
    expect(p0.board[0].growth?.progress).toBe(15);
    // iron_blade + short_bow must auto-combine into warlord_cleaver!
    expect(p0.board[0].items).toContain('warlord_cleaver');
  });
});

describe('Test 8: Economy Rules, Ledger Integrity, Observation Firewall & Full 8-Player Match Conservation', () => {
  it('computes interest AFTER PvP win bonus and enforces exact sell values', () => {
    expect(getSellValue(1, 1)).toBe(1);
    expect(getSellValue(2, 2)).toBe(5);
    expect(getSellValue(3, 3)).toBe(24);
    expect(getSellValue(5, 2)).toBe(14);

    const match = createTestMatch(8001);
    const p0 = match.getPlayer('p0')!;
    p0.gold = 9; // +1 win bonus => 10g => +1 interest => +5 base => 16g!
    p0.ledger = [{ roundKey: '1-1', seq: 1, delta: 3, balanceAfter: 9, reason: 'setup' }];

    settleRoundEconomy(p0, {
      stage: 2,
      roundInStage: 1,
      roundKey: '2-1',
      roundType: 'pvp',
      combatOutcome: 'win',
    });

    expect(p0.gold).toBe(16);
    expect(verifyLedgerIntegrity(p0).ok).toBe(true);
  });

  it('completes a full 8-player match to sole winner with 100% pool & ledger conservation every round and zero hidden-shop leaks', () => {
    const match = createTestMatch(8088);
    const rng = new SeededRng(8088);
    let guard = 0;

    while (!match.isFinished() && guard < 120) {
      guard++;
      // Verify strict pool conservation & ledger integrity at EVERY round
      const cons = match.pool.verifyConservation(match.players);
      expect(cons.ok, `Pool drift at ${match.roundKey}: ${JSON.stringify(cons.discrepancies)}`).toBe(true);
      for (const p of match.players) {
        expect(verifyLedgerIntegrity(p).ok).toBe(true);
      }

      // Verify observation firewall does NOT expose hidden enemy shops
      const obs0 = match.getObservation('p0');
      for (const opp of obs0.opponents) {
        expect((opp as any).shop).toBeUndefined();
      }

      if (match.phase === 'augment_select') {
        for (const p of match.getAlivePlayers()) {
          if (p.pendingAugmentChoices) {
            match.applyAction(p.playerId, { type: 'CHOOSE_AUGMENT', augmentId: p.pendingAugmentChoices[0] });
          }
        }
        match.resolveAugmentPhase();
      } else if (match.phase === 'auction') {
        for (const p of match.getAlivePlayers()) {
          const lot = rng.nextInt(0, 2);
          const bid = Math.min(p.gold, rng.nextInt(0, 8));
          match.applyAction(p.playerId, { type: 'SUBMIT_AUCTION_BID', lotIndex: bid > 0 ? lot : null, amount: bid });
        }
        match.resolveAuctionPhase();
      } else {
        // Simple legal actions for every alive player
        for (const p of match.getAlivePlayers()) {
          for (let s = 0; s < p.shop.length; s++) {
            if (!p.shop[s].purchased && p.gold >= p.shop[s].cost && p.bench.length < 8) {
              match.applyAction(p.playerId, { type: 'BUY_SHOP', slotIndex: s });
            }
          }
          if (p.gold >= 14 && p.level < 8) {
            match.applyAction(p.playerId, { type: 'BUY_XP' });
          }
          if (p.itemsInventory.length > 0 && p.board.length > 0) {
            const firstEquipIdx = p.itemsInventory.findIndex((id) => id !== 'item_remover' && id !== 'item_reforger');
            if (firstEquipIdx >= 0) {
              match.applyAction(p.playerId, { type: 'EQUIP_ITEM', itemIndex: firstEquipIdx, targetInstanceId: p.board[0].instanceId });
            }
          }
        }
        match.resolveCombatPhase();
      }
    }

    expect(match.isFinished()).toBe(true);
    const placements = match.players.map((p) => p.placement).sort((a, b) => a - b);
    expect(placements).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(match.pool.verifyConservation(match.players).ok).toBe(true);
  });

  it('refreshes shop ONLY at combat end, supports mid-combat buy/roll/sell-bench/XP, and replays deterministically', () => {
    const match = createTestMatch(8842);
    const p0 = match.getPlayer('p0')!;
    const shopBeforeCombat = p0.shop.map((s) => s.championId);
    const goldBeforeCombat = p0.gold;
    const roundKeyBefore = match.roundKey;

    // 1. Start combat: shop, gold, and roundKey must NOT refresh or advance yet!
    const pairings = match.beginCombatPhase();
    expect(pairings.length).toBeGreaterThan(0);
    expect(match.phase).toBe('combat');
    expect(match.roundKey).toBe(roundKeyBefore);
    expect(p0.gold).toBe(goldBeforeCombat);
    expect(p0.shop.map((s) => s.championId)).toEqual(shopBeforeCombat);

    // 2. Mid-combat actions: buying from current shop, selling bench, rolling, and buying XP must succeed;
    //    modifying fighting board unit must be rejected!
    const boardUnit = p0.board[0];
    expect(match.applyAction('p0', { type: 'SELL_UNIT', instanceId: boardUnit.instanceId }).ok).toBe(false);
    expect(match.applyAction('p0', { type: 'MOVE_TO_BENCH', instanceId: boardUnit.instanceId }).ok).toBe(false);

    const buySlot = p0.shop.findIndex((s) => !s.purchased && s.championId && s.cost <= p0.gold);
    expect(buySlot).toBeGreaterThanOrEqual(0);
    const boughtChamp = p0.shop[buySlot].championId!;
    const buyRes = match.applyAction('p0', { type: 'BUY_SHOP', slotIndex: buySlot });
    expect(buyRes.ok).toBe(true);
    expect(p0.bench.some((u) => u.championId === boughtChamp)).toBe(true);
    expect(match.actionLog.at(-1)?.phase).toBe('combat');
    expect(match.actionLog.at(-1)?.summary).toContain('买牌');

    const benchUnit = p0.bench[0];
    expect(match.applyAction('p0', { type: 'SELL_UNIT', instanceId: benchUnit.instanceId }).ok).toBe(true);
    expect(match.applyAction('p0', { type: 'REFRESH_SHOP' }).ok).toBe(true);
    const rolledShopDuringCombat = p0.shop.map((s) => s.championId);
    expect(match.applyAction('p0', { type: 'BUY_XP' }).ok).toBe(true);
    expect(match.pool.verifyConservation(match.players).ok).toBe(true);

    // 3. Finish combat: NOW round advances, economy settles, and unlocked shop refreshes!
    match.finishCombatPhase();
    expect(match.phase).toBe('planning');
    expect(match.roundKey).toBe('1-2');
    expect(p0.shop.map((s) => s.championId)).not.toEqual(rolledShopDuringCombat);
    expect(match.pool.verifyConservation(match.players).ok).toBe(true);

    // 4. Locking shop during combat preserves that exact shop after combat finishes!
    const lockedShopTarget = p0.shop.map((s) => s.championId);
    match.beginCombatPhase();
    expect(match.applyAction('p0', { type: 'TOGGLE_LOCK_SHOP' }).ok).toBe(true);
    match.finishCombatPhase();
    expect(p0.shop.map((s) => s.championId)).toEqual(lockedShopTarget);

    // 5. Complete match and verify 100% deterministic replay hash verification WITH combat-phase actions!
    while (!match.isFinished()) {
      if (match.phase === 'augment_select') match.resolveAugmentPhase();
      else if (match.phase === 'auction') match.resolveAuctionPhase();
      else match.resolveCombatPhase();
    }
    const replay = exportMatchReplay(match);
    const verified = verifyAndReplayMatch(replay, false);
    expect(verified.ok, `Replay mismatch at ${verified.mismatchRound}`).toBe(true);
    expect(verified.frames[0].roundActions.some((a) => a.phase === 'combat')).toBe(true);
  });
});
