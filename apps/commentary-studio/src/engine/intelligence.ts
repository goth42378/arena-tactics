import type {
  CombatUnitSnapshot,
  PlayerStateInternal,
  TraitId,
  UnitInstance,
} from '@arena/shared';
import {
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  TRAIT_BY_ID,
  getActiveBreakpoint,
  isComponent,
} from '@arena/content';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import type { CombatPairingRecord, RecordedActionEntry } from '@arena/game-core';
import type { MatchReplayFile, ReplayVerificationResult, RoundReplayFrame } from '@arena/replay';
import type {
  AiMoodFace,
  AuctionDramaDigest,
  ClutchMomentInfo,
  CombatSpotlightDetail,
  ComedyBlunder,
  FunMatchAward,
  MatchIntelligenceDossier,
  PlayerDossierSummary,
  RivalryRecord,
  RoundIntelligence,
  RoundKeyEvent,
  SeatRoundStanding,
  StageCombatPairingData,
  StageRoundVisualData,
  StoryArc,
} from '../shared/types';

const BUILTIN_NAME_BY_ID: Record<string, string> = Object.fromEntries([
  ...EIGHT_ARENA_BOTS.map((b) => [b.meta.id, b.meta.name] as const),
  ['random_legal', '随机棋手'],
  ['human', '封神执棋人'],
]);

const KNOWN_EXTERNAL_NAMES: Record<string, string> = {
  gpt_tide_v1: '潮汐',
  apex_v31: 'APEX v3.1',
  apex_v2: 'APEX v2.0',
  antigravity_v1: 'Antigravity',
};

const DUPLICATE_TAGS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛'];

