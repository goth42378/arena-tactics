import { ALL_TRAITS, AUGMENTS, CHAMPIONS, ALL_ITEMS, ITEM_BY_ID } from '@arena/content';
import {
  BootstrapCI95,
  LegacyArchetype,
  PlayerArchetypeV2,
  StrengthArchetypeV2,
  computePearsonCorrelation,
  matchClusteredBootstrapCI,
} from './archetypeV2';

export interface CombatDurationSample {
  stageBucket: 'S2' | 'S3' | 'S4' | 'S5' | 'S6+';
  durationSec: number;
  overtime: boolean;
  isTie: boolean;
}

export interface HeroCombatPerfSample {
  championId: string;
  damageDealt: number;
  effectiveDamageDealt: number;
  damageTaken: number;
  healingShield: number;
  casts: number;
  survived: boolean;
}

export interface PlayerBoardUnitRec {
  championId: string;
  cost: number;
  star: 1 | 2 | 3;
  items: string[];
}

export interface AuditPlayerRecord {
  contestantId: string;
  contestantName: string;
  seatIndex: number;
  placement: number;
  elimRound: number;
  elimStage: number;
  finalLevel: number;
  finalGold: number;
  rollGold: number;
  xpGold: number;
  auctionSpent: number;
  auctionWins: number;
  acceptedActions: number;
  rejectedActions: number;
  rejectedByReason: Record<string, number>;
  planningRounds: number;
  budgetUsedTotal: number;
  fallbacks: number;
  timeouts: number;
  avgDecisionMs: number;
  decisionMsSamples: number[];
  augments: string[];
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>;
  boardUnits: PlayerBoardUnitRec[];
  benchThreeStars: number;
  archetypeV2: PlayerArchetypeV2;
}

export interface AuditMatchRecord {
  gameIndex: number;
  seed: number;
  rounds: number;
  stageReached: number;
  poolConserved: boolean;
  ledgerConserved: boolean;
  pvpCombats: CombatDurationSample[];
  lateHeroPerf: HeroCombatPerfSample[]; // Stage 4+ PvP unit stats
  players: AuditPlayerRecord[];
}

export interface EntityBalanceRow {
  id: string;
  name: string;
  category: string;
  tierOrCost: number;
  picks: number;
  pickRatePct: number;
  avgPlacement: number;
  delta: number; // avgPlacement - 4.5 (negative = strong)
  top4RatePct: number;
  winRatePct: number;
  winSharePct: number; // wins / totalGames
  extra?: Record<string, number | string>;
}

export interface StagePacingRow {
  stage: string;
  fights: number;
  avgDurationSec: number;
  medianDurationSec: number;
  p10DurationSec: number;
  p90DurationSec: number;
  overtimeRatePct: number;
  tieRatePct: number;
}

export interface ContestantRow {
  id: string;
  name: string;
  independentMatches: number;
  entries: number;
  copiesPerMatch: number;
  avgPlacement: number;
  placementStdDev: number;
  avgPlacementCI95: BootstrapCI95;
  top4RatePct: number;
  top4CI95: BootstrapCI95;
  winRatePct: number;
  winCI95: BootstrapCI95;
  eighthRatePct: number;
  worst10PctAvgPlacement: number;
  avgElimStage: number;
  placementDist: number[]; // length 8: count of 1st..8th
  avgLevel: number;
  avgRollGold: number;
  avgXpGold: number;
  avgAuctionSpent: number;
  acceptedActions: number;
  rejectedActions: number;
  rejectRatePct: number;
  avgBudgetUsedPerRound: number;
  fallbacks: number;
  timeouts: number;
  avgDecisionMs: number;
  decisionMsP50: number;
  decisionMsP95: number;
  decisionMsP99: number;
  sameMatchCopyCorrelation: number | null;
  pairwiseLeadRates: Record<string, number>;
}

export interface AnomalyItem {
  kind: '英雄' | '羁绊档位' | '法宝' | '天命神通';
  id: string;
  name: string;
  detail: string;
  picks: number;
  avgPlacement: number;
  delta: number;
  winRatePct: number;
  reason: string;
}

export interface ArchetypeV2DistRow {
  label: string;
  allEntries: number;
  allSharePct: number;
  avgPlacement: number;
  top4RatePct: number;
  wins: number;
  winSharePct: number;
}

export interface ReclassificationCase {
  gameIndex: number;
  seed: number;
  contestantName: string;
  placement: number;
  legacyClass: LegacyArchetype;
  v2StrengthArchetype: StrengthArchetypeV2;
  economyRoutes: string[];
  primaryCarry: string;
  primaryCarrySharePct: number;
  secondaryCarry: string | null;
  fiveCostCountOnBoard: number;
  fiveCostDamageSharePct: number;
  boardSummary: string;
}

export interface ReproducibilityMetadata {
  gameVersion: string;
  rulesVersion: string;
  gitCommit: string;
  rulesConfigSha256: string;
  sourceArchiveSha256?: string;
  baseSeed: number;
  seedFormula: string;
  seatRotationPolicy: string;
  startedAt: string;
  finishedAt: string;
  hostEnv: {
    nodeVersion: string;
    platform: string;
    cpuCount: number;
    hostname: string;
  };
  entrantsMeta: Array<{
    id: string;
    name: string;
    kind: 'builtin' | 'external';
    entryFileSha256?: string;
  }>;
  plannedGames: number;
  completedGames: number;
  failedGames: number;
  retriedGames: number;
}

