import { describe, expect, it } from 'vitest';
import {
  ALL_TRAITS,
  AUGMENTS,
  BASE_COMPONENTS,
  CHAMPIONS,
  CLASS_TRAITS,
  CRAFTED_ITEMS,
  EMBLEM_ITEMS,
  FACTION_TRAITS,
  MECHANICAL_CONSTRUCTS,
  SEASON1_RULES,
  combineComponents,
  validateSeason1Content,
} from '@arena/content';

describe('Season 1 Content Integrity', () => {
  it('passes validateSeason1Content with zero errors', () => {
    const report = validateSeason1Content();
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
  });

  it('contains exact required roster, traits, items, and augments counts', () => {
    expect(FACTION_TRAITS).toHaveLength(8);
    expect(CLASS_TRAITS).toHaveLength(8);
    expect(ALL_TRAITS).toHaveLength(16);
    expect(CHAMPIONS).toHaveLength(40);
    expect(BASE_COMPONENTS).toHaveLength(8);
    expect(CRAFTED_ITEMS).toHaveLength(36);
    expect(AUGMENTS).toHaveLength(36);
    expect(EMBLEM_ITEMS.length).toBeGreaterThanOrEqual(8);
    expect(Object.keys(MECHANICAL_CONSTRUCTS)).toHaveLength(3);
  });

  it('covers all 36 unordered component pairs and at least 6 melee-focused items', () => {
    const compIds = BASE_COMPONENTS.map((c) => c.id);
    let pairCount = 0;
    for (let i = 0; i < compIds.length; i++) {
      for (let j = i; j < compIds.length; j++) {
        const crafted = combineComponents(compIds[i], compIds[j]);
        expect(crafted, `Missing recipe for ${compIds[i]} + ${compIds[j]}`).toBeDefined();
        pairCount++;
      }
    }
    expect(pairCount).toBe(36);
    const meleeItems = CRAFTED_ITEMS.filter((i) => i.meleeFocused);
    expect(meleeItems.length).toBeGreaterThanOrEqual(6);
  });

  it('has exactly 2 permanent-growth champions (chiyu and taiwei) with strict caps', () => {
    const growthChamps = CHAMPIONS.filter((c) => Boolean(c.permanentGrowth));
    expect(growthChamps.map((c) => c.id).sort()).toEqual(['chiyu', 'taiwei']);
    const chiyu = CHAMPIONS.find((c) => c.id === 'chiyu')!;
    const taiwei = CHAMPIONS.find((c) => c.id === 'taiwei')!;
    expect(chiyu.permanentGrowth?.maxBonus).toBe(40);
    expect(taiwei.permanentGrowth?.maxBonus).toBe(400);
  });

  it('has 12 economy, 12 combat, and 12 trait_build augments', () => {
    expect(AUGMENTS.filter((a) => a.category === 'economy')).toHaveLength(12);
    expect(AUGMENTS.filter((a) => a.category === 'combat')).toHaveLength(12);
    expect(AUGMENTS.filter((a) => a.category === 'trait_build')).toHaveLength(12);
  });

  it('enforces exact pool sizes and economy constants in rules config', () => {
    expect(SEASON1_RULES.poolSizesByCost).toEqual({ '1': 36, '2': 30, '3': 24, '4': 16, '5': 10 });
    expect(SEASON1_RULES.board.benchSize).toBe(10);
    expect(SEASON1_RULES.board.playerRows).toBe(4);
    expect(SEASON1_RULES.board.cols).toBe(7);
    expect(SEASON1_RULES.playerDefaults.startingHp).toBe(100);
    expect(SEASON1_RULES.playerDefaults.startingGold).toBe(6);
    expect(SEASON1_RULES.economy.baseMaxInterest).toBe(5);
  });
});
