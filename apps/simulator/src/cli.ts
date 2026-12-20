import type { TargetingMode, UnitInstance } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { simulateCombat } from '@arena/combat-engine';
import { verifyLedgerIntegrity } from '@arena/economy-engine';
import { MatchEngine } from '@arena/game-core';
import { runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { BASELINE_BALANCED_BOT, EIGHT_ARENA_BOTS, RANDOM_LEGAL_BOT } from '@arena/bots';
import { exportMatchReplay, verifyAndReplayMatch } from '@arena/replay';

function parseArgs(): Record<string, string> {
  const out: Record<string, string> = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      out[k] = v;
    }
  }
  return out;
}

function runStabilitySuite(games: number, baseSeed: number) {
  const t0 = performance.now();
  let crashes = 0;
  let conservationFails = 0;
  let ledgerFails = 0;
  let totalRounds = 0;
  let maxStage = 0;
  let minRounds = Infinity;
  let maxRounds = 0;

  const bots = Array.from({ length: 8 }, () => RANDOM_LEGAL_BOT);
  for (let g = 0; g < games; g++) {
    const seed = baseSeed + g * 17;
    try {
      const engine = new MatchEngine({
        matchId: `stab_${g}`,
        seed,
        recordCombatEvents: false,
        players: bots.map((b, i) => ({ playerId: `p${i}`, name: `R${i}`, isHuman: false, botId: b.meta.id })),
      });
      const botMap = new Map(bots.map((b, i) => [`p${i}`, b]));
      const aiRng = new SeededRng(seed ^ 0x123456);
      let guard = 0;
      while (!engine.isFinished() && guard < 150) {
        guard++;
        runAiTurnsForCurrentPhase(engine, botMap, aiRng);
        if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
        else if (engine.phase === 'auction') engine.resolveAuctionPhase();
        else engine.resolveCombatPhase();
      }
      if (!engine.isFinished()) crashes++;
      if (!engine.pool.verifyConservation(engine.players).ok) conservationFails++;
      for (const p of engine.players) {
        if (!verifyLedgerIntegrity(p).ok) ledgerFails++;
      }
      totalRounds += engine.roundIndex;
      maxStage = Math.max(maxStage, engine.stage);
      minRounds = Math.min(minRounds, engine.roundIndex);
      maxRounds = Math.max(maxRounds, engine.roundIndex);
    } catch {
      crashes++;
    }
  }
  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(JSON.stringify({
    suite: 'Test 1 — Random Legal Stability',
    games,
    elapsedSec: Number(elapsedSec),
    crashes,
    conservationFails,
    ledgerFails,
    avgRounds: Number((totalRounds / games).toFixed(2)),
    minRounds,
    maxRounds,
    maxStageReached: maxStage,
    pass: crashes === 0 && conservationFails === 0 && ledgerFails === 0,
  }, null, 2));
}

function runSymmetrySuite(games: number, baseSeed: number) {
  const t0 = performance.now();
  const seatRankSums = new Array(8).fill(0);
  const seatWins = new Array(8).fill(0);
  const seatTop4 = new Array(8).fill(0);

  const bots = Array.from({ length: 8 }, () => BASELINE_BALANCED_BOT);
  for (let g = 0; g < games; g++) {
    const seed = baseSeed + g * 31;
    const engine = new MatchEngine({
      matchId: `sym_${g}`,
      seed,
      recordCombatEvents: false,
      players: bots.map((b, i) => ({ playerId: `p${i}`, name: `Seat${i}`, isHuman: false, botId: b.meta.id })),
    });
    const botMap = new Map(bots.map((b, i) => [`p${i}`, b]));
    const aiRng = new SeededRng(seed ^ 0x777777);
    while (!engine.isFinished()) {
      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }
    for (const p of engine.players) {
      seatRankSums[p.seatIndex] += p.placement;
      if (p.placement === 1) seatWins[p.seatIndex]++;
      if (p.placement <= 4) seatTop4[p.seatIndex]++;
    }
  }

  const seatAvg = seatRankSums.map((s) => Number((s / games).toFixed(3)));
  const maxDev = Math.max(...seatAvg.map((v) => Math.abs(v - 4.5)));
  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(JSON.stringify({
    suite: 'Test 2 — 8-Seat Symmetric Fairness',
    games,
    elapsedSec: Number(elapsedSec),
    seatAvgPlacement: seatAvg,
    seatWinRatePct: seatWins.map((w) => Number(((w / games) * 100).toFixed(2))),
    seatTop4RatePct: seatTop4.map((t) => Number(((t / games) * 100).toFixed(2))),
    maxDeviationFrom4_5: Number(maxDev.toFixed(3)),
    pass: maxDev < 0.45,
  }, null, 2));
}

