import type {
  AuctionBid,
  AuctionLot,
  AuctionLotResolution,
  AuctionResult,
  PlayerStateInternal,
  UnitInstance,
} from '@arena/shared';
import { SeededRng } from '@arena/shared';
import {
  BASE_COMPONENTS,
  CHAMPIONS,
  CHAMPION_BY_ID,
  CRAFTED_ITEMS,
  EMBLEM_ITEMS,
  ITEM_BY_ID,
  SEASON1_RULES,
} from '@arena/content';
import { addXpAndLevelUp, recordGoldDelta } from './ledger';
import { SharedChampionPool } from './pool';
import { tryAutoStarUp } from './starUpgrade';

/**
 * Generate 3 stage-tiered lots for the Stage X-4 Sealed-Bid Second-Price Public Auction.
 * Guarantees champion lots only offer champions currently available in the shared pool.
 */
export function generateAuctionLots(
  stage: number,
  pool: SharedChampionPool,
  rng: SeededRng
): AuctionLot[] {
  const lots: AuctionLot[] = [];

  const pickChampionByCosts = (costs: number[]) => {
    const avail = CHAMPIONS.filter((c) => costs.includes(c.cost) && pool.remaining(c.id) > 0);
    if (avail.length === 0) return null;
    return rng.pick(avail);
  };

  if (stage <= 2) {
    // Stage 2-4: low-cost early tempo / components / 3-cost anchor
    const comp1 = rng.pick(BASE_COMPONENTS);
    const comp2 = rng.pick(BASE_COMPONENTS.filter((c) => c.id !== comp1.id));
    lots.push({
      lotIndex: 0,
      id: `lot_s${stage}_0`,
      kind: 'component',
      refId: comp1.id,
      name: `散件·${comp1.name}`,
      description: comp1.description,
      rarity: 'common',
      reservePrice: 2,
      amount: 1,
    });
    lots.push({
      lotIndex: 1,
      id: `lot_s${stage}_1`,
      kind: 'component',
      refId: comp2.id,
      name: `散件·${comp2.name}`,
      description: comp2.description,
      rarity: 'common',
      reservePrice: 2,
      amount: 1,
    });
    const champ = pickChampionByCosts([3, 2]);
    if (champ) {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'champion',
        refId: champ.id,
        name: `${champ.cost}费英雄·${champ.name}`,
        description: `${champ.title} — ${champ.ability.name}`,
        rarity: 'rare',
        reservePrice: 3,
        amount: 1,
      });
    } else {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'xp',
        refId: 'xp_pack_8',
        name: '经验典籍 (+8 XP)',
        description: '立即获得 8 点经验值加速人口节奏。',
        rarity: 'rare',
        reservePrice: 3,
        amount: 8,
      });
    }
  } else if (stage === 3) {
    // Stage 3-4: 1 crafted item, 1 component + utility, 1 3-4 cost core champion
    const crafted = rng.pick(CRAFTED_ITEMS);
    const comp = rng.pick(BASE_COMPONENTS);
    lots.push({
      lotIndex: 0,
      id: `lot_s${stage}_0`,
      kind: 'crafted_item',
      refId: crafted.id,
      name: `成装·${crafted.name}`,
      description: crafted.description,
      rarity: 'epic',
      reservePrice: 5,
      amount: 1,
    });
    lots.push({
      lotIndex: 1,
      id: `lot_s${stage}_1`,
      kind: 'component',
      refId: comp.id,
      name: `散件·${comp.name}`,
      description: comp.description,
      rarity: 'rare',
      reservePrice: 3,
      amount: 1,
    });
    const champ = pickChampionByCosts([4, 3]);
    if (champ) {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'champion',
        refId: champ.id,
        name: `${champ.cost}费核心·${champ.name}`,
        description: `${champ.title} — ${champ.ability.name}`,
        rarity: 'epic',
        reservePrice: 4,
        amount: 1,
      });
    } else {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'consumable',
        refId: 'item_reforger',
        name: '装备重铸器',
        description: ITEM_BY_ID.item_reforger.description,
        rarity: 'rare',
        reservePrice: 3,
        amount: 1,
      });
    }
  } else if (stage === 4) {
    // Stage 4-4: high-value crafted item, emblem, 4-5 cost champion
    const crafted = rng.pick(CRAFTED_ITEMS);
    const emblem = rng.pick(EMBLEM_ITEMS);
    lots.push({
      lotIndex: 0,
      id: `lot_s${stage}_0`,
      kind: 'crafted_item',
      refId: crafted.id,
      name: `成装·${crafted.name}`,
      description: crafted.description,
      rarity: 'epic',
      reservePrice: 6,
      amount: 1,
    });
    lots.push({
      lotIndex: 1,
      id: `lot_s${stage}_1`,
      kind: 'emblem',
      refId: emblem.id,
      name: `纹章·${emblem.name}`,
      description: emblem.description,
      rarity: 'legendary',
      reservePrice: 7,
      amount: 1,
    });
    const champ = pickChampionByCosts([5, 4]);
    if (champ) {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'champion',
        refId: champ.id,
        name: `${champ.cost}费主力·${champ.name}`,
        description: `${champ.title} — ${champ.ability.name}`,
        rarity: 'legendary',
        reservePrice: 5,
        amount: 1,
      });
    } else {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'xp',
        refId: 'xp_pack_12',
        name: '高阶典籍 (+12 XP)',
        description: '立即获得 12 点经验值冲刺高人口。',
        rarity: 'epic',
        reservePrice: 5,
        amount: 12,
      });
    }
  } else {
    // Stage 5+: Legendary finisher auction
    const crafted = rng.pick(CRAFTED_ITEMS);
    const emblem = rng.pick(EMBLEM_ITEMS);
    lots.push({
      lotIndex: 0,
      id: `lot_s${stage}_0`,
      kind: 'crafted_item',
      refId: crafted.id,
      name: `终极成装·${crafted.name}`,
      description: crafted.description,
      rarity: 'legendary',
      reservePrice: 7,
      amount: 1,
    });
    lots.push({
      lotIndex: 1,
      id: `lot_s${stage}_1`,
      kind: 'emblem',
      refId: emblem.id,
      name: `传说纹章·${emblem.name}`,
      description: emblem.description,
      rarity: 'legendary',
      reservePrice: 8,
      amount: 1,
    });
    const champ = pickChampionByCosts([5, 4]);
    if (champ) {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'champion',
        refId: champ.id,
        name: `传奇英雄·${champ.name}`,
        description: `${champ.title} — ${champ.ability.name}`,
        rarity: 'legendary',
        reservePrice: 6,
        amount: 1,
      });
    } else {
      lots.push({
        lotIndex: 2,
        id: `lot_s${stage}_2`,
        kind: 'consumable',
        refId: 'item_remover',
        name: '装备拆卸器',
        description: ITEM_BY_ID.item_remover.description,
        rarity: 'epic',
        reservePrice: 4,
        amount: 1,
      });
    }
  }

  return lots;
}

