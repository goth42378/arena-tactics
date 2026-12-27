import { canonicalHash, type AuctionResult, type MatchMode, type TargetingMode } from '@arena/shared';
import { SEASON1_RULES } from '@arena/content';
import {
  CombatPairingRecord,
  MatchEngine,
  MatchPlayerConfig,
  MatchSnapshot,
  RecordedActionEntry,
} from '@arena/game-core';

export interface MatchReplayFile {
  mode?: MatchMode;
  formatVersion: string;
  gameVersion: string;
  rulesVersion: string;
  matchId: string;
  seed: number;
  targetingMode: TargetingMode;
  createdAt: string;
  players: MatchPlayerConfig[];
  actions: RecordedActionEntry[];
  roundHashes: Array<{ roundIndex: number; roundKey: string; stateHash: string }>;
  finalStandings: Array<{
    playerId: string;
    name: string;
    botId: string;
    isHuman: boolean;
    placement: number;
    hp: number;
    level: number;
    gold: number;
    eliminatedRound: number | null;
    totalWins: number;
    totalLosses: number;
  }>;
}

export interface RoundReplayFrame {
  roundIndex: number;
  roundKey: string;
  roundType: 'pve' | 'pvp' | 'auction';
  snapshotBeforeResolve: MatchSnapshot;
  roundActions: RecordedActionEntry[];
  combatPairings: CombatPairingRecord[];
  auctionResult: AuctionResult | null;
  stateHashAfter: string;
}

export interface ReplayVerificationResult {
  ok: boolean;
  verifiedRounds: number;
  mismatchRound?: string;
  expectedHash?: string;
  actualHash?: string;
  versionMismatch?: {
    replayGameVersion: string;
    replayRulesVersion: string;
    engineGameVersion: string;
    engineRulesVersion: string;
  };
  frames: RoundReplayFrame[];
  finalEngine: MatchEngine;
}

export function exportMatchReplay(engine: MatchEngine): MatchReplayFile {
  return {
    formatVersion: '1.1',
    mode: engine.mode,
    gameVersion: SEASON1_RULES.gameVersion,
    rulesVersion: SEASON1_RULES.rulesVersion,
    matchId: engine.matchId,
    seed: engine.seed,
    targetingMode: engine.targetingMode,
    createdAt: new Date().toISOString(),
    players: engine.players.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      isHuman: p.isHuman,
      botId: p.botId,
    })),
    actions: engine.actionLog.map((a) => ({ ...a })),
    roundHashes: engine.roundHashes.map((h) => ({ ...h })),
    finalStandings: [...engine.players]
      .sort((a, b) => a.placement - b.placement)
      .map((p) => ({
        playerId: p.playerId,
        name: p.name,
        botId: p.botId,
        isHuman: p.isHuman,
        placement: p.placement,
        hp: p.hp,
        level: p.level,
        gold: p.gold,
        eliminatedRound: p.eliminatedRound,
        totalWins: p.totalWins,
        totalLosses: p.totalLosses,
      })),
  };
}

/**
 * Re-execute a match purely from seed + recorded action log and verify EVERY round's canonical stateHash.
 * Optionally records full CombatReplayEvents so the Replay Viewer can animate any round from any player POV!
 */
