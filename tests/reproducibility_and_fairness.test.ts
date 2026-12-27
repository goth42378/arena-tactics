import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SeededRng, deriveSeed } from '@arena/shared';
import { MatchEngine } from '@arena/game-core';
import {
  canBuyShopSlot,
  canEquipItem,
  canMoveToBench,
  canMoveToBoard,
  canSwapUnits,
  createBotStats,
  getLegalActions,
  isActionLegal,
  runAiTurnsForCurrentPhase,
  wouldStarUp,
} from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS, RANDOM_LEGAL_BOT } from '@arena/bots';
import { verifyLedgerIntegrity } from '@arena/economy-engine';
import { exportMatchReplay, verifyAndReplayMatch, type MatchReplayFile } from '@arena/replay';

// @ts-ignore JS module without d.ts
import { viewV1, cleanAction } from '../competitors/contract.mjs';

describe('EXP-08: Observation Parity, Legality Parity, Built-In Zero-Illegal & Cross-Entry Determinism', () => {
  it('1. getObservation() and competitors/contract.mjs viewV1() are field-for-field identical with zero hidden leaks', () => {
    const engine = new MatchEngine({
      matchId: 'obs_parity',
      seed: 123456,
      recordCombatEvents: false,
      players: EIGHT_ARENA_BOTS.map((b, i) => ({
        playerId: `p${i}`,
        name: b.meta.name,
        isHuman: false,
        botId: b.meta.id,
      })),
    });
    const botMap = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    const rng = new SeededRng(654321);

    // Check across planning, augment_select, and auction phases!
    const checkedPhases = new Set<string>();
    let guard = 0;
    while (!engine.isFinished() && guard < 45) {
      guard++;
      checkedPhases.add(engine.phase);
      for (const p of engine.getAlivePlayers()) {
        const raw = engine.getObservation(p.playerId);
        const projected = viewV1(raw);
        expect(projected).toEqual(raw);
        // Ensure zero hidden opponent fields leaked
        for (const opp of projected.opponents) {
          expect((opp as any).shop).toBeUndefined();
          expect((opp as any).ledger).toBeUndefined();
          expect((opp as any).pendingAugmentChoices).toBeUndefined();
        }
      }
      runAiTurnsForCurrentPhase(engine, botMap, rng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }
    expect(checkedPhases.has('planning')).toBe(true);
    expect(checkedPhases.has('augment_select')).toBe(true);
    expect(checkedPhases.has('auction')).toBe(true);
  });

  it('2. Public SDK legality helpers match MatchEngine.applyAction() 100% including full-bench star-up & full-board+bench swap', () => {
    const engine = new MatchEngine({
      matchId: 'legality_parity',
      seed: 222333,
      recordCombatEvents: false,
      players: Array.from({ length: 8 }, (_, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        isHuman: false,
        botId: 'baseline_balanced',
      })),
    });
    const p = engine.players[0];
    p.gold = 50;
    p.level = 3;
    p.board = [
      { instanceId: 'b0', championId: 'tielei', star: 1, items: [], location: 'board', row: 0, col: 0, benchSlot: -1 },
      { instanceId: 'b1', championId: 'huiya', star: 1, items: [], location: 'board', row: 0, col: 1, benchSlot: -1 },
      { instanceId: 'b2', championId: 'xinghuo', star: 1, items: [], location: 'board', row: 3, col: 3, benchSlot: -1 },
    ];
    // Fill all 10 bench slots (including 1 copy of tielei to test full-bench instant 2★!)
    p.bench = Array.from({ length: 10 }, (_, idx) => ({
      instanceId: `bn_${idx}`,
      championId: idx === 0 ? 'tielei' : 'taiwei',
      star: 1 as const,
      items: [],
      location: 'bench' as const,
      row: -1,
      col: -1,
      benchSlot: idx,
    }));
    p.shop = [
      { slotIndex: 0, championId: 'tielei', cost: 1, purchased: false }, // 1 on board + 1 on bench -> instant 2★!
      { slotIndex: 1, championId: 'chiyu', cost: 2, purchased: false },  // 0 owned, full bench -> ILLEGAL!
      { slotIndex: 2, championId: 'tielei', cost: 1, purchased: true },
      { slotIndex: 3, championId: 'tielei', cost: 1, purchased: true },
      { slotIndex: 4, championId: 'tielei', cost: 1, purchased: true },
    ];

    const obs = engine.getObservation(p.playerId);
    expect(wouldStarUp(obs, 'tielei', 1).upgrades).toBe(true);
    expect(wouldStarUp(obs, 'tielei', 1).targetStar).toBe(2);
    expect(canBuyShopSlot(obs, 0).ok).toBe(true);
    expect(canBuyShopSlot(obs, 1).ok).toBe(false);
    // Board full (3/3) and bench full (10/10):
    expect(canMoveToBoard(obs, 'bn_1', 1, 2).ok).toBe(false); // empty hex when board full
    expect(canMoveToBoard(obs, 'bn_1', 0, 1).ok).toBe(true);  // occupied hex swaps!
    expect(canMoveToBench(obs, 'b0').ok).toBe(false);         // bench full, no free slot
    expect(canSwapUnits(obs, 'b1', 'bn_1').ok).toBe(true);    // direct swap legal even when BOTH full!

    // Verify getLegalActions summary matches engine legality & cleanAction
    const legal = getLegalActions(obs);
    expect(legal.buyableShopSlots).toEqual([0]);
    expect(legal.starUpShopSlots).toEqual([0]);
    expect(legal.freeBenchSlot).toBe(-1);
    expect(legal.boardFreeCapacity).toBe(0);
    expect(legal.canRefresh).toBe(true);
    expect(legal.canBuyXp).toBe(true);
    expect(isActionLegal(obs, { type: 'BUY_SHOP', slotIndex: 0 }).ok).toBe(true);
    expect(isActionLegal(obs, { type: 'BUY_SHOP', slotIndex: 1 }).ok).toBe(false);
    expect(cleanAction({ type: 'SWAP_UNITS', instanceIdA: 'b1', instanceIdB: 'bn_1' })).not.toBeNull();

    // Verify full-bench instant star-up purchase succeeds in MatchEngine
    expect(engine.applyAction(p.playerId, { type: 'BUY_SHOP', slotIndex: 1 }).ok).toBe(false);
    expect(engine.applyAction(p.playerId, { type: 'BUY_SHOP', slotIndex: 0 }).ok).toBe(true);
    expect(p.board.some((u) => u.championId === 'tielei' && u.star === 2)).toBe(true);
    // Verify full board+bench swap succeeds
    const obs2 = engine.getObservation(p.playerId);
    expect(canSwapUnits(obs2, 'b1', 'bn_1').ok).toBe(true);
    expect(engine.applyAction(p.playerId, { type: 'SWAP_UNITS', instanceIdA: 'b1', instanceIdB: 'bn_1' }).ok).toBe(true);

    // Verify unique_per_unit in canEquipItem
    p.itemsInventory = ['phantom_gloves', 'phantom_gloves'];
    expect(canEquipItem(engine.getObservation(p.playerId), 0, 'b2').ok).toBe(true);
    expect(engine.applyAction(p.playerId, { type: 'EQUIP_ITEM', itemIndex: 0, targetInstanceId: 'b2' }).ok).toBe(true);
    expect(canEquipItem(engine.getObservation(p.playerId), 0, 'b2').ok).toBe(false);
  });

  it('3. Built-in 8-AI League (8 games) & RandomLegalBot (4 games) produce ZERO illegal actions and 100% conservation', () => {
    let totalAccepted = 0;
    let totalRejected = 0;
    let totalFallbacks = 0;
    for (let g = 0; g < 8; g++) {
      const seed = 20261226 + g * 7919;
      const rotated = EIGHT_ARENA_BOTS.map((_, s) => EIGHT_ARENA_BOTS[(s + g) % EIGHT_ARENA_BOTS.length]);
      const engine = new MatchEngine({
        matchId: `zero_illegal_${g}`,
        seed,
        recordCombatEvents: false,
        players: rotated.map((b, i) => ({ playerId: `p${i}`, name: b.meta.name, isHuman: false, botId: b.meta.id })),
      });
      const botMap = new Map(rotated.map((b, i) => [`p${i}`, b]));
      const statsMap = new Map(rotated.map((b, i) => [`p${i}`, createBotStats(b.meta.id)]));
      const aiRng = new SeededRng(seed ^ 0x3c6ef372);
      while (!engine.isFinished()) {
        runAiTurnsForCurrentPhase(engine, botMap, aiRng, statsMap, (ev) => {
          if (ev.result.ok) totalAccepted++;
          else totalRejected++;
        });
        if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
        else if (engine.phase === 'auction') engine.resolveAuctionPhase();
        else engine.resolveCombatPhase();
      }
      expect(engine.pool.verifyConservation(engine.players).ok).toBe(true);
      expect(engine.players.every((p) => verifyLedgerIntegrity(p).ok)).toBe(true);
      for (const st of statsMap.values()) {
        expect(st.illegalAttempts).toBe(0);
        totalFallbacks += st.fallbackCount;
      }
    }
    expect(totalRejected).toBe(0);
    expect(totalFallbacks).toBe(0);
    // Ensure AIs remain genuinely active (not lobotomized!)
    expect(totalAccepted).toBeGreaterThan(2500);

    // RandomLegalBot 4 games must also have ZERO illegal actions
    let randRejected = 0;
    for (let g = 0; g < 4; g++) {
      const bots = Array.from({ length: 8 }, () => RANDOM_LEGAL_BOT);
      const engine = new MatchEngine({
        matchId: `rand_zero_${g}`,
        seed: 55500 + g * 19,
        recordCombatEvents: false,
        players: bots.map((b, i) => ({ playerId: `p${i}`, name: `R${i}`, isHuman: false, botId: b.meta.id })),
      });
      const botMap = new Map(bots.map((b, i) => [`p${i}`, b]));
      const aiRng = new SeededRng(77700 + g);
      while (!engine.isFinished()) {
        runAiTurnsForCurrentPhase(engine, botMap, aiRng, undefined, (ev) => {
          if (!ev.result.ok) randRejected++;
        });
        if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
        else if (engine.phase === 'auction') engine.resolveAuctionPhase();
        else engine.resolveCombatPhase();
      }
      expect(engine.pool.verifyConservation(engine.players).ok).toBe(true);
    }
    expect(randRejected).toBe(0);
  });

  it('4. Cross-entry determinism: MatchEngine, cleanAction referee loop, and verifyAndReplayMatch yield 100% identical round hashes', () => {
    const seed = 987654321;
    const players = EIGHT_ARENA_BOTS.map((b, i) => ({
      playerId: `p${i}`,
      name: b.meta.name,
      isHuman: false,
      botId: b.meta.id,
    }));

    // Run A: Standard built-in MatchEngine runner
    const engA = new MatchEngine({ matchId: 'det_A', seed, recordCombatEvents: false, players });
    const botMapA = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    runLoop(engA, botMapA, seed);
    const replayA = exportMatchReplay(engA);

    // Run B: Independent second MatchEngine instance + same seed
    const engB = new MatchEngine({ matchId: 'det_A', seed, recordCombatEvents: false, players });
    const botMapB = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    runLoop(engB, botMapB, seed);
    expect(engB.roundHashes).toEqual(engA.roundHashes);
    expect(engB.players.map((p) => [p.playerId, p.placement, p.hp, p.gold])).toEqual(
      engA.players.map((p) => [p.playerId, p.placement, p.hp, p.gold])
    );

    // Run C: Replay verification with recordCombatEvents=true (client playback mode) must match every single round hash!
    const verified = verifyAndReplayMatch(replayA, true);
    expect(verified.ok).toBe(true);
    expect(verified.versionMismatch).toBeUndefined();
    expect(verified.verifiedRounds).toBe(engA.roundHashes.length);
    expect(verified.finalEngine.roundHashes).toEqual(engA.roundHashes);

    // Run D: Re-executing all recorded planning actions passed through competitors/contract.mjs cleanAction()
    const engD = new MatchEngine({ matchId: 'det_A', seed, recordCombatEvents: false, players });
    const byRound = new Map<number, typeof replayA.actions>();
    for (const a of replayA.actions) {
      const list = byRound.get(a.roundIndex) ?? [];
      list.push(a);
      byRound.set(a.roundIndex, list);
    }
    while (!engD.isFinished()) {
      const rActs = byRound.get(engD.roundIndex) ?? [];
      if (engD.phase === 'augment_select') {
        for (const e of rActs.filter((x) => x.phase === 'augment_select')) engD.applyAction(e.playerId, e.action);
        if (engD.phase === 'augment_select') engD.resolveAugmentPhase();
      }
      const curPhase = engD.phase;
      for (const e of rActs.filter((x) => x.phase === curPhase)) {
        if (curPhase === 'planning' && e.action.type !== 'SET_READY') {
          const sanitized = cleanAction(e.action);
          expect(sanitized).toEqual(e.action);
          engD.applyAction(e.playerId, sanitized);
        } else {
          engD.applyAction(e.playerId, e.action);
        }
      }
      if (engD.phase === 'auction') engD.resolveAuctionPhase();
      else engD.resolveCombatPhase();
    }
    expect(engD.roundHashes).toEqual(engA.roundHashes);
  });

  it('5. Legacy V0.1.0 replay headers and any local legacy saves report versionMismatch', () => {
    const replayDir = path.resolve(process.cwd(), 'replays');
    const files = fs.existsSync(replayDir)
      ? fs.readdirSync(replayDir).filter((f) => f.endsWith('.json'))
      : [];
    // Local saves are gitignored. Exercise a minimal legacy header on a clean
    // checkout and replay real V0.1 files, when present, without uploading them.
    const header: MatchReplayFile = {
      formatVersion: '1.0', gameVersion: '0.1.0', rulesVersion: 's1-v0.1.0',
      seed: 71, matchId: 'old', targetingMode: 'full_smart', createdAt: '',
      players: EIGHT_ARENA_BOTS.map((b, i) => ({ playerId: 'p' + i, name: b.meta.name, isHuman: false, botId: b.meta.id })),
      actions: [], roundHashes: [{ roundKey: '1-1', roundIndex: 1, stateHash: 'old' }], finalStandings: [],
    };
    const saves = files.map((f) => JSON.parse(fs.readFileSync(path.join(replayDir, f), 'utf8')) as MatchReplayFile)
      .filter((rep) => rep.rulesVersion === header.rulesVersion);
    for (const raw of [header, ...saves]) {
      const res = verifyAndReplayMatch(raw, false);
      expect(res.frames.length).toBeGreaterThan(0);
      expect(res.versionMismatch).toBeDefined();
      expect(res.versionMismatch!.replayRulesVersion).toBe('s1-v0.1.0');
      expect(res.versionMismatch!.engineRulesVersion).toBe('s1-xiyou-v0.4.0');
    }
  });
});

function runLoop(engine: MatchEngine, botMap: Map<string, (typeof EIGHT_ARENA_BOTS)[number]>, seed: number): void {
  const aiRng = new SeededRng(deriveSeed(seed, 'det_ai'));
  while (!engine.isFinished()) {
    runAiTurnsForCurrentPhase(engine, botMap, aiRng);
    if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
    else if (engine.phase === 'auction') engine.resolveAuctionPhase();
    else engine.resolveCombatPhase();
  }
}
