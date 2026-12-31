import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SeededRng, deriveSeed } from '@arena/shared';
import { ALL_TRAITS, CHAMPION_BY_ID, ITEM_BY_ID, SEASON1_RULES, getActiveBreakpoint } from '@arena/content';
import { MatchEngine } from '@arena/game-core';
import {
  ActionExecutionHook,
  createBotStats,
  executeBotAuctionBid,
  executeBotAugment,
  executeBotPlanning,
  runAiTurnsForCurrentPhase,
} from '@arena/ai-sdk';
import { BASELINE_BALANCED_BOT, EIGHT_ARENA_BOTS, SEVEN_AI_OPPONENTS, STAR_CHASER_BOT, COLLECTOR_BOT, CONQUEROR_BOT, EXPEDITION_BOT } from '@arena/bots';
import { verifyLedgerIntegrity } from '@arena/economy-engine';
import {
  PlayerPvpRoundLog,
  PlayerTimelineInput,
  PvpUnitPerfRow,
  classifyPlayerArchetypeV2,
} from './archetypeV2';
import {
  AuditMatchRecord,
  AuditPlayerRecord,
  BalanceAuditSummary,
  CombatDurationSample,
  HeroCombatPerfSample,
  PlayerBoardUnitRec,
  ReproducibilityMetadata,
  aggregateBalanceAudit,
  renderCombinedBalanceMarkdown,
} from './balanceAuditTypes';

// Single authoritative ArenaBot v1 referee contract shared with competitors/judge.mjs
// @ts-ignore JS module without d.ts
import { viewV1, cleanAction, validateAugmentReply, validateAuctionBidReply } from '../../../competitors/contract.mjs';

const TRAIT_KIND_BY_ID = new Map(ALL_TRAITS.map((t) => [t.id, t.kind]));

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

function getStageBucket(stage: number): 'S2' | 'S3' | 'S4' | 'S5' | 'S6+' {
  if (stage <= 2) return 'S2';
  if (stage === 3) return 'S3';
  if (stage === 4) return 'S4';
  if (stage === 5) return 'S5';
  return 'S6+';
}

function resolveGitCommit(override?: string): string {
  if (override && override.trim() && override !== 'unknown') return override.trim();
  if (process.env.ARENA_GIT_COMMIT && process.env.ARENA_GIT_COMMIT.trim()) {
    return process.env.ARENA_GIT_COMMIT.trim();
  }
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (sha) return sha;
  } catch {
    // Fallback to reading .git/HEAD directly if git binary isn't on PATH
    try {
      const gitHeadPath = path.resolve(process.cwd(), '.git/HEAD');
      if (fs.existsSync(gitHeadPath)) {
        const head = fs.readFileSync(gitHeadPath, 'utf8').trim();
        if (head.startsWith('ref:')) {
          const refPath = path.resolve(process.cwd(), '.git', head.slice(4).trim());
          if (fs.existsSync(refPath)) return fs.readFileSync(refPath, 'utf8').trim().slice(0, 7);
        } else if (/^[0-9a-f]{7,40}$/i.test(head)) {
          return head.slice(0, 7);
        }
      }
    } catch {
      // ignore
    }
  }
  return `v${SEASON1_RULES.gameVersion}-no-git`;
}

function sha256File(filePath: string): string {
  try {
    const buf = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  } catch {
    return 'unavailable';
  }
}

function normalizeRejectReason(actionType: string, reason?: string): string {
  const r = (reason ?? 'unknown').replace(/当前人口上限为 \d+，无法继续上阵/, '人口已满无法上阵');
  return `${actionType} | ${r}`;
}

interface PeakBoardSnap {
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>;
  boardUnits: PlayerBoardUnitRec[];
  benchThreeStars: number;
}

interface LivePlayerTracker {
  timeline: PlayerTimelineInput;
  prevLevel: number;
  elimStage: number;
  acceptedActions: number;
  rejectedActions: number;
  rejectedByReason: Record<string, number>;
  planningRounds: number;
  budgetUsedTotal: number;
  fallbacks: number;
  timeouts: number;
  decisionMsSamples: number[];
  decisionMsSum: number;
  decisionCount: number;
}

function createLiveTracker(): LivePlayerTracker {
  return {
    timeline: {
      levelArrivalRound: { 3: 1 },
      rollsByLevel: {},
      rollGoldByLevel: {},
      naturalBuysByLevel: {},
      firstBigRollRound: null,
      firstBigRollLevel: null,
      first2StarRound: null,
      first3StarRound: null,
      first3StarCost: null,
      maxWinStreak: 0,
      maxLossStreak: 0,
      earlyMaxLossStreak: 0,
      earlyMaxWinStreak: 0,
      pvpLogs: [],
    },
    prevLevel: 3,
    elimStage: 1,
    acceptedActions: 0,
    rejectedActions: 0,
    rejectedByReason: {},
    planningRounds: 0,
    budgetUsedTotal: 0,
    fallbacks: 0,
    timeouts: 0,
    decisionMsSamples: [],
    decisionMsSum: 0,
    decisionCount: 0,
  };
}