export interface AuctionResolveContext {
  stage: number;
  roundKey: string;
  lots: AuctionLot[];
  players: PlayerStateInternal[];
  bids: AuctionBid[];
  pool: SharedChampionPool;
  rng: SeededRng;
  createUnitId: () => string;
}

/**
 * Authoritative Sealed-Bid Second-Price Auction Resolver (Section 10):
 *  - Each alive player bids on at most 1 lot (or passes with lotIndex = null, amount = 0).
 *  - Valid bids satisfy reservePrice <= amount <= player.gold.
 *  - Unique highest bidder pays min(highestBid, max(reservePrice, secondHighestBid + 1)).
 *  - Sole valid bidder pays reservePrice.
 *  - Ties at highest bid break deterministically via seeded RNG; winner pays their bid (highestBid).
 *  - Zero valid bids => unsold pass.
 *  - Champion lots draw from SharedChampionPool with strict copy conservation.
 */
export function resolveSealedBidAuction(ctx: AuctionResolveContext): AuctionResult {
  const { stage, roundKey, lots, players, bids, pool, rng, createUnitId } = ctx;
  const playerMap = new Map(players.map((p) => [p.playerId, p]));

  // Sanitize bids (one bid per alive player, bounded by current gold)
  const sanitizedByPlayer = new Map<string, AuctionBid>();
  for (const p of players) {
    if (!p.alive) continue;
    sanitizedByPlayer.set(p.playerId, { playerId: p.playerId, lotIndex: null, amount: 0 });
  }
  for (const b of bids) {
    const p = playerMap.get(b.playerId);
    if (!p || !p.alive) continue;
    if (b.lotIndex === null || b.lotIndex < 0 || b.lotIndex >= lots.length) {
      sanitizedByPlayer.set(p.playerId, { playerId: p.playerId, lotIndex: null, amount: 0 });
      continue;
    }
    const clampedAmt = Math.max(0, Math.min(Math.floor(b.amount), p.gold));
    sanitizedByPlayer.set(p.playerId, {
      playerId: p.playerId,
      lotIndex: clampedAmt > 0 ? b.lotIndex : null,
      amount: clampedAmt,
    });
  }

  const allBids = [...sanitizedByPlayer.values()]
    .sort((a, b) => a.playerId.localeCompare(b.playerId))
    .map((b) => ({
      playerId: b.playerId,
      playerName: playerMap.get(b.playerId)?.name ?? b.playerId,
      lotIndex: b.lotIndex,
      amount: b.amount,
    }));

  const resolutions: AuctionLotResolution[] = [];

  for (const lot of lots) {
    const lotBids = [...sanitizedByPlayer.values()]
      .filter((b) => b.lotIndex === lot.lotIndex && b.amount >= lot.reservePrice)
      .map((b) => ({
        playerId: b.playerId,
        playerName: playerMap.get(b.playerId)?.name ?? b.playerId,
        amount: b.amount,
      }))
      .sort((a, b) => b.amount - a.amount || a.playerId.localeCompare(b.playerId));

    if (lotBids.length === 0) {
      resolutions.push({
        lotIndex: lot.lotIndex,
        lot,
        winnerId: null,
        winnerName: null,
        winningBid: 0,
        paidPrice: 0,
        secondHighestBid: 0,
        tiedWinnerCount: 0,
        unsold: true,
        bids: [],
      });
      continue;
    }

    const highestBid = lotBids[0].amount;
    const tiedTop = lotBids.filter((b) => b.amount === highestBid);
    const winnerEntry = tiedTop.length === 1 ? tiedTop[0] : rng.pick(tiedTop);
    const others = lotBids.filter((b) => b.playerId !== winnerEntry.playerId);
    const secondHighestBid = others.length > 0 ? others[0].amount : 0;

    let rawPaid: number;
    if (tiedTop.length > 1) {
      rawPaid = highestBid; // Tied highest bidders -> winner pays full winning bid
    } else if (others.length === 0) {
      rawPaid = lot.reservePrice; // Sole valid bidder pays reserve price
    } else {
      rawPaid = Math.min(highestBid, Math.max(lot.reservePrice, secondHighestBid + 1));
    }

    const winner = playerMap.get(winnerEntry.playerId)!;
    // Apply aug_auction_patron rebate (-2g, min 1g)
    let finalPaid = rawPaid;
    if (winner.augments.includes('aug_auction_patron')) {
      finalPaid = Math.max(1, rawPaid - 2);
    }
    finalPaid = Math.min(finalPaid, winner.gold);

    recordGoldDelta(winner, roundKey, -finalPaid, 'auction_win', `${lot.name} (bid=${highestBid}, 2nd=${secondHighestBid})`);
    winner.totalAuctionSpent += finalPaid;
    winner.auctionWins += 1;

    // Deliver lot prize cleanly
    deliverAuctionLot(winner, lot, pool, roundKey, createUnitId);

    resolutions.push({
      lotIndex: lot.lotIndex,
      lot,
      winnerId: winner.playerId,
      winnerName: winner.name,
      winningBid: highestBid,
      paidPrice: finalPaid,
      secondHighestBid,
      tiedWinnerCount: tiedTop.length,
      unsold: false,
      bids: lotBids,
    });
  }

  return {
    roundKey,
    stage,
    lots: resolutions,
    allBids,
  };
}

