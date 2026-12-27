import { describe, expect, it } from 'vitest';
import { SeededRng, type MatchMode, type UnitInstance } from '@arena/shared';
import { CHAMPIONS, combatDamageMultiplier, getActiveBreakpoint, getShopOddsForLevel, starStats } from '@arena/content';
import { CombatUnit, simulateCombat } from '@arena/combat-engine';
import { MatchEngine } from '@arena/game-core';
import { getLegalActions, isActionLegal, runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { BASELINE_BALANCED_BOT, pickRerollTargets } from '@arena/bots';
import { exportMatchReplay, verifyAndReplayMatch } from '@arena/replay';

const unit = (championId: string, col = 3, items: string[] = []): UnitInstance => ({
  instanceId: championId + col, championId, row: 0, col, location: 'board', benchSlot: -1, star: 1, items,
});
const dummy = (as: number) => ({
  name: 'dummy', hp: 50000, ad: 1, as, range: 1, armor: 0, mr: 0, row: 0, col: 3,
});
const team = (units: UnitInstance[], augments: string[] = []) => ({ playerId: 'a', playerHp: 100, units, augments });
const target = { ...team([]), playerId: 'b', pveCreeps: [dummy(0.5)] };
const options = { seed: 2404, stage: 3, recordEvents: true };

describe('V0.4 combat timing and stacking', () => {
  it('keeps the opening unchanged and transitions continuously into overtime', () => {
    expect(combatDamageMultiplier(0)).toBe(1);
    expect(combatDamageMultiplier(12)).toBe(1);
    expect(combatDamageMultiplier(22)).toBeCloseTo(1.4);
    expect(combatDamageMultiplier(30)).toBeCloseTo(1.72);
    expect(combatDamageMultiplier(31)).toBeCloseTo(1.87);
  });

  it.each([0.8, 1, 1.36, 2.5])('respects full attack periods at %s AS within one tick', (as) => {
    const r = simulateCombat({ ...team([]), pveCreeps: [dummy(as)] }, target, options);
    const hits = r.events.filter((e) => e.kind === 'attack' && e.actorUid === r.initialUnits[0].uid);
    expect(hits.length).toBeGreaterThan(10);
    for (let i = 1; i < 10; i++) {
      expect(Math.abs(hits[i].t - hits[0].t - i / as)).toBeLessThan(0.050001);
    }
  });

  it('pays all eight poison pulses relative to cast time including the last half-second', () => {
    const r = simulateCombat(team([unit('qingzhi')]), target, options);
    const cast = r.events.find((e) => e.kind === 'cast')!;
    const pulses = r.events.filter((e) => e.kind === 'damage' && e.label === '毒素' && e.t <= cast.t + 4.001);
    expect(pulses).toHaveLength(8);
    pulses.forEach((e, i) => expect(e.t - cast.t).toBeCloseTo((i + 1) / 2, 6));
  });

  it('amplifies each opening shield exactly once for a priest', () => {
    const priests = CHAMPIONS.filter((c) => c.classes.includes('priest')).slice(0, 2);
    const r = simulateCombat(team([unit(priests[0].id, 3, ['aegis_prism']), unit(priests[1].id, 2)],
      ['aug_aegis_blessing']), target, options);
    const u = r.initialUnits[0];
    const amp = getActiveBreakpoint('priest', 2)!.params.healShieldAmp;
    expect(amp).toBeGreaterThan(0);
    expect(u.shield).toBe(Math.round((280 + 220 + Math.round(u.maxHp * 0.08)) * (1 + amp)));
  });

  it('refreshes the same aura and retains independent item and ability buffs', () => {
    const u = new CombatUnit({ uid: 'a', instanceId: 'a', championId: 'tielei', team: 0,
      name: 'a', cost: 1, star: 1, faction: 'crimson_empire', classes: [], role: 'tank', isSummon: false,
      pos: { row: 0, col: 0 }, maxHp: 1000, ad: 20, as: 1, range: 1, armor: 1, mr: 1,
      startMana: 0, maxMana: 100, critChance: 0, critMult: 1, moveSpeed: 1, items: [] });
    u.addTimedBuff('as_pct', 0.1, 8, 0);
    u.setOrRefreshTimedBuff('as_pct', 0.4, 4, 0, 'a');
    u.setOrRefreshTimedBuff('as_pct', 0.4, 4, 2, 'a');
    u.setOrRefreshTimedBuff('as_pct', 0.25, 4, 1, 'b');
    expect(u.sumTimedBuff('as_pct', 3)).toBeCloseTo(0.75);
    expect(u.sumTimedBuff('as_pct', 5)).toBeCloseTo(0.5);
    expect(u.sumTimedBuff('as_pct', 6)).toBeCloseTo(0.1);
  });

  it('moves an intercepted target and respects crowd control immunity', () => {
    const attack = team([unit('fengxing')]);
    expect(simulateCombat(attack, target, options).events.some((e) => e.label === '神犬击退')).toBe(true);
    const immune = { ...team([unit('tielei', 3, ['windstep_sash'])]), playerId: 'b' };
    const events = simulateCombat(attack, immune, options).events;
    const proc = events.find((e) => e.label === '疾风解控!')!;
    expect(proc).toBeDefined();
    expect(events.some((e) => e.label === '神犬击退' && e.t < proc.t + 4)).toBe(false);
  });
});

function match(mode: MatchMode = 'competitive', human = true, seed = 427) {
  const players = Array.from({ length: 8 }, (_, i) => ({
    playerId: 'p' + i, name: 'P' + i, botId: 'balanced', isHuman: human && i === 0,
  }));
  return new MatchEngine({ mode, matchId: 'test', seed, players, recordCombatEvents: false });
}

describe('V0.4 independent random streams and competitive rules', () => {
  it('does not advance the next seat’s shop stream when the shared pool is held constant', () => {
    const a = match(), b = match();
    const oldShop = structuredClone(b.players[0].shop);
    expect(b.applyAction('p0', { type: 'REFRESH_SHOP' }).ok).toBe(true);
    b.pool.releaseShop(b.players[0].shop);
    for (const slot of oldShop) b.pool.take(slot.championId, 1);
    b.players[0].shop = oldShop;
    expect(a.pool.snapshot()).toEqual(b.pool.snapshot());
    for (const e of [a, b]) expect(e.applyAction('p1', { type: 'REFRESH_SHOP' }).ok).toBe(true);
    expect(a.players[1].shop).toEqual(b.players[1].shop);
  });

  it('arbitrates equal simultaneous eliminations by reproducible lottery instead of seat', () => {
    const rank = (seed: number) => {
      const e = match('competitive', false, seed);
      e.stage = 9;
      for (const p of e.players) {
        p.hp = 1;
        for (const u of p.board) e.pool.returnCopies(u.championId, 1);
        p.board = [];
      }
      e.resolveCombatPhase();
      expect(e.isFinished()).toBe(true);
      expect(e.pool.verifyConservation(e.players).ok).toBe(true);
      return e.players.map((p) => p.placement);
    };
    const first = rank(43);
    expect(rank(43)).toEqual(first);
    expect(rank(44)).not.toEqual(first);
    expect([...first].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('isolates excessive RNG consumption by a different bot in the same phase', () => {
    const draws = (extra: number) => {
      const e = match('competitive', false);
      const first = e.turnOrder()[0];
      const results = new Map<string, number>();
      const bots = new Map(e.players.map((p) => [p.playerId, {
        ...BASELINE_BALANCED_BOT,
        planRound: (_runner: unknown, rng: SeededRng) => {
          results.set(p.playerId, rng.next());
          if (p === first) for (let i = 0; i < extra; i++) rng.next();
        },
      }]));
      runAiTurnsForCurrentPhase(e, bots, new SeededRng(71));
      expect(results.size).toBe(8);
      return results;
    };
    expect(draws(200)).toEqual(draws(0));
  });

  it('an extra reroll does not perturb PvE, next deal, augments, pairings, combat or auctions', () => {
    const a = match(), b = match();
    expect(b.applyAction('p0', { type: 'REFRESH_SHOP' }).ok).toBe(true);
    expect(b.players[0].shop).not.toEqual(a.players[0].shop);
    // Equalize just the money for the auction budget and interest comparison.
    a.players[0].gold = b.players[0].gold;
    for (let i = 0; i < 6; i++) {
      if (a.phase === 'augment_select') {
        expect(a.players.map((p) => p.pendingAugmentChoices)).toEqual(b.players.map((p) => p.pendingAugmentChoices));
        a.resolveAugmentPhase();
        b.resolveAugmentPhase();
      }
      expect(a.resolveCombatPhase().pairings).toEqual(b.resolveCombatPhase().pairings);
      expect(a.players.map((p) => [p.itemsInventory, p.shop])).toEqual(b.players.map((p) => [p.itemsInventory, p.shop]));
    }
    expect(a.phase).toBe('auction');
    expect(a.auctionLots).toEqual(b.auctionLots);
    expect(a.auctionVouchers).toEqual(b.auctionVouchers);
  });

  it('all seats share one planning cap, ready does not reset it, combat locks every command', () => {
    const e = match();
    for (const id of ['p0', 'p1']) {
      expect(e.applyAction(id, { type: 'BUY_SHOP', slotIndex: 99 }).ok).toBe(false);
      expect(e.planningActionsLeft(id)).toBe(47);
      expect(e.actionLog.at(-1)?.rejected).toBe(true);
      for (let i = 0; i < 47; i++) expect(e.applyAction(id, { type: 'TOGGLE_LOCK_SHOP' }).ok).toBe(true);
      expect(e.applyAction(id, { type: 'SET_READY', ready: true }).ok).toBe(true);
      const obs = e.getObservation(id);
      expect(obs.planningActionsLeft).toBe(0);
      expect(getLegalActions(obs).benchableBoardUnitIds).toEqual([]);
      expect(isActionLegal(obs, { type: 'BUY_XP' }).ok).toBe(false);
      expect(e.applyAction(id, { type: 'BUY_XP' }).ok).toBe(false);
    }
    e.beginCombatPhase();
    const before = e.computeStateHash();
    for (const p of e.players) {
      const obs = e.getObservation(p.playerId);
      expect(getLegalActions(obs).buyableShopSlots).toEqual([]);
      for (const type of ['BUY_XP', 'TOGGLE_LOCK_SHOP', 'REFRESH_SHOP'] as const) {
        expect(isActionLegal(obs, { type }).ok).toBe(false);
        expect(e.applyAction(p.playerId, { type }).ok).toBe(false);
      }
    }
    expect(e.computeStateHash()).toBe(before);
    e.finishCombatPhase();
    expect(e.planningActionsLeft('p0')).toBe(48);
    const casual = match('casual');
    casual.beginCombatPhase();
    expect(casual.applyAction('p0', { type: 'BUY_XP' }).ok).toBe(true);
  });

  it('split human turns preserve order, and every augment round has a planning window', () => {
    const e = match();
    const bots = new Map(e.players.map((p) => [p.playerId, BASELINE_BALANCED_BOT]));
    const rng = new SeededRng(774);
    for (let i = 0; i < 3; i++) e.resolveCombatPhase();
    expect(e.phase).toBe('augment_select');
    runAiTurnsForCurrentPhase(e, bots, rng, undefined, undefined, 'beforeHuman');
    e.applyAction('p0', { type: 'CHOOSE_AUGMENT', augmentId: e.players[0].pendingAugmentChoices![0] });
    runAiTurnsForCurrentPhase(e, bots, rng, undefined, undefined, 'afterHuman');
    expect(e.phase).toBe('augment_select');
    expect(e.applyAction('p0', { type: 'BUY_XP' }).ok).toBe(false);
    e.resolveAugmentPhase();
    expect(e.phase).toBe('planning');
    const order = e.turnOrder().map((p) => p.playerId);
    runAiTurnsForCurrentPhase(e, bots, rng, undefined, undefined, 'beforeHuman');
    e.applyAction('p0', { type: 'SET_READY', ready: true });
    runAiTurnsForCurrentPhase(e, bots, rng, undefined, undefined, 'afterHuman');
    expect(e.actionLog.filter((a) => a.action.type === 'SET_READY').map((a) => a.playerId)).toEqual(order);
  });

  it('round trips a competitive human seat without switching to casual mode', () => {
    const e = match();
    expect(e.applyAction('p0', { type: 'BUY_SHOP', slotIndex: 99 }).ok).toBe(false);
    while (!e.isFinished()) {
      if (e.phase === 'auction') e.resolveAuctionPhase();
      else if (e.phase === 'augment_select') e.resolveAugmentPhase();
      else e.resolveCombatPhase();
    }
    const replay = exportMatchReplay(e);
    expect(replay.mode).toBe('competitive');
    expect(verifyAndReplayMatch(replay).ok).toBe(true);
    expect(verifyAndReplayMatch({ ...replay, mode: 'casual' }).ok).toBe(false);
    const extra = structuredClone(replay);
    extra.actions.push({ seq: 999, roundIndex: 1, roundKey: '1-1', phase: 'combat', playerId: 'p0', action: { type: 'BUY_XP' } });
    expect(verifyAndReplayMatch(extra).ok).toBe(false);
    const altered = structuredClone(replay);
    altered.finalStandings.reverse();
    expect(verifyAndReplayMatch(altered).ok).toBe(false);
  });

  it('grants a single mid-level refresh discount, stacks with the augment and resets after settlement', () => {
    const e = match();
    const p = e.players[0];
    const price = () => e.getObservation(p.playerId).self.refreshCost;
    for (const level of [3, 4, 8, 9]) {
      p.level = level;
      expect(price()).toBe(2);
    }
    for (const level of [5, 6, 7]) {
      p.level = level;
      expect(price()).toBe(1);
    }
    p.augments.push('aug_clearance_sale');
    expect(price()).toBe(0);
    const gold = p.gold;
    expect(e.applyAction(p.playerId, { type: 'REFRESH_SHOP' }).ok).toBe(true);
    expect(p.gold).toBe(gold);
    expect(price()).toBe(2);
    expect(e.applyAction(p.playerId, { type: 'REFRESH_SHOP' }).ok).toBe(true);
    expect(p.gold).toBe(gold - 2);
    e.resolveCombatPhase();
    expect(price()).toBe(0);
    expect(p.roundsWithoutRoll).toBe(0);
    expect(e.pool.verifyConservation(e.players).ok).toBe(true);
  });

  it('uses public copies for pivoting and keeps every shop distribution normalized', () => {
    for (let level = 3; level <= 9; level++) {
      const rates = Object.values(getShopOddsForLevel(level));
      expect(Math.min(...rates)).toBeGreaterThanOrEqual(0);
      expect(rates.reduce((s, p) => s + p, 0)).toBeCloseTo(1);
    }
    const obs = match().getObservation('p0');
    obs.self.board = [unit('qingzhi'), unit('qingzhi', 1)];
    obs.opponents.forEach((o) => { o.board = []; o.benchPreview = []; });
    expect(pickRerollTargets(obs, 'low')[0].id).toBe('qingzhi');
    obs.opponents[0].benchPreview = [{ championId: 'qingzhi', star: 3 }];
    expect(pickRerollTargets(obs, 'low')).toEqual([]);
    expect(starStats(1, 3).hp).toBeGreaterThan(starStats(4, 3).hp);
    expect(starStats(1, 2)).toEqual(starStats(4, 2));
  });
});
