import type { PlayerObservation } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { isConsumable } from '@arena/content';
import type { ArenaBot, BotActionRunner } from '@arena/ai-sdk';

/**
 * Pure random-legal bot used for Test 1 (100-game stability stress testing).
 * Exercises every legal action type safely without cheating.
 */
export const RANDOM_LEGAL_BOT: ArenaBot = {
  meta: {
    id: 'random_legal',
    code: 'AI-RAND',
    name: '随机合法测试者',
    style: '随机合法动作',
    description: '仅用于 100 局稳定性与规则守恒压力测试的随机合法策略。',
    version: '0.1.0',
    accentColor: '#64748b',
  },

  chooseAugment(obs: PlayerObservation, rng: SeededRng): string {
    const choices = obs.self.pendingAugmentChoices ?? [];
    return choices.length > 0 ? rng.pick(choices) : '';
  },

  chooseAuctionBid(obs: PlayerObservation, rng: SeededRng): { lotIndex: number | null; amount: number } {
    if (!obs.auctionLots || obs.auctionLots.length === 0 || obs.self.gold <= 0) {
      return { lotIndex: null, amount: 0 };
    }
    if (rng.next() < 0.25) return { lotIndex: null, amount: 0 };
    const lot = rng.pick(obs.auctionLots);
    if (obs.self.gold < lot.reservePrice) return { lotIndex: null, amount: 0 };
    const amount = rng.nextInt(lot.reservePrice, Math.min(obs.self.gold, lot.reservePrice + 10));
    return { lotIndex: lot.lotIndex, amount };
  },

  planRound(runner: BotActionRunner, rng: SeededRng): void {
    const steps = rng.nextInt(3, 12);
    for (let i = 0; i < steps && runner.actionsRemaining() > 2; i++) {
      const obs = runner.getObservation();
      const roll = rng.next();
      if (roll < 0.35) {
        const buyable = obs.self.shop.filter((s) => !s.purchased && s.championId && s.cost <= obs.self.gold);
        if (buyable.length > 0 && obs.self.bench.length < 10) {
          runner.act({ type: 'BUY_SHOP', slotIndex: rng.pick(buyable).slotIndex });
        }
      } else if (roll < 0.50 && obs.self.gold >= 4 && obs.self.level < 9) {
        runner.act({ type: 'BUY_XP' });
      } else if (roll < 0.62 && obs.self.gold >= obs.self.refreshCost) {
        runner.act({ type: 'REFRESH_SHOP' });
      } else if (roll < 0.78 && obs.self.bench.length > 0 && obs.self.board.length < obs.self.level) {
        const u = rng.pick(obs.self.bench);
        runner.act({ type: 'MOVE_TO_BOARD', instanceId: u.instanceId, row: rng.nextInt(0, 3), col: rng.nextInt(0, 6) });
      } else if (roll < 0.90 && obs.self.itemsInventory.length > 0 && obs.self.board.length > 0) {
        const idx = obs.self.itemsInventory.findIndex((id) => !isConsumable(id));
        if (idx >= 0) {
          const target = rng.pick(obs.self.board);
          if (target.items.length < 3) {
            runner.act({ type: 'EQUIP_ITEM', itemIndex: idx, targetInstanceId: target.instanceId });
          }
        }
      } else if (obs.self.bench.length > 5) {
        runner.act({ type: 'SELL_UNIT', instanceId: rng.pick(obs.self.bench).instanceId });
      }
    }
  },
};
