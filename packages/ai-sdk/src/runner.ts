import type { ActionValidationResult, PlayerAction, PlayerObservation } from '@arena/shared';
import { SeededRng, MAX_ACTIONS_PER_PLANNING_ROUND } from '@arena/shared';
import type { MatchEngine } from '@arena/game-core';
import type { ArenaBot, BotActionRunner, BotDecisionStats } from './types';

export { MAX_ACTIONS_PER_PLANNING_ROUND };

export interface ActionExecutionHookEvent {
  playerId: string;
  botId: string;
  roundIndex: number;
  stage: number;
  phase: string;
  action: PlayerAction;
  result: ActionValidationResult;
  benchCountBefore: number;
  boardCountBefore: number;
  levelBefore: number;
  refreshCostBefore: number;
  actionsRemainingAfter: number;
}

export type ActionExecutionHook = (ev: ActionExecutionHookEvent) => void;

export class BotRegistry {
  private bots = new Map<string, ArenaBot>();

  register(bot: ArenaBot): void {
    this.bots.set(bot.meta.id, bot);
  }

  get(id: string): ArenaBot | undefined {
    return this.bots.get(id);
  }

  list(): ArenaBot[] {
    return [...this.bots.values()];
  }
}

export function createBotStats(botId: string): BotDecisionStats {
  return { botId, decisions: 0, totalDecisionMs: 0, illegalAttempts: 0, fallbackCount: 0 };
}

export function executeBotAugment(
  engine: MatchEngine,
  playerId: string,
  bot: ArenaBot,
  rng: SeededRng,
  stats?: BotDecisionStats
): void {
  const obs = engine.getObservation(playerId);
  const choices = obs.self.pendingAugmentChoices;
  if (!choices || choices.length === 0) return;

  const t0 = performance.now();
  let picked = choices[0];
  try {
    const candidate = bot.chooseAugment(obs, rng);
    if (choices.includes(candidate)) {
      picked = candidate;
    } else if (stats) {
      stats.illegalAttempts++;
      stats.fallbackCount++;
    }
  } catch {
    if (stats) stats.fallbackCount++;
  }
  const res = engine.applyAction(playerId, { type: 'CHOOSE_AUGMENT', augmentId: picked });
  if (!res.ok) {
    engine.applyAction(playerId, { type: 'CHOOSE_AUGMENT', augmentId: choices[0] });
    if (stats) stats.fallbackCount++;
  }
  if (stats) {
    stats.decisions++;
    stats.totalDecisionMs += performance.now() - t0;
  }
}

export function executeBotAuctionBid(
  engine: MatchEngine,
  playerId: string,
  bot: ArenaBot,
  rng: SeededRng,
  stats?: BotDecisionStats
): void {
  const obs = engine.getObservation(playerId);
  if (!obs.auctionLots || obs.auctionLots.length === 0) return;

  const voucher = obs.auctionVouchers?.[playerId] ?? 0;
  const maxBudget = obs.self.gold + voucher;
  const t0 = performance.now();
  let bid: { lotIndex: number | null; amount: number } = { lotIndex: null, amount: 0 };
  try {
    const raw = bot.chooseAuctionBid(obs, rng);
    if (raw.lotIndex !== null && raw.lotIndex >= 0 && raw.lotIndex < obs.auctionLots.length) {
      const amt = Math.max(0, Math.min(Math.floor(raw.amount), maxBudget));
      bid = { lotIndex: amt > 0 ? raw.lotIndex : null, amount: amt };
    }
  } catch {
    if (stats) stats.fallbackCount++;
  }

  const res = engine.applyAction(playerId, {
    type: 'SUBMIT_AUCTION_BID',
    lotIndex: bid.lotIndex,
    amount: bid.amount,
  });
  if (!res.ok) {
    engine.applyAction(playerId, { type: 'SUBMIT_AUCTION_BID', lotIndex: null, amount: 0 });
    if (stats) {
      stats.illegalAttempts++;
      stats.fallbackCount++;
    }
  }
  if (stats) {
    stats.decisions++;
    stats.totalDecisionMs += performance.now() - t0;
  }
}

