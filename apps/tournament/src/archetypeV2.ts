import { ALL_TRAITS, CHAMPION_BY_ID } from '@arena/content';
import { SeededRng } from '@arena/shared';

export interface PvpUnitPerfRow {
  championId: string;
  cost: number;
  star: 1 | 2 | 3;
  role: string;
  items: string[];
  isSummon: boolean;
  ownerChampionId?: string;
  damageDealt: number;
  effectiveDamageDealt: number;
  physicalDamage: number;
  magicDamage: number;
  trueDamage: number;
  attackDamage: number;
  abilityDamage: number;
  damageTaken: number;
  effectiveDamageTaken: number;
  healingDone: number;
  shieldingDone: number;
  ccDurationSec: number;
  kills: number;
  takedowns: number;
  survivalTimeSec: number;
}

export interface PlayerPvpRoundLog {
  stage: number;
  roundIndex: number;
  roundKey: string;
  won: boolean;
  primaryFaction: string | null;
  primaryClass: string | null;
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>;
  units: PvpUnitPerfRow[];
  contestedSameFactionCount: number; // # of alive opponents sharing player's primaryFaction in this round
}

export interface PlayerTimelineInput {
  levelArrivalRound: Record<number, number>;
  rollsByLevel: Record<number, number>;
  rollGoldByLevel: Record<number, number>;
  naturalBuysByLevel: Record<number, number>;
  firstBigRollRound: number | null;
  firstBigRollLevel: number | null;
  first2StarRound: number | null;
  first3StarRound: number | null;
  first3StarCost: number | null;
  maxWinStreak: number;
  maxLossStreak: number;
  earlyMaxLossStreak: number; // Stage 2-3
  earlyMaxWinStreak: number;  // Stage 2-4
  pvpLogs: PlayerPvpRoundLog[];
}

export interface CoreUnitSummary {
  championId: string;
  name: string;
  cost: number;
  maxStar: number;
  craftedItemsMax: number;
  effectiveDamage: number;
  damageSharePct: number;
  attackDamageSharePct: number;
  abilityDamageSharePct: number;
  effectiveTaken: number;
  healShield: number;
  ccDurationSec: number;
  kills: number;
  takedowns: number;
  avgSurvivalSec: number;
  roundsPresent: number;
}

export interface WindowRoleAttribution {
  rounds: number;
  totalTeamEffectiveDamage: number;
  summonDamageSharePct: number;
  fiveCostDamageSharePct: number;
  fourCostDamageSharePct: number;
  primaryCarry: CoreUnitSummary | null;
  secondaryCarry: CoreUnitSummary | null;
  thirdCarry: CoreUnitSummary | null;
  primaryTank: CoreUnitSummary | null;
  primarySupport: CoreUnitSummary | null;
  primaryCc: CoreUnitSummary | null;
  utilityUnits: string[];
}

export type StrengthArchetypeV2 =
  | '1费三星主C'
  | '2费三星主C'
  | '3费三星主C'
  | '4费二星主C'
  | '5费主C'
  | '双核心阵容'
  | '多核心阵容'
  | '高费混搭阵容'
  | '高垂直羁绊阵容'
  | '召唤物阵容'
  | '其他阵容';

export type LegacyArchetype = 'reroll_3star' | 'four_cost_carry' | 'five_cost_cap' | 'other';

export interface PivotSummary {
  carrySwitched: boolean;
  tankSwitched: boolean;
  itemTransferred: boolean;
  primaryTraitSwitched: boolean;
  lowToHighTransition: boolean;
  rerollFailPivotInferred: boolean;
  contestedPivotInferred: boolean;
  midPrimaryCarryId: string | null;
  finalPrimaryCarryId: string | null;
  midPrimaryFaction: string | null;
  finalPrimaryFaction: string | null;
}