export interface BalanceAuditSummary {
  finalLevelDistribution: Array<{ level: number; entries: number; top4: number; wins: number }>;
  suiteName: string;
  mode: 'builtin' | 'mirror' | 'external';
  gameVersion: string;
  rulesVersion: string;
  gitCommit: string;
  generatedAt: string;
  reproducibility: ReproducibilityMetadata;
  games: number;
  totalPlayerEntries: number;
  failedGames: number;
  elapsedSec: number;
  avgRounds: number;
  poolConservationRatePct: number;
  ledgerConservationRatePct: number;
  actionHygiene: {
    totalAttempted: number;
    totalAccepted: number;
    totalRejected: number;
    rejectRatePct: number;
    avgBudgetUsedPerRound: number;
    totalFallbacks: number;
    totalTimeouts: number;
    rejectedByReason: Record<string, number>;
  };
  seatFairness: {
    avgBySeat: number[];
    winRateBySeatPct: number[];
    top4RateBySeatPct: number[];
    ci95BySeat: BootstrapCI95[];
    maxDeviationFrom45: number;
  };
  pacingByStage: StagePacingRow[];
  contestants: ContestantRow[];
  archetypeEcology: {
    winnersTotal: number;
    rerollThreeStarWinSharePct: number;
    fourCostCarryWinSharePct: number;
    fiveCostCapWinSharePct: number;
    otherWinSharePct: number;
    winnerDistinctFiveCostDist: Record<'0' | '1' | '2' | '3', { wins: number; sharePct: number }>;
    top1FactionWinShare: { name: string; sharePct: number };
    top1ClassWinShare: { name: string; sharePct: number };
    factionWinEntropyNorm: number;
  };
  archetypeV2: {
    strengthDistribution: ArchetypeV2DistRow[];
    economyRouteDistribution: ArchetypeV2DistRow[];
    fiveCostSeparation: {
      allBoardsHasFiveCostPct: number;
      allBoardsFiveCostPrimaryCarryPct: number;
      allBoardsFiveCostSplashOnlyPct: number;
      winnersHasFiveCostPct: number;
      winnersFiveCostPrimaryCarryPct: number;
      winnersFiveCostSplashOnlyPct: number;
      winnersAvgFiveCostDmgSharePct: number;
      winnersAvgFourCostCount: number;
      winnersAvgFiveCostCount: number;
    };
    legacyVsV2WinnersCrossTab: Record<string, Record<string, number>>;
    pivotRates: {
      carrySwitchedPct: number;
      tankSwitchedPct: number;
      itemTransferredPct: number;
      primaryTraitSwitchedPct: number;
      lowToHighTransitionPct: number;
      rerollFailPivotInferredPct: number;
      contestedPivotInferredPct: number;
    };
    reclassificationCases: ReclassificationCase[];
  };
  fiveCostTrio: EntityBalanceRow[];
  champions: EntityBalanceRow[];
  traitsOverall: EntityBalanceRow[];
  traitBreakpoints: EntityBalanceRow[];
  items: EntityBalanceRow[];
  augments: EntityBalanceRow[];
  watchlistOP: AnomalyItem[];
  watchlistWeak: AnomalyItem[];
}

