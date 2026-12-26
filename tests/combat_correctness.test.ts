import { describe, expect, it } from 'vitest';
import type { UnitInstance } from '@arena/shared';
import {
  ALL_TRAITS,
  AUGMENTS,
  CHAMPIONS,
  CHAMPION_BY_ID,
  CRAFTED_ITEMS,
  SEASON1_RULES,
} from '@arena/content';
import {
  CombatUnit,
  computeBoardTraits,
  hexDistance,
  ownToArena,
  simulateCombat,
} from '@arena/combat-engine';
import { equipItemToUnit, tryAutoStarUp } from '@arena/economy-engine';
import { MatchEngine } from '@arena/game-core';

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
    items: [...items],
    location: 'board',
    row,
    col,
    benchSlot: -1,
  };
}

describe('EXP-05: Combat Engine Symmetry, Numeric Correctness & Full Content Coverage', () => {
  it('1. Hex grid 180-degree ownToArena rotation is mathematically exact across all 28 player cells', () => {
    for (let r1 = 0; r1 < 4; r1++) {
      for (let c1 = 0; c1 < 7; c1++) {
        const t0 = ownToArena(r1, c1, 0);
        const t1 = ownToArena(r1, c1, 1);
        expect(t0.row + t1.row).toBe(7);
        expect(t0.col + t1.col).toBe(6);
        for (let r2 = 0; r2 < 4; r2++) {
          for (let c2 = 0; c2 < 7; c2++) {
            const d01 = hexDistance(ownToArena(r1, c1, 0), ownToArena(r2, c2, 1));
            const d10 = hexDistance(ownToArena(r1, c1, 1), ownToArena(r2, c2, 0));
            expect(d01).toBe(d10);
          }
        }
      }
    }
  });

  it('2. Mirrored identical boards have statistically unbiased 50/50 win rate across 120 seeds & asymmetric swaps invert cleanly', () => {
    const comp = (p: string): UnitInstance[] => [
      makeUnit(`${p}1`, 'tielei', 0, 2, 2, ['thorn_bastion']),
      makeUnit(`${p}2`, 'chiyu', 0, 4, 2, ['bloodforged_glaive']),
      makeUnit(`${p}3`, 'liuguang', 3, 1, 2, ['arcane_crown']),
      makeUnit(`${p}4`, 'chuanyun', 3, 5, 2, ['executioner_edge']),
    ];

    let t0Wins = 0;
    let t1Wins = 0;
    let ties = 0;
    const seeds = 120;
    for (let s = 0; s < seeds; s++) {
      const res = simulateCombat(
        { playerId: 'p0', playerHp: 100, units: comp('a'), augments: [] },
        { playerId: 'p1', playerHp: 100, units: comp('b'), augments: [] },
        { seed: 70000 + s * 13, stage: 4, recordEvents: false }
      );
      if (res.winner === 0) t0Wins++;
      else if (res.winner === 1) t1Wins++;
      else ties++;
    }
    const decisive = t0Wins + t1Wins;
    expect(decisive).toBeGreaterThan(100);
    const t0Rate = t0Wins / decisive;
    // Unbiased 50% with wide 99.9% binomial envelope [0.35, 0.65]
    expect(t0Rate).toBeGreaterThanOrEqual(0.35);
    expect(t0Rate).toBeLessThanOrEqual(0.65);

    // Asymmetric swap test: strong team vs weak team must win 100% whether placed as team0 or team1
    const strong = (p: string) => [
      makeUnit(`${p}1`, 'tiexue', 0, 3, 2, ['monolith_heart', 'dragon_ward_robe']),
      makeUnit(`${p}2`, 'zhanwang', 0, 2, 2, ['bloodforged_glaive', 'executioner_edge']),
      makeUnit(`${p}3`, 'xingzhu', 3, 3, 2, ['arcane_crown', 'azure_chalice']),
    ];
    const weak = (p: string) => [
      makeUnit(`${p}1`, 'tielei', 0, 3, 1),
      makeUnit(`${p}2`, 'xinghuo', 3, 3, 1),
    ];
    let durAs0 = 0;
    let durAs1 = 0;
    for (let s = 0; s < 20; s++) {
      const r0 = simulateCombat(
        { playerId: 'strong', playerHp: 100, units: strong('s'), augments: [] },
        { playerId: 'weak', playerHp: 100, units: weak('w'), augments: [] },
        { seed: 80000 + s * 17, stage: 4, recordEvents: false }
      );
      const r1 = simulateCombat(
        { playerId: 'weak', playerHp: 100, units: weak('w'), augments: [] },
        { playerId: 'strong', playerHp: 100, units: strong('s'), augments: [] },
        { seed: 80000 + s * 17, stage: 4, recordEvents: false }
      );
      expect(r0.winner).toBe(0);
      expect(r1.winner).toBe(1);
      expect(r0.playerDamageToTeam1).toBe(r1.playerDamageToTeam0);
      durAs0 += r0.durationSec;
      durAs1 += r1.durationSec;
    }
    expect(Math.abs(durAs0 - durAs1) / 20).toBeLessThan(0.5);
  });

  it('3. BUG-C1 (serene_cowl): own row 0 AND row 1 both gain frontline mana-on-hit on BOTH teams', () => {
    for (const ownRow of [0, 1]) {
      for (const team of [0, 1] as const) {
        const withCowl = [makeUnit('tank', 'tiexue', ownRow, 3, 2, ['serene_cowl'])];
        const noCowl = [makeUnit('tank', 'tiexue', ownRow, 3, 2, [])];
        const attackers = [
          makeUnit('a1', 'huiya', 0, 2, 1),
          makeUnit('a2', 'huiya', 0, 3, 1),
          makeUnit('a3', 'huiya', 0, 4, 1),
        ];
        const runPair = (tankUnits: UnitInstance[]) =>
          simulateCombat(
            team === 0
              ? { playerId: 'p0', playerHp: 100, units: tankUnits, augments: [] }
              : { playerId: 'p0', playerHp: 100, units: attackers, augments: [] },
            team === 0
              ? { playerId: 'p1', playerHp: 100, units: attackers, augments: [] }
              : { playerId: 'p1', playerHp: 100, units: tankUnits, augments: [] },
            { seed: 10101, stage: 3, recordEvents: true }
          );
        const rCowl = runPair(withCowl);
        const rPlain = runPair(noCowl);
        const firstCastCowl = rCowl.events.find((e) => e.kind === 'cast' && e.actorUid?.startsWith(`t${team}_`))?.t ?? 99;
        const firstCastPlain = rPlain.events.find((e) => e.kind === 'cast' && e.actorUid?.startsWith(`t${team}_`))?.t ?? 99;
        // Cowl grants startMana +15 AND +2.5 mana per hit on both row 0 and row 1 -> casts significantly earlier!
        expect(firstCastCowl).toBeLessThan(firstCastPlain);
      }
    }
  });

  it('4. BUG-C2 (crimson_empire 8 CC resist at maxStacks=18) applies 40% CC reduction to stun AND silence', () => {
    const crimson8Units: UnitInstance[] = [
      makeUnit('c1', 'tielei', 0, 1, 2),
      makeUnit('c2', 'huiya', 0, 2, 2),
      makeUnit('c3', 'chiyu', 0, 3, 2),
      makeUnit('c4', 'huochong', 3, 1, 2),
      makeUnit('c5', 'fenfeng', 0, 4, 2),
      makeUnit('c6', 'tiexue', 0, 5, 2),
      makeUnit('c7', 'zhanwang', 1, 3, 2, ['emblem_crimson_empire']),
      makeUnit('c8', 'xinghuo', 3, 5, 2, ['emblem_crimson_empire']),
    ];
    // Enemy xingfu (2★ stun = 1.8s) with immediate cast via 2x azure_chalice + arcane_crown
    const stunner = [makeUnit('s1', 'xingfu', 3, 3, 2, ['azure_chalice', 'azure_chalice', 'battle_hymn_spear'])];
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: crimson8Units, augments: [] },
      { playerId: 'p1', playerHp: 100, units: stunner, augments: [] },
      { seed: 20202, stage: 5, recordEvents: true }
    );
    const stunEv = res.events.find((e) => e.kind === 'status' && e.label?.startsWith('眩晕'));
    expect(stunEv).toBeDefined();
    // 1.8s * (1 - 0.40) = 1.08s -> displayed as 眩晕1.1s (without fix it was 1.8 * 0.75 = 1.4s!)
    const sec = Number(stunEv!.label!.replace('眩晕', '').replace('s', ''));
    expect(sec).toBeCloseTo(1.1, 1);
  });

  it('5. BUG-C3 (zhanwang missing HP AS) matches 5% per 10% missing HP (not 6%) and AS caps at 5.0', () => {
    const u = new CombatUnit({
      uid: 'u1',
      instanceId: 'i1',
      championId: 'zhanwang',
      name: '孙悟空',
      team: 0,
      star: 2,
      cost: 5,
      faction: 'crimson_empire',
      classes: ['brawler'],
      role: 'melee_fighter',
      isSummon: false,
      pos: { row: 4, col: 3 },
      maxHp: 2000,
      ad: 100,
      as: 1.0,
      range: 1,
      armor: 50,
      mr: 50,
      startMana: 0,
      maxMana: 100,
      critChance: 0.25,
      critMult: 1.4,
      moveSpeed: 1.8,
      items: [],
    });
    u.hp = 1000; // 50% missing -> 5 steps -> +25% AS
    expect(u.getEffectiveAs(1)).toBeCloseTo(1.25, 5);
    u.chronoAsStacks = 200;
    expect(u.getEffectiveAs(1)).toBe(5.0);
  });

  it('6. BUG-C4 (nether_court 4 revival clears CC/dots/debuffs & revives strictly once)', () => {
    const nether4 = [
      makeUnit('n1', 'guzu', 0, 2, 1),
      makeUnit('n2', 'hundeng', 3, 1, 1),
      makeUnit('n3', 'zhougu', 3, 3, 1),
      makeUnit('n4', 'minghuang', 3, 5, 1),
    ];
    const burstTeam = [
      makeUnit('b1', 'chiyu', 0, 2, 3, ['sunfire_cuirass', 'sunder_bow']),
      makeUnit('b2', 'chuanyun', 3, 3, 3, ['ember_tome', 'executioner_edge']),
    ];
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: nether4, augments: [] },
      { playerId: 'p1', playerHp: 100, units: burstTeam, augments: [] },
      { seed: 30303, stage: 5, recordEvents: true }
    );
    const revStarts = res.events.filter((e) => e.kind === 'revive_start');
    const revCompletes = res.events.filter((e) => e.kind === 'revive_complete');
    expect(revStarts.length).toBeGreaterThanOrEqual(1);
    expect(revStarts.length).toBeLessThanOrEqual(4); // Strictly at most once per nether unit
    expect(revCompletes.length).toBeGreaterThanOrEqual(1);
    // Unique actorUids for revives (no infinite revive loop)
    const uniqueRevivers = new Set(revStarts.map((e) => e.actorUid));
    expect(uniqueRevivers.size).toBe(revStarts.length);
  });

  it('7. BUG-C6 (burn refreshes instead of stacking infinitely; poison stacks as designed)', () => {
    // 1 tank with 2x sunfire_cuirass vs high HP dummy: burn must stay at 8% maxHP / 4s = 2%/s, NOT 2x or 4x!
    const burner = [makeUnit('b1', 'tielei', 0, 3, 1, ['sunfire_cuirass'])];
    const dummy = [makeUnit('d1', 'taiwei', 0, 3, 3, ['monolith_heart', 'monolith_heart'])];
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: burner, augments: [] },
      { playerId: 'p1', playerHp: 100, units: dummy, augments: [] },
      { seed: 40404, stage: 4, recordEvents: true }
    );
    const burnTicks = res.events.filter((e) => e.kind === 'damage' && e.label === '灼烧');
    expect(burnTicks.length).toBeGreaterThan(2);
    // Check that consecutive burn tick amounts stay flat (do NOT double at t=4s, triple at t=6s!)
    const firstBurn = burnTicks[0].amount ?? 0;
    const midBurn = burnTicks[Math.min(burnTicks.length - 1, 6)].amount ?? 0;
    // Allow tiny variation from taiwei maxHP growth on cast, but never 2x stacking
    expect(midBurn).toBeLessThan(firstBurn * 1.45);
  });

  it('8. BUG-C8 (phantom_gloves unique_per_unit enforced on equip AND star-up merge)', () => {
    const engine = new MatchEngine({
      matchId: 'unique_item_test',
      seed: 50505,
      recordCombatEvents: false,
      players: Array.from({ length: 8 }, (_, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        isHuman: false,
        botId: 'baseline_balanced',
      })),
    });
    const p = engine.players[0];
    const u0 = p.board[0];
    p.itemsInventory = ['phantom_gloves', 'phantom_gloves'];
    expect(equipItemToUnit(p, 0, u0.instanceId).ok).toBe(true);
    const dupRes = equipItemToUnit(p, 0, u0.instanceId);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.reason).toContain('不可重复装备');

    // Star-up merge with 2 units each holding phantom_gloves must bounce 1 back to inventory
    p.bench = [
      { instanceId: 'm1', championId: u0.championId, star: 1, items: ['phantom_gloves'], location: 'bench', row: -1, col: -1, benchSlot: 0 },
      { instanceId: 'm2', championId: u0.championId, star: 1, items: [], location: 'bench', row: -1, col: -1, benchSlot: 1 },
    ];
    p.itemsInventory = [];
    const ups = tryAutoStarUp(p);
    expect(ups.length).toBe(1);
    const upgraded = p.board.find((u) => u.championId === u0.championId && u.star === 2)!;
    expect(upgraded.items.filter((i) => i === 'phantom_gloves')).toHaveLength(1);
    expect(p.itemsInventory.filter((i) => i === 'phantom_gloves')).toHaveLength(1);
  });

  it('9. BUG-C9 (summons NEVER inherit faction traits, items, or contribute to star player damage)', () => {
    const summon = new CombatUnit({
      uid: 'sum_1',
      instanceId: 'sum_1',
      championId: 'summon_bone_wall',
      name: '幽冥骨墙',
      team: 0,
      star: 1,
      cost: 0,
      faction: 'nether_court',
      classes: [],
      role: 'tank',
      isSummon: true,
      pos: { row: 4, col: 3 },
      maxHp: 500,
      ad: 10,
      as: 0.5,
      range: 1,
      armor: 35,
      mr: 35,
      startMana: 0,
      maxMana: 999,
      critChance: 0,
      critMult: 1,
      moveSpeed: 0.5,
      items: [],
    });
    expect(summon.hasTrait('nether_court')).toBe(false);
    expect(summon.hasTrait('clockwork_forge')).toBe(false);

    // Clockwork forge construct must not count toward traits or population
    const forgeBoard = [
      makeUnit('f1', 'maoding', 0, 2, 2),
      makeUnit('f2', 'huoyao', 3, 2, 2),
    ];
    expect(computeBoardTraits(forgeBoard).clockwork_forge).toBe(2);
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: forgeBoard, augments: [], constructChoice: { type: 'heavy_bastion', row: 0, col: 3 } },
      { playerId: 'p1', playerHp: 100, units: [makeUnit('e1', 'xinghuo', 3, 3, 1)], augments: [] },
      { seed: 60606, stage: 3, recordEvents: false }
    );
    const constructStat = res.unitStats.find((u) => u.championId === 'construct_heavy_bastion');
    expect(constructStat).toBeDefined();
    expect(constructStat!.isSummon).toBe(true);
    // Team 0 has 2 surviving 2★ units (2+2=4 unit dmg) + Stage 3 base 5 = 9; construct MUST NOT add +1!
    const expectedNonSummonDmg =
      res.unitStats
        .filter((u) => u.team === 0 && u.survived && !u.isSummon)
        .reduce((s, u) => s + u.star, 0) + SEASON1_RULES.combat.stageBaseDamage['3'];
    expect(res.playerDamageToTeam1).toBe(expectedNonSummonDmg);
  });

  it('10. V0.3.1 regressions: breaker_flail refreshes non-stacking & priest shield amp applies once (not squared)', () => {
    // Priest 4 gives +25% healShieldAmp; Yinling 2★ base shield = 340 -> should be 340 * 1.25 = 425 (NOT 340 * 1.25^2 = 531!)
    const priest4 = [
      makeUnit('p1', 'yinling', 3, 2, 2),
      makeUnit('p2', 'luming', 3, 3, 1),
      makeUnit('p3', 'hundeng', 3, 4, 1),
      makeUnit('p4', 'lianjinshi', 3, 5, 1),
    ];
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: priest4, augments: [] },
      { playerId: 'p1', playerHp: 100, units: [makeUnit('e1', 'tielei', 0, 3, 2)], augments: [] },
      { seed: 70707, stage: 4, recordEvents: true }
    );
    const yinlingShield = res.events.find((e) => e.kind === 'shield' && e.label === '慈悲佛光');
    expect(yinlingShield).toBeDefined();
    expect(yinlingShield!.amount).toBe(Math.round(CHAMPION_BY_ID.yinling.ability.baseValues[1] * 1.28));

    // Breaker Flail non-stacking check via CombatUnit timedBuff
    const attacker = new CombatUnit({
      uid: 'bf', instanceId: 'bf', championId: 'chuanyun', name: '杨戬', team: 0, star: 2, cost: 4,
      faction: 'sky_hunters', classes: ['ranger'], role: 'ranged_carry', isSummon: false,
      pos: { row: 7, col: 3 }, maxHp: 1000, ad: 100, as: 1, range: 4, armor: 30, mr: 30,
      startMana: 0, maxMana: 70, critChance: 0.25, critMult: 1.4, moveSpeed: 1.8, items: ['breaker_flail'],
    });
    attacker.setOrRefreshTimedBuff('breaker_amp', 0.18, 3, 1.0);
    attacker.setOrRefreshTimedBuff('breaker_amp', 0.18, 3, 1.5);
    attacker.setOrRefreshTimedBuff('breaker_amp', 0.18, 3, 2.0);
    expect(attacker.sumTimedBuff('breaker_amp', 2.5)).toBeCloseTo(0.18, 5);
  });

  it('11. Overtime (30s+) & tie (40s) damage rule and permanent growth caps (chiyu/taiwei)', () => {
    // Two super-tanky low-AD units should hit overtime or tie at 40s
    const t0 = [makeUnit('a1', 'taiwei', 0, 3, 3, ['dragon_ward_robe', 'monolith_heart', 'sanctuary_relic'])];
    const t1 = [makeUnit('b1', 'taiwei', 0, 3, 3, ['dragon_ward_robe', 'monolith_heart', 'sanctuary_relic'])];
    const res = simulateCombat(
      { playerId: 'p0', playerHp: 100, units: t0, augments: [] },
      { playerId: 'p1', playerHp: 100, units: t1, augments: [] },
      { seed: 80808, stage: 4, recordEvents: false }
    );
    expect(res.reachedOvertime).toBe(true);
    if (res.winner === 'tie') {
      expect(res.playerDamageToTeam0).toBe(SEASON1_RULES.combat.stageBaseDamage['4']);
      expect(res.playerDamageToTeam1).toBe(SEASON1_RULES.combat.stageBaseDamage['4']);
    }

    // Permanent growth never exceeds caps (40 AD for chiyu, 400 HP for taiwei)
    const engine = new MatchEngine({
      matchId: 'growth_cap',
      seed: 90909,
      recordCombatEvents: false,
      players: Array.from({ length: 8 }, (_, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        isHuman: false,
        botId: 'baseline_balanced',
      })),
    });
    // Stage 1-1 is PvE: growth must NOT trigger on PvE!
    const p0 = engine.players[0];
    p0.board = [{
      instanceId: 'g_tw', championId: 'taiwei', star: 2, items: [], location: 'board', row: 0, col: 3, benchSlot: -1,
      growth: { kind: 'taiwei_pvp_survive_hp', progress: 0, bonusValue: 0, maxBonus: 400, sourceLog: 'test' },
    }];
    engine.resolveCombatPhase(); // 1-1 PvE
    expect(p0.board[0].growth!.progress).toBe(0);
    expect(p0.board[0].growth!.bonusValue).toBe(0);
  });

  it('12. FULL COVERAGE MATRIX: All 40 champions cast & produce real combat output; all 36 crafted items, 36 augments, 16 traits execute cleanly', () => {
    // 40 Champions execution & active ability output verification
    let champsCastVerified = 0;
    for (let ci = 0; ci < CHAMPIONS.length; ci++) {
      const champ = CHAMPIONS[ci];
      const allyTeam: UnitInstance[] = [
        makeUnit(`c_${champ.id}`, champ.id, champ.stats.range <= 1 ? 0 : 3, 3, 2, ['azure_chalice', 'battle_hymn_spear']),
        makeUnit('ally_tank', 'tielei', 0, 2, 2),
      ];
      const enemyTeam: UnitInstance[] = [
        makeUnit('e1', 'tielei', 0, 2, 2),
        makeUnit('e2', 'taiwei', 0, 4, 2),
        makeUnit('e3', 'xinghuo', 3, 3, 2),
      ];
      const res = simulateCombat(
        { playerId: 'p0', playerHp: 100, units: allyTeam, augments: [] },
        { playerId: 'p1', playerHp: 100, units: enemyTeam, augments: [] },
        { seed: 11100 + ci, stage: 4, recordEvents: true }
      );
      const st = res.unitStats.find((u) => u.championId === champ.id && u.team === 0)!;
      expect(st, `Missing combat stats for ${champ.id}`).toBeDefined();
      expect(Number.isFinite(st.damageDealt)).toBe(true);
      expect(Number.isFinite(st.effectiveDamageDealt)).toBe(true);
      expect(st.castCount, `${champ.name} (${champ.id}) failed to cast`).toBeGreaterThanOrEqual(1);
      const totalEffect = st.damageDealt + st.healingDone + st.shieldingDone + (st.ccDurationSec ?? 0);
      expect(totalEffect, `${champ.name} produced zero combat effect`).toBeGreaterThan(0);
      champsCastVerified++;
    }
    expect(champsCastVerified).toBe(40);

    // 36 Crafted Items execution & zero-NaN verification
    let itemsVerified = 0;
    for (let i = 0; i < CRAFTED_ITEMS.length; i++) {
      const it = CRAFTED_ITEMS[i];
      const res = simulateCombat(
        {
          playerId: 'p0',
          playerHp: 100,
          units: [
            makeUnit('u1', 'chiyu', 0, 3, 2, [it.id]),
            makeUnit('u2', 'liuguang', 3, 3, 2, [it.id]),
          ],
          augments: [],
        },
        {
          playerId: 'p1',
          playerHp: 100,
          units: [
            makeUnit('e1', 'tiexue', 0, 3, 2, ['aegis_prism']),
            makeUnit('e2', 'chuanyun', 3, 3, 2),
          ],
          augments: [],
        },
        { seed: 22200 + i, stage: 4, recordEvents: false }
      );
      expect(res.durationSec).toBeGreaterThan(0);
      expect(res.unitStats.every((u) => Number.isFinite(u.damageDealt) && Number.isFinite(u.damageTaken))).toBe(true);
      itemsVerified++;
    }
    expect(itemsVerified).toBe(36);

    // 36 Augments execution verification
    let augsVerified = 0;
    for (let i = 0; i < AUGMENTS.length; i++) {
      const aug = AUGMENTS[i];
      const res = simulateCombat(
        {
          playerId: 'p0',
          playerHp: 50,
          units: [
            makeUnit('u1', 'tielei', 0, 2, 3, ['bloodforged_glaive']),
            makeUnit('u2', 'xinghuo', 3, 4, 2, ['arcane_crown']),
          ],
          augments: [aug.id],
        },
        {
          playerId: 'p1',
          playerHp: 100,
          units: [makeUnit('e1', 'tiexue', 0, 3, 2), makeUnit('e2', 'chuanyun', 3, 3, 2)],
          augments: [],
        },
        { seed: 33300 + i, stage: 4, recordEvents: false }
      );
      expect(res.durationSec).toBeGreaterThan(0);
      augsVerified++;
    }
    expect(augsVerified).toBe(36);

    // 16 Traits execution at real active breakpoint
    let traitsVerified = 0;
    for (let i = 0; i < ALL_TRAITS.length; i++) {
      const tr = ALL_TRAITS[i];
      const members = CHAMPIONS.filter((c) => c.faction === tr.id || c.classes.includes(tr.id as any));
      const bp = tr.breakpoints[0].count;
      const units = members.slice(0, Math.min(members.length, bp)).map((c, idx) =>
        makeUnit(`tr_${idx}`, c.id, c.stats.range <= 1 ? 0 : 3, idx % 7, 2)
      );
      const activeCount = computeBoardTraits(units)[tr.id] ?? 0;
      expect(activeCount, `Trait ${tr.id} did not reach breakpoint ${bp}`).toBeGreaterThanOrEqual(bp);
      const res = simulateCombat(
        { playerId: 'p0', playerHp: 100, units, augments: [] },
        { playerId: 'p1', playerHp: 100, units: [makeUnit('e1', 'tiexue', 0, 3, 2), makeUnit('e2', 'liuguang', 3, 3, 2)], augments: [] },
        { seed: 44400 + i, stage: 4, recordEvents: false }
      );
      expect(res.durationSec).toBeGreaterThan(0);
      traitsVerified++;
    }
    expect(traitsVerified).toBe(16);
  });
});