export interface PlayerArchetypeV2 {
  legacyClass: LegacyArchetype;
  economyRoutes: string[];
  primaryEconomyRoute: string;
  strengthArchetype: StrengthArchetypeV2;
  finalFourCostCount: number;
  finalFiveCostCount: number;
  finalDistinctFiveCost: number;
  hasFiveCostOnBoard: boolean;
  fiveCostIsPrimaryCarry: boolean;
  fiveCostSplashOnly: boolean;
  windows: {
    fullMatch: WindowRoleAttribution;
    midGame: WindowRoleAttribution;
    lateGame: WindowRoleAttribution;
    final3Pvp: WindowRoleAttribution;
  };
  pivot: PivotSummary;
}

const r2 = (v: number) => Number(v.toFixed(2));
const traitById = new Map(ALL_TRAITS.map((t) => [t.id, t]));

export function computeWindowAttribution(logs: PlayerPvpRoundLog[]): WindowRoleAttribution {
  if (logs.length === 0) {
    return {
      rounds: 0,
      totalTeamEffectiveDamage: 0,
      summonDamageSharePct: 0,
      fiveCostDamageSharePct: 0,
      fourCostDamageSharePct: 0,
      primaryCarry: null,
      secondaryCarry: null,
      thirdCarry: null,
      primaryTank: null,
      primarySupport: null,
      primaryCc: null,
      utilityUnits: [],
    };
  }

  let totalDmg = 0;
  let summonDmg = 0;
  let fiveCostDmg = 0;
  let fourCostDmg = 0;

  type ChampAcc = {
    championId: string;
    cost: number;
    maxStar: number;
    craftedItemsMax: number;
    effDmg: number;
    atkDmg: number;
    abDmg: number;
    effTaken: number;
    healShield: number;
    ccSec: number;
    kills: number;
    takedowns: number;
    survSum: number;
    rounds: number;
    role: string;
  };

  const map = new Map<string, ChampAcc>();

  for (const round of logs) {
    const seenInRound = new Set<string>();
    for (const u of round.units) {
      totalDmg += u.effectiveDamageDealt;
      if (u.isSummon) {
        summonDmg += u.effectiveDamageDealt;
        // Attribute summon damage optionally to its owner champion if known, while preserving summonDmg separately
        if (u.ownerChampionId && CHAMPION_BY_ID[u.ownerChampionId]) {
          const own = map.get(u.ownerChampionId);
          if (own) own.effDmg += u.effectiveDamageDealt;
        }
        continue;
      }
      if (!CHAMPION_BY_ID[u.championId]) continue;
      if (u.cost === 5) fiveCostDmg += u.effectiveDamageDealt;
      if (u.cost === 4) fourCostDmg += u.effectiveDamageDealt;

      let acc = map.get(u.championId);
      if (!acc) {
        acc = {
          championId: u.championId,
          cost: u.cost,
          maxStar: u.star,
          craftedItemsMax: u.items.length,
          effDmg: 0,
          atkDmg: 0,
          abDmg: 0,
          effTaken: 0,
          healShield: 0,
          ccSec: 0,
          kills: 0,
          takedowns: 0,
          survSum: 0,
          rounds: 0,
          role: u.role,
        };
        map.set(u.championId, acc);
      }
      acc.maxStar = Math.max(acc.maxStar, u.star);
      acc.craftedItemsMax = Math.max(acc.craftedItemsMax, u.items.length);
      acc.effDmg += u.effectiveDamageDealt;
      acc.atkDmg += u.attackDamage;
      acc.abDmg += u.abilityDamage;
      acc.effTaken += u.effectiveDamageTaken;
      acc.healShield += u.healingDone + u.shieldingDone;
      acc.ccSec += u.ccDurationSec;
      acc.kills += u.kills;
      acc.takedowns += u.takedowns;
      acc.survSum += u.survivalTimeSec;
      if (!seenInRound.has(u.championId)) {
        seenInRound.add(u.championId);
        acc.rounds++;
      }
    }
  }

  const denom = Math.max(1, totalDmg);
  const toSummary = (a: ChampAcc): CoreUnitSummary => ({
    championId: a.championId,
    name: CHAMPION_BY_ID[a.championId]?.name ?? a.championId,
    cost: a.cost,
    maxStar: a.maxStar,
    craftedItemsMax: a.craftedItemsMax,
    effectiveDamage: Math.round(a.effDmg),
    damageSharePct: r2((a.effDmg / denom) * 100),
    attackDamageSharePct: r2((a.atkDmg / Math.max(1, a.effDmg)) * 100),
    abilityDamageSharePct: r2((a.abDmg / Math.max(1, a.effDmg)) * 100),
    effectiveTaken: Math.round(a.effTaken),
    healShield: Math.round(a.healShield),
    ccDurationSec: r2(a.ccSec),
    kills: a.kills,
    takedowns: a.takedowns,
    avgSurvivalSec: r2(a.survSum / Math.max(1, a.rounds)),
    roundsPresent: a.rounds,
  });

  const all = [...map.values()];
  const byDmg = [...all].sort((a, b) => b.effDmg - a.effDmg);
  const byTank = [...all].sort((a, b) => (b.effTaken + b.healShield * 0.4) - (a.effTaken + a.healShield * 0.4));
  const bySupp = [...all].sort((a, b) => b.healShield - a.healShield);
  const byCc = [...all].sort((a, b) => b.ccSec - a.ccSec);

  const primaryCarry = byDmg[0] ? toSummary(byDmg[0]) : null;
  const secondaryCarry = byDmg[1] && byDmg[1].effDmg / denom >= 0.14 ? toSummary(byDmg[1]) : null;
  const thirdCarry = byDmg[2] && byDmg[2].effDmg / denom >= 0.12 ? toSummary(byDmg[2]) : null;
  const primaryTank = byTank[0] && byTank[0].effTaken > 0 ? toSummary(byTank[0]) : null;
  const primarySupport = bySupp[0] && bySupp[0].healShield >= logs.length * 350 ? toSummary(bySupp[0]) : null;
  const primaryCc = byCc[0] && byCc[0].ccSec >= logs.length * 1.2 ? toSummary(byCc[0]) : null;

  const coreIds = new Set(
    [primaryCarry, secondaryCarry, primaryTank, primarySupport, primaryCc]
      .filter((x): x is CoreUnitSummary => x !== null)
      .map((x) => x.championId)
  );
  const utilityUnits = all.filter((a) => !coreIds.has(a.championId)).map((a) => a.championId);

  return {
    rounds: logs.length,
    totalTeamEffectiveDamage: Math.round(totalDmg),
    summonDamageSharePct: r2((summonDmg / denom) * 100),
    fiveCostDamageSharePct: r2((fiveCostDmg / denom) * 100),
    fourCostDamageSharePct: r2((fourCostDmg / denom) * 100),
    primaryCarry,
    secondaryCarry,
    thirdCarry,
    primaryTank,
    primarySupport,
    primaryCc,
    utilityUnits,
  };
}