function updateTrackersBeforeResolve(
  engine: MatchEngine,
  peakMap: Map<string, PeakBoardSnap>,
  trackers: Map<string, LivePlayerTracker>
): void {
  const rIdx = engine.roundIndex;
  const stg = engine.stage;

  for (const p of engine.getAlivePlayers()) {
    const tr = trackers.get(p.playerId)!;
    tr.elimStage = stg;

    if (p.level > tr.prevLevel) {
      for (let lv = tr.prevLevel + 1; lv <= p.level; lv++) {
        if (tr.timeline.levelArrivalRound[lv] === undefined) {
          tr.timeline.levelArrivalRound[lv] = rIdx;
        }
      }
      tr.prevLevel = p.level;
    }

    tr.timeline.maxWinStreak = Math.max(tr.timeline.maxWinStreak, p.winStreak);
    tr.timeline.maxLossStreak = Math.max(tr.timeline.maxLossStreak, p.lossStreak);
    if (stg <= 3) tr.timeline.earlyMaxLossStreak = Math.max(tr.timeline.earlyMaxLossStreak, p.lossStreak);
    if (stg <= 4) tr.timeline.earlyMaxWinStreak = Math.max(tr.timeline.earlyMaxWinStreak, p.winStreak);

    for (const u of [...p.board, ...p.bench]) {
      if (u.star >= 2 && tr.timeline.first2StarRound === null) tr.timeline.first2StarRound = rIdx;
      if (u.star === 3 && tr.timeline.first3StarRound === null) {
        tr.timeline.first3StarRound = rIdx;
        tr.timeline.first3StarCost = CHAMPION_BY_ID[u.championId]?.cost ?? 1;
      }
    }

    const activeTraits: Array<{ traitId: string; count: number; breakpoint: number }> = [];
    for (const [tid, cnt] of Object.entries(p.activeTraits)) {
      const bp = getActiveBreakpoint(tid as any, cnt);
      if (bp) activeTraits.push({ traitId: tid, count: cnt, breakpoint: bp.count });
    }
    const boardUnits: PlayerBoardUnitRec[] = p.board.map((u) => ({
      championId: u.championId,
      cost: CHAMPION_BY_ID[u.championId]?.cost ?? 1,
      star: u.star,
      items: [...u.items],
    }));
    const benchThreeStars = p.bench.filter((u) => u.star === 3).length;
    peakMap.set(p.playerId, { activeTraits, boardUnits, benchThreeStars });
  }
}

function getPrimaryTrait(
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>,
  kind: 'faction' | 'class'
): string | null {
  const list = activeTraits
    .filter((t) => TRAIT_KIND_BY_ID.get(t.traitId as any) === kind)
    .sort((a, b) => b.count - a.count);
  return list[0]?.traitId ?? null;
}

function collectRoundCombatTelemetry(
  engine: MatchEngine,
  peakMap: Map<string, PeakBoardSnap>,
  trackers: Map<string, LivePlayerTracker>,
  pvpCombats: CombatDurationSample[],
  lateHeroPerf: HeroCombatPerfSample[],
  roundStage: number,
  roundIndex: number,
  roundKey: string
): void {
  const stageBucket = getStageBucket(roundStage);

  // Count how many alive players share each primary faction this round (for contested-pivot detection)
  const factionPop = new Map<string, number>();
  const primaryFactionByPid = new Map<string, string | null>();
  const liveSeats = new Set(engine.lastCombatPairings.flatMap((pair) =>
    pair.isGhost || pair.isPve ? [pair.team0PlayerId] : [pair.team0PlayerId, pair.team1PlayerId]));
  for (const [pid, snap] of peakMap.entries()) {
    if (!liveSeats.has(pid)) continue;
    const pf = getPrimaryTrait(snap.activeTraits, 'faction');
    primaryFactionByPid.set(pid, pf);
    if (pf) factionPop.set(pf, (factionPop.get(pf) ?? 0) + 1);
  }

  for (const pair of engine.lastCombatPairings) {
    if (pair.isPve) continue;
    const res = pair.result;
    pvpCombats.push({
      stageBucket,
      durationSec: res.durationSec,
      overtime: res.reachedOvertime,
      isTie: res.winner === 'tie',
    });

    if (roundStage >= 4) {
      for (const u of res.unitStats) {
        if (u.isSummon || !CHAMPION_BY_ID[u.championId]) continue;
        lateHeroPerf.push({
          championId: u.championId,
          damageDealt: u.damageDealt,
          effectiveDamageDealt: u.effectiveDamageDealt ?? u.damageDealt,
          damageTaken: u.damageTaken,
          healingShield: u.healingDone + u.shieldingDone,
          casts: u.castCount,
          survived: u.survived,
        });
      }
    }

    // Build UID -> championId map for summon attribution
    const uidToChamp = new Map<string, string>();
    for (const u of res.unitStats) uidToChamp.set(u.uid, u.championId);

    const logTeam = (pid: string, team: 0 | 1, won: boolean) => {
      const tr = trackers.get(pid);
      const snap = peakMap.get(pid);
      if (!tr || !snap) return;
      const itemsByInst = new Map<string, string[]>();
      const boardSnap = engine.getPlayer(pid)?.board ?? [];
      for (const bu of boardSnap) {
        itemsByInst.set(
          bu.instanceId,
          bu.items.filter((iid) => {
            const k = ITEM_BY_ID[iid]?.kind;
            return k === 'crafted' || k === 'emblem';
          })
        );
      }

      const units: PvpUnitPerfRow[] = res.unitStats
        .filter((u) => u.team === team)
        .map((u) => {
          const def = CHAMPION_BY_ID[u.championId];
          const initSnap = res.initialUnits.find((iu) => iu.uid === u.uid);
          const itemIds = initSnap
            ? initSnap.items.filter((iid) => {
                const k = ITEM_BY_ID[iid]?.kind;
                return k === 'crafted' || k === 'emblem';
              })
            : itemsByInst.get(u.instanceId) ?? [];
          return {
            championId: u.championId,
            cost: def?.cost ?? 0,
            star: u.star,
            role: def?.role ?? 'tank',
            items: itemIds,
            isSummon: u.isSummon,
            ownerChampionId: u.ownerUid ? uidToChamp.get(u.ownerUid) : undefined,
            damageDealt: u.damageDealt,
            effectiveDamageDealt: u.effectiveDamageDealt ?? u.damageDealt,
            physicalDamage: u.physicalDamage,
            magicDamage: u.magicDamage,
            trueDamage: u.trueDamage,
            attackDamage: u.attackDamage ?? 0,
            abilityDamage: u.abilityDamage ?? 0,
            damageTaken: u.damageTaken,
            effectiveDamageTaken: u.effectiveDamageTaken ?? u.damageTaken,
            healingDone: u.healingDone,
            shieldingDone: u.shieldingDone,
            ccDurationSec: u.ccDurationSec ?? 0,
            kills: u.kills,
            takedowns: u.takedowns,
            survivalTimeSec: u.deathTimeSec ?? res.durationSec,
          };
        });

      const pf = primaryFactionByPid.get(pid) ?? null;
      const contested = pf ? Math.max(0, (factionPop.get(pf) ?? 1) - 1) : 0;
      const roundLog: PlayerPvpRoundLog = {
        stage: roundStage,
        roundIndex,
        roundKey,
        won,
        primaryFaction: pf,
        primaryClass: getPrimaryTrait(snap.activeTraits, 'class'),
        activeTraits: snap.activeTraits,
        units,
        contestedSameFactionCount: contested,
      };
      tr.timeline.pvpLogs.push(roundLog);
    };

    logTeam(pair.team0PlayerId, 0, res.winner === 0);
    if (!pair.isGhost) {
      logTeam(pair.team1PlayerId, 1, res.winner === 1);
    }
  }
}

