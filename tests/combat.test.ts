import { describe, expect, it } from 'vitest';
import type { TargetingMode, UnitInstance } from '@arena/shared';
import { ALL_TRAITS, CHAMPIONS, CRAFTED_ITEMS } from '@arena/content';
import { simulateCombat } from '@arena/combat-engine';

function makeUnit(
  id: string,
  championId: string,
  row: number,
  col: number,
  star: 1 | 2 | 3 = 2,
  items: string[] = []
): UnitInstance {
  return {
    instanceId: id,
    championId,
    star,
    items,
    location: 'board',
    row,
    col,
    benchSlot: -1,
  };
}

describe('Combat Engine Core, Unit/Item/Trait Triggers & Targeting Benchmark', () => {
  it('produces byte-identical stateHash and events for identical seeds', () => {
    const team0 = {
      playerId: 'p0',
      playerHp: 100,
      units: [
        makeUnit('a1', 'tielei', 0, 2, 2, ['vanguard_buckler_blade']),
        makeUnit('a2', 'chiyu', 0, 4, 2, ['titans_greatsword', 'crimson_vow_axe']),
        makeUnit('a3', 'xinghuo', 3, 1, 2, ['battle_hymn_spear']),
        makeUnit('a4', 'huochong', 3, 5, 2, ['tempest_recurve']),
      ],
      augments: ['aug_iron_phalanx'],
    };
    const team1 = {
      playerId: 'p1',
      playerHp: 100,
      units: [
        makeUnit('b1', 'yanmu', 0, 3, 2, ['vanguard_buckler_blade']),
        makeUnit('b2', 'fengji', 0, 5, 2, ['bloodforged_glaive']),
        makeUnit('b3', 'liuguang', 3, 2, 2, ['chrono_accelerator']),
        makeUnit('b4', 'luming', 3, 6, 2, ['battle_hymn_spear']),
      ],
      augments: ['aug_keen_focus'],
    };

    const r1 = simulateCombat(team0, team1, { seed: 424242, stage: 3 });
    const r2 = simulateCombat(team0, team1, { seed: 424242, stage: 3 });

    expect(r1.stateHash).toBe(r2.stateHash);
    expect(r1.winner).toBe(r2.winner);
    expect(r1.durationSec).toBe(r2.durationSec);
    expect(r1.events.length).toBe(r2.events.length);
    expect(r1.events.length).toBeGreaterThan(20);
  });

  it('Test 5a: executes ALL 40 champions abilities cleanly without errors or NaNs', () => {
    for (let i = 0; i < CHAMPIONS.length; i++) {
      const champ = CHAMPIONS[i];
      const u0 = makeUnit(
        `test_${champ.id}`,
        champ.id,
        champ.stats.range <= 1 ? 0 : 2,
        3,
        2,
        ['battle_hymn_spear', 'runeblade_siphon']
      );
      const ally = makeUnit(`ally_${champ.id}`, 'tielei', 0, 2, 2, ['vanguard_buckler_blade']);
      const enemies = [
        makeUnit('e1', 'taiwei', 0, 2, 2),
        makeUnit('e2', 'yanmu', 0, 4, 2),
        makeUnit('e3', 'luming', 3, 3, 2),
      ];
      const res = simulateCombat(
        { playerId: 'p0', playerHp: 100, units: [u0, ally], augments: [] },
        { playerId: 'p1', playerHp: 100, units: enemies, augments: [] },
        { seed: 1000 + i, stage: 3 }
      );
      const stat = res.unitStats.find((s) => s.instanceId === u0.instanceId);
      expect(stat, `Missing stat for ${champ.id}`).toBeDefined();
      expect(Number.isFinite(stat!.damageDealt)).toBe(true);
      expect(
        stat!.castCount >= 1 || stat!.damageDealt > 0 || stat!.healingDone > 0 || stat!.shieldingDone > 0,
        `Champion ${champ.id} had zero combat output`
      ).toBe(true);
    }
  });

  it('Test 5b: executes ALL 36 crafted items cleanly without NaN or crashes', () => {
    for (let i = 0; i < CRAFTED_ITEMS.length; i++) {
      const item = CRAFTED_ITEMS[i];
      const res = simulateCombat(
        {
          playerId: 'p0',
          playerHp: 100,
          units: [
            makeUnit('u1', 'chiyu', 0, 3, 2, [item.id]),
            makeUnit('u2', 'xinghuo', 3, 3, 2, [item.id]),
          ],
          augments: [],
        },
        {
          playerId: 'p1',
          playerHp: 100,
          units: [
            makeUnit('e1', 'tielei', 0, 3, 2),
            makeUnit('e2', 'qingzhi', 3, 3, 2),
          ],
          augments: [],
        },
        { seed: 2000 + i, stage: 3 }
      );
      expect(res.durationSec).toBeGreaterThan(0);
      for (const s of res.unitStats) {
        expect(Number.isFinite(s.damageDealt)).toBe(true);
        expect(Number.isFinite(s.damageTaken)).toBe(true);
      }
    }
  });

  it('Test 5c: triggers key faction & class mechanics (Clockwork 3 constructs, Nether 4 revival, Astral Starfall, Crimson 8)', () => {
    // 1. Clockwork Forge 3 selectable Mechanical Constructs
    for (const constructType of ['heavy_bastion', 'auto_turret', 'energy_nexus'] as const) {
      const res = simulateCombat(
        {
          playerId: 'p0',
          playerHp: 100,
          units: [
            makeUnit('c1', 'maoding', 0, 2, 2),
            makeUnit('c2', 'huoyao', 3, 1, 2),
            makeUnit('c3', 'tongquan', 0, 4, 2),
          ],
          augments: [],
          constructChoice: { type: constructType, row: 0, col: 3 },
        },
        {
          playerId: 'p1',
          playerHp: 100,
          units: [makeUnit('e1', 'tielei', 0, 3, 2), makeUnit('e2', 'yanmu', 0, 4, 2)],
          augments: [],
        },
        { seed: 3100, stage: 3 }
      );
      const hasConstruct = res.initialUnits.some((u) => u.constructType === constructType);
      expect(hasConstruct, `Construct ${constructType} failed to spawn`).toBe(true);
    }

    // 2. Nether Court 4 single revival
    const netherRes = simulateCombat(
      {
        playerId: 'p0',
        playerHp: 100,
        units: [
          makeUnit('n1', 'guzu', 0, 2, 1),
          makeUnit('n2', 'hundeng', 3, 2, 1),
          makeUnit('n3', 'zhougu', 3, 4, 1),
          makeUnit('n4', 'minghuang', 2, 3, 1),
        ],
        augments: [],
      },
      {
        playerId: 'p1',
        playerHp: 100,
        units: [
          makeUnit('e1', 'zhanwang', 0, 2, 3, ['titans_greatsword']),
          makeUnit('e2', 'fenfeng', 0, 4, 3, ['executioner_edge']),
          makeUnit('e3', 'yexiao', 3, 3, 3, ['warlord_cleaver']),
        ],
        augments: [],
      },
      { seed: 3200, stage: 4 }
    );
    expect(netherRes.events.some((e) => e.kind === 'revive_start')).toBe(true);

    // 3. Astral Council 4 Starfall triggers cleanly without infinite recursion
    const astralRes = simulateCombat(
      {
        playerId: 'p0',
        playerHp: 100,
        units: [
          makeUnit('a1', 'xinghuo', 3, 1, 2, ['battle_hymn_spear']),
          makeUnit('a2', 'yinling', 3, 2, 2, ['battle_hymn_spear']),
          makeUnit('a3', 'xingfu', 3, 4, 2, ['battle_hymn_spear']),
          makeUnit('a4', 'liuguang', 3, 5, 2, ['battle_hymn_spear']),
          makeUnit('a5', 'tielei', 0, 3, 3, ['vanguard_buckler_blade']),
        ],
        augments: [],
      },
      {
        playerId: 'p1',
        playerHp: 100,
        units: [
          makeUnit('e1', 'taiwei', 0, 2, 3, ['vanguard_buckler_blade']),
          makeUnit('e2', 'yanmu', 0, 4, 3, ['vanguard_buckler_blade']),
          makeUnit('e3', 'gushu', 0, 3, 3, ['vanguard_buckler_blade']),
        ],
        augments: [],
      },
      { seed: 3300, stage: 4 }
    );
    expect(astralRes.events.some((e) => e.kind === 'trait_proc' && Boolean(e.label?.includes('星落')))).toBe(true);

    // 4. Crimson Empire 8 (7 champs + emblem) cheat-death trigger
    const crimsonRes = simulateCombat(
      {
        playerId: 'p0',
        playerHp: 100,
        units: [
          makeUnit('cr1', 'tielei', 0, 1, 1),
          makeUnit('cr2', 'huiya', 0, 2, 1),
          makeUnit('cr3', 'chiyu', 0, 3, 1),
          makeUnit('cr4', 'huochong', 3, 1, 1),
          makeUnit('cr5', 'fenfeng', 0, 4, 1),
          makeUnit('cr6', 'tiexue', 0, 5, 1),
          makeUnit('cr7', 'zhanwang', 0, 6, 1, ['emblem_crimson_empire']),
        ],
        augments: [],
      },
      {
        playerId: 'p1',
        playerHp: 100,
        units: [
          makeUnit('e1', 'zhanwang', 0, 3, 3, ['titans_greatsword', 'executioner_edge']),
          makeUnit('e2', 'xingzhu', 3, 3, 3, ['battle_hymn_spear']),
        ],
        augments: [],
      },
      { seed: 3400, stage: 5 }
    );
    expect(crimsonRes.events.some((e) => e.kind === 'trait_proc' && (e.label?.includes('赤锋') || e.label?.includes('不屈')))).toBe(true);

    expect(ALL_TRAITS).toHaveLength(16);
  });

  it('handles overtime ramp and explicit tie damage cleanly', () => {
    const tankWall = (prefix: string): UnitInstance[] => [
      makeUnit(`${prefix}1`, 'taiwei', 0, 2, 3, ['vanguard_buckler_blade']),
      makeUnit(`${prefix}2`, 'yanmu', 0, 4, 3, ['vanguard_buckler_blade']),
      makeUnit(`${prefix}3`, 'gushu', 0, 3, 3, ['vanguard_buckler_blade']),
      makeUnit(`${prefix}4`, 'luming', 3, 3, 3, ['battle_hymn_spear']),
    ];
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: tankWall('a'), augments: [] },
      { playerId: 'p1', playerHp: 100, units: tankWall('b'), augments: [] },
      { seed: 4400, stage: 4 }
    );
    expect(res.durationSec).toBeLessThanOrEqual(40.1);
    if (res.winner === 'tie') {
      expect(res.playerDamageToTeam0).toBeGreaterThan(0);
      expect(res.playerDamageToTeam1).toBeGreaterThan(0);
    }
  });

  it('Test 4: compares targeting modes A/B/C/D on crowded 7v7 melee frontline', () => {
    const modes: TargetingMode[] = ['nearest_only', 'shortest_travel', 'with_reservation', 'full_smart'];
    const summary: Record<string, { avgBlocked: number; avgSwitches: number; avgUptime: number; avgTta: number }> = {};

    const meleeTeam = (prefix: string): UnitInstance[] => [
      makeUnit(`${prefix}1`, 'tielei', 0, 2, 2),
      makeUnit(`${prefix}2`, 'huiya', 0, 3, 2),
      makeUnit(`${prefix}3`, 'chiyu', 0, 4, 2),
      makeUnit(`${prefix}4`, 'fenfeng', 1, 2, 2),
      makeUnit(`${prefix}5`, 'taiwei', 1, 3, 2),
      makeUnit(`${prefix}6`, 'yanmu', 1, 4, 2),
      makeUnit(`${prefix}7`, 'tongquan', 2, 3, 2),
    ];

    for (const mode of modes) {
      let blockedSum = 0;
      let switchSum = 0;
      let uptimeSum = 0;
      let ttaSum = 0;
      let count = 0;
      for (let s = 0; s < 12; s++) {
        const res = simulateCombat(
          { playerId: 'p0', playerHp: 100, units: meleeTeam('a'), augments: [] },
          { playerId: 'p1', playerHp: 100, units: meleeTeam('b'), augments: [] },
          { seed: 7000 + s, stage: 4, targetingMode: mode, recordEvents: false }
        );
        for (const st of res.unitStats) {
          if (st.isSummon) continue;
          blockedSum += st.pathBlockedTimeSec;
          switchSum += st.targetSwitchCount;
          uptimeSum += st.effectiveDpsUptimeRatio;
          ttaSum += st.timeToFirstAttackSec ?? 5;
          count++;
        }
      }
      summary[mode] = {
        avgBlocked: blockedSum / count,
        avgSwitches: switchSum / count,
        avgUptime: uptimeSum / count,
        avgTta: ttaSum / count,
      };
    }

    expect(summary.full_smart.avgUptime).toBeGreaterThan(0.2);
    expect(summary.full_smart.avgBlocked).toBeLessThanOrEqual(summary.nearest_only.avgBlocked + 0.35);
    expect(summary.full_smart.avgSwitches).toBeLessThanOrEqual(summary.nearest_only.avgSwitches + 2);
  });
});