function deliverAuctionLot(
  winner: PlayerStateInternal,
  lot: AuctionLot,
  pool: SharedChampionPool,
  roundKey: string,
  createUnitId: () => string
): void {
  if (lot.kind === 'component' || lot.kind === 'crafted_item' || lot.kind === 'emblem' || lot.kind === 'consumable') {
    winner.itemsInventory.push(lot.refId);
    return;
  }
  if (lot.kind === 'xp') {
    addXpAndLevelUp(winner, lot.amount);
    return;
  }
  if (lot.kind === 'champion') {
    const champ = CHAMPION_BY_ID[lot.refId];
    if (!champ) return;
    if (!pool.take(champ.id, 1)) {
      // Fallback: pool depleted -> grant champion cost as gold
      recordGoldDelta(winner, roundKey, champ.cost, 'auction_champion_fallback', champ.name);
      return;
    }

    // Check if adding this champion triggers a 3-of-a-kind star-up (allowed even when bench is full!)
    const oneStarCopies = [...winner.board, ...winner.bench].filter(
      (u) => u.championId === champ.id && u.star === 1
    ).length;
    const freeBenchSlot = findFreeBenchSlot(winner);

    if (freeBenchSlot === -1 && oneStarCopies < 2) {
      // Bench full & no auto-combine -> convert cleanly to gold & return copy to pool (100% conservation!)
      pool.returnCopies(champ.id, 1);
      recordGoldDelta(winner, roundKey, champ.cost, 'auction_bench_full_refund', champ.name);
      return;
    }

    const unit: UnitInstance = {
      instanceId: createUnitId(),
      championId: champ.id,
      star: 1,
      items: [],
      location: 'bench',
      row: -1,
      col: -1,
      benchSlot: freeBenchSlot >= 0 ? freeBenchSlot : SEASON1_RULES.board.benchSize,
      growth: champ.permanentGrowth
        ? {
            kind: champ.permanentGrowth.kind,
            progress: 0,
            bonusValue: 0,
            maxBonus: champ.permanentGrowth.maxBonus,
            sourceLog: 'auction',
          }
        : undefined,
    };
    winner.bench.push(unit);
    tryAutoStarUp(winner);
    // Re-normalize bench slots just in case overflow merge happened
    winner.bench = winner.bench.filter((u) => u.benchSlot < SEASON1_RULES.board.benchSize);
  }
}

export function findFreeBenchSlot(player: PlayerStateInternal): number {
  const used = new Set(player.bench.map((u) => u.benchSlot));
  for (let i = 0; i < SEASON1_RULES.board.benchSize; i++) {
    if (!used.has(i)) return i;
  }
  return -1;
}