export function classifyPlayerArchetypeV2(params: {
  placement: number;
  finalLevel: number;
  boardUnits: Array<{ championId: string; cost: number; star: 1 | 2 | 3; items: string[] }>;
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>;
  timeline: PlayerTimelineInput;
}): PlayerArchetypeV2 {
  const { placement, finalLevel, boardUnits, activeTraits, timeline } = params;

  // 1. Legacy classification (strictly preserved for EXP-06 apples-to-apples comparison)
  const fiveCostUnits = boardUnits.filter((u) => u.cost === 5);
  const distinct5 = new Set(fiveCostUnits.map((u) => u.championId)).size;
  const hasLow3Star = boardUnits.some((u) => u.cost <= 3 && u.star === 3);
  const hasFiveCap = distinct5 >= 2 || fiveCostUnits.some((u) => u.star >= 2);
  const hasFourCarry = boardUnits.some((u) => u.cost === 4 && u.star >= 2);
  const legacyClass: LegacyArchetype =
    hasLow3Star && !hasFiveCap
      ? 'reroll_3star'
      : hasFiveCap
        ? 'five_cost_cap'
        : hasFourCarry
          ? 'four_cost_carry'
          : 'other';

  // 2. Combat Role Attribution across 4 time windows
  const pvp = timeline.pvpLogs;
  const midLogs = pvp.filter((l) => l.stage >= 3 && l.stage <= 4);
  const lateLogs = pvp.filter((l) => l.stage >= 5);
  const final3Logs = pvp.slice(-3);

  const fullMatch = computeWindowAttribution(pvp);
  const midGame = computeWindowAttribution(midLogs);
  const lateGame = computeWindowAttribution(lateLogs);
  const final3Pvp = computeWindowAttribution(final3Logs.length > 0 ? final3Logs : pvp);

  // 3. Dimension A: Economy Macro Routes (multi-label!)
  const routes: string[] = [];
  const r45 = (timeline.rollsByLevel[4] ?? 0) + (timeline.rollsByLevel[5] ?? 0);
  const r56 = (timeline.rollsByLevel[5] ?? 0) + (timeline.rollsByLevel[6] ?? 0);
  const r7 = timeline.rollsByLevel[7] ?? 0;
  const r8 = timeline.rollsByLevel[8] ?? 0;
  const rollGoldEarly =
    (timeline.rollGoldByLevel[3] ?? 0) +
    (timeline.rollGoldByLevel[4] ?? 0) +
    (timeline.rollGoldByLevel[5] ?? 0) +
    (timeline.rollGoldByLevel[6] ?? 0);

  const has1Star3 = boardUnits.some((u) => u.cost === 1 && u.star === 3);
  const has2Star3 = boardUnits.some((u) => u.cost === 2 && u.star === 3);
  const has3Star3 = boardUnits.some((u) => u.cost === 3 && u.star === 3);

  if (has1Star3 || (r45 >= 7 && timeline.first3StarCost === 1)) routes.push('低费追三星');
  if (has2Star3 || (r56 >= 8 && timeline.first3StarCost === 2)) routes.push('二费追三星');
  if (has3Star3 || (r7 >= 10 && timeline.first3StarCost === 3)) routes.push('三费追三星');

  const lv7Round = timeline.levelArrivalRound[7] ?? 999;
  const lv8Round = timeline.levelArrivalRound[8] ?? 999;
  const lv9Round = timeline.levelArrivalRound[9] ?? 999;

  if (lv7Round <= 16) routes.push('快速升7');
  if (lv8Round <= 23) routes.push('快速升8');
  if (finalLevel >= 9 && (lv9Round <= 30 || rollGoldEarly <= 18)) routes.push('快速升9');

  if (timeline.earlyMaxLossStreak >= 4 && (placement <= 4 || (timeline.firstBigRollLevel ?? 0) >= 7)) {
    routes.push('经济连败转型');
  }
  if (timeline.earlyMaxWinStreak >= 5) {
    routes.push('连胜压制');
  }
  if (
    routes.length === 0 &&
    ((timeline.rollsByLevel[6] ?? 0) + r7 >= 4 || r8 >= 4)
  ) {
    routes.push('中期节奏运营');
  }
  if (routes.length === 0) {
    routes.push('混合运营路线');
  }

  const primaryEconomyRoute = routes[0];

  // 4. Dimension C: Composition Strength Archetype (based on REAL combat core, NOT mere board presence!)
  const refWin = final3Pvp.rounds > 0 ? final3Pvp : fullMatch;
  const c1 = refWin.primaryCarry;
  const c2 = refWin.secondaryCarry;
  const c3 = refWin.thirdCarry;
  const s1 = c1?.damageSharePct ?? 0;
  const s2 = c2?.damageSharePct ?? 0;
  const s3 = c3?.damageSharePct ?? 0;

  const finalFourCostCount = boardUnits.filter((u) => u.cost === 4).length;
  const finalFiveCostCount = fiveCostUnits.length;
  const hasHighVerticalTrait = activeTraits.some((t) => {
    const def = traitById.get(t.traitId as any);
    if (!def) return false;
    return (def.kind === 'faction' && t.breakpoint >= 6) || (def.kind === 'class' && t.breakpoint >= 6);
  });

  // Check if a 3★ low-cost champion is genuinely the primary carry (or top-2 co-carry with >= 22% damage share!)
  const isCarryCostStar = (u: CoreUnitSummary | null, cost: number, minStar: number, minShare: number) =>
    u !== null && u.cost === cost && u.maxStar >= minStar && u.damageSharePct >= minShare;

  let strengthArchetype: StrengthArchetypeV2 = '其他阵容';
  if (refWin.summonDamageSharePct >= 22) {
    strengthArchetype = '召唤物阵容';
  } else if (isCarryCostStar(c1, 1, 3, 24) || (isCarryCostStar(c2, 1, 3, 24) && s1 - s2 <= 8)) {
    strengthArchetype = '1费三星主C';
  } else if (isCarryCostStar(c1, 2, 3, 24) || (isCarryCostStar(c2, 2, 3, 24) && s1 - s2 <= 8)) {
    strengthArchetype = '2费三星主C';
  } else if (isCarryCostStar(c1, 3, 3, 24) || (isCarryCostStar(c2, 3, 3, 24) && s1 - s2 <= 8)) {
    strengthArchetype = '3费三星主C';
  } else if (c1 && c1.cost === 5 && (s1 >= 26 || refWin.fiveCostDamageSharePct >= 35)) {
    strengthArchetype = '5费主C';
  } else if (isCarryCostStar(c1, 4, 2, 24)) {
    strengthArchetype = '4费二星主C';
  } else if (s1 >= 18 && s2 >= 18 && s3 >= 15) {
    strengthArchetype = '多核心阵容';
  } else if (s1 >= 22 && s2 >= 19 && s1 / Math.max(1, s2) <= 1.85) {
    strengthArchetype = '双核心阵容';
  } else if (finalFourCostCount + finalFiveCostCount >= 4 && !hasHighVerticalTrait) {
    strengthArchetype = '高费混搭阵容';
  } else if (hasHighVerticalTrait) {
    strengthArchetype = '高垂直羁绊阵容';
  }

  const hasFiveCostOnBoard = finalFiveCostCount > 0;
  const fiveCostIsPrimaryCarry =
    (c1?.cost === 5 && s1 >= 26) || refWin.fiveCostDamageSharePct >= 35;
  const fiveCostSplashOnly = hasFiveCostOnBoard && !fiveCostIsPrimaryCarry;

  // 5. Dimension D: Pivot / Transition Telemetry (strictly from public state/actions)
  const midC1 = midGame.primaryCarry;
  const midT1 = midGame.primaryTank;
  const finalT1 = refWin.primaryTank;

  const carrySwitched = Boolean(midC1 && c1 && midC1.championId !== c1.championId);
  const tankSwitched = Boolean(midT1 && finalT1 && midT1.championId !== finalT1.championId);

  const midFactionCounts = new Map<string, number>();
  let midMaxContested = 0;
  for (const l of midLogs) {
    if (l.primaryFaction) midFactionCounts.set(l.primaryFaction, (midFactionCounts.get(l.primaryFaction) ?? 0) + 1);
    midMaxContested = Math.max(midMaxContested, l.contestedSameFactionCount);
  }
  const midPrimaryFaction =
    [...midFactionCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const finalFactions = activeTraits
    .filter((t) => traitById.get(t.traitId as any)?.kind === 'faction')
    .sort((a, b) => b.count - a.count);
  const finalPrimaryFaction = finalFactions[0]?.traitId ?? null;
  const primaryTraitSwitched = Boolean(midPrimaryFaction && finalPrimaryFaction && midPrimaryFaction !== finalPrimaryFaction);

  // Detect item transfer from public board snapshots: crafted item held by unit A in mid-game, held by unit B in final board
  const midItemHolders = new Map<string, Set<string>>();
  for (const l of midLogs) {
    for (const u of l.units) {
      if (u.isSummon) continue;
      for (const iid of u.items) {
        const set = midItemHolders.get(iid) ?? new Set();
        set.add(u.championId);
        midItemHolders.set(iid, set);
      }
    }
  }
  let itemTransferred = false;
  for (const u of boardUnits) {
    for (const iid of u.items) {
      const prevHolders = midItemHolders.get(iid);
      if (prevHolders && !prevHolders.has(u.championId)) {
        itemTransferred = true;
        break;
      }
    }
    if (itemTransferred) break;
  }

  const lowToHighTransition = Boolean(midC1 && c1 && midC1.cost <= 2 && c1.cost >= 4);
  const rerollFailPivotInferred = Boolean(
    rollGoldEarly >= 12 && !hasLow3Star && c1 && c1.cost >= 4
  );
  const contestedPivotInferred = Boolean(
    midMaxContested >= 2 && (carrySwitched || primaryTraitSwitched)
  );

  return {
    legacyClass,
    economyRoutes: routes,
    primaryEconomyRoute,
    strengthArchetype,
    finalFourCostCount,
    finalFiveCostCount,
    finalDistinctFiveCost: distinct5,
    hasFiveCostOnBoard,
    fiveCostIsPrimaryCarry,
    fiveCostSplashOnly,
    windows: {
      fullMatch,
      midGame,
      lateGame,
      final3Pvp,
    },
    pivot: {
      carrySwitched,
      tankSwitched,
      itemTransferred,
      primaryTraitSwitched,
      lowToHighTransition,
      rerollFailPivotInferred,
      contestedPivotInferred,
      midPrimaryCarryId: midC1?.championId ?? null,
      finalPrimaryCarryId: c1?.championId ?? null,
      midPrimaryFaction,
      finalPrimaryFaction,
    },
  };
}

// ==================== Statistical Rigor Helpers (Match-Clustered Bootstrap & Copy Correlation) ====================

export interface BootstrapCI95 {
  mean: number;
  lo: number;
  hi: number;
}

/**
 * Match-Clustered Bootstrap 95% CI:
 * Resamples WHOLE matches (not individual player-entries) B times so within-match
 * dependence across seats and across multiple copies of the same AI is strictly respected!
 */
export function matchClusteredBootstrapCI(
  perMatchValues: Array<{ sum: number; count: number }>,
  B = 1000,
  seed = 20260302
): BootstrapCI95 {
  const n = perMatchValues.length;
  if (n === 0) return { mean: 0, lo: 0, hi: 0 };
  const totalSum = perMatchValues.reduce((s, x) => s + x.sum, 0);
  const totalCnt = perMatchValues.reduce((s, x) => s + x.count, 0);
  const mean = totalCnt > 0 ? totalSum / totalCnt : 0;
  if (n === 1) return { mean: r2(mean), lo: r2(mean), hi: r2(mean) };

  const rng = new SeededRng(seed);
  const samples: number[] = [];
  for (let b = 0; b < B; b++) {
    let bSum = 0;
    let bCnt = 0;
    for (let i = 0; i < n; i++) {
      const idx = rng.nextInt(0, n - 1);
      bSum += perMatchValues[idx].sum;
      bCnt += perMatchValues[idx].count;
    }
    samples.push(bCnt > 0 ? bSum / bCnt : mean);
  }
  samples.sort((a, b) => a - b);
  const lo = samples[Math.floor(B * 0.025)] ?? mean;
  const hi = samples[Math.min(B - 1, Math.floor(B * 0.975))] ?? mean;
  return { mean: r2(mean), lo: r2(lo), hi: r2(hi) };
}

export function computePearsonCorrelation(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  if (dx2 <= 1e-9 || dy2 <= 1e-9) return 0;
  return Number((num / Math.sqrt(dx2 * dy2)).toFixed(3));
}