function runMeleeSuite(trials: number) {
  const modes: TargetingMode[] = ['nearest_only', 'shortest_travel', 'with_reservation', 'full_smart'];
  const makeU = (id: string, champ: string, r: number, c: number): UnitInstance => ({
    instanceId: id,
    championId: champ,
    star: 2,
    items: [],
    location: 'board',
    row: r,
    col: c,
    benchSlot: -1,
  });
  const meleeCluster = (p: string): UnitInstance[] => [
    makeU(`${p}1`, 'tielei', 0, 2),
    makeU(`${p}2`, 'huiya', 0, 3),
    makeU(`${p}3`, 'chiyu', 0, 4),
    makeU(`${p}4`, 'fenfeng', 1, 2),
    makeU(`${p}5`, 'taiwei', 1, 3),
    makeU(`${p}6`, 'yanmu', 1, 4),
    makeU(`${p}7`, 'tongquan', 2, 3),
  ];

  const rows: Record<string, any> = {};
  for (const mode of modes) {
    let ttaSum = 0;
    let moveSum = 0;
    let blockedSum = 0;
    let switchSum = 0;
    let uptimeSum = 0;
    let count = 0;
    for (let t = 0; t < trials; t++) {
      const res = simulateCombat(
        { playerId: 'p0', playerHp: 100, units: meleeCluster('a'), augments: [] },
        { playerId: 'p1', playerHp: 100, units: meleeCluster('b'), augments: [] },
        { seed: 80000 + t, stage: 4, targetingMode: mode, recordEvents: false }
      );
      for (const st of res.unitStats) {
        if (st.isSummon) continue;
        ttaSum += st.timeToFirstAttackSec ?? 5;
        moveSum += st.totalMoveTimeSec;
        blockedSum += st.pathBlockedTimeSec;
        switchSum += st.targetSwitchCount;
        uptimeSum += st.effectiveDpsUptimeRatio;
        count++;
      }
    }
    rows[mode] = {
      avgTimeToFirstAttackSec: Number((ttaSum / count).toFixed(3)),
      avgMoveTimeSec: Number((moveSum / count).toFixed(3)),
      avgPathBlockedSec: Number((blockedSum / count).toFixed(3)),
      avgTargetSwitches: Number((switchSum / count).toFixed(3)),
      avgDpsUptimeRatio: Number((uptimeSum / count).toFixed(3)),
    };
  }
  console.log(JSON.stringify({ suite: 'Test 4 — Melee Targeting A/B/C/D Benchmark', trials, results: rows }, null, 2));
}

function runReplaySuite(games: number, baseSeed: number) {
  let okCount = 0;
  let totalRoundsChecked = 0;
  for (let g = 0; g < games; g++) {
    const seed = baseSeed + g * 101;
    const engine = new MatchEngine({
      matchId: `rcheck_${g}`,
      seed,
      recordCombatEvents: false,
      players: EIGHT_ARENA_BOTS.map((b, i) => ({ playerId: `p${i}`, name: b.meta.name, isHuman: false, botId: b.meta.id })),
    });
    const botMap = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    const aiRng = new SeededRng(seed ^ 0x55aa55);
    while (!engine.isFinished()) {
      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }
    const replay = exportMatchReplay(engine);
    const ver = verifyAndReplayMatch(replay, false);
    if (ver.ok) {
      okCount++;
      totalRoundsChecked += ver.verifiedRounds;
    }
  }
  console.log(JSON.stringify({
    suite: 'Test 9 — Deterministic Replay Hash Check',
    games,
    passedGames: okCount,
    totalRoundsVerified: totalRoundsChecked,
    pass: okCount === games,
  }, null, 2));
}

const args = parseArgs();
const mode = args.mode ?? 'stability';
const games = Number(args.games ?? (mode === 'stability' ? 100 : mode === 'symmetry' ? 120 : 5));
const seed = Number(args.seed ?? 20260401);

if (mode === 'stability') runStabilitySuite(games, seed);
else if (mode === 'symmetry') runSymmetrySuite(games, seed);
else if (mode === 'melee') runMeleeSuite(Number(args.trials ?? 40));
else if (mode === 'replay-check') runReplaySuite(games, seed);
else {
  console.error(`Unknown --mode ${mode}. Use: stability | symmetry | melee | replay-check`);
  process.exit(1);
}
