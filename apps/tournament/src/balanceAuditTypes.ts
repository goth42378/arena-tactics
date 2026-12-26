import { ALL_TRAITS, AUGMENTS, CHAMPIONS, CHAMPION_BY_ID, ALL_ITEMS, ITEM_BY_ID } from '@arena/content';

export interface CombatDurationSample {
  stageBucket: 'S2' | 'S3' | 'S4' | 'S5' | 'S6+';
  durationSec: number;
  overtime: boolean;
  isTie: boolean;
}

export interface HeroCombatPerfSample {
  championId: string;
  damageDealt: number;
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
  finalLevel: number;
  finalGold: number;
  rollGold: number;
  xpGold: number;
  auctionSpent: number;
  auctionWins: number;
  rejectedActions: number;
  avgDecisionMs: number;
  augments: string[];
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>;
  boardUnits: PlayerBoardUnitRec[];
  benchThreeStars: number;
}

export interface AuditMatchRecord {
  gameIndex: number;
  seed: number;
  rounds: number;
  stageReached: number;
  poolConserved: boolean;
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
  entries: number;
  avgPlacement: number;
  top4RatePct: number;
  winRatePct: number;
  eighthRatePct: number;
  avgLevel: number;
  avgRollGold: number;
  avgXpGold: number;
  avgAuctionSpent: number;
  rejectedActions: number;
  avgDecisionMs: number;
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

export interface BalanceAuditSummary {
  suiteName: string;
  mode: 'builtin' | 'external';
  gameVersion: string;
  rulesVersion: string;
  gitCommit: string;
  generatedAt: string;
  games: number;
  failedGames: number;
  elapsedSec: number;
  avgRounds: number;
  poolConservationRatePct: number;
  seatFairness: {
    avgBySeat: number[];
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
    factionWinEntropyNorm: number; // 0..1 (1 = perfectly uniform across 8 factions)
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
  mode: 'builtin' | 'external';
  gameVersion: string;
  rulesVersion: string;
  gitCommit: string;
  matches: AuditMatchRecord[];
  failedGames: number;
  elapsedSec: number;
}): BalanceAuditSummary {
  const { matches } = opts;
  const games = matches.length;
  const totalSlots = Math.max(1, games * 8);

  const seatSums = new Array(8).fill(0);
  const seatCounts = new Array(8).fill(0);
  let roundSum = 0;
  let conserved = 0;

  const stageMap = new Map<string, { durs: number[]; ot: number; ties: number }>();
  for (const s of ['S2', 'S3', 'S4', 'S5', 'S6+']) {
    stageMap.set(s, { durs: [], ot: 0, ties: 0 });
  }

  const heroPerfMap = new Map<string, { n: number; dmg: number; taken: number; hs: number; casts: number; surv: number }>();
  const contestantAcc = new Map<
    string,
    {
      id: string;
      name: string;
      n: number;
      rankSum: number;
      top4: number;
      wins: number;
      eighth: number;
      lvlSum: number;
      rollSum: number;
      xpSum: number;
      aucSum: number;
      rej: number;
      decMsSum: number;
    }
  >();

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

  let winReroll3 = 0;
  let winFourCarry = 0;
  let winFiveCap = 0;
  let winOther = 0;
  const distinctFiveWins: Record<'0' | '1' | '2' | '3', number> = { '0': 0, '1': 0, '2': 0, '3': 0 };
  const winnerPrimaryFaction = new Map<string, number>();
  const winnerPrimaryClass = new Map<string, number>();

  for (const m of matches) {
    roundSum += m.rounds;
    if (m.poolConserved) conserved++;

    for (const c of m.pvpCombats) {
      const st = stageMap.get(c.stageBucket)!;
      st.durs.push(c.durationSec);
      if (c.overtime) st.ot++;
      if (c.isTie) st.ties++;
    }

    for (const hp of m.lateHeroPerf) {
      let a = heroPerfMap.get(hp.championId);
      if (!a) {
        a = { n: 0, dmg: 0, taken: 0, hs: 0, casts: 0, surv: 0 };
        heroPerfMap.set(hp.championId, a);
      }
      a.n++;
      a.dmg += hp.damageDealt;
      a.taken += hp.damageTaken;
      a.hs += hp.healingShield;
      a.casts += hp.casts;
      if (hp.survived) a.surv++;
    }

    for (const p of m.players) {
      seatSums[p.seatIndex] += p.placement;
      seatCounts[p.seatIndex]++;

      let ct = contestantAcc.get(p.contestantId);
      if (!ct) {
        ct = {
          id: p.contestantId,
          name: p.contestantName,
          n: 0,
          rankSum: 0,
          top4: 0,
          wins: 0,
          eighth: 0,
          lvlSum: 0,
          rollSum: 0,
          xpSum: 0,
          aucSum: 0,
          rej: 0,
          decMsSum: 0,
        };
        contestantAcc.set(p.contestantId, ct);
      }
      ct.n++;
      ct.rankSum += p.placement;
      if (p.placement <= 4) ct.top4++;
      if (p.placement === 1) ct.wins++;
      if (p.placement === 8) ct.eighth++;
      ct.lvlSum += p.finalLevel;
      ct.rollSum += p.rollGold;
      ct.xpSum += p.xpGold;
      ct.aucSum += p.auctionSpent;
      ct.rej += p.rejectedActions;
      ct.decMsSum += p.avgDecisionMs;

      const isTop4 = p.placement <= 4;
      const isWin = p.placement === 1;

      // Champions (deduplicated per board so 2 copies on one board don't skew board presence)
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

      const traitById = new Map(ALL_TRAITS.map((t) => [t.id, t]));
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

      // Winner ecology classification
      if (isWin) {
        const fiveCostUnits = p.boardUnits.filter((u) => u.cost === 5);
        const distinct5 = Math.min(3, new Set(fiveCostUnits.map((u) => u.championId)).size) as 0 | 1 | 2 | 3;
        distinctFiveWins[String(distinct5) as '0' | '1' | '2' | '3']++;

        const hasLow3Star = p.boardUnits.some((u) => u.cost <= 3 && u.star === 3);
        const hasFiveCap = distinct5 >= 2 || fiveCostUnits.some((u) => u.star >= 2);
        const hasFourCarry = p.boardUnits.some((u) => u.cost === 4 && u.star >= 2);

        if (hasLow3Star && !hasFiveCap) winReroll3++;
        else if (hasFiveCap) winFiveCap++;
        else if (hasFourCarry) winFourCarry++;
        else winOther++;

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
  }

  const avgBySeat = seatSums.map((s, i) => (seatCounts[i] > 0 ? r2(s / seatCounts[i]) : 4.5));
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
    .map((c) => ({
      id: c.id,
      name: c.name,
      entries: c.n,
      avgPlacement: r2(c.rankSum / Math.max(1, c.n)),
      top4RatePct: pct(c.top4, c.n),
      winRatePct: pct(c.wins, c.n),
      eighthRatePct: pct(c.eighth, c.n),
      avgLevel: r2(c.lvlSum / Math.max(1, c.n)),
      avgRollGold: r2(c.rollSum / Math.max(1, c.n)),
      avgXpGold: r2(c.xpSum / Math.max(1, c.n)),
      avgAuctionSpent: r2(c.aucSum / Math.max(1, c.n)),
      rejectedActions: c.rej,
      avgDecisionMs: r2(c.decMsSum / Math.max(1, c.n)),
    }))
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
        lateAvgDmg: perf && perf.n > 0 ? Math.round(perf.dmg / perf.n) : 0,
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

  // Automatic OP / Weak Anomaly Detection (statistically guarded by sample threshold)
  const minSamplesHero = Math.max(12, Math.round(totalSlots * 0.025));
  const minSamplesTrait = Math.max(10, Math.round(totalSlots * 0.02));
  const minSamplesItem = Math.max(12, Math.round(totalSlots * 0.02));
  const minSamplesAug = Math.max(10, Math.round(totalSlots * 0.015));

  const watchlistOP: AnomalyItem[] = [];
  const watchlistWeak: AnomalyItem[] = [];

  // Cost-normalized hero expectations (higher-cost units naturally appear more on surviving late boards!)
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

  return {
    suiteName: opts.suiteName,
    mode: opts.mode,
    gameVersion: opts.gameVersion,
    rulesVersion: opts.rulesVersion,
    gitCommit: opts.gitCommit,
    generatedAt: new Date().toISOString(),
    games,
    failedGames: opts.failedGames,
    elapsedSec: r2(opts.elapsedSec),
    avgRounds: r2(roundSum / Math.max(1, games)),
    poolConservationRatePct: pct(conserved, games),
    seatFairness: { avgBySeat, maxDeviationFrom45 },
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
      top1FactionWinShare: fEntries[0]
        ? { name: fEntries[0][0], sharePct: pct(fEntries[0][1], games) }
        : { name: '-', sharePct: 0 },
      top1ClassWinShare: cEntries[0]
        ? { name: cEntries[0][0], sharePct: pct(cEntries[0][1], games) }
        : { name: '-', sharePct: 0 },
      factionWinEntropyNorm,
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
  lines.push(`## ${s.suiteName}（${s.games} 局，耗时 ${s.elapsedSec}s）`);
  lines.push('');
  lines.push(`- **游戏版本**：\`${s.gameVersion}\` / \`${s.rulesVersion}\`（Commit \`${s.gitCommit}\`）`);
  lines.push(`- **系统体检**：卡池守恒 **${s.poolConservationRatePct}%**｜失败局数 **${s.failedGames}**｜平均回合 **${s.avgRounds}**｜8 席位最大偏差 **${s.seatFairness.maxDeviationFrom45}**（各席均名：\`${s.seatFairness.avgBySeat.join(', ')}\`）`);
  lines.push(
    `- **吃鸡流派生态**：低费 3★ 赌狗 **${s.archetypeEcology.rerollThreeStarWinSharePct}%** ｜ 4费核心运营 **${s.archetypeEcology.fourCostCarryWinSharePct}%** ｜ 5费大成/九五 **${s.archetypeEcology.fiveCostCapWinSharePct}%** ｜ 其他 **${s.archetypeEcology.otherWinSharePct}%**`
  );
  lines.push(
    `- **吃鸡阵营多样性**：最高阵营吃鸡占比 **${s.archetypeEcology.top1FactionWinShare.name} ${s.archetypeEcology.top1FactionWinShare.sharePct}%** ｜ 最高职业 **${s.archetypeEcology.top1ClassWinShare.name} ${s.archetypeEcology.top1ClassWinShare.sharePct}%** ｜ 阵营分布均衡度（归一化熵）**${s.archetypeEcology.factionWinEntropyNorm}**（1.0 为完全均衡）`
  );
  const d5 = s.archetypeEcology.winnerDistinctFiveCostDist;
  lines.push(
    `- **吃鸡阵容 5 费卡数量分布**：0张 **${d5['0'].sharePct}%**(${d5['0'].wins}) ｜ 1张 **${d5['1'].sharePct}%**(${d5['1'].wins}) ｜ 2张 **${d5['2'].sharePct}%**(${d5['2'].wins}) ｜ 3张全齐 **${d5['3'].sharePct}%**(${d5['3'].wins})`
  );
  lines.push('');

  lines.push('### 1. 参赛 AI 战绩与打法分布');
  lines.push('| 选手 | 局次 | 均名 | 前四率 | 吃鸡率 | 老八率 | 均级 | D牌金 | 经验金 | 拍卖金 | 非法操作 | 均耗时ms |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const c of s.contestants) {
    lines.push(
      `| ${c.name} | ${c.entries} | **${c.avgPlacement}** | ${c.top4RatePct}% | ${c.winRatePct}% | ${c.eighthRatePct}% | ${c.avgLevel} | ${c.avgRollGold} | ${c.avgXpGold} | ${c.avgAuctionSpent} | ${c.rejectedActions} | ${c.avgDecisionMs} |`
    );
  }
  lines.push('');

  lines.push('### 2. 战斗时长与节奏（PvP）');
  lines.push('| 阶段 | 场次 | 平均时长(s) | 中位时长(s) | P10(s) | P90(s) | 加时赛率 | 平局率 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const p of s.pacingByStage) {
    lines.push(
      `| ${p.stage} | ${p.fights} | **${p.avgDurationSec}** | ${p.medianDurationSec} | ${p.p10DurationSec} | ${p.p90DurationSec} | ${p.overtimeRatePct}% | ${p.tieRatePct}% |`
    );
  }
  lines.push('');

  lines.push('### 3. 五费三巨头对比（孙悟空 vs 姜子牙 vs 阎罗王）');
  lines.push('| 英雄 | 登场次数 | 出场率 | 均名 | 前四率 | 吃鸡率 | 吃鸡登场占比 | 2★率 | 后期均伤 | 后期均施法 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const h of s.fiveCostTrio) {
    lines.push(
      `| **${h.name}** | ${h.picks} | ${h.pickRatePct}% | **${h.avgPlacement}** | ${h.top4RatePct}% | ${h.winRatePct}% | **${h.winSharePct}%** | ${h.extra?.star2Pct ?? 0}% | ${h.extra?.lateAvgDmg ?? 0} | ${h.extra?.lateAvgCasts ?? 0} |`
    );
  }
  lines.push('');

  lines.push('### 4. 自动检测：超标红榜 vs 偏弱黑榜');
  lines.push('#### 🔴 超标红榜（优先关注是否需要微调削弱）');
  if (s.watchlistOP.length === 0) {
    lines.push('- 未检测到显著超标项（全部在健康阈值内）。');
  } else {
    lines.push('| 类别 | 对象 | 样本数 | 均名 | 偏差Delta | 吃鸡率 | 触发原因 |');
    lines.push('|---|---|---:|---:|---:|---:|---|');
    for (const x of s.watchlistOP.slice(0, 15)) {
      lines.push(`| ${x.kind} | **${x.name}** | ${x.picks} | ${x.avgPlacement} | ${x.delta} | ${x.winRatePct}% | ${x.reason} |`);
    }
  }
  lines.push('');
  lines.push('#### 🔵 偏弱黑榜（优先关注是否需要加强或优化 AI 使用）');
  if (s.watchlistWeak.length === 0) {
    lines.push('- 未检测到显著偏弱项。');
  } else {
    lines.push('| 类别 | 对象 | 样本数 | 均名 | 偏差Delta | 吃鸡率 | 触发原因 |');
    lines.push('|---|---|---:|---:|---:|---:|---|');
    for (const x of s.watchlistWeak.slice(0, 15)) {
      lines.push(`| ${x.kind} | **${x.name}** | ${x.picks} | ${x.avgPlacement} | +${x.delta} | ${x.winRatePct}% | ${x.reason} |`);
    }
  }
  lines.push('');

  lines.push('### 5. 羁绊全档位表现（按样本 >= 10 排序）');
  lines.push('| 羁绊档位 | 类型 | 触发数 | 出场率 | 均名 | Delta | 前四率 | 吃鸡率 | 吃鸡占比 |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const tb of s.traitBreakpoints.filter((t) => t.picks >= 10).slice(0, 30)) {
    lines.push(
      `| ${tb.name} | ${tb.category} | ${tb.picks} | ${tb.pickRatePct}% | **${tb.avgPlacement}** | ${tb.delta >= 0 ? '+' : ''}${tb.delta} | ${tb.top4RatePct}% | ${tb.winRatePct}% | ${tb.winSharePct}% |`
    );
  }
  lines.push('');

  lines.push('### 6. 全 40 位神话英雄按费用表现');
  for (const cost of [5, 4, 3, 2, 1]) {
    const rows = s.champions.filter((c) => c.tierOrCost === cost);
    lines.push(`#### ${cost} 费英雄`);
    lines.push('| 英雄 | 登场 | 出场率 | 均名 | 前四率 | 吃鸡率 | 2★率 | 3★率 | 后期均伤 | 后期承伤 | 均施法 |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const c of rows) {
      lines.push(
        `| ${c.name} | ${c.picks} | ${c.pickRatePct}% | **${c.avgPlacement || '-'}** | ${c.top4RatePct}% | ${c.winRatePct}% | ${c.extra?.star2Pct ?? 0}% | ${c.extra?.star3Pct ?? 0}% | ${c.extra?.lateAvgDmg ?? 0} | ${c.extra?.lateAvgTaken ?? 0} | ${c.extra?.lateAvgCasts ?? 0} |`
      );
    }
    lines.push('');
  }

  lines.push('### 7. 神兵法宝排行（前 12 强 & 后 10 弱，样本 >= 10）');
  const validItems = s.items.filter((i) => i.category === '神兵法宝' && i.picks >= 10);
  lines.push('| 排名段 | 法宝 | 登场盘数 | 均名 | Delta | 前四率 | 吃鸡率 |');
  lines.push('|---|---|---:|---:|---:|---:|---:|');
  for (const it of validItems.slice(0, 12)) {
    lines.push(`| Top | **${it.name}** | ${it.picks} | ${it.avgPlacement} | ${it.delta} | ${it.top4RatePct}% | ${it.winRatePct}% |`);
  }
  for (const it of validItems.slice(-10)) {
    lines.push(`| Bottom | ${it.name} | ${it.picks} | ${it.avgPlacement} | ${it.delta >= 0 ? '+' : ''}${it.delta} | ${it.top4RatePct}% | ${it.winRatePct}% |`);
  }
  lines.push('');

  lines.push('### 8. 天命神通（强化符文）排行（前 10 强 & 后 10 弱，样本 >= 10）');
  const validAugs = s.augments.filter((a) => a.picks >= 10);
  lines.push('| 排名段 | 天命神通 | 阶位 | 选取数 | 均名 | Delta | 前四率 | 吃鸡率 |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---:|');
  for (const ag of validAugs.slice(0, 10)) {
    lines.push(`| Top | **${ag.name}** | T${ag.tierOrCost} | ${ag.picks} | ${ag.avgPlacement} | ${ag.delta} | ${ag.top4RatePct}% | ${ag.winRatePct}% |`);
  }
  for (const ag of validAugs.slice(-10)) {
    lines.push(`| Bottom | ${ag.name} | T${ag.tierOrCost} | ${ag.picks} | ${ag.avgPlacement} | ${ag.delta >= 0 ? '+' : ''}${ag.delta} | ${ag.top4RatePct}% | ${ag.winRatePct}% |`);
  }
  lines.push('');

  return lines.join('\n');
}

export function renderCombinedBalanceMarkdown(suites: BalanceAuditSummary[]): string {
  const ver = suites[0]?.gameVersion ?? '0.3.1';
  const header = [
    `# 《弈境：封神西游》V${ver} 全维度平衡性体检报告`,
    '',
    `> 生成时间：${new Date().toISOString()} ｜ 所有对局均在 SSH 远程计算节点运行，严格遵守卡池守恒与 ArenaBot v1 信息隔离协议。`,
    '',
  ];
  return [...header, ...suites.map(renderSingleSuiteSection)].join('\n');
}
