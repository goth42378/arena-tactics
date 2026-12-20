import type { PlayerStateInternal, ShopSlot } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { CHAMPIONS, CHAMPION_BY_ID, SEASON1_RULES, getShopOddsForLevel } from '@arena/content';

export interface PoolConservationReport {
  ok: boolean;
  discrepancies: Array<{
    championId: string;
    expected: number;
    actual: number;
    inPool: number;
    onBoards: number;
    onBenches: number;
    inShops: number;
  }>;
}

/**
 * Finite shared champion pool enforcing exact copy conservation across all 8 players:
 *  1-cost: 36, 2-cost: 30, 3-cost: 24, 4-cost: 16, 5-cost: 10.
 */
export class SharedChampionPool {
  private counts = new Map<string, number>();
  private initialCounts = new Map<string, number>();

  constructor() {
    this.reset();
  }

  reset(): void {
    this.counts.clear();
    this.initialCounts.clear();
    for (const champ of CHAMPIONS) {
      const sz = SEASON1_RULES.poolSizesByCost[String(champ.cost)] ?? 10;
      this.counts.set(champ.id, sz);
      this.initialCounts.set(champ.id, sz);
    }
  }

  remaining(championId: string): number {
    return this.counts.get(championId) ?? 0;
  }

  initialSize(championId: string): number {
    return this.initialCounts.get(championId) ?? 0;
  }

  take(championId: string, count = 1): boolean {
    if (count <= 0) return true;
    const cur = this.counts.get(championId) ?? 0;
    if (cur < count) return false;
    this.counts.set(championId, cur - count);
    return true;
  }

  returnCopies(championId: string, count = 1): void {
    if (count <= 0) return;
    const cur = this.counts.get(championId) ?? 0;
    const max = this.initialCounts.get(championId) ?? cur + count;
    this.counts.set(championId, Math.min(max, cur + count));
  }

  static copiesForStar(star: 1 | 2 | 3): number {
    return star === 1 ? 1 : star === 2 ? 3 : 9;
  }

  /**
   * Release all unpurchased cards in a player's shop back to the shared pool.
   */
  releaseShop(shop: ShopSlot[]): void {
    for (const slot of shop) {
      if (!slot.purchased && slot.championId) {
        this.returnCopies(slot.championId, 1);
      }
    }
  }

  /**
   * Draw `slotCount` shop slots for a given player level using official odds.
   * Drawn cards are temporarily held out of the shared pool until bought or released.
   */
  drawShop(level: number, rng: SeededRng, slotCount = SEASON1_RULES.shopSlots): ShopSlot[] {
    const odds = getShopOddsForLevel(level);
    const slots: ShopSlot[] = [];

    for (let i = 0; i < slotCount; i++) {
      const chosenCost = this.pickAvailableCost(odds, rng);
      if (chosenCost === null) {
        slots.push({ slotIndex: i, championId: '', cost: 1, purchased: true });
        continue;
      }

      const candidates = CHAMPIONS.filter((c) => c.cost === chosenCost && this.remaining(c.id) > 0);
      const weights = candidates.map((c) => this.remaining(c.id));
      const picked = rng.weightedPick(candidates, weights);
      this.take(picked.id, 1);
      slots.push({
        slotIndex: i,
        championId: picked.id,
        cost: picked.cost,
        purchased: false,
      });
    }

    return slots;
  }

  private pickAvailableCost(odds: Record<number, number>, rng: SeededRng): number | null {
    const costs = [1, 2, 3, 4, 5];
    const availableCosts: number[] = [];
    const weights: number[] = [];
    for (const cost of costs) {
      const w = odds[cost] ?? 0;
      if (w <= 0) continue;
      const totalRem = this.totalRemainingForCost(cost);
      if (totalRem > 0) {
        availableCosts.push(cost);
        weights.push(w);
      }
    }
    if (availableCosts.length > 0) {
      return rng.weightedPick(availableCosts, weights);
    }
    // Fallback: any cost that still has copies remaining
    for (const cost of costs) {
      if (this.totalRemainingForCost(cost) > 0) return cost;
    }
    return null;
  }

  totalRemainingForCost(cost: number): number {
    let sum = 0;
    for (const champ of CHAMPIONS) {
      if (champ.cost === cost) sum += this.remaining(champ.id);
    }
    return sum;
  }

  /**
   * Return all copies owned by an eliminated player (board + bench + unpurchased shop) back to pool.
   */
  returnPlayerAssets(player: PlayerStateInternal): void {
    for (const u of player.board) {
      if (CHAMPION_BY_ID[u.championId]) {
        this.returnCopies(u.championId, SharedChampionPool.copiesForStar(u.star));
      }
    }
    for (const u of player.bench) {
      if (CHAMPION_BY_ID[u.championId]) {
        this.returnCopies(u.championId, SharedChampionPool.copiesForStar(u.star));
      }
    }
    this.releaseShop(player.shop);
    player.board = [];
    player.bench = [];
    player.shop = [];
  }

  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of this.counts.entries()) out[k] = v;
    return out;
  }

  /**
   * Verify strict pool conservation invariant across all players and the shared pool.
   * For every champion: inPool + onBoards + onBenches + unpurchasedInShops === initialSize.
   */
  verifyConservation(players: readonly PlayerStateInternal[]): PoolConservationReport {
    const discrepancies: PoolConservationReport['discrepancies'] = [];
    for (const champ of CHAMPIONS) {
      const expected = this.initialSize(champ.id);
      const inPool = this.remaining(champ.id);
      let onBoards = 0;
      let onBenches = 0;
      let inShops = 0;
      for (const p of players) {
        for (const u of p.board) {
          if (u.championId === champ.id) onBoards += SharedChampionPool.copiesForStar(u.star);
        }
        for (const u of p.bench) {
          if (u.championId === champ.id) onBenches += SharedChampionPool.copiesForStar(u.star);
        }
        for (const s of p.shop) {
          if (!s.purchased && s.championId === champ.id) inShops += 1;
        }
      }
      const actual = inPool + onBoards + onBenches + inShops;
      if (actual !== expected) {
        discrepancies.push({ championId: champ.id, expected, actual, inPool, onBoards, onBenches, inShops });
      }
    }
    return { ok: discrepancies.length === 0, discrepancies };
  }
}