export function cleanBotDisplayName(rawName: string): string {
  let s = (rawName ?? '').trim();
  s = s.replace(/^\[?(?:AI-\d+|AI-BASE|Seat\s*\d+|BOT[-_]?\d+)\]?\s+/i, '');
  s = s.replace(/\s*[（(](?:[a-z0-9_-]*\d+|p\d+|guest\d+|seat\d+)[）)]\s*$/i, '');
  s = s.replace(/\s*(?:#\d+|_\d+)$/, '');
  return s.trim();
}

export function resolveCleanName(player: {
  name?: string;
  botId?: string;
  playerId?: string;
  isHuman?: boolean;
}): string {
  if (player.isHuman) {
    return cleanBotDisplayName(player.name ?? '') || '封神执棋人';
  }
  const botId = player.botId?.trim();
  if (botId && BUILTIN_NAME_BY_ID[botId]) return BUILTIN_NAME_BY_ID[botId];
  if (botId && KNOWN_EXTERNAL_NAMES[botId]) return KNOWN_EXTERNAL_NAMES[botId];
  const raw = player.name?.trim() ?? '';
  if (raw && BUILTIN_NAME_BY_ID[raw]) return BUILTIN_NAME_BY_ID[raw];
  const cleaned = cleanBotDisplayName(raw);
  if (cleaned && !/^(?:ai|bot|guest|player|seat|p|agent)?[-_\s#]*\d+$/i.test(cleaned)) {
    return cleaned;
  }
  if (botId) {
    const cid = cleanBotDisplayName(botId);
    if (cid) return cid;
  }
  return cleaned || raw || '无名棋手';
}

export function buildNameMap(
  players: Array<{ playerId: string; name?: string; botId?: string; isHuman?: boolean }>
): Record<string, string> {
  const baseById = new Map<string, string>();
  const freq = new Map<string, number>();
  for (const p of players) {
    const base = resolveCleanName(p);
    baseById.set(p.playerId, base);
    freq.set(base, (freq.get(base) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const result: Record<string, string> = {};
  for (const p of players) {
    const base = baseById.get(p.playerId) ?? resolveCleanName(p);
    if ((freq.get(base) ?? 0) > 1) {
      const idx = seen.get(base) ?? 0;
      seen.set(base, idx + 1);
      result[p.playerId] = `${base}·${DUPLICATE_TAGS[idx] ?? String(idx + 1)}`;
    } else {
      result[p.playerId] = base;
    }
  }
  return result;
}

function isCraftedOrEmblem(itemId: string): boolean {
  const def = ITEM_BY_ID[itemId];
  return Boolean(def && (def.kind === 'crafted' || def.kind === 'emblem'));
}

export function identifyCompLabel(player: PlayerStateInternal): string {
  const active = Object.entries(player.activeTraits)
    .map(([tid, count]) => {
      const def = TRAIT_BY_ID[tid as TraitId];
      const bp = getActiveBreakpoint(tid as TraitId, count);
      if (!def || !bp) return null;
      const tierIdx = def.breakpoints.findIndex((b) => b.count === bp.count) + 1;
      const isMax = tierIdx === def.breakpoints.length && def.breakpoints.length >= 2;
      const score = bp.count * 10 + tierIdx * 8 + (def.kind === 'faction' ? 5 : 0) + (isMax ? 14 : 0);
      return { id: tid, name: def.name, count: bp.count, score };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score);

  const fiveCosts = player.board.filter((u) => (CHAMPION_BY_ID[u.championId]?.cost ?? 1) === 5).length;
  if (fiveCosts >= 3 && player.level >= 8) {
    return active.length > 0 ? `九五至尊（${active[0].count}${active[0].name}）` : '九五至尊多核';
  }
  if (active.length === 0) {
    return player.board.length <= 2 ? '前期打工过渡' : '散搭打工阵容';
  }
  if (active.length === 1) return `${active[0].count}${active[0].name}`;
  return `${active[0].count}${active[0].name} · ${active[1].count}${active[1].name}`;
}

export function identifyPrimaryCarry(
  player: PlayerStateInternal
): { unit: UnitInstance; name: string; summary: string } | null {
  if (player.board.length === 0) return null;
  let best: { unit: UnitInstance; score: number } | null = null;
  for (const u of player.board) {
    const def = CHAMPION_BY_ID[u.championId];
    if (!def) continue;
    const crafted = u.items.filter(isCraftedOrEmblem).length;
    const comps = u.items.filter(isComponent).length;
    const roleBonus =
      def.role === 'ranged_carry' ||
      def.role === 'caster' ||
      def.role === 'assassin' ||
      def.role === 'melee_fighter'
        ? 10
        : 0;
    const growthBonus = u.growth && u.growth.bonusValue > 0 ? 12 : 0;
    const score =
      u.star * 26 +
      def.cost * 13 +
      crafted * 20 +
      comps * 4 +
      roleBonus +
      growthBonus +
      (u.star === 3 ? 42 : 0);
    if (!best || score > best.score) best = { unit: u, score };
  }
  if (!best) return null;
  const def = CHAMPION_BY_ID[best.unit.championId];
  const name = def?.name ?? best.unit.championId;
  const itemNames = best.unit.items
    .map((id) => ITEM_BY_ID[id]?.name ?? id)
    .slice(0, 3);
  const itemSuffix = itemNames.length > 0 ? `（${itemNames.join('/')}）` : '';
  return {
    unit: best.unit,
    name,
    summary: `${best.unit.star}★${name}${itemSuffix}`,
  };
}

/** Deterministic composite board combat power index for tactical & win-prob curves. */
export function computeBoardPower(player: PlayerStateInternal): number {
  if (!player.alive) return 0;
  let power = player.level * 12;
  for (const u of player.board) {
    const def = CHAMPION_BY_ID[u.championId];
    const cost = def?.cost ?? 1;
    const starMult = u.star === 3 ? 5.6 : u.star === 2 ? 2.35 : 1.0;
    const crafted = u.items.filter(isCraftedOrEmblem).length;
    const comps = u.items.filter(isComponent).length;
    const growth = u.growth?.bonusValue ? Math.min(25, u.growth.bonusValue * 0.15) : 0;
    power += (14 + cost * 9.5) * starMult + crafted * 22 + comps * 7 + growth;
  }
  for (const [tid, count] of Object.entries(player.activeTraits)) {
    const def = TRAIT_BY_ID[tid as TraitId];
    const bp = getActiveBreakpoint(tid as TraitId, count);
    if (!def || !bp) continue;
    const tier = def.breakpoints.findIndex((b) => b.count === bp.count) + 1;
    power += bp.count * 6 + tier * 14;
  }
  power += player.augments.length * 16;
  return Math.round(power);
}

/** Softmax dynamic championship win probability (0..100, sums to 100 across alive seats). */
export function computeWinProbabilities(
  players: PlayerStateInternal[],
  powersById: Record<string, number>,
  stage: number
): Record<string, number> {
  const alive = players.filter((p) => p.alive);
  const probs: Record<string, number> = {};
  for (const p of players) probs[p.playerId] = 0;
  if (alive.length === 0) return probs;
  if (alive.length === 1) {
    probs[alive[0].playerId] = 100;
    return probs;
  }

  const maxPower = Math.max(1, ...alive.map((p) => powersById[p.playerId] ?? 1));
  const logits: Array<{ id: string; score: number }> = [];

  // Early stages weight HP + econ more; late stages weight actual board power heavily
  const powerWeight = stage <= 2 ? 1.7 : stage <= 4 ? 2.8 : 3.9;
  const hpWeight = stage <= 2 ? 1.8 : stage <= 4 ? 2.2 : 2.6;
  const econWeight = stage <= 4 ? 1.1 : 0.45;

  for (const p of alive) {
    const normPower = (powersById[p.playerId] ?? 0) / maxPower;
    const normHp = Math.max(0.02, p.hp) / 100;
    const normEcon = Math.min(60, p.gold) / 60 + (p.level - 3) * 0.08;
    const streakBonus = p.winStreak >= 3 ? Math.min(0.45, p.winStreak * 0.07) : 0;
    const score = normPower * powerWeight + normHp * hpWeight + normEcon * econWeight + streakBonus;
    logits.push({ id: p.playerId, score });
  }

  const maxLogit = Math.max(...logits.map((l) => l.score));
  const exps = logits.map((l) => ({ id: l.id, e: Math.exp((l.score - maxLogit) * 1.45) }));
  const sumExp = exps.reduce((acc, x) => acc + x.e, 0) || 1;

  for (const x of exps) {
    probs[x.id] = Math.round((x.e / sumExp) * 1000) / 10;
  }
  return probs;
}

function parseStarUps(entries: RecordedActionEntry[], playerId: string): Array<{ name: string; star: number }> {
  const out: Array<{ name: string; star: number }> = [];
  const rx = /升星:([^->\s]+)->([23])★/g;
  for (const e of entries) {
    if (e.playerId !== playerId || e.rejected || !e.summary) continue;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(e.summary)) !== null) {
      out.push({ name: m[1], star: Number(m[2]) });
    }
  }
  return out;
}

function inferIntentAndMood(
  player: PlayerStateInternal,
  rollsThisRound: number,
  xpBuys: number,
  hasThreeStar: boolean
): { intentTag: string; moodFace: AiMoodFace } {
  if (!player.alive) return { intentTag: '已出局', moodFace: 'broken' };
  if (player.hp <= 15 && player.winStreak >= 2) return { intentTag: '锁血北伐', moodFace: 'fire' };
  if (player.hp <= 15) return { intentTag: '生死一线', moodFace: 'sweat' };
  if (hasThreeStar) return { intentTag: '三星成型', moodFace: 'crown' };
  if (player.winStreak >= 4) return { intentTag: `${player.winStreak}连胜领跑`, moodFace: 'fire' };
  if (rollsThisRound >= 5 && player.gold <= 8) return { intentTag: '梭哈 D 牌', moodFace: 'shock' };
  if (xpBuys >= 2) return { intentTag: '提速拉人口', moodFace: 'smug' };
  if (player.gold >= 50) return { intentTag: '吃满利息运营', moodFace: 'greedy' };
  if (player.lossStreak >= 4) return { intentTag: `${player.lossStreak}连败卖血`, moodFace: 'sweat' };
  if (player.itemsInventory.length >= 5) return { intentTag: '囤货不给装', moodFace: 'clown' };
  return { intentTag: '稳步运营', moodFace: 'smug' };
}

function detectClutchMoment(
  pairing: CombatPairingRecord,
  nameById: Record<string, string>
): ClutchMomentInfo | undefined {
  const res = pairing.result;
  if (pairing.isPve || res.winner === 'tie') return undefined;
  const winSide = res.winner;
  const survivors = winSide === 0 ? res.survivingTeam0 : res.survivingTeam1;
  if (survivors !== 1) return undefined;

  const aliveWinners = res.unitStats.filter((u) => u.team === winSide && u.survived && !u.isSummon);
  if (aliveWinners.length !== 1) return undefined;
  const hero = aliveWinners[0];
  const initSnap = res.initialUnits.find((u) => u.uid === hero.uid);
  const maxHp = initSnap?.maxHp ?? 1000;

  // Compute remaining HP from events or estimate low HP clutch via damage taken vs maxHp
  let approxHp = maxHp;
  for (const ev of res.events) {
    if (ev.targetUid === hero.uid && ev.kind === 'damage' && ev.amount) {
      approxHp = Math.max(1, approxHp - ev.amount);
    } else if (ev.targetUid === hero.uid && ev.kind === 'heal' && ev.amount) {
      approxHp = Math.min(maxHp, approxHp + ev.amount);
    }
  }
  const remPct = Math.max(1, Math.min(100, Math.round((approxHp / Math.max(1, maxHp)) * 100)));
  const ownerId = winSide === 0 ? pairing.team0PlayerId : pairing.team1PlayerId;
  const ownerName = nameById[ownerId] ?? (winSide === 0 ? pairing.team0PlayerId : pairing.team1Name);

  if (hero.kills >= 2 || remPct <= 25 || res.reachedOvertime) {
    return {
      unitName: hero.name,
      championId: hero.championId,
      star: hero.star,
      ownerId,
      ownerName,
      remainingHpPct: remPct,
      kills: hero.kills,
      damage: Math.round(hero.effectiveDamageDealt ?? hero.damageDealt),
      summary: `${ownerName}的${hero.star}★${hero.name}独守残局（${hero.kills}杀/${Math.round(
        hero.effectiveDamageDealt ?? hero.damageDealt
      )}伤），残血锁胜！`,
    };
  }
  return undefined;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Full-match deep tactical & storytelling intelligence extractor.
 * Produces both the rich analytical MatchIntelligenceDossier and the compact StageRoundVisualData[]
 * required by the Broadcast Stage & Video Renderer.
 */
export function analyzeMatchIntelligence(
  replay: MatchReplayFile,
  verification: ReplayVerificationResult
): {
  dossier: MatchIntelligenceDossier;
  visuals: StageRoundVisualData[];
} {
  const frames: RoundReplayFrame[] = verification.frames;
  const finalPlayers = verification.finalEngine.players;
  const initialPlayers = frames[0]?.snapshotBeforeResolve.players ?? finalPlayers;
  const nameByPlayerId = buildNameMap(initialPlayers);

  const trackers = new Map<
    string,
    {
      minHp: number;
      minHpRoundIndex: number;
      minHpRoundKey: string;
      maxWinStreak: number;
      maxWinStreakRoundKey: string;
      maxHoardedItems: number;
      maxHoardedItemsRoundKey: string;
      goldAtElimination: number;
      rejectedActionsCount: number;
      peakBoardPower: number;
      sumBoardPower: number;
      aliveRounds: number;
      interestActual: number;
      interestPotential: number;
      clutchWins: number;
      threeStarsHit: Array<{ roundKey: string; champion: string; cost: number }>;
      eliminatedRoundKey: string | null;
      seenThreeStarKeys: Set<string>;
      lastComp: string;
      lastCarry: string;
    }
  >();

  for (const p of initialPlayers) {
    trackers.set(p.playerId, {
      minHp: p.hp,
      minHpRoundIndex: 1,
      minHpRoundKey: '1-1',
      maxWinStreak: 0,
      maxWinStreakRoundKey: '1-1',
      maxHoardedItems: 0,
      maxHoardedItemsRoundKey: '1-1',
      goldAtElimination: 0,
      rejectedActionsCount: 0,
      peakBoardPower: 0,
      sumBoardPower: 0,
      aliveRounds: 0,
      interestActual: 0,
      interestPotential: 0,
      clutchWins: 0,
      threeStarsHit: [],
      eliminatedRoundKey: null,
      seenThreeStarKeys: new Set(),
      lastComp: '前期打工过渡',
      lastCarry: '核心阵容',
    });
  }

  const rivalryMap = new Map<
    string,
    {
      playerAId: string;
      playerBId: string;
      meetings: number;
      winsA: number;
      winsB: number;
      ties: number;
      lastRoundKey: string;
    }
  >();

  const allBlunders: ComedyBlunder[] = [];
  const hoarderCalledOut = new Set<string>();
  const hpSeries: Array<{ roundIndex: number; roundKey: string; values: Record<string, number> }> = [];
  const winProbSeries: Array<{ roundIndex: number; roundKey: string; values: Record<string, number> }> = [];
  const roundsIntel: RoundIntelligence[] = [];
  const visuals: StageRoundVisualData[] = [];

  let prevWinProbs: Record<string, number> | null = null;
  let blunderSeq = 1;
  let biggestStreakSnap: {
    roundIndex: number;
    roundKey: string;
    breakerId: string;
    breakerName: string;
    victimId: string;
    victimName: string;
    streak: number;
  } | null = null;
  let topAuctionStory: {
    roundIndex: number;
    roundKey: string;
    lotName: string;
    winnerId: string;
    winnerName: string;
    bidderCount: number;
    paidPrice: number;
  } | null = null;
  let topClutchStory: {
    roundIndex: number;
    roundKey: string;
    clutch: ClutchMomentInfo;
  } | null = null;

  for (let idx = 0; idx < frames.length; idx++) {
    const f = frames[idx];
    const nextF = frames[idx + 1];
    const playersBefore = f.snapshotBeforeResolve.players;
    const playersAfter = nextF ? nextF.snapshotBeforeResolve.players : finalPlayers;
    const afterById = new Map(playersAfter.map((p) => [p.playerId, p]));

    const stage = Number(f.roundKey.split('-')[0]) || 1;
    const aliveBefore = playersBefore.filter((p) => p.alive);
    const aliveAfter = playersAfter.filter((p) => p.alive);

    const powersById: Record<string, number> = {};
    for (const p of playersBefore) {
      powersById[p.playerId] = computeBoardPower(p);
    }
    const winProbs = computeWinProbabilities(playersBefore, powersById, stage);

    // Track biggest win-prob swing from previous round
    let biggestWinProbSwing: RoundIntelligence['biggestWinProbSwing'];
    if (prevWinProbs) {
      let bestAbs = 0;
      for (const p of playersBefore) {
        const delta = Math.round(((winProbs[p.playerId] ?? 0) - (prevWinProbs[p.playerId] ?? 0)) * 10) / 10;
        if (Math.abs(delta) > bestAbs && Math.abs(delta) >= 8) {
          bestAbs = Math.abs(delta);
          biggestWinProbSwing = {
            playerId: p.playerId,
            playerName: nameByPlayerId[p.playerId] ?? p.name,
            delta,
          };
        }
      }
    }
    prevWinProbs = winProbs;

    const roundEvents: RoundKeyEvent[] = [];
    const roundBlunders: ComedyBlunder[] = [];
    const threeStars: RoundIntelligence['threeStars'] = [];
    const eliminations: RoundIntelligence['eliminations'] = [];
    const streakSnaps: RoundIntelligence['streakSnaps'] = [];

    // Count actions & track per-seat intelligence
    const rollsByPlayer = new Map<string, number>();
    const xpBuysByPlayer = new Map<string, number>();
    for (const act of f.roundActions) {
      const tr = trackers.get(act.playerId);
      if (act.rejected) {
        if (tr) tr.rejectedActionsCount++;
        continue;
      }
      if (act.action.type === 'REFRESH_SHOP') {
        rollsByPlayer.set(act.playerId, (rollsByPlayer.get(act.playerId) ?? 0) + 1);
      } else if (act.action.type === 'BUY_XP') {
        xpBuysByPlayer.set(act.playerId, (xpBuysByPlayer.get(act.playerId) ?? 0) + 1);
      }
    }

    const standings: SeatRoundStanding[] = [];
    const hpMap: Record<string, number> = {};
    const boardsByPlayerId: StageRoundVisualData['boardsByPlayerId'] = {};

    for (const p of playersBefore) {
      const pAfter = afterById.get(p.playerId) ?? p;
      const tr = trackers.get(p.playerId)!;
      const pName = nameByPlayerId[p.playerId] ?? p.name;
      const rolls = rollsByPlayer.get(p.playerId) ?? 0;
      const xpBuys = xpBuysByPlayer.get(p.playerId) ?? 0;
      const starUps = parseStarUps(f.roundActions, p.playerId);

      // Update trackers
      if (p.alive) {
        tr.aliveRounds++;
        tr.sumBoardPower += powersById[p.playerId];
        if (powersById[p.playerId] > tr.peakBoardPower) {
          tr.peakBoardPower = powersById[p.playerId];
        }
        tr.interestActual += Math.min(5, Math.floor(p.gold / 10));
        tr.interestPotential += stage >= 2 ? 5 : 2;
      }

      if (p.alive && p.hp < tr.minHp) {
        tr.minHp = p.hp;
        tr.minHpRoundIndex = f.roundIndex;
        tr.minHpRoundKey = f.roundKey;
      }
      if (pAfter.alive && pAfter.hp < tr.minHp) {
        tr.minHp = pAfter.hp;
        tr.minHpRoundIndex = f.roundIndex;
        tr.minHpRoundKey = f.roundKey;
      }
      if (p.winStreak > tr.maxWinStreak) {
        tr.maxWinStreak = p.winStreak;
        tr.maxWinStreakRoundKey = f.roundKey;
      }
      if (p.alive && p.itemsInventory.length > tr.maxHoardedItems) {
        tr.maxHoardedItems = p.itemsInventory.length;
        tr.maxHoardedItemsRoundKey = f.roundKey;
      }

      // 3-star detection (board or bench)
      let hitThreeStarThisRound = false;
      for (const u of [...p.board, ...p.bench]) {
        if (u.star === 3 && !tr.seenThreeStarKeys.has(u.championId)) {
          tr.seenThreeStarKeys.add(u.championId);
          hitThreeStarThisRound = true;
          const def = CHAMPION_BY_ID[u.championId];
          const cName = def?.name ?? u.championId;
          const cCost = def?.cost ?? 1;
          tr.threeStarsHit.push({ roundKey: f.roundKey, champion: cName, cost: cCost });
          threeStars.push({
            playerId: p.playerId,
            name: pName,
            champion: cName,
            championId: u.championId,
            cost: cCost,
          });
          roundEvents.push({
            kind: 'three_star',
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            playerId: p.playerId,
            playerName: pName,
            headline: `${pName}合出三星${cName}（${cCost}费）！`,
            dramaWeight: cCost >= 4 ? 36 : cCost === 3 ? 28 : 22,
          });
        }
      }

      // Empty rolldown comedy blunder
      if (p.alive && rolls >= 4 && starUps.length === 0 && p.gold <= 6 && stage >= 3) {
        const b: ComedyBlunder = {
          id: `blunder-${blunderSeq++}`,
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          kind: 'empty_rolldown',
          playerId: p.playerId,
          playerName: pName,
          summary: `${pName}在 ${f.roundKey} 一口气连刷 ${rolls} 次商店花到只剩 ${p.gold} 金币，结果一颗星没升，纯纯给发牌员上供！`,
          severity: 55 + rolls * 5,
        };
        roundBlunders.push(b);
        allBlunders.push(b);
      }

      // Hoarding items blunder
      if (p.alive && stage >= 3 && p.itemsInventory.length >= 5 && !hoarderCalledOut.has(p.playerId)) {
        hoarderCalledOut.add(p.playerId);
        const b: ComedyBlunder = {
          id: `blunder-${blunderSeq++}`,
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          kind: 'item_hoarder',
          playerId: p.playerId,
          playerName: pName,
          summary: `${pName}备战席法宝栏里居然囤了 ${p.itemsInventory.length} 件装备死活不给棋子穿，这是打算带进下辈子吗？`,
          severity: 52 + p.itemsInventory.length * 4,
        };
        roundBlunders.push(b);
        allBlunders.push(b);
      }

      // Elimination detection
      if (p.alive && !pAfter.alive) {
        tr.eliminatedRoundKey = f.roundKey;
        tr.goldAtElimination = pAfter.gold;
        const comp = identifyCompLabel(p);
        eliminations.push({
          playerId: p.playerId,
          name: pName,
          placement: pAfter.placement,
          comp,
          goldLeft: pAfter.gold,
          itemsLeft: pAfter.itemsInventory.length,
        });
        roundEvents.push({
          kind: 'elimination',
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          playerId: p.playerId,
          playerName: pName,
          headline: `${pName}倒在 ${f.roundKey}，锁定第 ${pAfter.placement} 名（${comp}）`,
          dramaWeight: pAfter.placement <= 3 ? 32 : 20,
        });
        if (pAfter.gold >= 30) {
          const b: ComedyBlunder = {
            id: `blunder-${blunderSeq++}`,
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            kind: 'died_rich',
            playerId: p.playerId,
            playerName: pName,
            summary: `${pName}兜里还揣着 ${pAfter.gold} 金币直接光荣出局，主打一个“人走了钱还在”！`,
            severity: 65 + Math.min(35, pAfter.gold),
          };
          roundBlunders.push(b);
          allBlunders.push(b);
        }
      }

      const carry = identifyPrimaryCarry(p);
      const compHere = identifyCompLabel(p);
      if (p.alive && p.board.length > 0) {
        tr.lastComp = compHere;
        if (carry) tr.lastCarry = carry.summary;
      }
      const { intentTag, moodFace } = inferIntentAndMood(p, rolls, xpBuys, hitThreeStarThisRound);

      standings.push({
        playerId: p.playerId,
        seatIndex: p.seatIndex,
        name: pName,
        botId: p.botId,
        hp: p.hp,
        hpAfter: pAfter.hp,
        gold: p.gold,
        level: p.level,
        winStreak: p.winStreak,
        lossStreak: p.lossStreak,
        alive: p.alive,
        aliveAfter: pAfter.alive,
        placement: pAfter.alive ? 0 : pAfter.placement,
        compLabel: identifyCompLabel(p),
        carrySummary: carry?.summary ?? '无明显主C',
        carryChampionId: carry?.unit.championId ?? null,
        boardPower: powersById[p.playerId],
        winProb: winProbs[p.playerId] ?? 0,
        moodFace,
        intentTag,
        hoardedItems: p.itemsInventory.length,
        rollsThisRound: rolls,
      });

      hpMap[p.playerId] = pAfter.hp;
      boardsByPlayerId[p.playerId] = p.board.map((u) => ({
        instanceId: u.instanceId,
        championId: u.championId,
        name: CHAMPION_BY_ID[u.championId]?.name ?? u.championId,
        star: u.star,
        cost: CHAMPION_BY_ID[u.championId]?.cost ?? 1,
        row: u.row,
        col: u.col,
        items: [...u.items],
      }));
    }

    // Sort standings: alive by HP desc then boardPower desc, dead by placement asc
    standings.sort((a, b) => {
      if (a.aliveAfter !== b.aliveAfter) return a.aliveAfter ? -1 : 1;
      if (a.aliveAfter) return b.hpAfter - a.hpAfter || b.boardPower - a.boardPower;
      return a.placement - b.placement;
    });

    hpSeries.push({ roundIndex: f.roundIndex, roundKey: f.roundKey, values: hpMap });
    winProbSeries.push({ roundIndex: f.roundIndex, roundKey: f.roundKey, values: { ...winProbs } });

    // Auction Drama Analysis
    let auctionDrama: AuctionDramaDigest | null = null;
    if (f.roundType === 'auction' && f.auctionResult) {
      const highlights: string[] = [];
      let mostContested: AuctionDramaDigest['mostContestedLot'];
      let biggestSteal: AuctionDramaDigest['biggestSteal'];

      for (const lr of f.auctionResult.lots) {
        if (lr.unsold || !lr.winnerId) continue;
        const wName = nameByPlayerId[lr.winnerId] ?? lr.winnerName ?? lr.winnerId;
        const bidders = lr.bids.length;
        if (!mostContested || bidders > mostContested.bidderCount) {
          mostContested = {
            lotName: lr.lot.name,
            bidderCount: bidders,
            winnerName: wName,
            paidPrice: lr.paidPrice,
            winningBid: lr.winningBid,
            voucherUsed: lr.voucherUsed,
          };
        }
        const saved = lr.winningBid - lr.paidPrice;
        if (saved >= 5 && (!biggestSteal || saved > biggestSteal.saved)) {
          biggestSteal = {
            lotName: lr.lot.name,
            winnerName: wName,
            winningBid: lr.winningBid,
            paidPrice: lr.paidPrice,
            saved,
          };
        }
        if (bidders >= 4) {
          highlights.push(
            `${bidders}人疯抢【${lr.lot.name}】，${wName}以 ${lr.paidPrice}g${
              lr.voucherUsed > 0 ? `（含${lr.voucherUsed}g抵扣券）` : ''
            }夺标！`
          );
        } else if (saved >= 6) {
          highlights.push(
            `${wName}原本狠心标 ${lr.winningBid}g 抢【${lr.lot.name}】，结果无人抬价按 ${lr.paidPrice}g 血省 ${saved}g 白嫖！`
          );
          const b: ComedyBlunder = {
            id: `blunder-${blunderSeq++}`,
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            kind: 'auction_steal',
            playerId: lr.winnerId,
            playerName: wName,
            summary: `${wName}在 ${f.roundKey} 暗标写 ${lr.winningBid}g 抢【${lr.lot.name}】，实际只花 ${lr.paidPrice}g，直接白捡 ${saved}g 大漏！`,
            severity: 58 + saved * 3,
          };
          roundBlunders.push(b);
          allBlunders.push(b);
        }
      }

      if (mostContested && mostContested.bidderCount >= 3) {
        roundEvents.push({
          kind: 'auction_brawl',
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          playerId: f.auctionResult.lots.find((l) => l.lot.name === mostContested?.lotName)?.winnerId ?? '',
          playerName: mostContested.winnerName,
          headline: `${f.roundKey} 暗标修罗场：${mostContested.bidderCount}家疯抢【${mostContested.lotName}】！`,
          dramaWeight: 20 + mostContested.bidderCount * 4,
        });
        if (!topAuctionStory || mostContested.bidderCount > topAuctionStory.bidderCount) {
          const lotMatch = f.auctionResult.lots.find((l) => l.lot.name === mostContested?.lotName);
          topAuctionStory = {
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            lotName: mostContested.lotName,
            winnerId: lotMatch?.winnerId ?? '',
            winnerName: mostContested.winnerName,
            bidderCount: mostContested.bidderCount,
            paidPrice: mostContested.paidPrice,
          };
        }
      }

      auctionDrama = {
        roundKey: f.roundKey,
        mostContestedLot: mostContested,
        biggestSteal,
        highlights,
      };
    }

    // Combat Pairings Analysis + Smart Director Spotlight Selection
    const beforeById = new Map(playersBefore.map((p) => [p.playerId, p]));
    let bestSpotlight: { detail: CombatSpotlightDetail; score: number } | null = null;
    const stagePairings: StageCombatPairingData[] = [];

    for (let pIdx = 0; pIdx < f.combatPairings.length; pIdx++) {
      const pair = f.combatPairings[pIdx];
      const p0 = beforeById.get(pair.team0PlayerId);
      const p1 = pair.isPve ? undefined : beforeById.get(pair.team1PlayerId);
      const p0Name = nameByPlayerId[pair.team0PlayerId] ?? pair.team0PlayerId;
      const p1Name = pair.isPve ? pair.team1Name : nameByPlayerId[pair.team1PlayerId] ?? pair.team1Name;

      // Update H2H rivalry (non-PvE, non-ghost)
      let priorMeetings = 0;
      let priorScoreText: string | undefined;
      if (!pair.isPve && !pair.isGhost && p0 && p1) {
        const key = pairKey(p0.playerId, p1.playerId);
        const rec = rivalryMap.get(key) ?? {
          playerAId: p0.playerId < p1.playerId ? p0.playerId : p1.playerId,
          playerBId: p0.playerId < p1.playerId ? p1.playerId : p0.playerId,
          meetings: 0,
          winsA: 0,
          winsB: 0,
          ties: 0,
          lastRoundKey: f.roundKey,
        };
        priorMeetings = rec.meetings;
        if (priorMeetings > 0) {
          const p0IsA = p0.playerId === rec.playerAId;
          const p0Wins = p0IsA ? rec.winsA : rec.winsB;
          const p1Wins = p0IsA ? rec.winsB : rec.winsA;
          priorScoreText = `${p0Wins}-${p1Wins}`;
        }
        rec.meetings++;
        rec.lastRoundKey = f.roundKey;
        if (pair.result.winner === 0) {
          if (p0.playerId === rec.playerAId) rec.winsA++;
          else rec.winsB++;
        } else if (pair.result.winner === 1) {
          if (p1.playerId === rec.playerAId) rec.winsA++;
          else rec.winsB++;
        } else {
          rec.ties++;
        }
        rivalryMap.set(key, rec);

        // Streak snap detection
        if (pair.result.winner === 0 && p1.winStreak >= 4) {
          streakSnaps.push({
            breakerId: p0.playerId,
            breakerName: p0Name,
            victimId: p1.playerId,
            victimName: p1Name,
            streak: p1.winStreak,
          });
          roundEvents.push({
            kind: 'streak_snap',
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            playerId: p0.playerId,
            playerName: p0Name,
            headline: `${p0Name}终结了${p1Name}的 ${p1.winStreak} 连胜！`,
            dramaWeight: 18 + p1.winStreak * 3,
          });
          if (!biggestStreakSnap || p1.winStreak > biggestStreakSnap.streak) {
            biggestStreakSnap = {
              roundIndex: f.roundIndex,
              roundKey: f.roundKey,
              breakerId: p0.playerId,
              breakerName: p0Name,
              victimId: p1.playerId,
              victimName: p1Name,
              streak: p1.winStreak,
            };
          }
        } else if (pair.result.winner === 1 && p0.winStreak >= 4) {
          streakSnaps.push({
            breakerId: p1.playerId,
            breakerName: p1Name,
            victimId: p0.playerId,
            victimName: p0Name,
            streak: p0.winStreak,
          });
          roundEvents.push({
            kind: 'streak_snap',
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            playerId: p1.playerId,
            playerName: p1Name,
            headline: `${p1Name}终结了${p0Name}的 ${p0.winStreak} 连胜！`,
            dramaWeight: 18 + p0.winStreak * 3,
          });
          if (!biggestStreakSnap || p0.winStreak > biggestStreakSnap.streak) {
            biggestStreakSnap = {
              roundIndex: f.roundIndex,
              roundKey: f.roundKey,
              breakerId: p1.playerId,
              breakerName: p1Name,
              victimId: p0.playerId,
              victimName: p0Name,
              streak: p0.winStreak,
            };
          }
        }
      }

      // Clutch detection
      const clutch = detectClutchMoment(pair, nameByPlayerId);
      if (clutch) {
        const ctr = trackers.get(clutch.ownerId);
        if (ctr) ctr.clutchWins++;
        roundEvents.push({
          kind: 'clutch',
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          playerId: clutch.ownerId,
          playerName: clutch.ownerName,
          headline: clutch.summary,
          dramaWeight: 32,
        });
        if (!topClutchStory || clutch.damage > topClutchStory.clutch.damage) {
          topClutchStory = { roundIndex: f.roundIndex, roundKey: f.roundKey, clutch };
        }
      }

      // MVP damage, tank, and slacker carry
      const nonSummons = pair.result.unitStats.filter((u) => !u.isSummon);
      const sortedDmg = [...nonSummons].sort(
        (a, b) => (b.effectiveDamageDealt ?? b.damageDealt) - (a.effectiveDamageDealt ?? a.damageDealt)
      );
      const sortedTank = [...nonSummons].sort(
        (a, b) => (b.effectiveDamageTaken ?? b.damageTaken) - (a.effectiveDamageTaken ?? a.damageTaken)
      );
      const topDmg = sortedDmg[0];
      const topTank = sortedTank[0];

      // Zero-DPS / Slacker carry check (equipped 2+ items but dealt < 600 damage)
      let slackerUnit: CombatSpotlightDetail['slackerUnit'];
      if (!pair.isPve && stage >= 3) {
        const slacker = nonSummons.find(
          (u) =>
            u.items.length >= 2 &&
            (u.effectiveDamageDealt ?? u.damageDealt) < 600 &&
            (u.role === 'ranged_carry' || u.role === 'caster' || u.role === 'assassin')
        );
        if (slacker) {
          const ownerId = slacker.team === 0 ? pair.team0PlayerId : pair.team1PlayerId;
          const ownerName = nameByPlayerId[ownerId] ?? ownerId;
          slackerUnit = {
            name: slacker.name,
            championId: slacker.championId,
            star: slacker.star,
            damage: Math.round(slacker.effectiveDamageDealt ?? slacker.damageDealt),
            ownerName,
          };
        }
      }

      // Compute spotlight director score
      let score = 10;
      let badge = pair.isPve ? '野怪热身' : '焦点对决';
      let reason = '本轮重点战局';

      if (aliveBefore.length === 2 && !pair.isPve) {
        score += 120;
        badge = '巅峰决赛';
        reason = aliveAfter.length === 1 ? '冠军终极一战' : '决赛圈生死拉锯';
      } else {
        const p0Dead = p0 && !(afterById.get(p0.playerId)?.alive ?? true);
        const p1Dead = p1 && !(afterById.get(p1.playerId)?.alive ?? true);
        if (p0Dead || p1Dead) {
          score += 58;
          badge = '淘汰生死战';
          reason = '本回合直接决出生死淘汰';
        }
        if (clutch) {
          score += 48;
          badge = '残局奇迹';
          reason = clutch.summary;
        }
        if (threeStars.some((t) => t.playerId === pair.team0PlayerId || t.playerId === pair.team1PlayerId)) {
          score += 46;
          badge = '三星出山';
          reason = '三星核心首秀检验成色';
        }
        if (streakSnaps.some((s) => s.breakerId === pair.team0PlayerId || s.breakerId === pair.team1PlayerId)) {
          score += 40;
          badge = '终结连胜';
          reason = '连胜霸主惨遭狙击';
        }
        if (pair.result.reachedOvertime) {
          score += 34;
          if (badge === '焦点对决') {
            badge = '加时血战';
            reason = `激战 ${pair.result.durationSec.toFixed(1)} 秒打进加时`;
          }
        }
        if (priorMeetings >= 2 && !pair.isGhost) {
          score += 22;
          if (badge === '焦点对决') {
            badge = '宿敌再会';
            reason = `第 ${priorMeetings + 1} 次正面交锋`;
          }
        }
        if (p0 && p1 && !pair.isPve) {
          const avgHp = (p0.hp + p1.hp) / 2;
          if (avgHp >= 70) score += 12;
          if (Math.min(p0.hp, p1.hp) <= 15) score += 20;
        }
        if (pair.isGhost) score -= 25;
      }

      const winnerName =
        pair.result.winner === 0 ? p0Name : pair.result.winner === 1 ? p1Name : null;
      const survivorsLeft =
        pair.result.winner === 0
          ? pair.result.survivingTeam0
          : pair.result.winner === 1
          ? pair.result.survivingTeam1
          : 0;
      const damageDealt =
        pair.result.winner === 0
          ? pair.result.playerDamageToTeam1
          : pair.result.winner === 1
          ? pair.result.playerDamageToTeam0
          : pair.result.playerDamageToTeam0;

      const detail: CombatSpotlightDetail = {
        pairingIndex: pIdx,
        focusPlayerId: pair.team0PlayerId,
        focusName: p0Name,
        focusComp: p0 ? identifyCompLabel(p0) : '未知阵容',
        focusHpBefore: p0?.hp ?? 0,
        focusWinProbBefore: winProbs[pair.team0PlayerId] ?? 0,
        opponentPlayerId: pair.team1PlayerId,
        opponentName: p1Name,
        opponentComp: p1 ? identifyCompLabel(p1) : '天庭野怪',
        opponentHpBefore: p1?.hp ?? 0,
        opponentWinProbBefore: p1 ? winProbs[p1.playerId] ?? 0 : 0,
        isPve: pair.isPve,
        isGhost: pair.isGhost,
        badge,
        reason,
        winnerSide: pair.result.winner,
        winnerName,
        durationSec: Math.round(pair.result.durationSec * 10) / 10,
        reachedOvertime: pair.result.reachedOvertime,
        survivorsLeft,
        damageDealt,
        mvpDamage: topDmg
          ? {
              name: topDmg.name,
              championId: topDmg.championId,
              star: topDmg.star,
              damage: Math.round(topDmg.effectiveDamageDealt ?? topDmg.damageDealt),
              team: topDmg.team,
            }
          : undefined,
        mvpTank: topTank
          ? {
              name: topTank.name,
              championId: topTank.championId,
              star: topTank.star,
              taken: Math.round(topTank.effectiveDamageTaken ?? topTank.damageTaken),
              team: topTank.team,
            }
          : undefined,
        slackerUnit,
        clutch,
        priorMeetings,
        priorScoreText,
      };

      if (!bestSpotlight || score > bestSpotlight.score) {
        bestSpotlight = { detail, score };
      }

      stagePairings.push({
        pairingIndex: pIdx,
        team0PlayerId: pair.team0PlayerId,
        team0Name: p0Name,
        team1PlayerId: pair.team1PlayerId,
        team1Name: p1Name,
        isPve: pair.isPve,
        isGhost: pair.isGhost,
        winner: pair.result.winner,
        durationSec: pair.result.durationSec,
        reachedOvertime: pair.result.reachedOvertime,
        initialUnits: pair.result.initialUnits,
        events: pair.result.events,
        unitStats: pair.result.unitStats,
      });
    }

    // Compute composite round dramaScore (0..100) and dramaTags
    let dramaScore = f.roundType === 'pve' ? 12 : f.roundType === 'auction' ? 42 : 24;
    const dramaTags: string[] = [];

    if (aliveBefore.length === 2) {
      dramaScore += 55;
      dramaTags.push(aliveAfter.length === 1 ? '冠军终局' : '决赛拉锯');
    }
    if (threeStars.length > 0) {
      dramaScore += 32;
      dramaTags.push('三星爆发');
    }
    if (eliminations.length > 0) {
      dramaScore += 20 + eliminations.length * 8;
      dramaTags.push(eliminations.length >= 2 ? '双杀淘汰' : '有人出局');
    }
    if (streakSnaps.length > 0) {
      dramaScore += 22;
      dramaTags.push('终结连胜');
    }
    if (bestSpotlight?.detail.clutch) {
      dramaScore += 30;
      dramaTags.push('丝血残局');
    }
    if (bestSpotlight?.detail.reachedOvertime) {
      dramaScore += 18;
      dramaTags.push('加时血战');
    }
    if (auctionDrama?.mostContestedLot && auctionDrama.mostContestedLot.bidderCount >= 4) {
      dramaScore += 28;
      dramaTags.push('暗标修罗场');
    }
    if (roundBlunders.length > 0) {
      dramaScore += 18;
      dramaTags.push('名场面整活');
    }
    if (biggestWinProbSwing && Math.abs(biggestWinProbSwing.delta) >= 14) {
      dramaScore += 16;
      dramaTags.push('局势反转');
    }
    dramaScore = Math.min(100, dramaScore);

    roundsIntel.push({
      roundIndex: f.roundIndex,
      roundKey: f.roundKey,
      stage,
      roundType: f.roundType,
      dramaScore,
      dramaTags,
      aliveCountBefore: aliveBefore.length,
      aliveCountAfter: aliveAfter.length,
      standings,
      spotlight: bestSpotlight?.detail ?? null,
      auctionDrama,
      events: roundEvents,
      blunders: roundBlunders,
      eliminations,
      threeStars,
      streakSnaps,
      biggestWinProbSwing,
    });

    visuals.push({
      roundIndex: f.roundIndex,
      roundKey: f.roundKey,
      roundType: f.roundType,
      spotlightPairingIndex: bestSpotlight?.detail.pairingIndex ?? 0,
      pairings: stagePairings,
      auctionResult: f.auctionResult,
      boardsByPlayerId,
    });
  }

  // Build final player summaries
  const playerSummaries: PlayerDossierSummary[] = [...finalPlayers]
    .sort((a, b) => a.placement - b.placement)
    .map((p) => {
      const tr = trackers.get(p.playerId)!;
      const pName = nameByPlayerId[p.playerId] ?? p.name;
      const comp = p.board.length > 0 ? identifyCompLabel(p) : tr.lastComp;
      const carry = identifyPrimaryCarry(p);
      const carrySummary = carry?.summary ?? tr.lastCarry;
      const interestEff =
        tr.interestPotential > 0
          ? Math.min(100, Math.round((tr.interestActual / tr.interestPotential) * 100))
          : 0;
      const avgPower = tr.aliveRounds > 0 ? Math.round(tr.sumBoardPower / tr.aliveRounds) : 0;

      let personaTag = '稳健运营派';
      if (p.placement === 1 && tr.minHp <= 20) personaTag = '绝境锁血之王';
      else if (p.placement === 1) personaTag = '全场统治冠军';
      else if (tr.threeStarsHit.length >= 2 && p.placement >= 6) personaTag = '三星惨案主角';
      else if (tr.threeStarsHit.length >= 2) personaTag = '三星赌神';
      else if (tr.maxWinStreak >= 6 && p.placement >= 3) personaTag = '高开低走魔王';
      else if (tr.goldAtElimination >= 35) personaTag = '带资出局富豪';
      else if (tr.maxHoardedItems >= 5) personaTag = '法宝囤货仓鼠';
      else if (tr.clutchWins >= 2) personaTag = '残局收割机';
      else if (p.totalAuctionSpent >= 25) personaTag = '拍卖行豪客';

      return {
        playerId: p.playerId,
        seatIndex: p.seatIndex,
        name: pName,
        botId: p.botId,
        placement: p.placement,
        finalHp: p.hp,
        finalGold: p.gold,
        finalLevel: p.level,
        finalComp: comp,
        finalCarry: carrySummary,
        personaTag,
        totalWins: p.totalWins,
        totalLosses: p.totalLosses,
        totalGoldRolled: p.totalGoldRolled,
        totalGoldLeveled: p.totalGoldLeveled,
        totalAuctionSpent: p.totalAuctionSpent,
        auctionWins: p.auctionWins,
        interestEfficiencyPct: interestEff,
        peakBoardPower: tr.peakBoardPower,
        avgBoardPower: avgPower,
        minHpSeen: tr.minHp,
        minHpRoundIndex: tr.minHpRoundIndex,
        minHpRoundKey: tr.minHpRoundKey,
        maxWinStreak: tr.maxWinStreak,
        maxWinStreakRoundKey: tr.maxWinStreakRoundKey,
        maxHoardedItems: tr.maxHoardedItems,
        maxHoardedItemsRoundKey: tr.maxHoardedItemsRoundKey,
        goldAtElimination: tr.goldAtElimination,
        rejectedActionsCount: tr.rejectedActionsCount,
        clutchWins: tr.clutchWins,
        threeStarsHit: tr.threeStarsHit,
        eliminatedRoundKey: tr.eliminatedRoundKey,
      };
    });

  const champion = playerSummaries[0];
  const runnerUp = playerSummaries[1] ?? null;

  // Rivalry Matrix (sorted by meetings desc)
  const rivalryMatrix: RivalryRecord[] = [...rivalryMap.values()]
    .filter((r) => r.meetings >= 2)
    .map((r) => ({
      playerAId: r.playerAId,
      playerAName: nameByPlayerId[r.playerAId] ?? r.playerAId,
      playerBId: r.playerBId,
      playerBName: nameByPlayerId[r.playerBId] ?? r.playerBId,
      meetings: r.meetings,
      winsA: r.winsA,
      winsB: r.winsB,
      ties: r.ties,
      lastRoundKey: r.lastRoundKey,
    }))
    .sort((a, b) => b.meetings - a.meetings);

  // One-sided bully check -> blunder
  for (const r of rivalryMatrix) {
    if (r.meetings >= 3 && (r.winsA === 0 || r.winsB === 0)) {
      const victimId = r.winsA === 0 ? r.playerAId : r.playerBId;
      const victimName = r.winsA === 0 ? r.playerAName : r.playerBName;
      const bullyName = r.winsA === 0 ? r.playerBName : r.playerAName;
      const scoreStr = `0-${r.meetings}`;
      allBlunders.push({
        id: `blunder-${blunderSeq++}`,
        roundIndex: frames.length,
        roundKey: r.lastRoundKey,
        kind: 'one_sided_bully',
        playerId: victimId,
        playerName: victimName,
        summary: `${victimName}全场撞见${bullyName} ${r.meetings} 次居然一把没赢（${scoreStr}），堪称专属提款机！`,
        severity: 66 + r.meetings * 6,
      });
    }
  }

  const topBlunders = [...allBlunders].sort((a, b) => b.severity - a.severity).slice(0, 8);

  // Build Story Arcs
  const storyArcs: StoryArc[] = [];
  if (champion.minHpSeen <= 22) {
    storyArcs.push({
      kind: 'comeback',
      title: `【绝境锁血翻盘】${champion.name} ${champion.minHpSeen} 血极限登基`,
      summary: `${champion.name}在 ${champion.minHpRoundKey} 一度跌至 ${champion.minHpSeen} 血，硬靠【${champion.finalComp}】核心 ${champion.finalCarry} 一路北伐夺冠！`,
      playerIds: [champion.playerId],
      pivotRoundIndex: champion.minHpRoundIndex,
    });
  } else {
    storyArcs.push({
      kind: 'dominance',
      title: `【王者碾压登顶】${champion.name}稳控全场夺冠`,
      summary: `${champion.name}全程最低血量仍有 ${champion.minHpSeen} HP，以 ${champion.totalWins}胜${champion.totalLosses}负、巅峰战力 ${champion.peakBoardPower} 强势封神！`,
      playerIds: [champion.playerId],
    });
  }

  const tragicThreeStar = playerSummaries.find((p) => p.threeStarsHit.length >= 2 && p.placement >= 5);
  if (tragicThreeStar) {
    const names = tragicThreeStar.threeStarsHit.map((t) => `三星${t.champion}`).join('、');
    storyArcs.push({
      kind: 'three_star',
      title: `【最惨三星喜剧】${tragicThreeStar.name}追出${tragicThreeStar.threeStarsHit.length}个三星仍仅排第${tragicThreeStar.placement}`,
      summary: `${tragicThreeStar.name}狂砸 ${tragicThreeStar.totalGoldRolled} 金币追出 ${names}，结果依然在 ${tragicThreeStar.eliminatedRoundKey} 提前离场！`,
      playerIds: [tragicThreeStar.playerId],
    });
  } else {
    const mostThreeStars = [...playerSummaries].sort((a, b) => b.threeStarsHit.length - a.threeStarsHit.length)[0];
    if (mostThreeStars && mostThreeStars.threeStarsHit.length >= 1) {
      storyArcs.push({
        kind: 'three_star',
        title: `【三星名场面】${mostThreeStars.name}追出${mostThreeStars.threeStarsHit.map((x) => `三星${x.champion}`).join('+')}`,
        summary: `${mostThreeStars.name}通过追星路线成型，最终锁定第 ${mostThreeStars.placement} 名。`,
        playerIds: [mostThreeStars.playerId],
      });
    }
  }

  const fallenTitan = [...playerSummaries]
    .filter((p) => p.placement >= 3 && p.maxWinStreak >= 5)
    .sort((a, b) => b.maxWinStreak - a.maxWinStreak || b.placement - a.placement)[0];
  if (fallenTitan) {
    storyArcs.push({
      kind: 'fall',
      title: `【高台跳水】${fallenTitan.name}曾豪取 ${fallenTitan.maxWinStreak} 连胜却无缘决赛`,
      summary: `${fallenTitan.name}在 ${fallenTitan.maxWinStreakRoundKey} 之前势不可挡，后期节奏断档止步第 ${fallenTitan.placement} 名。`,
      playerIds: [fallenTitan.playerId],
    });
  }

  if (topAuctionStory) {
    storyArcs.push({
      kind: 'auction',
      title: `【暗标修罗场】${topAuctionStory.roundKey} ${topAuctionStory.bidderCount}家血拼【${topAuctionStory.lotName}】`,
      summary: `${topAuctionStory.winnerName}以 ${topAuctionStory.paidPrice}g 突出重围抢下关键拍品，改写中期格局。`,
      playerIds: [topAuctionStory.winnerId],
      pivotRoundIndex: topAuctionStory.roundIndex,
    });
  }

  if (topClutchStory) {
    storyArcs.push({
      kind: 'clutch',
      title: `【残局名场面】${topClutchStory.roundKey} ${topClutchStory.clutch.ownerName}极限 1vN 锁胜`,
      summary: topClutchStory.clutch.summary,
      playerIds: [topClutchStory.clutch.ownerId],
      pivotRoundIndex: topClutchStory.roundIndex,
    });
  }

  if (runnerUp) {
    storyArcs.push({
      kind: 'showdown',
      title: `【终极决战】${champion.name} vs ${runnerUp.name} 封神对决`,
      summary: `${champion.name}（${champion.finalComp}）力压 ${runnerUp.name}（${runnerUp.finalComp}），笑到最后！`,
      playerIds: [champion.playerId, runnerUp.playerId],
      pivotRoundIndex: frames.length,
    });
  }

  // Fun Match Awards
  const awards: FunMatchAward[] = [];
  awards.push({
    id: 'award-champion',
    icon: '👑',
    title: champion.minHpSeen <= 20 ? '年度锁血蛐蛐王' : '封神牌桌真战神',
    winnerId: champion.playerId,
    winnerName: champion.name,
    roast:
      champion.minHpSeen <= 20
        ? `最低跌到 ${champion.minHpSeen} 血还能靠【${champion.finalComp}】绝地逆转封神，心脏直接镀钛合金！`
        : `全程稳控节奏打出 ${champion.totalWins} 胜、峰值战力 ${champion.peakBoardPower}，用实力给全桌上了堂运营课！`,
  });

  if (tragicThreeStar) {
    awards.push({
      id: 'award-tragic-3star',
      icon: '🤡',
      title: '最惨三星喜剧之王',
      winnerId: tragicThreeStar.playerId,
      winnerName: tragicThreeStar.name,
      roast: `狂花 ${tragicThreeStar.totalGoldRolled}g 追出 ${tragicThreeStar.threeStarsHit
        .map((t) => `三星${t.champion}`)
        .join('、')}，结果还是排第 ${tragicThreeStar.placement}，给全网赌狗敲响警钟！`,
    });
  }

  if (fallenTitan) {
    awards.push({
      id: 'award-diver',
      icon: '🎢',
      title: '高台跳水大师',
      winnerId: fallenTitan.playerId,
      winnerName: fallenTitan.name,
      roast: `前面豪取 ${fallenTitan.maxWinStreak} 连胜嚣张得没边，后期突然断电直接从榜首滑到第 ${fallenTitan.placement}！`,
    });
  }

  const richestDead = [...playerSummaries]
    .filter((p) => p.placement > 1 && p.goldAtElimination >= 20)
    .sort((a, b) => b.goldAtElimination - a.goldAtElimination)[0];
  if (richestDead) {
    awards.push({
      id: 'award-rich-dead',
      icon: '💰',
      title: '带资出局大善人',
      winnerId: richestDead.playerId,
      winnerName: richestDead.name,
      roast: `走的时候兜里还揣着 ${richestDead.goldAtElimination} 金币舍不得花，利息是吃爽了，命是真没了！`,
    });
  }

  const bigSpender = [...playerSummaries].sort((a, b) => b.totalAuctionSpent - a.totalAuctionSpent)[0];
  if (bigSpender && bigSpender.totalAuctionSpent >= 12) {
    awards.push({
      id: 'award-auction',
      icon: '🔨',
      title: '拍卖行一号金主',
      winnerId: bigSpender.playerId,
      winnerName: bigSpender.name,
      roast: `暗标拍卖豪掷 ${bigSpender.totalAuctionSpent} 金币拍走 ${bigSpender.auctionWins} 件拍品，主打一个不差钱！`,
    });
  }

  if (runnerUp && awards.length < 5) {
    awards.push({
      id: 'award-runnerup',
      icon: '🔥',
      title: '一步封神惜败王',
      winnerId: runnerUp.playerId,
      winnerName: runnerUp.name,
      roast: `一路杀进最终决战（${runnerUp.totalWins}胜${runnerUp.totalLosses}负，最低仅剩 ${runnerUp.minHpSeen} 血），离冠军就差最后一口气！`,
    });
  }

  // Highlight Round Indices (top 8-10 dramatic rounds, always preserving chronological arc)
  const selectedHighlightSet = new Set<number>();
  if (roundsIntel.length > 0) {
    selectedHighlightSet.add(roundsIntel[roundsIntel.length - 1].roundIndex); // finale always in
    if (roundsIntel.length >= 2) {
      selectedHighlightSet.add(roundsIntel[roundsIntel.length - 2].roundIndex); // semi-final
    }
    const firstPvp = roundsIntel.find((r) => r.roundType === 'pvp');
    if (firstPvp) selectedHighlightSet.add(firstPvp.roundIndex);

    const ranked = [...roundsIntel]
      .filter((r) => r.roundType !== 'pve')
      .sort((a, b) => b.dramaScore - a.dramaScore);
    const targetCount = Math.min(9, Math.max(5, Math.ceil(roundsIntel.length * 0.32)));
    for (const r of ranked) {
      if (selectedHighlightSet.size >= targetCount) break;
      selectedHighlightSet.add(r.roundIndex);
    }
  }
  const highlightRoundIndices = [...selectedHighlightSet].sort((a, b) => a - b);

  const dossier: MatchIntelligenceDossier = {
    matchId: replay.matchId,
    seed: replay.seed,
    mode: replay.mode ?? 'casual',
    gameVersion: replay.gameVersion,
    rulesVersion: replay.rulesVersion,
    verified: verification.ok,
    totalRounds: roundsIntel.length,
    finalRoundKey: roundsIntel[roundsIntel.length - 1]?.roundKey ?? '1-1',
    createdAt: replay.createdAt,
    champion,
    runnerUp,
    standings: playerSummaries,
    rounds: roundsIntel,
    storyArcs,
    highlightRoundIndices,
    rivalryMatrix,
    topBlunders,
    awards: awards.slice(0, 5),
    hpSeries,
    winProbSeries,
    nameByPlayerId,
  };

  return { dossier, visuals };
}