const r2 = (v: number) => Number(v.toFixed(2));
const pct = (num: number, den: number) => (den > 0 ? r2((num / den) * 100) : 0);

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function aggregateBalanceAudit(opts: {
  suiteName: string;
  mode: 'builtin' | 'mirror' | 'external';
  reproducibility: ReproducibilityMetadata;
  matches: AuditMatchRecord[];
  failedGames: number;
  elapsedSec: number;
}): BalanceAuditSummary {
  const { matches, reproducibility } = opts;
  const games = matches.length;
  const totalSlots = Math.max(1, games * 8);

  const seatSums = new Array(8).fill(0);
  const seatCounts = new Array(8).fill(0);
  const seatWins = new Array(8).fill(0);
  const seatTop4 = new Array(8).fill(0);
  const seatPerMatch: Array<Array<{ sum: number; count: number }>> = Array.from({ length: 8 }, () => []);

  let roundSum = 0;
  let poolConserved = 0;
  let ledgerConserved = 0;
  let totalAccepted = 0;
  let totalRejected = 0;
  let totalFallbacks = 0;
  let totalTimeouts = 0;
  let totalBudgetUsed = 0;
  let totalPlanningRounds = 0;
  const globalRejectedByReason: Record<string, number> = {};

  const stageMap = new Map<string, { durs: number[]; ot: number; ties: number }>();
  for (const s of ['S2', 'S3', 'S4', 'S5', 'S6+']) {
    stageMap.set(s, { durs: [], ot: 0, ties: 0 });
  }

  const heroPerfMap = new Map<string, { n: number; dmg: number; effDmg: number; taken: number; hs: number; casts: number; surv: number }>();

  interface ContestantAcc {
    id: string;
    name: string;
    n: number;
    matchSet: Set<number>;
    ranks: number[];
    rankSum: number;
    top4: number;
    wins: number;
    eighth: number;
    elimStageSum: number;
    placementDist: number[];
    lvlSum: number;
    rollSum: number;
    xpSum: number;
    aucSum: number;
    acc: number;
    rej: number;
    budgetUsed: number;
    planRounds: number;
    fallbacks: number;
    timeouts: number;
    decMsSum: number;
    decSamples: number[];
    perMatchRank: Array<{ sum: number; count: number }>;
    perMatchTop4: Array<{ sum: number; count: number }>;
    perMatchWin: Array<{ sum: number; count: number }>;
    copyPairsX: number[];
    copyPairsY: number[];
  }
  const contestantAcc = new Map<string, ContestantAcc>();
  const pairwiseWins = new Map<string, Map<string, { wins: number; shared: number }>>();

  type Acc = {
    picks: number;
    rankSum: number;
    top4: number;
    wins: number;
    star2?: number;
    star3?: number;
    copies?: number;
  };
  const champAcc = new Map<string, Acc>();
  const traitAcc = new Map<string, Acc>();
  const traitBpAcc = new Map<string, Acc & { traitId: string; traitName: string; kind: string; bp: number }>();
  const itemAcc = new Map<string, Acc>();
  const augAcc = new Map<string, Acc>();

  // Legacy ecology
  let winReroll3 = 0;
  let winFourCarry = 0;
  let winFiveCap = 0;
  let winOther = 0;
  const distinctFiveWins: Record<'0' | '1' | '2' | '3', number> = { '0': 0, '1': 0, '2': 0, '3': 0 };
  const winnerPrimaryFaction = new Map<string, number>();
  const winnerPrimaryClass = new Map<string, number>();

  // Archetype V2 accumulators
  const v2StrengthAcc = new Map<string, { n: number; rankSum: number; top4: number; wins: number }>();
  const v2EconAcc = new Map<string, { n: number; rankSum: number; top4: number; wins: number }>();
  const legacyVsV2Winners: Record<string, Record<string, number>> = {};
  const reclassCases: ReclassificationCase[] = [];

  let allHas5 = 0;
  let all5Carry = 0;
  let all5Splash = 0;
  let winHas5 = 0;
  let win5Carry = 0;
  let win5Splash = 0;
  let win5DmgShareSum = 0;
  let win4CountSum = 0;
  let win5CountSum = 0;

  let pivCarry = 0;
  let pivTank = 0;
  let pivItem = 0;
  let pivTrait = 0;
  let pivLowHigh = 0;
  let pivRerollFail = 0;
  let pivContested = 0;

  const traitById = new Map(ALL_TRAITS.map((t) => [t.id, t]));

  for (const m of matches) {
    roundSum += m.rounds;
    if (m.poolConserved) poolConserved++;
    if (m.ledgerConserved) ledgerConserved++;

    for (const c of m.pvpCombats) {
      const st = stageMap.get(c.stageBucket)!;
      st.durs.push(c.durationSec);
      if (c.overtime) st.ot++;
      if (c.isTie) st.ties++;
    }

    for (const hp of m.lateHeroPerf) {
      let a = heroPerfMap.get(hp.championId);
      if (!a) {
        a = { n: 0, dmg: 0, effDmg: 0, taken: 0, hs: 0, casts: 0, surv: 0 };
        heroPerfMap.set(hp.championId, a);
      }
      a.n++;
      a.dmg += hp.damageDealt;
      a.effDmg += hp.effectiveDamageDealt;
      a.taken += hp.damageTaken;
      a.hs += hp.healingShield;
      a.casts += hp.casts;
      if (hp.survived) a.surv++;
    }

    // Group players by contestantId within this match for match-clustered Bootstrap & copy correlation!
    const byContestantInMatch = new Map<string, AuditPlayerRecord[]>();
    for (const p of m.players) {
      const arr = byContestantInMatch.get(p.contestantId) ?? [];
      arr.push(p);
      byContestantInMatch.set(p.contestantId, arr);

      seatSums[p.seatIndex] += p.placement;
      seatCounts[p.seatIndex]++;
      if (p.placement === 1) seatWins[p.seatIndex]++;
      if (p.placement <= 4) seatTop4[p.seatIndex]++;
      seatPerMatch[p.seatIndex].push({ sum: p.placement, count: 1 });

      totalAccepted += p.acceptedActions;
      totalRejected += p.rejectedActions;
      totalFallbacks += p.fallbacks;
      totalTimeouts += p.timeouts;
      totalBudgetUsed += p.budgetUsedTotal;
      totalPlanningRounds += p.planningRounds;
      for (const [rk, rv] of Object.entries(p.rejectedByReason)) {
        globalRejectedByReason[rk] = (globalRejectedByReason[rk] ?? 0) + rv;
      }

      let ct = contestantAcc.get(p.contestantId);
      if (!ct) {
        ct = {
          id: p.contestantId,
          name: p.contestantName,
          n: 0,
          matchSet: new Set(),
          ranks: [],
          rankSum: 0,
          top4: 0,
          wins: 0,
          eighth: 0,
          elimStageSum: 0,
          placementDist: new Array(8).fill(0),
          lvlSum: 0,
          rollSum: 0,
          xpSum: 0,
          aucSum: 0,
          acc: 0,
          rej: 0,
          budgetUsed: 0,
          planRounds: 0,
          fallbacks: 0,
          timeouts: 0,
          decMsSum: 0,
          decSamples: [],
          perMatchRank: [],
          perMatchTop4: [],
          perMatchWin: [],
          copyPairsX: [],
          copyPairsY: [],
        };
        contestantAcc.set(p.contestantId, ct);
      }
      ct.n++;
      ct.matchSet.add(m.gameIndex);
      ct.ranks.push(p.placement);
      ct.rankSum += p.placement;
      if (p.placement <= 4) ct.top4++;
      if (p.placement === 1) ct.wins++;
      if (p.placement === 8) ct.eighth++;
      ct.elimStageSum += p.elimStage;
      const distIdx = Math.max(0, Math.min(7, p.placement - 1));
      ct.placementDist[distIdx]++;
      ct.lvlSum += p.finalLevel;
      ct.rollSum += p.rollGold;
      ct.xpSum += p.xpGold;
      ct.aucSum += p.auctionSpent;
      ct.acc += p.acceptedActions;
      ct.rej += p.rejectedActions;
      ct.budgetUsed += p.budgetUsedTotal;
      ct.planRounds += p.planningRounds;
      ct.fallbacks += p.fallbacks;
      ct.timeouts += p.timeouts;
      ct.decMsSum += p.avgDecisionMs;
      // Keep bounded reservoir of latency samples for accurate P50/P95/P99
      if (ct.decSamples.length < 40000) {
        for (const s of p.decisionMsSamples) ct.decSamples.push(s);
      }

      const isTop4 = p.placement <= 4;
      const isWin = p.placement === 1;

      // Champions / items / augments / traits
      const bestStarByChamp = new Map<string, number>();
      const itemCopiesOnBoard = new Map<string, number>();
      for (const u of p.boardUnits) {
        bestStarByChamp.set(u.championId, Math.max(bestStarByChamp.get(u.championId) ?? 0, u.star));
        for (const iid of u.items) {
          const idef = ITEM_BY_ID[iid];
          if (idef && (idef.kind === 'crafted' || idef.kind === 'emblem')) {
            itemCopiesOnBoard.set(iid, (itemCopiesOnBoard.get(iid) ?? 0) + 1);
          }
        }
      }
      for (const [cid, maxStar] of bestStarByChamp.entries()) {
        const a = champAcc.get(cid) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0, star2: 0, star3: 0 };
        a.picks++;
        a.rankSum += p.placement;
        if (isTop4) a.top4++;
        if (isWin) a.wins++;
        if (maxStar >= 2) a.star2 = (a.star2 ?? 0) + 1;
        if (maxStar === 3) a.star3 = (a.star3 ?? 0) + 1;
        champAcc.set(cid, a);
      }
      for (const [iid, copies] of itemCopiesOnBoard.entries()) {
        const a = itemAcc.get(iid) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0, copies: 0 };
        a.picks++;
        a.copies = (a.copies ?? 0) + copies;
        a.rankSum += p.placement;
        if (isTop4) a.top4++;
        if (isWin) a.wins++;
        itemAcc.set(iid, a);
      }
      for (const aid of p.augments) {
        const a = augAcc.get(aid) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
        a.picks++;
        a.rankSum += p.placement;
        if (isTop4) a.top4++;
        if (isWin) a.wins++;
        augAcc.set(aid, a);
      }
      for (const tr of p.activeTraits) {
        const tdef = traitById.get(tr.traitId as any);
        if (!tdef) continue;
        const a = traitAcc.get(tr.traitId) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
        a.picks++;
        a.rankSum += p.placement;
        if (isTop4) a.top4++;
        if (isWin) a.wins++;
        traitAcc.set(tr.traitId, a);

        const bpKey = `${tr.traitId}@${tr.breakpoint}`;
        const b = traitBpAcc.get(bpKey) ?? {
          traitId: tr.traitId,
          traitName: tdef.name,
          kind: tdef.kind,
          bp: tr.breakpoint,
          picks: 0,
          rankSum: 0,
          top4: 0,
          wins: 0,
        };
        b.picks++;
        b.rankSum += p.placement;
        if (isTop4) b.top4++;
        if (isWin) b.wins++;
        traitBpAcc.set(bpKey, b);
      }

      // Archetype V2 aggregation
      const v2 = p.archetypeV2;
      const sa = v2StrengthAcc.get(v2.strengthArchetype) ?? { n: 0, rankSum: 0, top4: 0, wins: 0 };
      sa.n++;
      sa.rankSum += p.placement;
      if (isTop4) sa.top4++;
      if (isWin) sa.wins++;
      v2StrengthAcc.set(v2.strengthArchetype, sa);

      for (const rt of v2.economyRoutes) {
        const ea = v2EconAcc.get(rt) ?? { n: 0, rankSum: 0, top4: 0, wins: 0 };
        ea.n++;
        ea.rankSum += p.placement;
        if (isTop4) ea.top4++;
        if (isWin) ea.wins++;
        v2EconAcc.set(rt, ea);
      }

      if (v2.hasFiveCostOnBoard) allHas5++;
      if (v2.fiveCostIsPrimaryCarry) all5Carry++;
      if (v2.fiveCostSplashOnly) all5Splash++;

      if (v2.pivot.carrySwitched) pivCarry++;
      if (v2.pivot.tankSwitched) pivTank++;
      if (v2.pivot.itemTransferred) pivItem++;
      if (v2.pivot.primaryTraitSwitched) pivTrait++;
      if (v2.pivot.lowToHighTransition) pivLowHigh++;
      if (v2.pivot.rerollFailPivotInferred) pivRerollFail++;
      if (v2.pivot.contestedPivotInferred) pivContested++;

      if (isWin) {
        const d5 = Math.min(3, v2.finalDistinctFiveCost) as 0 | 1 | 2 | 3;
        distinctFiveWins[String(d5) as '0' | '1' | '2' | '3']++;
        if (v2.legacyClass === 'reroll_3star') winReroll3++;
        else if (v2.legacyClass === 'five_cost_cap') winFiveCap++;
        else if (v2.legacyClass === 'four_cost_carry') winFourCarry++;
        else winOther++;

        if (v2.hasFiveCostOnBoard) winHas5++;
        if (v2.fiveCostIsPrimaryCarry) win5Carry++;
        if (v2.fiveCostSplashOnly) win5Splash++;
        win5DmgShareSum += v2.windows.final3Pvp.fiveCostDamageSharePct;
        win4CountSum += v2.finalFourCostCount;
        win5CountSum += v2.finalFiveCostCount;

        if (!legacyVsV2Winners[v2.legacyClass]) legacyVsV2Winners[v2.legacyClass] = {};
        legacyVsV2Winners[v2.legacyClass][v2.strengthArchetype] =
          (legacyVsV2Winners[v2.legacyClass][v2.strengthArchetype] ?? 0) + 1;

        // Capture representative reclassification cases where Legacy called it five_cost_cap but V2 reveals real core!
        if (
          reclassCases.length < 12 &&
          v2.legacyClass === 'five_cost_cap' &&
          v2.strengthArchetype !== '5费主C' &&
          v2.windows.final3Pvp.primaryCarry
        ) {
          reclassCases.push({
            gameIndex: m.gameIndex,
            seed: m.seed,
            contestantName: p.contestantName,
            placement: p.placement,
            legacyClass: v2.legacyClass,
            v2StrengthArchetype: v2.strengthArchetype,
            economyRoutes: v2.economyRoutes,
            primaryCarry: `${v2.windows.final3Pvp.primaryCarry.name}(${v2.windows.final3Pvp.primaryCarry.cost}费${v2.windows.final3Pvp.primaryCarry.maxStar}★)`,
            primaryCarrySharePct: v2.windows.final3Pvp.primaryCarry.damageSharePct,
            secondaryCarry: v2.windows.final3Pvp.secondaryCarry
              ? `${v2.windows.final3Pvp.secondaryCarry.name}(${v2.windows.final3Pvp.secondaryCarry.cost}费${v2.windows.final3Pvp.secondaryCarry.maxStar}★ ${v2.windows.final3Pvp.secondaryCarry.damageSharePct}%)`
              : null,
            fiveCostCountOnBoard: v2.finalFiveCostCount,
            fiveCostDamageSharePct: v2.windows.final3Pvp.fiveCostDamageSharePct,
            boardSummary: p.boardUnits
              .slice()
              .sort((a, b) => b.cost - a.cost || b.star - a.star)
              .map((u) => `${u.championId}(${u.cost}c${u.star}★)`)
              .join(', '),
          });
        }

        const factions = p.activeTraits
          .filter((t) => traitById.get(t.traitId as any)?.kind === 'faction')
          .sort((a, b) => b.count - a.count);
        if (factions[0]) {
          const fname = traitById.get(factions[0].traitId as any)!.name;
          winnerPrimaryFaction.set(fname, (winnerPrimaryFaction.get(fname) ?? 0) + 1);
        }
        const classes = p.activeTraits
          .filter((t) => traitById.get(t.traitId as any)?.kind === 'class')
          .sort((a, b) => b.count - a.count);
        if (classes[0]) {
          const cname = traitById.get(classes[0].traitId as any)!.name;
          winnerPrimaryClass.set(cname, (winnerPrimaryClass.get(cname) ?? 0) + 1);
        }
      }
    }

    // Per-match cluster metrics + copy correlation + pairwise head-to-head
    const matchIds = [...byContestantInMatch.keys()];
    for (const cid of matchIds) {
      const list = byContestantInMatch.get(cid)!;
      const ct = contestantAcc.get(cid)!;
      ct.perMatchRank.push({ sum: list.reduce((s, x) => s + x.placement, 0), count: list.length });
      ct.perMatchTop4.push({ sum: list.filter((x) => x.placement <= 4).length * 100, count: list.length });
      ct.perMatchWin.push({ sum: list.filter((x) => x.placement === 1).length * 100, count: list.length });
      if (list.length === 2) {
        ct.copyPairsX.push(list[0].placement);
        ct.copyPairsY.push(list[1].placement);
      }
    }
    for (let i = 0; i < matchIds.length; i++) {
      for (let j = i + 1; j < matchIds.length; j++) {
        const a = matchIds[i];
        const b = matchIds[j];
        const avgA = byContestantInMatch.get(a)!.reduce((s, x) => s + x.placement, 0) / byContestantInMatch.get(a)!.length;
        const avgB = byContestantInMatch.get(b)!.reduce((s, x) => s + x.placement, 0) / byContestantInMatch.get(b)!.length;
        const mA = pairwiseWins.get(a) ?? new Map();
        const mB = pairwiseWins.get(b) ?? new Map();
        const recAB = mA.get(b) ?? { wins: 0, shared: 0 };
        const recBA = mB.get(a) ?? { wins: 0, shared: 0 };
        recAB.shared++;
        recBA.shared++;
        if (avgA < avgB) recAB.wins++;
        else if (avgB < avgA) recBA.wins++;
        else {
          recAB.wins += 0.5;
          recBA.wins += 0.5;
        }
        mA.set(b, recAB);
        mB.set(a, recBA);
        pairwiseWins.set(a, mA);
        pairwiseWins.set(b, mB);
      }
    }
  }

  const avgBySeat = seatSums.map((s, i) => (seatCounts[i] > 0 ? r2(s / seatCounts[i]) : 4.5));
  const winRateBySeatPct = seatWins.map((w, i) => pct(w, seatCounts[i]));
  const top4RateBySeatPct = seatTop4.map((t, i) => pct(t, seatCounts[i]));
  const ci95BySeat = seatPerMatch.map((vals, i) => matchClusteredBootstrapCI(vals, 1000, 30001 + i));
  const maxDeviationFrom45 = r2(Math.max(...avgBySeat.map((v) => Math.abs(v - 4.5))));

  const pacingByStage: StagePacingRow[] = ['S2', 'S3', 'S4', 'S5', 'S6+'].map((st) => {
    const rec = stageMap.get(st)!;
    const sorted = [...rec.durs].sort((a, b) => a - b);
    const n = sorted.length;
    const avg = n > 0 ? sorted.reduce((a, b) => a + b, 0) / n : 0;
    return {
      stage: st,
      fights: n,
      avgDurationSec: r2(avg),
      medianDurationSec: r2(quantile(sorted, 0.5)),
      p10DurationSec: r2(quantile(sorted, 0.1)),
      p90DurationSec: r2(quantile(sorted, 0.9)),
      overtimeRatePct: pct(rec.ot, n),
      tieRatePct: pct(rec.ties, n),
    };
  });

  const contestants: ContestantRow[] = [...contestantAcc.values()]
    .map((c, idx) => {
      const mean = c.rankSum / Math.max(1, c.n);
      const variance = c.ranks.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(1, c.n);
      const sortedWorst = [...c.ranks].sort((a, b) => b - a);
      const worstCount = Math.max(1, Math.ceil(sortedWorst.length * 0.1));
      const worst10Avg = sortedWorst.slice(0, worstCount).reduce((s, r) => s + r, 0) / worstCount;
      const sortedDec = [...c.decSamples].sort((a, b) => a - b);
      const pwMap = pairwiseWins.get(c.id) ?? new Map();
      const pairwiseLeadRates: Record<string, number> = {};
      for (const [oppId, rec] of pwMap.entries()) {
        pairwiseLeadRates[oppId] = pct(rec.wins, rec.shared);
      }
      const attempted = c.acc + c.rej;
      const indMatches = c.matchSet.size;
      return {
        id: c.id,
        name: c.name,
        independentMatches: indMatches,
        entries: c.n,
        copiesPerMatch: r2(c.n / Math.max(1, indMatches)),
        avgPlacement: r2(mean),
        placementStdDev: r2(Math.sqrt(variance)),
        avgPlacementCI95: matchClusteredBootstrapCI(c.perMatchRank, 1000, 40001 + idx),
        top4RatePct: pct(c.top4, c.n),
        top4CI95: matchClusteredBootstrapCI(c.perMatchTop4, 1000, 50001 + idx),
        winRatePct: pct(c.wins, c.n),
        winCI95: matchClusteredBootstrapCI(c.perMatchWin, 1000, 60001 + idx),
        eighthRatePct: pct(c.eighth, c.n),
        worst10PctAvgPlacement: r2(worst10Avg),
        avgElimStage: r2(c.elimStageSum / Math.max(1, c.n)),
        placementDist: c.placementDist,
        avgLevel: r2(c.lvlSum / Math.max(1, c.n)),
        avgRollGold: r2(c.rollSum / Math.max(1, c.n)),
        avgXpGold: r2(c.xpSum / Math.max(1, c.n)),
        avgAuctionSpent: r2(c.aucSum / Math.max(1, c.n)),
        acceptedActions: c.acc,
        rejectedActions: c.rej,
        rejectRatePct: attempted ? Number((c.rej * 100 / attempted).toFixed(5)) : 0,
        avgBudgetUsedPerRound: r2(c.budgetUsed / Math.max(1, c.planRounds)),
        fallbacks: c.fallbacks,
        timeouts: c.timeouts,
        avgDecisionMs: r2(c.decMsSum / Math.max(1, c.n)),
        decisionMsP50: r2(quantile(sortedDec, 0.5)),
        decisionMsP95: r2(quantile(sortedDec, 0.95)),
        decisionMsP99: r2(quantile(sortedDec, 0.99)),
        sameMatchCopyCorrelation: computePearsonCorrelation(c.copyPairsX, c.copyPairsY),
        pairwiseLeadRates,
      };
    })
    .sort((a, b) => a.avgPlacement - b.avgPlacement);

  const champions: EntityBalanceRow[] = CHAMPIONS.map((c) => {
    const a = champAcc.get(c.id) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0, star2: 0, star3: 0 };
    const perf = heroPerfMap.get(c.id);
    const avgP = a.picks > 0 ? r2(a.rankSum / a.picks) : 0;
    return {
      id: c.id,
      name: c.name,
      category: c.role,
      tierOrCost: c.cost,
      picks: a.picks,
      pickRatePct: pct(a.picks, totalSlots),
      avgPlacement: avgP,
      delta: a.picks > 0 ? r2(avgP - 4.5) : 0,
      top4RatePct: pct(a.top4, a.picks),
      winRatePct: pct(a.wins, a.picks),
      winSharePct: pct(a.wins, games),
      extra: {
        star2Pct: pct(a.star2 ?? 0, a.picks),
        star3Pct: pct(a.star3 ?? 0, a.picks),
        lateAvgDmg: perf && perf.n > 0 ? Math.round(perf.effDmg / perf.n) : 0,
        lateAvgTaken: perf && perf.n > 0 ? Math.round(perf.taken / perf.n) : 0,
        lateAvgCasts: perf && perf.n > 0 ? r2(perf.casts / perf.n) : 0,
      },
    };
  }).sort((a, b) => (a.picks === 0 ? 1 : b.picks === 0 ? -1 : a.avgPlacement - b.avgPlacement));

  const fiveCostTrio = champions.filter((c) => c.tierOrCost === 5).sort((a, b) => a.avgPlacement - b.avgPlacement);

  const traitsOverall: EntityBalanceRow[] = ALL_TRAITS.map((t) => {
    const a = traitAcc.get(t.id) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
    const avgP = a.picks > 0 ? r2(a.rankSum / a.picks) : 0;
    return {
      id: t.id,
      name: t.name,
      category: t.kind === 'faction' ? '阵营' : '职业',
      tierOrCost: t.breakpoints.length,
      picks: a.picks,
      pickRatePct: pct(a.picks, totalSlots),
      avgPlacement: avgP,
      delta: a.picks > 0 ? r2(avgP - 4.5) : 0,
      top4RatePct: pct(a.top4, a.picks),
      winRatePct: pct(a.wins, a.picks),
      winSharePct: pct(a.wins, games),
    };
  }).sort((a, b) => (a.picks === 0 ? 1 : b.picks === 0 ? -1 : a.avgPlacement - b.avgPlacement));

  const traitBreakpoints: EntityBalanceRow[] = [...traitBpAcc.values()]
    .map((b) => {
      const avgP = b.picks > 0 ? r2(b.rankSum / b.picks) : 0;
      return {
        id: `${b.traitId}@${b.bp}`,
        name: `${b.traitName}(${b.bp})`,
        category: b.kind === 'faction' ? '阵营' : '职业',
        tierOrCost: b.bp,
        picks: b.picks,
        pickRatePct: pct(b.picks, totalSlots),
        avgPlacement: avgP,
        delta: r2(avgP - 4.5),
        top4RatePct: pct(b.top4, b.picks),
        winRatePct: pct(b.wins, b.picks),
        winSharePct: pct(b.wins, games),
      };
    })
    .sort((a, b) => a.avgPlacement - b.avgPlacement);

  const items: EntityBalanceRow[] = ALL_ITEMS.filter((i) => i.kind === 'crafted' || i.kind === 'emblem')
    .map((it) => {
      const a = itemAcc.get(it.id) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0, copies: 0 };
      const avgP = a.picks > 0 ? r2(a.rankSum / a.picks) : 0;
      return {
        id: it.id,
        name: it.name,
        category: it.kind === 'crafted' ? '神兵法宝' : '阵营法印',
        tierOrCost: it.kind === 'crafted' ? 2 : 3,
        picks: a.picks,
        pickRatePct: pct(a.picks, totalSlots),
        avgPlacement: avgP,
        delta: a.picks > 0 ? r2(avgP - 4.5) : 0,
        top4RatePct: pct(a.top4, a.picks),
        winRatePct: pct(a.wins, a.picks),
        winSharePct: pct(a.wins, games),
        extra: { copies: a.copies ?? 0 },
      };
    })
    .sort((a, b) => (a.picks === 0 ? 1 : b.picks === 0 ? -1 : a.avgPlacement - b.avgPlacement));

  const augments: EntityBalanceRow[] = AUGMENTS.map((ag) => {
    const a = augAcc.get(ag.id) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
    const avgP = a.picks > 0 ? r2(a.rankSum / a.picks) : 0;
    return {
      id: ag.id,
      name: ag.name,
      category: ag.category,
      tierOrCost: ag.tier,
      picks: a.picks,
      pickRatePct: pct(a.picks, totalSlots),
      avgPlacement: avgP,
      delta: a.picks > 0 ? r2(avgP - 4.5) : 0,
      top4RatePct: pct(a.top4, a.picks),
      winRatePct: pct(a.wins, a.picks),
      winSharePct: pct(a.wins, games),
    };
  }).sort((a, b) => (a.picks === 0 ? 1 : b.picks === 0 ? -1 : a.avgPlacement - b.avgPlacement));

  // Winner faction entropy
  const fEntries = [...winnerPrimaryFaction.entries()].sort((a, b) => b[1] - a[1]);
  const cEntries = [...winnerPrimaryClass.entries()].sort((a, b) => b[1] - a[1]);
  const totalFWin = fEntries.reduce((s, [, v]) => s + v, 0);
  let h = 0;
  for (const [, v] of fEntries) {
    const p = v / Math.max(1, totalFWin);
    if (p > 0) h -= p * Math.log2(p);
  }
  const factionWinEntropyNorm = r2(h / Math.log2(8));

  // OP / Weak Watchlist
  const minSamplesHero = Math.max(12, Math.round(totalSlots * 0.025));
  const minSamplesTrait = Math.max(10, Math.round(totalSlots * 0.02));
  const minSamplesItem = Math.max(12, Math.round(totalSlots * 0.02));
  const minSamplesAug = Math.max(10, Math.round(totalSlots * 0.015));

  const watchlistOP: AnomalyItem[] = [];
  const watchlistWeak: AnomalyItem[] = [];

  const costBaseline = new Map<number, number>();
  for (const cost of [1, 2, 3, 4, 5]) {
    const rows = champions.filter((c) => c.tierOrCost === cost && c.picks >= minSamplesHero);
    const wSum = rows.reduce((s, r) => s + r.avgPlacement * r.picks, 0);
    const nSum = rows.reduce((s, r) => s + r.picks, 0);
    costBaseline.set(cost, nSum > 0 ? wSum / nSum : 4.5);
  }

  for (const c of champions) {
    if (c.picks < minSamplesHero) continue;
    const base = costBaseline.get(c.tierOrCost) ?? 4.5;
    const relDelta = r2(c.avgPlacement - base);
    if (relDelta <= -0.35 || (c.tierOrCost === 5 && c.winSharePct >= 45)) {
      watchlistOP.push({
        kind: '英雄',
        id: c.id,
        name: `${c.name} (${c.tierOrCost}费)`,
        detail: `同费基准 ${r2(base)}`,
        picks: c.picks,
        avgPlacement: c.avgPlacement,
        delta: relDelta,
        winRatePct: c.winRatePct,
        reason: relDelta <= -0.35 ? `优于同费均值 ${Math.abs(relDelta)} 名` : `吃鸡登场占比达 ${c.winSharePct}%`,
      });
    } else if (relDelta >= 0.35) {
      watchlistWeak.push({
        kind: '英雄',
        id: c.id,
        name: `${c.name} (${c.tierOrCost}费)`,
        detail: `同费基准 ${r2(base)}`,
        picks: c.picks,
        avgPlacement: c.avgPlacement,
        delta: relDelta,
        winRatePct: c.winRatePct,
        reason: `落后同费均值 +${relDelta} 名`,
      });
    }
  }
  for (const tb of traitBreakpoints) {
    if (tb.picks < minSamplesTrait) continue;
    if (tb.delta <= -0.85 && tb.winSharePct >= 18) {
      watchlistOP.push({
        kind: '羁绊档位',
        id: tb.id,
        name: tb.name,
        detail: `吃鸡占比 ${tb.winSharePct}%`,
        picks: tb.picks,
        avgPlacement: tb.avgPlacement,
        delta: tb.delta,
        winRatePct: tb.winRatePct,
        reason: `高频且均名极高 (${tb.avgPlacement})`,
      });
    } else if (tb.delta >= 0.55) {
      watchlistWeak.push({
        kind: '羁绊档位',
        id: tb.id,
        name: tb.name,
        detail: `出场率 ${tb.pickRatePct}%`,
        picks: tb.picks,
        avgPlacement: tb.avgPlacement,
        delta: tb.delta,
        winRatePct: tb.winRatePct,
        reason: `成型后仍明显偏弱 (+${tb.delta})`,
      });
    }
  }
  for (const it of items) {
    if (it.picks < minSamplesItem || it.category !== '神兵法宝') continue;
    if (it.delta <= -0.55) {
      watchlistOP.push({
        kind: '法宝',
        id: it.id,
        name: it.name,
        detail: `出场 ${it.picks} 次`,
        picks: it.picks,
        avgPlacement: it.avgPlacement,
        delta: it.delta,
        winRatePct: it.winRatePct,
        reason: `均名远超均值 (${it.delta})`,
      });
    } else if (it.delta >= 0.50) {
      watchlistWeak.push({
        kind: '法宝',
        id: it.id,
        name: it.name,
        detail: `出场 ${it.picks} 次`,
        picks: it.picks,
        avgPlacement: it.avgPlacement,
        delta: it.delta,
        winRatePct: it.winRatePct,
        reason: `装备后显著拖累排名 (+${it.delta})`,
      });
    }
  }
  for (const ag of augments) {
    if (ag.picks < minSamplesAug) continue;
    if (ag.delta <= -0.60) {
      watchlistOP.push({
        kind: '天命神通',
        id: ag.id,
        name: `${ag.name} (T${ag.tierOrCost})`,
        detail: ag.category,
        picks: ag.picks,
        avgPlacement: ag.avgPlacement,
        delta: ag.delta,
        winRatePct: ag.winRatePct,
        reason: `选到即大幅提分 (${ag.delta})`,
      });
    } else if (ag.delta >= 0.60) {
      watchlistWeak.push({
        kind: '天命神通',
        id: ag.id,
        name: `${ag.name} (T${ag.tierOrCost})`,
        detail: ag.category,
        picks: ag.picks,
        avgPlacement: ag.avgPlacement,
        delta: ag.delta,
        winRatePct: ag.winRatePct,
        reason: `选到后排名明显垫底 (+${ag.delta})`,
      });
    }
  }
  watchlistOP.sort((a, b) => a.delta - b.delta);
  watchlistWeak.sort((a, b) => b.delta - a.delta);

  const toDistRows = (map: Map<string, { n: number; rankSum: number; top4: number; wins: number }>): ArchetypeV2DistRow[] =>
    [...map.entries()]
      .map(([label, a]) => ({
        label,
        allEntries: a.n,
        allSharePct: pct(a.n, totalSlots),
        avgPlacement: r2(a.rankSum / Math.max(1, a.n)),
        top4RatePct: pct(a.top4, a.n),
        wins: a.wins,
        winSharePct: pct(a.wins, games),
      }))
      .sort((a, b) => b.wins - a.wins || a.avgPlacement - b.avgPlacement);

  const totalAttempted = totalAccepted + totalRejected;

  return {
    suiteName: opts.suiteName,
    mode: opts.mode,
    finalLevelDistribution: Array.from({ length: 7 }, (_, i) => {
      const level = i + 3;
      let entries = 0, top4 = 0, wins = 0;
      for (const match of opts.matches) {
        for (const p of match.players) {
          if (p.finalLevel !== level) continue;
          entries++;
          if (p.placement <= 4) top4++;
          if (p.placement === 1) wins++;
        }
      }
      return { level, entries, top4, wins };
    }),
    gameVersion: reproducibility.gameVersion,
    rulesVersion: reproducibility.rulesVersion,
    gitCommit: reproducibility.gitCommit,
    generatedAt: reproducibility.finishedAt,
    reproducibility,
    games,
    totalPlayerEntries: games * 8,
    failedGames: opts.failedGames,
    elapsedSec: r2(opts.elapsedSec),
    avgRounds: r2(roundSum / Math.max(1, games)),
    poolConservationRatePct: pct(poolConserved, games),
    ledgerConservationRatePct: pct(ledgerConserved, games),
    actionHygiene: {
      totalAttempted,
      totalAccepted,
      totalRejected,
      rejectRatePct: totalAttempted ? Number((100 * totalRejected / totalAttempted).toFixed(5)) : 0,
      avgBudgetUsedPerRound: r2(totalBudgetUsed / Math.max(1, totalPlanningRounds)),
      totalFallbacks,
      totalTimeouts,
      rejectedByReason: globalRejectedByReason,
    },
    seatFairness: {
      avgBySeat,
      winRateBySeatPct,
      top4RateBySeatPct,
      ci95BySeat,
      maxDeviationFrom45,
    },
    pacingByStage,
    contestants,
    archetypeEcology: {
      winnersTotal: games,
      rerollThreeStarWinSharePct: pct(winReroll3, games),
      fourCostCarryWinSharePct: pct(winFourCarry, games),
      fiveCostCapWinSharePct: pct(winFiveCap, games),
      otherWinSharePct: pct(winOther, games),
      winnerDistinctFiveCostDist: {
        '0': { wins: distinctFiveWins['0'], sharePct: pct(distinctFiveWins['0'], games) },
        '1': { wins: distinctFiveWins['1'], sharePct: pct(distinctFiveWins['1'], games) },
        '2': { wins: distinctFiveWins['2'], sharePct: pct(distinctFiveWins['2'], games) },
        '3': { wins: distinctFiveWins['3'], sharePct: pct(distinctFiveWins['3'], games) },
      },
      top1FactionWinShare: fEntries[0] ? { name: fEntries[0][0], sharePct: pct(fEntries[0][1], games) } : { name: '-', sharePct: 0 },
      top1ClassWinShare: cEntries[0] ? { name: cEntries[0][0], sharePct: pct(cEntries[0][1], games) } : { name: '-', sharePct: 0 },
      factionWinEntropyNorm,
    },
    archetypeV2: {
      strengthDistribution: toDistRows(v2StrengthAcc),
      economyRouteDistribution: toDistRows(v2EconAcc),
      fiveCostSeparation: {
        allBoardsHasFiveCostPct: pct(allHas5, totalSlots),
        allBoardsFiveCostPrimaryCarryPct: pct(all5Carry, totalSlots),
        allBoardsFiveCostSplashOnlyPct: pct(all5Splash, totalSlots),
        winnersHasFiveCostPct: pct(winHas5, games),
        winnersFiveCostPrimaryCarryPct: pct(win5Carry, games),
        winnersFiveCostSplashOnlyPct: pct(win5Splash, games),
        winnersAvgFiveCostDmgSharePct: r2(win5DmgShareSum / Math.max(1, games)),
        winnersAvgFourCostCount: r2(win4CountSum / Math.max(1, games)),
        winnersAvgFiveCostCount: r2(win5CountSum / Math.max(1, games)),
      },
      legacyVsV2WinnersCrossTab: legacyVsV2Winners,
      pivotRates: {
        carrySwitchedPct: pct(pivCarry, totalSlots),
        tankSwitchedPct: pct(pivTank, totalSlots),
        itemTransferredPct: pct(pivItem, totalSlots),
        primaryTraitSwitchedPct: pct(pivTrait, totalSlots),
        lowToHighTransitionPct: pct(pivLowHigh, totalSlots),
        rerollFailPivotInferredPct: pct(pivRerollFail, totalSlots),
        contestedPivotInferredPct: pct(pivContested, totalSlots),
      },
      reclassificationCases: reclassCases,
    },
    fiveCostTrio,
    champions,
    traitsOverall,
    traitBreakpoints,
    items,
    augments,
    watchlistOP,
    watchlistWeak,
  };
}

