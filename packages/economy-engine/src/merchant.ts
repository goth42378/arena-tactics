import type { PlayerStateInternal, UnitInstance } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import {
  BASE_COMPONENTS,
  CHAMPIONS,
  CRAFTED_ITEMS,
  EMBLEM_ITEMS,
  SEASON1_RULES,
  getActiveBreakpoint,
} from '@arena/content';
import { findFreeBenchSlot } from './auction';
import { recordGoldDelta } from './ledger';
import { SharedChampionPool } from './pool';
import { tryAutoStarUp } from './starUpgrade';

/**
 * F08 金帆商会 (Gold Sail Guild) cargo accrual after each PvP combat.
 * Cargo pauses when trait is inactive (never cleared!).
 */
export function accumulateMerchantCargo(player: PlayerStateInternal, outcome: 'win' | 'loss' | 'tie'): number {
  const guildCount = player.activeTraits.gold_sail_guild ?? 0;
  const bp = getActiveBreakpoint('gold_sail_guild', guildCount);
  if (!bp) return 0;

  let gain = outcome === 'win' ? (bp.params.winCargo ?? 2) : (bp.params.lossCargo ?? 1);
  if (outcome === 'win' && player.augments.includes('aug_guild_charter')) {
    gain += 1;
  }
  player.merchantCargo += gain;
  return gain;
}

export interface MerchantRedeemResult {
  ok: boolean;
  reason?: string;
  summary?: string;
}

/**
 * Redeem 金帆商会 cargo at one of the 6 explicit reward tiers (4 / 8 / 12 / 18 / 26 / 36).
 * Preserves shared champion pool conservation on tier 6 (36 cargo) 5-cost grant.
 */
export function redeemMerchantReward(
  player: PlayerStateInternal,
  tier: number,
  pool: SharedChampionPool,
  rng: SeededRng,
  roundKey: string,
  createUnitId: () => string
): MerchantRedeemResult {
  const cfg = SEASON1_RULES.merchantRewards.find((r) => r.tier === tier);
  if (!cfg) return { ok: false, reason: `无效商会兑换档位 ${tier}` };
  if (player.merchantCargo < cfg.costCargo) {
    return { ok: false, reason: `货物不足（需要 ${cfg.costCargo}，当前 ${player.merchantCargo}）` };
  }

  player.merchantCargo -= cfg.costCargo;

  if (tier === 1) {
    // 4 cargo -> 5 gold
    const goldAmt = cfg.amount ?? 5;
    recordGoldDelta(player, roundKey, goldAmt, 'merchant_redeem_t1');
    return { ok: true, summary: `兑换 ${goldAmt} 金币` };
  }

  if (tier === 2) {
    // 8 cargo -> 1 random base component
    const comp = rng.pick(BASE_COMPONENTS);
    player.itemsInventory.push(comp.id);
    return { ok: true, summary: `兑换散件【${comp.name}】` };
  }

  if (tier === 3) {
    // 12 cargo -> 1 random crafted item
    const crafted = rng.pick(CRAFTED_ITEMS);
    player.itemsInventory.push(crafted.id);
    return { ok: true, summary: `兑换成装【${crafted.name}】` };
  }

  if (tier === 4) {
    // 18 cargo -> 1 crafted item + 8 gold
    const crafted = rng.pick(CRAFTED_ITEMS);
    player.itemsInventory.push(crafted.id);
    recordGoldDelta(player, roundKey, 8, 'merchant_redeem_t4');
    return { ok: true, summary: `兑换成装【${crafted.name}】+ 8 金币` };
  }

  if (tier === 5) {
    // 26 cargo -> 1 emblem + 1 crafted item + 1 remover
    const emblem = rng.pick(EMBLEM_ITEMS);
    const crafted = rng.pick(CRAFTED_ITEMS);
    player.itemsInventory.push(emblem.id, crafted.id, 'item_remover');
    return { ok: true, summary: `兑换纹章【${emblem.name}】+ 成装【${crafted.name}】+ 拆卸器` };
  }

  // Tier 6 (36 cargo): 5-cost champion (2★ if 3 copies remain in pool else 1★ + 10g) + crafted item + 15g
  const crafted = rng.pick(CRAFTED_ITEMS);
  player.itemsInventory.push(crafted.id);
  recordGoldDelta(player, roundKey, 15, 'merchant_redeem_t6');

  const fiveCosts = CHAMPIONS.filter((c) => c.cost === 5 && pool.remaining(c.id) > 0);
  if (fiveCosts.length > 0) {
    const picked = rng.pick(fiveCosts);
    const canTwoStar = pool.remaining(picked.id) >= 3;
    const freeSlot = findFreeBenchSlot(player);
    if (freeSlot >= 0) {
      if (canTwoStar) {
        pool.take(picked.id, 3);
        const u: UnitInstance = {
          instanceId: createUnitId(),
          championId: picked.id,
          star: 2,
          items: [],
          location: 'bench',
          row: -1,
          col: -1,
          benchSlot: freeSlot,
        };
        player.bench.push(u);
        tryAutoStarUp(player);
        return { ok: true, summary: `传说满仓：2★【${picked.name}】+【${crafted.name}】+ 15 金币` };
      } else {
        pool.take(picked.id, 1);
        recordGoldDelta(player, roundKey, 10, 'merchant_redeem_t6_comp');
        player.bench.push({
          instanceId: createUnitId(),
          championId: picked.id,
          star: 1,
          items: [],
          location: 'bench',
          row: -1,
          col: -1,
          benchSlot: freeSlot,
        });
        tryAutoStarUp(player);
        return { ok: true, summary: `传说满仓：1★【${picked.name}】+【${crafted.name}】+ 25 金币` };
      }
    }
  }

  recordGoldDelta(player, roundKey, 15, 'merchant_redeem_t6_fallback');
  return { ok: true, summary: `传说满仓：【${crafted.name}】+ 30 金币` };
}
