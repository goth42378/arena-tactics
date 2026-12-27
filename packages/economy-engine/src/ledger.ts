import type { PlayerStateInternal } from '@arena/shared';
import { SEASON1_RULES, getStreakBonus, getXpToNextLevel } from '@arena/content';

export function recordGoldDelta(
  player: PlayerStateInternal,
  roundKey: string,
  delta: number,
  reason: string,
  detail?: string
): void {
  const intDelta = Math.trunc(delta);
  const next = player.gold + intDelta;
  if (next < 0) {
    throw new Error(`Negative gold prevented for ${player.playerId}: ${player.gold} + ${intDelta} (${reason})`);
  }
  player.gold = next;
  player.ledger.push({
    roundKey,
    seq: player.ledger.length + 1,
    delta: intDelta,
    balanceAfter: player.gold,
    reason,
    detail,
  });
}

export function getMaxInterest(player: PlayerStateInternal): number {
  let cap = SEASON1_RULES.economy.baseMaxInterest; // 5
  if (player.augments.includes('aug_compound_interest')) cap += 2;
  if (player.augments.includes('aug_golden_ledger')) cap += 3;
  return cap;
}

export function computeExpectedInterest(player: PlayerStateInternal): number {
  const step = SEASON1_RULES.economy.interestStep; // 10
  return Math.min(getMaxInterest(player), Math.floor(Math.max(0, player.gold) / step));
}

export function getRefreshCost(player: PlayerStateInternal): number {
  const base = SEASON1_RULES.economy.shopRefreshCost; // 2
  if (player.rollsThisRound !== 0) return base;
  const levelDiscount = SEASON1_RULES.economy.firstRefreshDiscountByLevel?.[player.level] ?? 0;
  const augmentDiscount = player.augments.includes('aug_clearance_sale') ? 1 : 0;
  return Math.max(0, base - levelDiscount - augmentDiscount);
}

export function addXpAndLevelUp(player: PlayerStateInternal, xpGain: number): number {
  if (xpGain <= 0) return 0;
  const maxLevel = SEASON1_RULES.playerDefaults.maxLevel;
  let levelsGained = 0;
  if (player.level >= maxLevel) {
    player.xp = 0;
    return 0;
  }
  player.xp += xpGain;
  while (player.level < maxLevel) {
    const need = getXpToNextLevel(player.level);
    if (need <= 0 || player.xp < need) break;
    player.xp -= need;
    player.level += 1;
    levelsGained += 1;
  }
  if (player.level >= maxLevel) {
    player.xp = 0;
  }
  return levelsGained;
}

export interface RoundSettlementInput {
  stage: number;
  roundInStage: number;
  roundKey: string;
  roundType: 'pve' | 'pvp' | 'auction';
  combatOutcome: 'win' | 'loss' | 'tie' | 'auction';
}

/**
 * Authoritative exact 8-step end-of-round economic settlement order:
 *  1. Combat ends (handled prior to calling this).
 *  2. PvP win bonus (+1g) + combat-outcome augments (conqueror_bounty / veteran_pension).
 *  3. Win/loss streak update (PvP only; PvE & auction preserve streak).
 *  4. Interest calculation (using post-win-bonus gold, capped at getMaxInterest).
 *  5. Base round income (Stage 1: 2/3/4g; Stage 2+: 5g; minus venture_capital penalty if active) + Streak bonus.
 *  6. Long-termism tracking (no-roll XP bonus).
 *  7. Natural +2 XP for entering next round (skipped on auction if configured false).
 *  8. Shop refresh (handled by MatchEngine when entering next round).
 */
