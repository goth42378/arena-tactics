import { SeededRng } from '@arena/shared';
import { ALL_TRAITS, CHAMPIONS, ITEM_BY_ID, getActiveBreakpoint } from '@arena/content';
import { MatchEngine } from '@arena/game-core';
import { createBotStats, runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';

export interface SingleMatchAnalytics {
  seed: number;
  rounds: number;
  stageReached: number;
  poolConserved: boolean;
  auctionLotsTotal: number;
  auctionLotsUnsold: number;
  auctionTotalPaid: number;
  auctionTopWinnerShare: number;
  players: Array<{
    botId: string;
    botName: string;
    seatIndex: number;
    placement: number;
    elimRound: number;
    finalLevel: number;
    finalGold: number;
    rollGold: number;
    xpGold: number;
    auctionSpent: number;
    auctionWins: number;
    craftedItems: number;
    threeStarCount: number;
    avgDecisionMs: number;
    illegalAttempts: number;
    fallbacks: number;
    activeTraits: string[];
    boardChampions: string[];
  }>;
}

export function runSingleTournamentMatch(gameIndex: number, baseSeed: number): SingleMatchAnalytics {
  const seed = baseSeed + gameIndex * 7919;
  // Rotate seats cleanly across games so every bot plays every seat 0..7 equally!
  const rotatedBots = EIGHT_ARENA_BOTS.map((_, seat) => EIGHT_ARENA_BOTS[(seat + gameIndex) % EIGHT_ARENA_BOTS.length]);

  const engine = new MatchEngine({
    matchId: `tour_${gameIndex}`,
    seed,
    recordCombatEvents: false,
    players: rotatedBots.map((b, i) => ({
      playerId: `p${i}`,
      name: `${b.meta.code} ${b.meta.name}`,
      isHuman: false,
      botId: b.meta.id,
    })),
  });

  const botMap = new Map(rotatedBots.map((b, i) => [`p${i}`, b]));
  const statsMap = new Map(rotatedBots.map((b, i) => [`p${i}`, createBotStats(b.meta.id)]));
  const aiRng = new SeededRng(seed ^ 0x3c6ef372);

  // Snapshot final board right before elimination so eliminated players still contribute trait/champ telemetry
  const peakBoards = new Map<string, { traits: string[]; champs: string[]; crafted: number; threeStars: number }>();

  let guard = 0;
  while (!engine.isFinished() && guard < 140) {
    guard++;
    runAiTurnsForCurrentPhase(engine, botMap, aiRng, statsMap);

    // Record each alive player's active board right before combat resolution
    for (const p of engine.getAlivePlayers()) {
      const activeTraits: string[] = [];
      for (const [tid, cnt] of Object.entries(p.activeTraits)) {
        if (getActiveBreakpoint(tid as any, cnt)) activeTraits.push(tid);
      }
      const champs = [...new Set(p.board.map((u) => u.championId))];
      let crafted = 0;
      let threeStars = 0;
      for (const u of [...p.board, ...p.bench]) {
        if (u.star === 3) threeStars++;
        for (const iid of u.items) {
          if (ITEM_BY_ID[iid]?.kind === 'crafted') crafted++;
        }
      }
      peakBoards.set(p.playerId, { traits: activeTraits, champs, crafted, threeStars });
    }

    if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
    else if (engine.phase === 'auction') engine.resolveAuctionPhase();
    else engine.resolveCombatPhase();
  }

  let auctionLotsTotal = 0;
  let auctionLotsUnsold = 0;
  let auctionTotalPaid = 0;
  const auctionWinsByPlayer = new Map<string, number>();
  for (const ar of engine.auctionHistory) {
    for (const lot of ar.lots) {
      auctionLotsTotal++;
      if (lot.unsold) auctionLotsUnsold++;
      else {
        auctionTotalPaid += lot.paidPrice;
        if (lot.winnerId) {
          auctionWinsByPlayer.set(lot.winnerId, (auctionWinsByPlayer.get(lot.winnerId) ?? 0) + 1);
        }
      }
    }
  }
  const soldLots = auctionLotsTotal - auctionLotsUnsold;
  const maxSingleWins = auctionWinsByPlayer.size > 0 ? Math.max(...auctionWinsByPlayer.values()) : 0;

  return {
    seed,
    rounds: engine.roundIndex,
    stageReached: engine.stage,
    poolConserved: engine.pool.verifyConservation(engine.players).ok,
    auctionLotsTotal,
    auctionLotsUnsold,
    auctionTotalPaid,
    auctionTopWinnerShare: soldLots > 0 ? maxSingleWins / soldLots : 0,
    players: engine.players.map((p) => {
      const st = statsMap.get(p.playerId)!;
      const snap = peakBoards.get(p.playerId) ?? { traits: [], champs: [], crafted: 0, threeStars: 0 };
      const botMeta = botMap.get(p.playerId)!.meta;
      return {
        botId: p.botId,
        botName: `${botMeta.code} ${botMeta.name}`,
        seatIndex: p.seatIndex,
        placement: p.placement,
        elimRound: p.eliminatedRound ?? engine.roundIndex,
        finalLevel: p.level,
        finalGold: p.gold,
        rollGold: p.totalGoldRolled,
        xpGold: p.totalGoldLeveled,
        auctionSpent: p.totalAuctionSpent,
        auctionWins: p.auctionWins,
        craftedItems: snap.crafted,
        threeStarCount: snap.threeStars,
        avgDecisionMs: st.decisions > 0 ? st.totalDecisionMs / st.decisions : 0,
        illegalAttempts: st.illegalAttempts,
        fallbacks: st.fallbackCount,
        activeTraits: snap.traits,
        boardChampions: snap.champs,
      };
    }),
  };
}

export interface TournamentSummaryReport {
  games: number;
  elapsedSec: number;
  avgRounds: number;
  poolConservationRatePct: number;
  auctionStats: {
    avgLotsPerGame: number;
    unsoldRatePct: number;
    avgPaidPerSoldLot: number;
    avgTopPlayerSharePct: number;
  };
  botLeaderboard: Array<{
    botId: string;
    botName: string;
    games: number;
    avgPlacement: number;
    top4RatePct: number;
    winRatePct: number;
    eighthRatePct: number;
    avgElimRound: number;
    avgLevel: number;
    avgFinalGold: number;
    avgRollGold: number;
    avgXpGold: number;
    avgAuctionSpent: number;
    avgAuctionWins: number;
    avgCraftedItems: number;
    avgThreeStars: number;
    avgDecisionMs: number;
    fallbacks: number;
  }>;
  traitStats: Array<{
    traitId: string;
    traitName: string;
    kind: string;
    picks: number;
    pickRatePct: number;
    avgPlacement: number;
    top4RatePct: number;
    winRatePct: number;
  }>;
  championStats: Array<{
    championId: string;
    championName: string;
    cost: number;
    picks: number;
    avgPlacement: number;
    top4RatePct: number;
    winRatePct: number;
  }>;
}

export function aggregateTournamentResults(
  matches: SingleMatchAnalytics[],
  elapsedSec: number
): TournamentSummaryReport {
  const games = matches.length;
  const totalPlayerGames = games * 8;

  const botAcc = new Map<string, any>();
  const traitAcc = new Map<string, { picks: number; rankSum: number; top4: number; wins: number }>();
  const champAcc = new Map<string, { picks: number; rankSum: number; top4: number; wins: number }>();

  let roundSum = 0;
  let conserved = 0;
  let lotsTotal = 0;
  let lotsUnsold = 0;
  let paidTotal = 0;
  let shareSum = 0;

  for (const m of matches) {
    roundSum += m.rounds;
    if (m.poolConserved) conserved++;
    lotsTotal += m.auctionLotsTotal;
    lotsUnsold += m.auctionLotsUnsold;
    paidTotal += m.auctionTotalPaid;
    shareSum += m.auctionTopWinnerShare;

    for (const p of m.players) {
      let b = botAcc.get(p.botId);
      if (!b) {
        b = {
          botId: p.botId,
          botName: p.botName,
          games: 0,
          rankSum: 0,
          top4: 0,
          wins: 0,
          eighth: 0,
          elimSum: 0,
          levelSum: 0,
          goldSum: 0,
          rollSum: 0,
          xpSum: 0,
          aucSpentSum: 0,
          aucWinsSum: 0,
          craftedSum: 0,
          threeStarSum: 0,
          decMsSum: 0,
          fallbacks: 0,
        };
        botAcc.set(p.botId, b);
      }
      b.games++;
      b.rankSum += p.placement;
      if (p.placement <= 4) b.top4++;
      if (p.placement === 1) b.wins++;
      if (p.placement === 8) b.eighth++;
      b.elimSum += p.elimRound;
      b.levelSum += p.finalLevel;
      b.goldSum += p.finalGold;
      b.rollSum += p.rollGold;
      b.xpSum += p.xpGold;
      b.aucSpentSum += p.auctionSpent;
      b.aucWinsSum += p.auctionWins;
      b.craftedSum += p.craftedItems;
      b.threeStarSum += p.threeStarCount;
      b.decMsSum += p.avgDecisionMs;
      b.fallbacks += p.fallbacks;

      for (const tid of p.activeTraits) {
        const t = traitAcc.get(tid) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
        t.picks++;
        t.rankSum += p.placement;
        if (p.placement <= 4) t.top4++;
        if (p.placement === 1) t.wins++;
        traitAcc.set(tid, t);
      }

      for (const cid of p.boardChampions) {
        const c = champAcc.get(cid) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
        c.picks++;
        c.rankSum += p.placement;
        if (p.placement <= 4) c.top4++;
        if (p.placement === 1) c.wins++;
        champAcc.set(cid, c);
      }
    }
  }

  const r2 = (v: number) => Number(v.toFixed(2));
  const soldTotal = Math.max(1, lotsTotal - lotsUnsold);

  const botLeaderboard = [...botAcc.values()]
    .map((b) => ({
      botId: b.botId,
      botName: b.botName,
      games: b.games,
      avgPlacement: r2(b.rankSum / b.games),
      top4RatePct: r2((b.top4 / b.games) * 100),
      winRatePct: r2((b.wins / b.games) * 100),
      eighthRatePct: r2((b.eighth / b.games) * 100),
      avgElimRound: r2(b.elimSum / b.games),
      avgLevel: r2(b.levelSum / b.games),
      avgFinalGold: r2(b.goldSum / b.games),
      avgRollGold: r2(b.rollSum / b.games),
      avgXpGold: r2(b.xpSum / b.games),
      avgAuctionSpent: r2(b.aucSpentSum / b.games),
      avgAuctionWins: r2(b.aucWinsSum / b.games),
      avgCraftedItems: r2(b.craftedSum / b.games),
      avgThreeStars: r2(b.threeStarSum / b.games),
      avgDecisionMs: r2(b.decMsSum / b.games),
      fallbacks: b.fallbacks,
    }))
    .sort((a, b) => a.avgPlacement - b.avgPlacement);

  const traitStats = ALL_TRAITS.map((tr) => {
    const a = traitAcc.get(tr.id) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
    return {
      traitId: tr.id,
      traitName: tr.name,
      kind: tr.kind,
      picks: a.picks,
      pickRatePct: r2((a.picks / totalPlayerGames) * 100),
      avgPlacement: a.picks > 0 ? r2(a.rankSum / a.picks) : 0,
      top4RatePct: a.picks > 0 ? r2((a.top4 / a.picks) * 100) : 0,
      winRatePct: a.picks > 0 ? r2((a.wins / a.picks) * 100) : 0,
    };
  }).sort((a, b) => a.avgPlacement - b.avgPlacement);

  const championStats = CHAMPIONS.map((ch) => {
    const a = champAcc.get(ch.id) ?? { picks: 0, rankSum: 0, top4: 0, wins: 0 };
    return {
      championId: ch.id,
      championName: ch.name,
      cost: ch.cost,
      picks: a.picks,
      avgPlacement: a.picks > 0 ? r2(a.rankSum / a.picks) : 0,
      top4RatePct: a.picks > 0 ? r2((a.top4 / a.picks) * 100) : 0,
      winRatePct: a.picks > 0 ? r2((a.wins / a.picks) * 100) : 0,
    };
  }).sort((a, b) => a.avgPlacement - b.avgPlacement);

  return {
    games,
    elapsedSec: r2(elapsedSec),
    avgRounds: r2(roundSum / games),
    poolConservationRatePct: r2((conserved / games) * 100),
    auctionStats: {
      avgLotsPerGame: r2(lotsTotal / games),
      unsoldRatePct: r2((lotsUnsold / Math.max(1, lotsTotal)) * 100),
      avgPaidPerSoldLot: r2(paidTotal / soldTotal),
      avgTopPlayerSharePct: r2((shareSum / games) * 100),
    },
    botLeaderboard,
    traitStats,
    championStats,
  };
}
