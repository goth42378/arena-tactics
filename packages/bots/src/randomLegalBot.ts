import type { PlayerObservation } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { isConsumable } from '@arena/content';
import {
  ArenaBot,
  BotActionRunner,
  canBuyShopSlot,
  canBuyXp,
  canEquipItem,
  canMoveToBoard,
  canRefreshShop,
  canSellUnit,
} from '@arena/ai-sdk';

/**
 * Pure random-legal bot used for Test 1 (100-game stability stress testing).
 * Exercises every legal action type safely without cheating or emitting illegal moves.
 */
export const RANDOM_LEGAL_BOT: ArenaBot = {
  meta: {
    id: 'random_legal',
    code: 'AI-RAND',
    name: '随机合法测试者',
    style: '随机合法动作',
    description: '仅用于 100 局稳定性与规则守恒压力测试的随机合法策略。',
    version: '0.2.0',
    accentColor: '#64748b',
  },

  chooseAugment(obs: PlayerObservation, rng: SeededRng): string {
    const choices = obs.self.pendingAugmentChoices ?? [];
    return choices.length > 0 ? rng.pick(choices) : '';
  },

  chooseAuctionBid(obs: PlayerObservation, rng: SeededRng): { lotIndex: number | null; amount: number } {
    const voucher = obs.auctionVouchers?.[obs.self.playerId] ?? 0;
    const budget = obs.self.gold + voucher;
    if (!obs.auctionLots || obs.auctionLots.length === 0 || budget <= 0) {
      return { lotIndex: null, amount: 0 };
    }
    if (rng.next() < 0.25) return { lotIndex: null, amount: 0 };
    const affordable = obs.auctionLots.filter((l) => l.reservePrice <= budget);
    if (affordable.length === 0) return { lotIndex: null, amount: 0 };
    const lot = rng.pick(affordable);
    const amount = rng.nextInt(lot.reservePrice, Math.min(budget, lot.reservePrice + 10));
    return { lotIndex: lot.lotIndex, amount };
  },

  planRound(runner: BotActionRunner, rng: SeededRng): void {
    const steps = rng.nextInt(3, 12);
    for (let i = 0; i < steps && runner.actionsRemaining() > 2; i++) {
      const obs = runner.getObservation();
      const roll = rng.next();
      if (roll < 0.35) {
        const buyable = obs.self.shop.filter((s) => canBuyShopSlot(obs, s.slotIndex).ok);
        if (buyable.length > 0) {
          runner.act({ type: 'BUY_SHOP', slotIndex: rng.pick(buyable).slotIndex });
        }
      } else if (roll < 0.50 && canBuyXp(obs).ok) {
        runner.act({ type: 'BUY_XP' });
      } else if (roll < 0.62 && canRefreshShop(obs).ok) {
        runner.act({ type: 'REFRESH_SHOP' });
      } else if (roll < 0.78 && obs.self.bench.length > 0 && obs.self.board.length < obs.self.level) {
        const u = rng.pick(obs.self.bench);
        const row = rng.nextInt(0, 3);
        const col = rng.nextInt(0, 6);
        if (canMoveToBoard(obs, u.instanceId, row, col).ok) {
          runner.act({ type: 'MOVE_TO_BOARD', instanceId: u.instanceId, row, col });
        }
      } else if (roll < 0.90 && obs.self.itemsInventory.length > 0 && obs.self.board.length > 0) {
        const idx = obs.self.itemsInventory.findIndex((id) => !isConsumable(id));
        if (idx >= 0) {
          const legalTargets = obs.self.board.filter((t) => canEquipItem(obs, idx, t.instanceId).ok);
          if (legalTargets.length > 0) {
            runner.act({ type: 'EQUIP_ITEM', itemIndex: idx, targetInstanceId: rng.pick(legalTargets).instanceId });
          }
        }
      } else if (obs.self.bench.length > 5) {
        const target = rng.pick(obs.self.bench);
        if (canSellUnit(obs, target.instanceId).ok) {
          runner.act({ type: 'SELL_UNIT', instanceId: target.instanceId });
        }
      }
    }
  },
};