export function executeBotPlanning(
  engine: MatchEngine,
  playerId: string,
  bot: ArenaBot,
  rng: SeededRng,
  stats?: BotDecisionStats,
  onAction?: ActionExecutionHook
): void {
  let remaining = engine.planningActionsLeft(playerId) ?? MAX_ACTIONS_PER_PLANNING_ROUND;
  let cachedObs: PlayerObservation | null = null;

  const runner: BotActionRunner = {
    getObservation: () => {
      if (!cachedObs) cachedObs = engine.getObservation(playerId);
      return cachedObs;
    },
    act: (action: PlayerAction): ActionValidationResult => {
      if (remaining <= 0) return { ok: false, reason: '本回合行动上限已用尽' };
      const preObs = onAction ? (cachedObs ?? engine.getObservation(playerId)) : null;
      remaining--;
      cachedObs = null;
      const res = engine.applyAction(playerId, action);
      if (!res.ok && stats) stats.illegalAttempts++;
      if (onAction && preObs) {
        onAction({
          playerId,
          botId: bot.meta.id,
          roundIndex: preObs.roundIndex,
          stage: preObs.stage,
          phase: preObs.phase,
          action,
          result: res,
          benchCountBefore: preObs.self.bench.length,
          boardCountBefore: preObs.self.board.length,
          levelBefore: preObs.self.level,
          refreshCostBefore: preObs.self.refreshCost,
          actionsRemainingAfter: remaining,
        });
      }
      return res;
    },
    actionsRemaining: () => remaining,
  };

  const t0 = performance.now();
  try {
    bot.planRound(runner, rng);
    // Optional helper hooks if bot implements them
    if (bot.chooseMechanicalConstruct && remaining > 0) {
      const obs = runner.getObservation();
      if ((obs.self.activeTraits.clockwork_forge ?? 0) >= 2) {
        const choice = bot.chooseMechanicalConstruct(obs, rng);
        if (choice) {
          runner.act({ type: 'SET_CONSTRUCT', ...choice });
        }
      }
    }
    if (bot.chooseTradeReward && remaining > 0) {
      const obs = runner.getObservation();
      if (obs.self.merchantCargo >= 4) {
        const tier = bot.chooseTradeReward(obs, rng);
        if (tier !== null) {
          runner.act({ type: 'REDEEM_MERCHANT', tier });
        }
      }
    }
  } catch {
    if (stats) stats.fallbackCount++;
  }
  engine.applyAction(playerId, { type: 'SET_READY', ready: true });

  if (stats) {
    stats.decisions++;
    stats.totalDecisionMs += performance.now() - t0;
  }
}

/**
 * Step all alive AI players through the current phase (augment_select, auction, or planning).
 * Human players are skipped so interactive UI controls them directly!
 */
export function runAiTurnsForCurrentPhase(
  engine: MatchEngine,
  botsByPlayerId: ReadonlyMap<string, ArenaBot>,
  rng: SeededRng,
  statsByPlayerId?: Map<string, BotDecisionStats>,
  onAction?: ActionExecutionHook,
  segment: 'all' | 'beforeHuman' | 'afterHuman' = 'all'
): void {
  // Splitting a solo phase around the human must reproduce the same order and
  // per-seat randomness as one uninterrupted headless phase.
  const order = engine.turnOrder();
  const phase = engine.phase;
  let pastHuman = false;
  for (const p of order) {
    if (p.isHuman) {
      if (segment === 'beforeHuman') break;
      pastHuman = true;
      continue;
    }
    if (segment === 'afterHuman' && !pastHuman) continue;
    const bot = botsByPlayerId.get(p.playerId);
    if (!bot) continue;
    const st = statsByPlayerId?.get(p.playerId);
    // Isolate each bot's internal RNG stream per player & phase (matches judge.mjs fairness!)
    const playerRng = rng.fork('agent', engine.roundIndex, p.seatIndex, phase);

    if (engine.phase === 'augment_select' && p.pendingAugmentChoices) {
      executeBotAugment(engine, p.playerId, bot, playerRng, st);
    } else if (engine.phase === 'auction') {
      executeBotAuctionBid(engine, p.playerId, bot, playerRng, st);
    } else if (engine.phase === 'planning') {
      executeBotPlanning(engine, p.playerId, bot, playerRng, st, onAction);
    }
  }
}
