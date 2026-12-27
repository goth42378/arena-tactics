import type { SeasonRulesConfig } from '@arena/shared';
import rulesJson from '../../../configs/season1_rules.json';

export const SEASON1_RULES: SeasonRulesConfig = rulesJson as SeasonRulesConfig;

const ONE_STAR = { hp: 1, ad: 1, ap: 0 };
const TWO_STAR = { hp: 1.8, ad: 1.55, ap: 0 };

/** Global damage ramps continuously, without changing attack or spell clocks. */
export function combatDamageMultiplier(seconds: number) {
  const c = SEASON1_RULES.combat;
  const regular = Math.max(0, Math.min(seconds, c.baseDurationSec) - c.rampStartSec);
  const overtime = Math.max(0, seconds - c.baseDurationSec);
  return 1 + regular * c.damageRampPerSec + overtime * c.overtimeDamageRampPerSec;
}

/** HP and AD are base multipliers, AP is a flat bonus. Shared with the client. */
export function starStats(cost: number, star: 1 | 2 | 3) {
  if (star === 1) return ONE_STAR;
  if (star === 2) return TWO_STAR;
  return SEASON1_RULES.combat.threeStarByCost[cost] ?? SEASON1_RULES.combat.threeStarByCost[5];
}

export function getStreakBonus(streak: number, rules: SeasonRulesConfig = SEASON1_RULES): number {
  let bonus = 0;
  for (const row of rules.economy.streakBonuses) {
    if (streak >= row.minStreak) bonus = row.bonus;
  }
  return bonus;
}

export function getXpToNextLevel(level: number, rules: SeasonRulesConfig = SEASON1_RULES): number {
  return rules.economy.levelXp[String(level)] ?? 0;
}

export function getSellValue(cost: number, star: 1 | 2 | 3): number {
  if (star === 1) return Math.max(1, cost);
  if (star === 2) return Math.max(1, cost * 3 - 1);
  return Math.max(1, cost * 9 - 3);
}

export function getStageBaseDamage(stage: number, rules: SeasonRulesConfig = SEASON1_RULES): number {
  return rules.combat.stageBaseDamage[String(stage)] ?? (stage >= 9 ? 30 : 2);
}

export function getUnitStarDamage(star: 1 | 2 | 3, rules: SeasonRulesConfig = SEASON1_RULES): number {
  return rules.combat.damagePerSurvivingUnitByStar[String(star)] ?? 1;
}

export function getShopOddsForLevel(level: number, rules: SeasonRulesConfig = SEASON1_RULES): Record<number, number> {
  const clamped = Math.max(rules.playerDefaults.minLevel, Math.min(rules.playerDefaults.maxLevel, level));
  const raw = rules.shopOddsByLevel[String(clamped)] ?? rules.shopOddsByLevel['3'];
  return {
    1: raw['1'] ?? 0,
    2: raw['2'] ?? 0,
    3: raw['3'] ?? 0,
    4: raw['4'] ?? 0,
    5: raw['5'] ?? 0,
  };
}