export function settleRoundEconomy(player: PlayerStateInternal, input: RoundSettlementInput): void {
  if (!player.alive) return;

  // Auction round economy policy
  if (input.roundType === 'auction') {
    if (SEASON1_RULES.auction.grantRoundIncomeOnAuction) {
      const interest = computeExpectedInterest(player);
      if (interest > 0) recordGoldDelta(player, input.roundKey, interest, 'interest');
      recordGoldDelta(player, input.roundKey, SEASON1_RULES.economy.baseIncome, 'base_income');
    }
    if (SEASON1_RULES.auction.grantNaturalXpOnAuction) {
      addXpAndLevelUp(player, SEASON1_RULES.economy.naturalXpPerRound);
    }
    return;
  }

  // Step 2 & 3: PvP win bonus, augment combat payouts, and streak update
  if (input.roundType === 'pvp') {
    if (input.combatOutcome === 'win') {
      recordGoldDelta(player, input.roundKey, SEASON1_RULES.economy.winBonus, 'pvp_win_bonus');
      if (player.augments.includes('aug_conqueror_bounty')) {
        recordGoldDelta(player, input.roundKey, 1, 'augment_conqueror_bounty');
        addXpAndLevelUp(player, 1);
      }
      player.winStreak += 1;
      player.lossStreak = 0;
      player.totalWins += 1;
    } else if (input.combatOutcome === 'loss') {
      if (player.augments.includes('aug_veteran_pension')) {
        recordGoldDelta(player, input.roundKey, 2, 'augment_veteran_pension');
      }
      player.lossStreak += 1;
      player.winStreak = 0;
      player.totalLosses += 1;
    } else if (input.combatOutcome === 'tie') {
      player.winStreak = 0;
      player.lossStreak = 0;
    }
  }

  // Step 4: Interest (computed AFTER win bonus!)
  const interest = computeExpectedInterest(player);
  if (interest > 0) {
    recordGoldDelta(player, input.roundKey, interest, 'interest');
  }

  // Step 5: Base income + streak bonus
  let baseIncome = SEASON1_RULES.economy.baseIncome;
  if (input.stage === 1) {
    baseIncome = SEASON1_RULES.economy.stage1BaseIncome[input.roundInStage - 1] ?? 4;
  }
  if (player.riskCapitalPenaltyRoundsLeft > 0) {
    baseIncome = Math.max(0, baseIncome - 2);
    player.riskCapitalPenaltyRoundsLeft -= 1;
  }
  if (baseIncome > 0) {
    recordGoldDelta(player, input.roundKey, baseIncome, 'base_income');
  }

  const activeStreak = Math.max(player.winStreak, player.lossStreak);
  const streakBonus = input.stage >= 2 ? getStreakBonus(activeStreak) : 0;
  if (streakBonus > 0) {
    recordGoldDelta(
      player,
      input.roundKey,
      streakBonus,
      player.winStreak > 0 ? 'win_streak_bonus' : 'loss_streak_bonus',
      `streak=${activeStreak}`
    );
  }

  // Step 6: Long-termism augment tracking
  if (player.rollsThisRound === 0) {
    player.roundsWithoutRoll += 1;
    if (player.augments.includes('aug_long_termism') && player.roundsWithoutRoll % 2 === 0) {
      addXpAndLevelUp(player, 4);
    }
  } else {
    player.roundsWithoutRoll = 0;
  }
  player.rollsThisRound = 0;

  // Step 7: Natural XP into next round
  addXpAndLevelUp(player, SEASON1_RULES.economy.naturalXpPerRound);
}

export function verifyLedgerIntegrity(player: PlayerStateInternal): { ok: boolean; error?: string } {
  let balance = SEASON1_RULES.playerDefaults.startingGold;
  for (const e of player.ledger) {
    balance += e.delta;
    if (balance < 0) return { ok: false, error: `Negative ledger balance at seq ${e.seq}: ${balance}` };
    if (balance !== e.balanceAfter) {
      return { ok: false, error: `Ledger mismatch at seq ${e.seq}: expected ${balance}, got ${e.balanceAfter}` };
    }
  }
  if (balance !== player.gold) {
    return { ok: false, error: `Final gold mismatch for ${player.playerId}: ledger=${balance}, player=${player.gold}` };
  }
  return { ok: true };
}
