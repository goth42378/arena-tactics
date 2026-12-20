import { describe, expect, it } from 'vitest';
import { SeededRng } from '@arena/shared';
import { verifyLedgerIntegrity } from '@arena/economy-engine';
import { MatchEngine } from '@arena/game-core';
import { createBotStats, runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS, RANDOM_LEGAL_BOT, createDefaultBotRegistry } from '@arena/bots';

function runFullBotMatch(seed: number, bots = EIGHT_ARENA_BOTS) {
  const engine = new MatchEngine({
    matchId: `ai_match_${seed}`,
    seed,
    recordCombatEvents: false,
    players: bots.map((b, i) => ({
      playerId: `p${i}`,
      name: `${b.meta.code} ${b.meta.name}`,
      isHuman: false,
      botId: b.meta.id,
    })),
  });
  const botMap = new Map(bots.map((b, i) => [`p${i}`, b]));
  const statsMap = new Map(bots.map((b, i) => [`p${i}`, createBotStats(b.meta.id)]));
  const aiRng = new SeededRng(seed ^ 0x51a7b3);

  let guard = 0;
  while (!engine.isFinished() && guard < 120) {
    guard++;
    runAiTurnsForCurrentPhase(engine, botMap, aiRng, statsMap);
    if (engine.phase === 'augment_select') {
      engine.resolveAugmentPhase();
    } else if (engine.phase === 'auction') {
      engine.resolveAuctionPhase();
    } else {
      engine.resolveCombatPhase();
    }
  }
  return { engine, statsMap };
}

describe('AI SDK Firewall & 7 Distinct AI Opponents', () => {
  it('registers all 8 Arena bots + RandomLegalBot with distinct IDs', () => {
    const reg = createDefaultBotRegistry();
    expect(reg.list().length).toBe(9);
    const ids = new Set(reg.list().map((b) => b.meta.id));
    expect(ids.size).toBe(9);
  });

  it('completes 8-AI Arena matches cleanly with zero crashes, zero fallbacks, and 100% pool/ledger conservation', () => {
    for (let g = 0; g < 3; g++) {
      const { engine, statsMap } = runFullBotMatch(5000 + g);
      expect(engine.isFinished()).toBe(true);
      expect(engine.pool.verifyConservation(engine.players).ok).toBe(true);
      const ranks = engine.players.map((p) => p.placement).sort((a, b) => a - b);
      expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      for (const p of engine.players) {
        expect(verifyLedgerIntegrity(p).ok).toBe(true);
      }
      for (const st of statsMap.values()) {
        expect(st.fallbackCount).toBe(0);
      }
    }
  });

  it('completes 8-player RandomLegalBot matches cleanly with 100% conservation', () => {
    const eightRandom = Array.from({ length: 8 }, () => RANDOM_LEGAL_BOT);
    const { engine } = runFullBotMatch(9100, eightRandom);
    expect(engine.isFinished()).toBe(true);
    expect(engine.pool.verifyConservation(engine.players).ok).toBe(true);
  });
});