// Count actual rolls (including free ones) at the level of the action, not
// estimated rolls from end-of-round spending after a possible level-up.
function recordRoll(tr: LivePlayerTracker, level: number, cost: number, engine: MatchEngine, id: string) {
  const t = tr.timeline;
  t.rollGoldByLevel[level] = (t.rollGoldByLevel[level] ?? 0) + cost;
  t.rollsByLevel[level] = (t.rollsByLevel[level] ?? 0) + 1;
  if (engine.getPlayer(id)!.rollsThisRound >= 4 && t.firstBigRollRound === null) {
    t.firstBigRollRound = engine.roundIndex;
    t.firstBigRollLevel = level;
  }
}

// ==================== Built-In 8-Bot Match (or Mirror 8× BaselineBalancedBot) ====================
function runBuiltinAuditMatch(
  gameIndex: number,
  baseSeed: number,
  mode: 'builtin' | 'mirror'
): AuditMatchRecord {
  const seed = baseSeed + gameIndex * 7919;
  const roster =
    mode === 'mirror'
      ? Array.from({ length: 8 }, () => BASELINE_BALANCED_BOT)
      : EIGHT_ARENA_BOTS.map((_, seat) => EIGHT_ARENA_BOTS[(seat + gameIndex) % EIGHT_ARENA_BOTS.length]);

  const engine = new MatchEngine({
    matchId: `audit_${mode}_${gameIndex}`,
    seed,
    recordCombatEvents: false,
    players: roster.map((b, i) => ({
      playerId: `p${i}`,
      name: mode === 'mirror' ? `Seat${i} ${b.meta.name}` : `${b.meta.code} ${b.meta.name}`,
      isHuman: false,
      botId: b.meta.id,
    })),
  });

  const botMap = new Map(roster.map((b, i) => [`p${i}`, b]));
  const statsMap = new Map(roster.map((b, i) => [`p${i}`, createBotStats(b.meta.id)]));
  const trackers = new Map(roster.map((_, i) => [`p${i}`, createLiveTracker()]));
  const aiRng = new SeededRng(seed ^ 0x3c6ef372);
  const peakBoards = new Map<string, PeakBoardSnap>();
  const pvpCombats: CombatDurationSample[] = [];
  const lateHeroPerf: HeroCombatPerfSample[] = [];

  const actionHook: ActionExecutionHook = (ev) => {
    const tr = trackers.get(ev.playerId);
    if (!tr) return;
    tr.budgetUsedTotal++;
    if (ev.result.ok) {
      tr.acceptedActions++;
      if (ev.action.type === 'REFRESH_SHOP') recordRoll(tr, ev.levelBefore, ev.refreshCostBefore, engine, ev.playerId);
    } else {
      tr.rejectedActions++;
      const k = normalizeRejectReason(ev.action.type, ev.result.reason);
      tr.rejectedByReason[k] = (tr.rejectedByReason[k] ?? 0) + 1;
    }
  };

  let guard = 0;
  while (!engine.isFinished() && guard < 140) {
    guard++;
    const phaseBefore = engine.phase;
    const prevDecCount = new Map<string, number>();
    const prevDecMs = new Map<string, number>();
    for (const p of engine.getAlivePlayers()) {
      const st = statsMap.get(p.playerId)!;
      prevDecCount.set(p.playerId, st.decisions);
      prevDecMs.set(p.playerId, st.totalDecisionMs);
      if (phaseBefore === 'planning') trackers.get(p.playerId)!.planningRounds++;
    }

    runAiTurnsForCurrentPhase(engine, botMap, aiRng, statsMap, actionHook);

    for (const p of engine.getAlivePlayers()) {
      const st = statsMap.get(p.playerId)!;
      const tr = trackers.get(p.playerId)!;
      const dCount = st.decisions - (prevDecCount.get(p.playerId) ?? 0);
      if (dCount > 0) {
        const dtMs = st.totalDecisionMs - (prevDecMs.get(p.playerId) ?? 0);
        tr.decisionMsSum += dtMs;
        tr.decisionCount += dCount;
        if (tr.decisionMsSamples.length < 64) tr.decisionMsSamples.push(Number(dtMs.toFixed(3)));
      }
    }

    updateTrackersBeforeResolve(engine, peakBoards, trackers);

    const curStage = engine.stage;
    const curRoundIdx = engine.roundIndex;
    const curRoundKey = engine.roundKey;

    if (engine.phase === 'augment_select') {
      engine.resolveAugmentPhase();
    } else if (engine.phase === 'auction') {
      engine.resolveAuctionPhase();
    } else {
      engine.resolveCombatPhase();
      collectRoundCombatTelemetry(engine, peakBoards, trackers, pvpCombats, lateHeroPerf, curStage, curRoundIdx, curRoundKey);
    }
  }

  if (!engine.isFinished()) throw Error('Match phase guard exceeded');
  const players: AuditPlayerRecord[] = engine.players.map((p) => {
    const st = statsMap.get(p.playerId)!;
    const tr = trackers.get(p.playerId)!;
    const snap = peakBoards.get(p.playerId) ?? { activeTraits: [], boardUnits: [], benchThreeStars: 0 };
    const botMeta = botMap.get(p.playerId)!.meta;
    const archetypeV2 = classifyPlayerArchetypeV2({
      placement: p.placement,
      finalLevel: p.level,
      boardUnits: snap.boardUnits,
      activeTraits: snap.activeTraits,
      timeline: tr.timeline,
    });
    return {
      contestantId: mode === 'mirror' ? `seat_${p.seatIndex}` : p.botId,
      contestantName: mode === 'mirror' ? `Seat ${p.seatIndex} (${botMeta.name})` : `${botMeta.code} ${botMeta.name}`,
      seatIndex: p.seatIndex,
      placement: p.placement,
      elimRound: p.eliminatedRound ?? engine.roundIndex,
      elimStage: tr.elimStage,
      finalLevel: p.level,
      finalGold: p.gold,
      rollGold: p.totalGoldRolled,
      xpGold: p.totalGoldLeveled,
      auctionSpent: p.totalAuctionSpent,
      auctionWins: p.auctionWins,
      acceptedActions: tr.acceptedActions,
      rejectedActions: tr.rejectedActions,
      rejectedByReason: tr.rejectedByReason,
      planningRounds: tr.planningRounds,
      budgetUsedTotal: tr.budgetUsedTotal,
      fallbacks: st.fallbackCount,
      timeouts: 0,
      avgDecisionMs: st.decisions > 0 ? st.totalDecisionMs / st.decisions : 0,
      decisionMsSamples: tr.decisionMsSamples,
      augments: [...p.augments],
      activeTraits: snap.activeTraits,
      boardUnits: snap.boardUnits,
      benchThreeStars: snap.benchThreeStars,
      archetypeV2,
    };
  });

  return {
    gameIndex,
    seed,
    rounds: engine.roundIndex,
    stageReached: engine.stage,
    poolConserved: engine.pool.verifyConservation(engine.players).ok,
    ledgerConserved: engine.players.every((p) => verifyLedgerIntegrity(p).ok),
    pvpCombats,
    lateHeroPerf,
    players,
  };
}

