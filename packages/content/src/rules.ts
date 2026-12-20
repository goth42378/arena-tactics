import type { SeasonRulesConfig } from '@arena/shared';
import rulesJson from '../../../configs/season1_rules.json';

export const SEASON1_RULES: SeasonRulesConfig = rulesJson as SeasonRulesConfig;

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
