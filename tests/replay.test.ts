import { describe, expect, it } from 'vitest';
import { SeededRng } from '@arena/shared';
import { MatchEngine } from '@arena/game-core';
import { runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import { exportMatchReplay, verifyAndReplayMatch } from '@arena/replay';

describe('Test 9: Deterministic Replay Hash Verification', () => {
  it('replays a full 8-AI match purely from seed + action log with 100% identical per-round stateHashes', () => {
    const seed = 990042;
    const engine = new MatchEngine({
      matchId: `replay_test_${seed}`,
      seed,
      recordCombatEvents: false,
      players: EIGHT_ARENA_BOTS.map((b, i) => ({
        playerId: `p${i}`,
        name: b.meta.name,
        isHuman: false,
        botId: b.meta.id,
      })),
    });

    const botMap = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    const aiRng = new SeededRng(seed ^ 0xabcdef);
    while (!engine.isFinished()) {
      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }

    const replayJson = JSON.stringify(exportMatchReplay(engine));
    const parsed = JSON.parse(replayJson);

    const check = verifyAndReplayMatch(parsed, false);
    expect(check.ok, `Replay hash mismatch at ${check.mismatchRound}: ${check.expectedHash} != ${check.actualHash}`).toBe(true);
    expect(check.verifiedRounds).toBe(engine.roundHashes.length);
    expect(check.finalEngine.computeStateHash()).toBe(engine.computeStateHash());
    expect(check.frames.length).toBeGreaterThan(15);
  });
});