// ==================== External ArenaBot v1 IPC Match ====================
interface IpcChannel {
  ask(data: unknown): Promise<any>;
  close(): void;
}

function createIpcChannel(child: ReturnType<typeof spawn>, timeoutMs = 15000): IpcChannel {
  let pending: { resolve: (v: any) => void; reject: (e: Error) => void; parts: Buffer[]; size: number } | null = null;
  let dead = false;
  const fail = (reason = 'Entrant disconnected, timed out or sent invalid data') => {
    dead = true;
    pending?.reject(new Error(reason));
    pending = null;
  };
  child.on('error', () => fail('Child spawn error')).on('exit', () => fail('Child exited early'));
  child.stdin?.on('error', () => fail('stdin error'));
  child.stdout?.on('error', () => fail('stdout error'));
  child.stdout?.on('data', (chunk: Buffer) => {
    if (!pending) return;
    pending.size += chunk.length;
    if (pending.size > 65536) return fail('Message exceeded max bytes');
    pending.parts.push(chunk);
    if (!chunk.includes(10)) return;
    try {
      const line = Buffer.concat(pending.parts);
      const nl = line.indexOf(10);
      if (nl !== line.length - 1) return fail('Pipelined/invalid newline framing');
      const value = JSON.parse(line.toString('utf8'));
      const p = pending;
      pending = null;
      p.resolve(value);
    } catch {
      fail('Malformed JSON from entrant');
    }
  });

  return {
    async ask(data: unknown) {
      if (dead || pending) throw new Error('IPC channel unavailable');
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        return await new Promise((resolve, reject) => {
          pending = { resolve, reject, parts: [], size: 0 };
          timer = setTimeout(() => fail('Entrant response timeout'), timeoutMs);
          child.stdin!.write(JSON.stringify(data) + '\n');
        });
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    close() {
      try { child.stdin?.destroy(); } catch { /* ignore */ }
      try { child.kill(); } catch { /* ignore */ }
    },
  };
}

interface EntrantSpec {
  id: string;
  name: string;
  entryPath: string;
}

const MIXED_BOTS = [STAR_CHASER_BOT, COLLECTOR_BOT, CONQUEROR_BOT, EXPEDITION_BOT];

async function runExternalAuditMatch(
  gameIndex: number,
  baseSeed: number,
  entrants: EntrantSpec[],
  workerScriptPath: string,
  mixed: boolean
): Promise<AuditMatchRecord> {
  const seed = baseSeed + gameIndex * 7919;
  const agentSeed = deriveSeed(seed, 'external_agents');

  const slots: Array<{ kind: 'external'; spec: EntrantSpec; copyIdx: number } | { kind: 'builtin'; bot: (typeof SEVEN_AI_OPPONENTS)[number] }> = [];
  if (mixed) {
    for (const spec of entrants) slots.push({ kind: 'external', spec, copyIdx: 0 });
    for (const bot of MIXED_BOTS) slots.push({ kind: 'builtin', bot });
  } else if (entrants.length === 4 || entrants.length === 2 || entrants.length === 8) {
    const copies = 8 / entrants.length;
    for (let c = 0; c < copies; c++) {
      for (const spec of entrants) slots.push({ kind: 'external', spec, copyIdx: c });
    }
  } else {
    for (const spec of entrants) slots.push({ kind: 'external', spec, copyIdx: 0 });
    let bi = 0;
    while (slots.length < 8) {
      slots.push({ kind: 'builtin', bot: SEVEN_AI_OPPONENTS[bi % SEVEN_AI_OPPONENTS.length] });
      bi++;
    }
  }

  const rotated = slots.map((_, seat) => slots[(seat + gameIndex) % 8]);
  const channels = new Map<number, IpcChannel>();
  const trackers = new Map<string, LivePlayerTracker>();
  for (let seat = 0; seat < 8; seat++) trackers.set(`p${seat}`, createLiveTracker());

  try {
    for (let seat = 0; seat < 8; seat++) {
      const slot = rotated[seat];
      if (slot.kind === 'external') {
        const child = spawn(process.execPath, ['--import', 'tsx', workerScriptPath, path.resolve(slot.spec.entryPath)], {
          stdio: ['pipe', 'pipe', 'ignore'],
          env: { ...process.env, TSX_TSCONFIG_PATH: path.resolve(process.cwd(), 'tsconfig.base.json') },
        });
        channels.set(seat, createIpcChannel(child, 15000));
      }
    }

    const engine = new MatchEngine({
      matchId: `audit_ext_${gameIndex}`,
      seed,
      recordCombatEvents: false,
      players: rotated.map((s, seat) => ({
        playerId: `p${seat}`,
        name: s.kind === 'external' ? `${s.spec.name}#${s.copyIdx + 1}` : `${s.bot.meta.code} ${s.bot.meta.name}`,
        isHuman: false,
        botId: s.kind === 'external' ? s.spec.id : s.bot.meta.id,
      })),
    });

    const peakBoards = new Map<string, PeakBoardSnap>();
    const pvpCombats: CombatDurationSample[] = [];
    const lateHeroPerf: HeroCombatPerfSample[] = [];

    for (let phase = 0; !engine.isFinished(); phase++) {
      if (phase >= 140) throw new Error('Match phase guard exceeded');
      for (const p of engine.turnOrder()) {
        const seat = p.seatIndex;
        const slot = rotated[seat];
        const pid = p.playerId;
        const tr = trackers.get(pid)!;
        if (engine.phase === 'augment_select' && !p.pendingAugmentChoices) continue;
        if (!['planning', 'auction', 'augment_select'].includes(engine.phase)) continue;

        const rnd = deriveSeed(agentSeed, 'agent', engine.roundIndex, seat, engine.phase);
        if (slot.kind === 'external') {
          const peer = channels.get(seat)!;
          const t0 = performance.now();
          let obs = viewV1(engine.getObservation(pid));
          let left = engine.planningActionsLeft(pid)!;
          let msg = await peer.ask({ obs, left, random: rnd });
          if (obs.phase === 'augment_select') {
            const act = validateAugmentReply(obs, msg);
            if (!act || !engine.applyAction(pid, act).ok) {
              throw new Error(`Invalid augment from ${slot.spec.name}`);
            }
          } else if (obs.phase === 'auction') {
            const act = validateAuctionBidReply(obs, pid, msg);
            if (!act || !engine.applyAction(pid, act).ok) {
              throw new Error(`Invalid auction bid from ${slot.spec.name}`);
            }
          } else {
            tr.planningRounds++;
            while (msg.done !== true) {
              if (!left) throw new Error(`Action limit exceeded by ${slot.spec.name}`);
              tr.budgetUsedTotal++;
              const act = cleanAction(msg.action);
              let ok = false;
              let reason = '非法动作格式';
              if (act) {
                const res = engine.applyAction(pid, act);
                ok = res.ok;
                reason = res.reason ?? 'unknown';
              }
              if (ok) {
                tr.acceptedActions++;
                if (act.type === 'REFRESH_SHOP') recordRoll(tr, obs.self.level, obs.self.refreshCost, engine, pid);
              } else {
                tr.rejectedActions++;
                const rk = normalizeRejectReason(act?.type ?? String(msg.action?.type ?? 'INVALID'), reason);
                tr.rejectedByReason[rk] = (tr.rejectedByReason[rk] ?? 0) + 1;
              }
              obs = viewV1(engine.getObservation(pid));
              msg = await peer.ask({ obs, ok, left: --left });
            }
            engine.applyAction(pid, { type: 'SET_READY', ready: true });
          }
          const dtMs = performance.now() - t0;
          tr.decisionMsSum += dtMs;
          tr.decisionCount++;
          if (tr.decisionMsSamples.length < 64) tr.decisionMsSamples.push(Number(dtMs.toFixed(3)));
        } else {
          const t0 = performance.now();
          if (engine.phase === 'planning') tr.planningRounds++;
          const stats = createBotStats(slot.bot.meta.id);
          const botRng = new SeededRng(rnd);
          if (engine.phase === 'planning') {
            executeBotPlanning(engine, pid, slot.bot, botRng, stats, (ev) => {
              tr.budgetUsedTotal++;
              if (ev.result.ok) {
                tr.acceptedActions++;
                if (ev.action.type === 'REFRESH_SHOP') recordRoll(tr, ev.levelBefore, ev.refreshCostBefore, engine, pid);
              } else {
                tr.rejectedActions++;
                const rk = normalizeRejectReason(ev.action.type, ev.result.reason);
                tr.rejectedByReason[rk] = (tr.rejectedByReason[rk] ?? 0) + 1;
              }
            });
          } else if (engine.phase === 'auction') executeBotAuctionBid(engine, pid, slot.bot, botRng, stats);
          else executeBotAugment(engine, pid, slot.bot, botRng, stats);
          tr.fallbacks += stats.fallbackCount;
          const dtMs = performance.now() - t0;
          tr.decisionMsSum += dtMs;
          tr.decisionCount++;
          if (tr.decisionMsSamples.length < 64) tr.decisionMsSamples.push(Number(dtMs.toFixed(3)));
        }
      }

      updateTrackersBeforeResolve(engine, peakBoards, trackers);
      const curStage = engine.stage;
      const curRoundIdx = engine.roundIndex;
      const curRoundKey = engine.roundKey;

      if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else {
        engine.resolveCombatPhase();
        collectRoundCombatTelemetry(engine, peakBoards, trackers, pvpCombats, lateHeroPerf, curStage, curRoundIdx, curRoundKey);
      }
    }

    const players: AuditPlayerRecord[] = engine.players.map((p) => {
      const seat = p.seatIndex;
      const slot = rotated[seat];
      const tr = trackers.get(p.playerId)!;
      const snap = peakBoards.get(p.playerId) ?? { activeTraits: [], boardUnits: [], benchThreeStars: 0 };
      const archetypeV2 = classifyPlayerArchetypeV2({
        placement: p.placement,
        finalLevel: p.level,
        boardUnits: snap.boardUnits,
        activeTraits: snap.activeTraits,
        timeline: tr.timeline,
      });
      return {
        contestantId: slot.kind === 'external' ? slot.spec.id : slot.bot.meta.id,
        contestantName: slot.kind === 'external' ? slot.spec.name : `${slot.bot.meta.code} ${slot.bot.meta.name}`,
        seatIndex: seat,
        placement: p.placement,
        elimRound: p.eliminatedRound ?? engine.roundIndex,
        elimStage: tr.elimStage,
        finalLevel: p.level,
        finalGold: p.gold,
        rollGold: p.totalGoldRolled,
        xpGold: p.totalGoldLeveled,
        auctionSpent: p.totalAuctionSpent,
        auctionWins: p.auctionWins,
        acceptedActions: tr.acceptedActions,
        rejectedActions: tr.rejectedActions,
        rejectedByReason: tr.rejectedByReason,
        planningRounds: tr.planningRounds,
        budgetUsedTotal: tr.budgetUsedTotal,
        fallbacks: tr.fallbacks,
        timeouts: tr.timeouts,
        avgDecisionMs: tr.decisionCount > 0 ? tr.decisionMsSum / tr.decisionCount : 0,
        decisionMsSamples: tr.decisionMsSamples,
        augments: [...p.augments],
        activeTraits: snap.activeTraits,
        boardUnits: snap.boardUnits,
        benchThreeStars: snap.benchThreeStars,
        archetypeV2,
      };
    });

    return {
      gameIndex,
      seed,
      rounds: engine.roundIndex,
      stageReached: engine.stage,
      poolConserved: engine.pool.verifyConservation(engine.players).ok,
      ledgerConserved: engine.players.every((p) => verifyLedgerIntegrity(p).ok),
      pvpCombats,
      lateHeroPerf,
      players,
    };
  } finally {
    for (const ch of channels.values()) ch.close();
  }
}

async function runPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = nextIdx++;
      if (i >= items.length) break;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  const args = parseArgs();

  if (args.combine) {
    const jsonFiles = args.combine.split(',').map((s) => s.trim()).filter(Boolean);
    const suites = jsonFiles.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as BalanceAuditSummary);
    const outMd = args.outMd ?? path.resolve(process.cwd(), 'reports/BALANCE_AUDIT_V032.md');
    fs.mkdirSync(path.dirname(outMd), { recursive: true });
    fs.writeFileSync(outMd, renderCombinedBalanceMarkdown(suites), 'utf8');
    console.log(`[combine] Wrote unified balance report -> ${outMd}`);
    return;
  }

  // Shard worker mode for Built-in or Mirror CPU fanout
  if (args.shard === 'true') {
    const start = Number(args.start ?? 0);
    const end = Number(args.end ?? 10);
    const baseSeed = Number(args.seed ?? 20261226);
    const shardMode = (args.shardMode ?? 'builtin') as 'builtin' | 'mirror';
    const shardOut = args.shardOut!;
    const out: AuditMatchRecord[] = [];
    for (let i = start; i < end; i++) {
      out.push(runBuiltinAuditMatch(i, baseSeed, shardMode));
    }
    fs.writeFileSync(shardOut, JSON.stringify(out), 'utf8');
    return;
  }

  const mode = (args.mode ?? 'builtin') as 'builtin' | 'mirror' | 'external';
  const mixed = args.mixed === 'true';
  if (mixed && mode !== 'external') throw Error('--mixed requires --mode external');
  const games = Math.max(1, Number(args.games ?? (mode === 'external' ? 100 : 400)));
  const baseSeed = Number(args.seed ?? 20261226);
  const suiteName =
    args.name ??
    (mixed ? '四家外部 AI 与追三、羁绊、节奏、速八各一席混合验证' : mode === 'mirror'
      ? '8 副本镜像座位公平性检验 (BaselineBalancedBot)'
      : mode === 'builtin'
        ? '内置 8 人格 AI 生态体检 (V0.4.0)'
        : '冻结 4 强外部 AI 同场回归验证 (V0.4.0)');
  const outJson = args.outJson ?? path.resolve(process.cwd(), `reports/balance_audit_${mode}_${games}.json`);
  const outMd = args.outMd ?? outJson.replace(/\.json$/i, '.md');
  fs.mkdirSync(path.dirname(outJson), { recursive: true });

  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const matches: AuditMatchRecord[] = [];
  let failedGames = 0;
  let retriedGames = 0;
  const entrantsMeta: ReproducibilityMetadata['entrantsMeta'] = [];

  if (mode === 'builtin' || mode === 'mirror') {
    if (mode === 'mirror') {
      entrantsMeta.push({ id: BASELINE_BALANCED_BOT.meta.id, name: BASELINE_BALANCED_BOT.meta.name, kind: 'builtin' });
    } else {
      for (const b of EIGHT_ARENA_BOTS) {
        entrantsMeta.push({ id: b.meta.id, name: `${b.meta.code} ${b.meta.name}`, kind: 'builtin' });
      }
    }
    const workers = Math.max(1, Math.min(Number(args.workers ?? Math.max(1, os.cpus().length - 2)), games));
    console.log(`[balanceAudit] Starting ${mode.toUpperCase()} suite: ${games} games across ${workers} workers (seed=${baseSeed})`);
    if (workers === 1 || games <= 8) {
      for (let i = 0; i < games; i++) matches.push(runBuiltinAuditMatch(i, baseSeed, mode));
    } else {
      const tmpDir = path.join(path.dirname(outJson), `.tmp_audit_${mode}_${baseSeed}`);
      fs.mkdirSync(tmpDir, { recursive: true });
      const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
      const selfScript = fileURLToPath(import.meta.url);
      const chunkSize = Math.ceil(games / workers);
      const promises: Promise<string>[] = [];
      for (let w = 0; w < workers; w++) {
        const start = w * chunkSize;
        const end = Math.min(games, start + chunkSize);
        if (start >= end) break;
        const shardFile = path.join(tmpDir, `shard_${w}.json`);
        promises.push(
          new Promise((resolve, reject) => {
            const child = spawn(
              process.execPath,
              [tsxCli, selfScript, '--shard', 'true', '--shardMode', mode, '--start', String(start), '--end', String(end), '--seed', String(baseSeed), '--shardOut', shardFile],
              { stdio: ['ignore', 'inherit', 'inherit'] }
            );
            child.on('exit', (code) => {
              if (code === 0) resolve(shardFile);
              else reject(new Error(`${mode} audit shard ${w} exited with ${code}`));
            });
          })
        );
      }
      const shardFiles = await Promise.all(promises);
      for (const f of shardFiles) {
        const chunk = JSON.parse(fs.readFileSync(f, 'utf8')) as AuditMatchRecord[];
        matches.push(...chunk);
        fs.unlinkSync(f);
      }
      try { fs.rmdirSync(tmpDir); } catch { /* ignore */ }
    }
  } else {
    const rawEntrants = args.entrants ?? '';
    const rawPairs = rawEntrants
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const entrants: EntrantSpec[] = [];
    for (const pair of rawPairs) {
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const name = pair.slice(0, eq).trim();
        const entryPath = pair.slice(eq + 1).trim();
        if (!name || /^(?:ai|bot|guest|player|seat|p|agent|test|demo|unnamed)?[-_\s#]*\d+$/i.test(name)) {
          throw new Error(`外部策略名称 "${name}" 不能是纯编号或占位代号，请提供正式策略名称`);
        }
        entrants.push({ id: name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '_'), name, entryPath });
      } else {
        const resolvedPath = path.resolve(pair);
        const mod = await import(pathToFileURL(resolvedPath).href);
        const bot = mod?.default;
        const metaName = typeof bot?.meta?.name === 'string' ? bot.meta.name.trim() : '';
        if (!metaName || /^(?:ai|bot|guest|player|seat|p|agent|test|demo|unnamed)?[-_\s#]*\d+$/i.test(metaName)) {
          throw new Error(`外部策略 ${pair} 必须在 meta.name 中声明正式策略名称（不能使用纯编号或匿名）`);
        }
        const metaId =
          typeof bot?.meta?.id === 'string' && bot.meta.id.trim()
            ? bot.meta.id.trim()
            : metaName.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '_');
        entrants.push({ id: metaId, name: metaName, entryPath: pair });
      }
    }
    if (entrants.length === 0) {
      throw new Error('--entrants is required in external mode (format: Name1=path1,Name2=path2,...)');
    }
    if (entrants.length > 8 || (mixed && entrants.length !== 4)) throw Error('Expected 1–8 entrants, exactly four in mixed mode');
    if (mixed) {
      for (const { meta } of MIXED_BOTS) entrantsMeta.push({ id: meta.id, name: meta.name, kind: 'builtin' });
    }
    for (const e of entrants) {
      entrantsMeta.push({
        id: e.id,
        name: e.name,
        kind: 'external',
        entryFileSha256: sha256File(path.resolve(e.entryPath)),
      });
    }
    const concurrency = Math.max(1, Math.min(Number(args.workers ?? 8), games));
    const workerScript = path.resolve(process.cwd(), 'competitors/worker.mjs');
    console.log(
      `[balanceAudit] Starting EXTERNAL suite: ${games} games, ${entrants.length} entrants (${entrants.map((e) => e.name).join(' vs ')}), concurrency=${concurrency}, seed=${baseSeed}`
    );

    let doneCount = 0;
    const indices = Array.from({ length: games }, (_, i) => i);
    const results = await runPool(indices, concurrency, async (gIdx) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const rec = await runExternalAuditMatch(gIdx, baseSeed, entrants, workerScript, mixed);
          if (attempt > 0) retriedGames++;
          doneCount++;
          if (doneCount % 10 === 0 || doneCount === games) {
            const el = ((performance.now() - t0) / 1000).toFixed(1);
            console.log(`[balanceAudit] Progress: ${doneCount}/${games} (${el}s elapsed)`);
          }
          return rec;
        } catch (err) {
          if (attempt === 1) {
            failedGames++;
            doneCount++;
            console.error(`[balanceAudit] Game ${gIdx} failed after retry:`, (err as Error).message);
            return null;
          }
        }
      }
      return null;
    });
    for (const r of results) {
      if (r) matches.push(r);
    }
  }

  const finishedAt = new Date().toISOString();
  const elapsedSec = (performance.now() - t0) / 1000;
  const rulesConfigPath = path.resolve(process.cwd(), 'configs/season1_rules.json');
  const reproducibility: ReproducibilityMetadata = {
    gameVersion: SEASON1_RULES.gameVersion,
    rulesVersion: SEASON1_RULES.rulesVersion,
    gitCommit: resolveGitCommit(args.commit),
    rulesConfigSha256: sha256File(rulesConfigPath),
    sourceArchiveSha256: args.sourceArchive ? sha256File(path.resolve(args.sourceArchive)) : undefined,
    baseSeed,
    seedFormula: 'baseSeed + gameIndex * 7919',
    seatRotationPolicy: 'slot = (seat + gameIndex) % 8',
    startedAt,
    finishedAt,
    hostEnv: {
      nodeVersion: process.version,
      platform: `${process.platform}-${process.arch}`,
      cpuCount: os.cpus().length,
      hostname: os.hostname(),
    },
    entrantsMeta,
    plannedGames: games,
    completedGames: matches.length,
    failedGames,
    retriedGames,
  };

  const summary = aggregateBalanceAudit({
    suiteName,
    mode,
    reproducibility,
    matches,
    failedGames,
    elapsedSec,
  });

  fs.writeFileSync(outJson, JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(outMd, renderCombinedBalanceMarkdown([summary]), 'utf8');
  console.log(
    `[balanceAudit] Completed ${summary.games}/${games} games in ${summary.elapsedSec}s | commit=${summary.gitCommit} | pool=${summary.poolConservationRatePct}% | ledger=${summary.ledgerConservationRatePct}% | rejected=${summary.actionHygiene.totalRejected}`
  );
  console.log(
    `[balanceAudit] Five-cost separation (Winners): BoardHas5=${summary.archetypeV2.fiveCostSeparation.winnersHasFiveCostPct}% | Real5Carry=${summary.archetypeV2.fiveCostSeparation.winnersFiveCostPrimaryCarryPct}% | SplashOnly=${summary.archetypeV2.fiveCostSeparation.winnersFiveCostSplashOnlyPct}% | LegacyFiveCap=${summary.archetypeEcology.fiveCostCapWinSharePct}%`
  );
  console.log(`[balanceAudit] Saved JSON -> ${outJson}`);
  console.log(`[balanceAudit] Saved MD   -> ${outMd}`);
  if (matches.length !== games || matches.some((m) => !m.poolConserved || !m.ledgerConserved ||
      m.players.map((p) => p.placement).sort().join() !== '1,2,3,4,5,6,7,8')) {
    throw Error('Incomplete sample, conservation failure, or invalid standings');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