export function verifyAndReplayMatch(
  replay: MatchReplayFile,
  recordCombatEvents = false
): ReplayVerificationResult {
  const engine = new MatchEngine({
    mode: replay.mode ?? 'casual',
    matchId: replay.matchId,
    seed: replay.seed,
    targetingMode: replay.targetingMode,
    recordCombatEvents,
    players: replay.players,
  });

  // Group actions by roundIndex while preserving exact sequence order
  const actionsByRound = new Map<number, RecordedActionEntry[]>();
  for (const act of replay.actions) {
    const list = actionsByRound.get(act.roundIndex) ?? [];
    list.push(act);
    actionsByRound.set(act.roundIndex, list);
  }

  const frames: RoundReplayFrame[] = [];
  let guard = 0;

  while (!engine.isFinished() && guard < 140) {
    guard++;
    const rIdx = engine.roundIndex;
    const roundActs = actionsByRound.get(rIdx) ?? [];
    const actionLogStart = engine.actionLog.length;

    // Apply augment phase actions first if in augment_select
    if (engine.phase === 'augment_select') {
      for (const entry of roundActs) {
        if (entry.phase === 'augment_select') {
          engine.applyAction(entry.playerId, entry.action);
        }
      }
      if (engine.phase === 'augment_select') {
        engine.resolveAugmentPhase();
      }
    }

    // Apply planning or auction actions in exact original sequence
    const targetPhase = engine.phase;
    for (const entry of roundActs) {
      if (entry.phase === targetPhase) {
        engine.applyAction(entry.playerId, entry.action);
      }
    }

    const rKey = engine.roundKey;
    const rType = engine.getRoundType();
    const snapBefore = engine.getSnapshot();

    if (engine.phase === 'auction') {
      const auctionResult = engine.resolveAuctionPhase();
      frames.push({
        roundIndex: rIdx,
        roundKey: rKey,
        roundType: 'auction',
        snapshotBeforeResolve: snapBefore,
        roundActions: engine.actionLog.slice(actionLogStart),
        combatPairings: [],
        auctionResult,
        stateHashAfter: engine.computeStateHash(),
      });
    } else {
      const combatActs = roundActs.filter((e) => e.phase === 'combat');
      let combatSummary;
      if (combatActs.length > 0) {
        engine.beginCombatPhase();
        for (const entry of combatActs) {
          engine.applyAction(entry.playerId, entry.action);
        }
        combatSummary = engine.finishCombatPhase();
      } else {
        combatSummary = engine.resolveCombatPhase();
      }
      frames.push({
        roundIndex: rIdx,
        roundKey: rKey,
        roundType: rType === 'pve' ? 'pve' : 'pvp',
        snapshotBeforeResolve: snapBefore,
        roundActions: engine.actionLog.slice(actionLogStart),
        combatPairings: combatSummary.pairings,
        auctionResult: null,
        stateHashAfter: combatSummary.stateHashAfter,
      });
    }
  }

  // Compare EVERY recorded roundHash against replayed roundHashes
  const expectedCount = replay.roundHashes.length;
  const actualCount = engine.roundHashes.length;
  const minCount = Math.min(expectedCount, actualCount);

  const versionMismatch =
    replay.gameVersion !== SEASON1_RULES.gameVersion || replay.rulesVersion !== SEASON1_RULES.rulesVersion
      ? {
          replayGameVersion: replay.gameVersion,
          replayRulesVersion: replay.rulesVersion,
          engineGameVersion: SEASON1_RULES.gameVersion,
          engineRulesVersion: SEASON1_RULES.rulesVersion,
        }
      : undefined;

  for (let i = 0; i < minCount; i++) {
    const exp = replay.roundHashes[i];
    const act = engine.roundHashes[i];
    if (exp.stateHash !== act.stateHash || exp.roundKey !== act.roundKey) {
      return {
        ok: false,
        verifiedRounds: i,
        mismatchRound: `${exp.roundKey} (index ${i})`,
        expectedHash: exp.stateHash,
        actualHash: act.stateHash,
        versionMismatch,
        frames,
        finalEngine: engine,
      };
    }
  }

  if (expectedCount !== actualCount) {
    return {
      ok: false,
      verifiedRounds: minCount,
      mismatchRound: `length mismatch (${expectedCount} vs ${actualCount})`,
      versionMismatch,
      frames,
      finalEngine: engine,
    };
  }

  // Rejected, skipped or duplicated inputs can leave all round hashes
  // unchanged. Reproduce the entire input log including charged rejections.
  const inputs = (entries: RecordedActionEntry[]) =>
    entries.map(({ seq, roundIndex, roundKey, phase, playerId, action, rejected }) =>
      [seq, roundIndex, roundKey, phase, playerId, action, Boolean(rejected)]);
  if (canonicalHash(inputs(replay.actions)) !== canonicalHash(inputs(engine.actionLog))) {
    return { ok: false, verifiedRounds: actualCount, mismatchRound: '操作日志不一致', versionMismatch, frames, finalEngine: engine };
  }
  if (canonicalHash(replay.finalStandings) !== canonicalHash(exportMatchReplay(engine).finalStandings)) {
    return { ok: false, verifiedRounds: actualCount, mismatchRound: '最终排名不一致', versionMismatch, frames, finalEngine: engine };
  }
  return {
    ok: !versionMismatch && engine.isFinished(),
    verifiedRounds: actualCount,
    versionMismatch,
    frames,
    finalEngine: engine,
  };
}