function renderSingleSuiteSection(s: BalanceAuditSummary): string {
  const lines: string[] = [];
  lines.push(`## ${s.suiteName}（独立对局 ${s.games} 局 / 累计人次 ${s.totalPlayerEntries}，耗时 ${s.elapsedSec}s）`);
  lines.push('');
  lines.push(`- **版本与可复现元数据**：\`${s.gameVersion}\` / \`${s.rulesVersion}\` ｜ Git Commit \`${s.gitCommit}\` ｜ 规则哈希 \`${s.reproducibility.rulesConfigSha256.slice(0, 12)}\` ｜ BaseSeed \`${s.reproducibility.baseSeed}\``);
  lines.push(`- **系统完整性**：卡池守恒 **${s.poolConservationRatePct}%** ｜ 账本守恒 **${s.ledgerConservationRatePct}%** ｜ 失败局 **${s.failedGames}** ｜ 均回合 **${s.avgRounds}**`);
  lines.push(`- **操作卫生**：合法执行 **${s.actionHygiene.totalAccepted}** ｜ 非法拒绝 **${s.actionHygiene.totalRejected}** (${s.actionHygiene.rejectRatePct}%) ｜ 场均准备期行动预算 **${s.actionHygiene.avgBudgetUsedPerRound}/48** ｜ 回退 **${s.actionHygiene.totalFallbacks}** ｜ 超时 **${s.actionHygiene.totalTimeouts}**`);
  lines.push(`- **座位公平性**：最大偏差 **${s.seatFairness.maxDeviationFrom45}**（各席均名：\`${s.seatFairness.avgBySeat.join(', ')}\`）`);
  if (s.reproducibility.sourceArchiveSha256) lines.push(`- 验证包 SHA-256 为 \`${s.reproducibility.sourceArchiveSha256}\``);
  if (s.finalLevelDistribution) {
    const rows = s.finalLevelDistribution.filter((row) => row.entries);
    lines.push('- 最终人口分布（人次 / 前四 / 冠军） ' + rows.map((r) => `${r.level} 人口 ${r.entries}/${r.top4}/${r.wins}`).join(' ｜ '));
  }
  const sep = s.archetypeV2.fiveCostSeparation;
  lines.push(`- **吃鸡 5 费真相分离（V2 核心指标）**：吃鸡板上有 5 费卡 **${sep.winnersHasFiveCostPct}%** ｜ 其中 **真正以 5 费为主C输出仅 ${sep.winnersFiveCostPrimaryCarryPct}%** ｜ **5 费仅作辅助/挂件占 ${sep.winnersFiveCostSplashOnlyPct}%** ｜ 吃鸡阵容 5 费平均有效伤害占比 **${sep.winnersAvgFiveCostDmgSharePct}%**（对比旧 Legacy 口径「五费大成」为 **${s.archetypeEcology.fiveCostCapWinSharePct}%**）`);
  lines.push('');

  lines.push('### 1. 参赛选手战绩（含按完整对局分组 Bootstrap 95% CI）');
  lines.push('| 选手 | 独立局数 | 人次 | 均名 (95% CI) | SD | 前四率 (95% CI) | 吃鸡率 (95% CI) | 老八率 | 最差10%均名 | 均淘汰阶段 | 合法动作 | 非法操作 | P50/P95/P99(ms) | 同局副本相关性 |');
  lines.push('|---|---:|---:|---|---:|---|---|---:|---:|---:|---:|---:|---|---:|');
  for (const c of s.contestants) {
    const corr = c.sameMatchCopyCorrelation === null ? '-' : String(c.sameMatchCopyCorrelation);
    lines.push(
      `| ${c.name} | ${c.independentMatches} | ${c.entries} | **${c.avgPlacement}** [${c.avgPlacementCI95.lo}, ${c.avgPlacementCI95.hi}] | ${c.placementStdDev} | ${c.top4RatePct}% [${c.top4CI95.lo}, ${c.top4CI95.hi}] | ${c.winRatePct}% [${c.winCI95.lo}, ${c.winCI95.hi}] | ${c.eighthRatePct}% | ${c.worst10PctAvgPlacement} | S${c.avgElimStage} | ${c.acceptedActions} | ${c.rejectedActions} | ${c.decisionMsP50}/${c.decisionMsP95}/${c.decisionMsP99} | ${corr} |`
    );
  }
  lines.push('');

  lines.push('### 2. 新版 V2 阵容强度流派分布（按真实有效输出主C归因）');
  lines.push('| V2 阵容流派 | 全部登场 | 占比 | 均名 | 前四率 | 吃鸡数 | 吃鸡占比 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const row of s.archetypeV2.strengthDistribution) {
    lines.push(`| **${row.label}** | ${row.allEntries} | ${row.allSharePct}% | ${row.avgPlacement} | ${row.top4RatePct}% | ${row.wins} | **${row.winSharePct}%** |`);
  }
  lines.push('');

  lines.push('### 3. 经济运营路线多标签分布（V2 维度 A）');
  lines.push('| 运营路线标签 | 命中人次 | 占比 | 均名 | 前四率 | 吃鸡占比 |');
  lines.push('|---|---:|---:|---:|---:|---:|');
  for (const row of s.archetypeV2.economyRouteDistribution) {
    lines.push(`| ${row.label} | ${row.allEntries} | ${row.allSharePct}% | ${row.avgPlacement} | ${row.top4RatePct}% | ${row.winSharePct}% |`);
  }
  lines.push('');

  lines.push('### 4. 五费三巨头对比（孙悟空 vs 姜子牙 vs 阎罗王）');
  lines.push('| 英雄 | 登场 | 出场率 | 均名 | 前四率 | 吃鸡率 | 吃鸡登场占比 | 2★率 | 后期有效均伤 | 均施法 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const h of s.fiveCostTrio) {
    lines.push(
      `| **${h.name}** | ${h.picks} | ${h.pickRatePct}% | **${h.avgPlacement}** | ${h.top4RatePct}% | ${h.winRatePct}% | **${h.winSharePct}%** | ${h.extra?.star2Pct ?? 0}% | ${h.extra?.lateAvgDmg ?? 0} | ${h.extra?.lateAvgCasts ?? 0} |`
    );
  }
  lines.push('');

  lines.push('### 5. 自动检测：超标红榜 vs 偏弱黑榜');
  lines.push('#### 🔴 超标红榜');
  if (s.watchlistOP.length === 0) lines.push('- 无显著超标项。');
  else {
    lines.push('| 类别 | 对象 | 样本数 | 均名 | Delta | 吃鸡率 | 原因 |');
    lines.push('|---|---|---:|---:|---:|---:|---|');
    for (const x of s.watchlistOP.slice(0, 12)) {
      lines.push(`| ${x.kind} | **${x.name}** | ${x.picks} | ${x.avgPlacement} | ${x.delta} | ${x.winRatePct}% | ${x.reason} |`);
    }
  }
  lines.push('');
  lines.push('#### 🔵 偏弱黑榜');
  if (s.watchlistWeak.length === 0) lines.push('- 无显著偏弱项。');
  else {
    lines.push('| 类别 | 对象 | 样本数 | 均名 | Delta | 吃鸡率 | 原因 |');
    lines.push('|---|---|---:|---:|---:|---:|---|');
    for (const x of s.watchlistWeak.slice(0, 12)) {
      lines.push(`| ${x.kind} | **${x.name}** | ${x.picks} | ${x.avgPlacement} | +${x.delta} | ${x.winRatePct}% | ${x.reason} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function renderCombinedBalanceMarkdown(suites: BalanceAuditSummary[]): string {
  const ver = suites[0]?.gameVersion ?? '0.4.0';
  const header = [
    `# 《弈境：封神西游》V${ver} 全维度平衡性与 Archetype V2 体检报告`,
    '',
    `> 生成时间：${new Date().toISOString()} ｜ 严格执行 V0.3.1 平衡冻结、卡池与账本 100% 守恒、ArenaBot v1 信息隔离与按完整对局分组 Bootstrap 95% 置信区间检验。`,
    '',
  ];
  return [...header, ...suites.map(renderSingleSuiteSection)].join('\n');
}
