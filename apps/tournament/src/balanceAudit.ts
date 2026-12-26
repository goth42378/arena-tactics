import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SeededRng, deriveSeed } from '@arena/shared';
import { CHAMPION_BY_ID, SEASON1_RULES, getActiveBreakpoint } from '@arena/content';
import { MatchEngine } from '@arena/game-core';
import {
  createBotStats,
  executeBotAuctionBid,
  executeBotAugment,
  executeBotPlanning,
  runAiTurnsForCurrentPhase,
} from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS, SEVEN_AI_OPPONENTS } from '@arena/bots';
import {
  AuditMatchRecord,
  AuditPlayerRecord,
  BalanceAuditSummary,
  CombatDurationSample,
  HeroCombatPerfSample,
  PlayerBoardUnitRec,
  aggregateBalanceAudit,
  renderCombinedBalanceMarkdown,
} from './balanceAuditTypes';

// Import public ArenaBot v1 referee boundary utilities (never touch private entrant files)
// @ts-ignore JS module without d.ts
import { viewV1 } from '../../../competitors/contract.mjs';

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

function getGitCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

interface PeakBoardSnap {
  activeTraits: Array<{ traitId: string; count: number; breakpoint: number }>;
  boardUnits: PlayerBoardUnitRec[];
  benchThreeStars: number;
}

function capturePeakBoards(engine: MatchEngine, peakMap: Map<string, PeakBoardSnap>): void {
  for (const p of engine.getAlivePlayers()) {
    const activeTraits: Array<{ traitId: string; count: number; breakpoint: number }> = [];
    for (const [tid, cnt] of Object.entries(p.activeTraits)) {
      const bp = getActiveBreakpoint(tid as any, cnt);
      if (bp) {
        activeTraits.push({ traitId: tid, count: cnt, breakpoint: bp.count });
      }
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

function collectRoundCombatTelemetry(
  engine: MatchEngine,
  pvpCombats: CombatDurationSample[],
  lateHeroPerf: HeroCombatPerfSample[]
): void {
  const stage = engine.stage;
  const stageBucket = getStageBucket(stage);
  for (const pair of engine.lastCombatPairings) {
    if (pair.isPve) continue;
    const res = pair.result;
    pvpCombats.push({
      stageBucket,
      durationSec: res.durationSec,
      overtime: res.reachedOvertime,
      isTie: res.winner === 'tie',
    });
    if (stage >= 4) {
      for (const u of res.unitStats) {
        if (u.isSummon || !CHAMPION_BY_ID[u.championId]) continue;
        lateHeroPerf.push({
          championId: u.championId,
          damageDealt: u.damageDealt,
          damageTaken: u.damageTaken,
          healingShield: u.healingDone + u.shieldingDone,
          casts: u.castCount,
          survived: u.survived,
        });
      }
    }
  }
}

// ==================== Built-In 8-Bot Match ====================
function runBuiltinAuditMatch(gameIndex: number, baseSeed: number): AuditMatchRecord {
  const seed = baseSeed + gameIndex * 7919;
  const rotatedBots = EIGHT_ARENA_BOTS.map((_, seat) => EIGHT_ARENA_BOTS[(seat + gameIndex) % EIGHT_ARENA_BOTS.length]);

  const engine = new MatchEngine({
    matchId: `audit_bi_${gameIndex}`,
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
  const peakBoards = new Map<string, PeakBoardSnap>();
  const pvpCombats: CombatDurationSample[] = [];
  const lateHeroPerf: HeroCombatPerfSample[] = [];

  let guard = 0;
  while (!engine.isFinished() && guard < 140) {
    guard++;
    runAiTurnsForCurrentPhase(engine, botMap, aiRng, statsMap);
    capturePeakBoards(engine, peakBoards);

    if (engine.phase === 'augment_select') {
      engine.resolveAugmentPhase();
    } else if (engine.phase === 'auction') {
      engine.resolveAuctionPhase();
    } else {
      engine.resolveCombatPhase();
      collectRoundCombatTelemetry(engine, pvpCombats, lateHeroPerf);
    }
  }

  const players: AuditPlayerRecord[] = engine.players.map((p) => {
    const st = statsMap.get(p.playerId)!;
    const snap = peakBoards.get(p.playerId) ?? { activeTraits: [], boardUnits: [], benchThreeStars: 0 };
    const botMeta = botMap.get(p.playerId)!.meta;
    return {
      contestantId: p.botId,
      contestantName: `${botMeta.code} ${botMeta.name}`,
      seatIndex: p.seatIndex,
      placement: p.placement,
      elimRound: p.eliminatedRound ?? engine.roundIndex,
      finalLevel: p.level,
      finalGold: p.gold,
      rollGold: p.totalGoldRolled,
      xpGold: p.totalGoldLeveled,
      auctionSpent: p.totalAuctionSpent,
      auctionWins: p.auctionWins,
      rejectedActions: st.illegalAttempts,
      avgDecisionMs: st.decisions > 0 ? st.totalDecisionMs / st.decisions : 0,
      augments: [...p.augments],
      activeTraits: snap.activeTraits,
      boardUnits: snap.boardUnits,
      benchThreeStars: snap.benchThreeStars,
    };
  });

  return {
    gameIndex,
    seed,
    rounds: engine.roundIndex,
    stageReached: engine.stage,
    poolConserved: engine.pool.verifyConservation(engine.players).ok,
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
      try {
        child.stdin?.destroy();
      } catch {
        // ignore
      }
      try {
        child.kill();
      } catch {
        // ignore
      }
    },
  };
}

const ACTION_SCHEMA: Record<string, string> = {
  BUY_SHOP: 'slotIndex',
  REFRESH_SHOP: '',
  TOGGLE_LOCK_SHOP: '',
  BUY_XP: '',
  SELL_UNIT: 'instanceId',
  MOVE_TO_BOARD: 'instanceId row col',
  MOVE_TO_BENCH: 'instanceId benchSlot',
  SWAP_UNITS: 'instanceIdA instanceIdB',
  EQUIP_ITEM: 'itemIndex targetInstanceId',
  COMBINE_ITEMS: 'itemIndexA itemIndexB',
  USE_CONSUMABLE: 'itemIndex targetInstanceId',
  SET_CONSTRUCT: 'constructType row col',
  REDEEM_MERCHANT: 'tier choiceId',
};

function sanitizeExternalAction(a: any): any | null {
  if (typeof a?.type !== 'string' || !Object.hasOwn(ACTION_SCHEMA, a.type)) return null;
  const out: Record<string, any> = { type: a.type };
  for (const k of ACTION_SCHEMA[a.type].split(' ').filter(Boolean)) {
    const v = a[k];
    if (v === undefined && (k === 'benchSlot' || k === 'choiceId')) continue;
    if (k === 'constructType') {
      if (!['heavy_bastion', 'auto_turret', 'energy_nexus'].includes(v)) return null;
    } else if (/id/i.test(k)) {
      if (typeof v !== 'string' || v.length > 160) return null;
    } else if (!Number.isSafeInteger(v) || v < 0 || v > 1000) {
      return null;
    }
    out[k] = v;
  }
  return out;
}

interface EntrantSpec {
  id: string;
  name: string;
  entryPath: string;
}

async function runExternalAuditMatch(
  gameIndex: number,
  baseSeed: number,
  entrants: EntrantSpec[],
  workerScriptPath: string
): Promise<AuditMatchRecord> {
  const seed = baseSeed + gameIndex * 7919;
  const agentSeed = deriveSeed(seed, 'external_agents');

  // Fill 8 seats evenly across entrants (e.g., 4 entrants -> 2 seats each; if < 4, fill remaining with built-in AI)
  const slots: Array<{ kind: 'external'; spec: EntrantSpec; copyIdx: number } | { kind: 'builtin'; bot: (typeof SEVEN_AI_OPPONENTS)[number] }> = [];
  if (entrants.length === 4 || entrants.length === 2 || entrants.length === 8) {
    const copies = 8 / entrants.length;
    for (let c = 0; c < copies; c++) {
      for (const spec of entrants) {
        slots.push({ kind: 'external', spec, copyIdx: c });
      }
    }
  } else {
    for (const spec of entrants) slots.push({ kind: 'external', spec, copyIdx: 0 });
    let bi = 0;
    while (slots.length < 8) {
      slots.push({ kind: 'builtin', bot: SEVEN_AI_OPPONENTS[bi % SEVEN_AI_OPPONENTS.length] });
      bi++;
    }
  }

  // Rotate seats cleanly per gameIndex
  const rotated = slots.map((_, seat) => slots[(seat + gameIndex) % 8]);
  const channels = new Map<number, IpcChannel>();
  const rejectedBySeat = new Array(8).fill(0);
  const decisionMsSumBySeat = new Array(8).fill(0);
  const decisionCountBySeat = new Array(8).fill(0);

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

    const orderRng = new SeededRng(deriveSeed(seed, 'order'));
    const peakBoards = new Map<string, PeakBoardSnap>();
    const pvpCombats: CombatDurationSample[] = [];
    const lateHeroPerf: HeroCombatPerfSample[] = [];

    for (let phase = 0; !engine.isFinished(); phase++) {
      if (phase >= 140) throw new Error('Match phase guard exceeded');
      for (const p of orderRng.shuffle(engine.getAlivePlayers())) {
        const seat = p.seatIndex;
        const slot = rotated[seat];
        const pid = p.playerId;
        if (engine.phase === 'augment_select' && !p.pendingAugmentChoices) continue;
        if (!['planning', 'auction', 'augment_select'].includes(engine.phase)) continue;

        const rnd = deriveSeed(agentSeed, phase, seat);
        if (slot.kind === 'external') {
          const peer = channels.get(seat)!;
          const t0 = performance.now();
          let obs = viewV1(engine.getObservation(pid));
          let left = 48;
          let msg = await peer.ask({ obs, left, random: rnd });
          if (obs.phase === 'augment_select') {
            if (!obs.self.pendingAugmentChoices?.includes(msg.augmentId) || !engine.applyAction(pid, { type: 'CHOOSE_AUGMENT', augmentId: msg.augmentId }).ok) {
              throw new Error(`Invalid augment from ${slot.spec.name}`);
            }
          } else if (obs.phase === 'auction') {
            const { lotIndex, amount } = msg;
            const maxSpend = obs.self.gold + (obs.auctionVouchers?.[pid] ?? 0);
            if (
              !(lotIndex === null || (Number.isSafeInteger(lotIndex) && lotIndex >= 0 && lotIndex < (obs.auctionLots?.length ?? 0))) ||
              !Number.isSafeInteger(amount) ||
              amount < 0 ||
              amount > maxSpend ||
              !engine.applyAction(pid, { type: 'SUBMIT_AUCTION_BID', lotIndex, amount }).ok
            ) {
              throw new Error(`Invalid auction bid from ${slot.spec.name}`);
            }
          } else {
            while (msg.done !== true) {
              if (!left) throw new Error(`Action limit exceeded by ${slot.spec.name}`);
              const act = sanitizeExternalAction(msg.action);
              const ok = !!act && engine.applyAction(pid, act).ok;
              if (!ok) rejectedBySeat[seat]++;
              msg = await peer.ask({ obs: viewV1(engine.getObservation(pid)), ok, left: --left });
            }
            engine.applyAction(pid, { type: 'SET_READY', ready: true });
          }
          decisionMsSumBySeat[seat] += performance.now() - t0;
          decisionCountBySeat[seat]++;
        } else {
          const t0 = performance.now();
          const fn = {
            planning: executeBotPlanning,
            auction: executeBotAuctionBid,
            augment_select: executeBotAugment,
          }[engine.phase as 'planning' | 'auction' | 'augment_select'];
          fn(engine, pid, slot.bot, new SeededRng(rnd));
          decisionMsSumBySeat[seat] += performance.now() - t0;
          decisionCountBySeat[seat]++;
        }
      }

      capturePeakBoards(engine, peakBoards);
      if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else {
        engine.resolveCombatPhase();
        collectRoundCombatTelemetry(engine, pvpCombats, lateHeroPerf);
      }
    }

    const players: AuditPlayerRecord[] = engine.players.map((p) => {
      const seat = p.seatIndex;
      const slot = rotated[seat];
      const snap = peakBoards.get(p.playerId) ?? { activeTraits: [], boardUnits: [], benchThreeStars: 0 };
      return {
        contestantId: slot.kind === 'external' ? slot.spec.id : slot.bot.meta.id,
        contestantName: slot.kind === 'external' ? slot.spec.name : `${slot.bot.meta.code} ${slot.bot.meta.name}`,
        seatIndex: seat,
        placement: p.placement,
        elimRound: p.eliminatedRound ?? engine.roundIndex,
        finalLevel: p.level,
        finalGold: p.gold,
        rollGold: p.totalGoldRolled,
        xpGold: p.totalGoldLeveled,
        auctionSpent: p.totalAuctionSpent,
        auctionWins: p.auctionWins,
        rejectedActions: rejectedBySeat[seat],
        avgDecisionMs: decisionCountBySeat[seat] > 0 ? decisionMsSumBySeat[seat] / decisionCountBySeat[seat] : 0,
        augments: [...p.augments],
        activeTraits: snap.activeTraits,
        boardUnits: snap.boardUnits,
        benchThreeStars: snap.benchThreeStars,
      };
    });

    return {
      gameIndex,
      seed,
      rounds: engine.roundIndex,
      stageReached: engine.stage,
      poolConserved: engine.pool.verifyConservation(engine.players).ok,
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

  // Mode 0: Combine multiple JSON summaries into a unified Markdown report
  if (args.combine) {
    const jsonFiles = args.combine.split(',').map((s) => s.trim()).filter(Boolean);
    const suites = jsonFiles.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as BalanceAuditSummary);
    const outMd = args.outMd ?? path.resolve(process.cwd(), 'reports/BALANCE_AUDIT_V03.md');
    fs.mkdirSync(path.dirname(outMd), { recursive: true });
    fs.writeFileSync(outMd, renderCombinedBalanceMarkdown(suites), 'utf8');
    console.log(`[combine] Wrote unified balance report -> ${outMd}`);
    return;
  }

  // Shard worker mode for Built-in CPU fanout
  if (args.shard === 'true') {
    const start = Number(args.start ?? 0);
    const end = Number(args.end ?? 10);
    const baseSeed = Number(args.seed ?? 20261226);
    const shardOut = args.shardOut!;
    const out: AuditMatchRecord[] = [];
    for (let i = start; i < end; i++) {
      out.push(runBuiltinAuditMatch(i, baseSeed));
    }
    fs.writeFileSync(shardOut, JSON.stringify(out), 'utf8');
    return;
  }

  const mode = (args.mode ?? 'builtin') as 'builtin' | 'external';
  const games = Math.max(1, Number(args.games ?? (mode === 'builtin' ? 400 : 100)));
  const baseSeed = Number(args.seed ?? 20261226);
  const suiteName =
    args.name ?? (mode === 'builtin' ? '内置 8 人格 AI 生态体检' : '高分段 4 强外部 AI 混战压力测试');
  const outJson = args.outJson ?? path.resolve(process.cwd(), `reports/balance_audit_${mode}_${games}.json`);
  const outMd = args.outMd ?? outJson.replace(/\.json$/i, '.md');
  fs.mkdirSync(path.dirname(outJson), { recursive: true });

  const t0 = performance.now();
  const matches: AuditMatchRecord[] = [];
  let failedGames = 0;

  if (mode === 'builtin') {
    const workers = Math.max(1, Math.min(Number(args.workers ?? Math.max(1, os.cpus().length - 2)), games));
    console.log(`[balanceAudit] Starting BUILT-IN suite: ${games} games across ${workers} workers (seed=${baseSeed})`);
    if (workers === 1 || games <= 8) {
      for (let i = 0; i < games; i++) matches.push(runBuiltinAuditMatch(i, baseSeed));
    } else {
      const tmpDir = path.join(path.dirname(outJson), `.tmp_audit_${baseSeed}`);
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
              [tsxCli, selfScript, '--shard', 'true', '--start', String(start), '--end', String(end), '--seed', String(baseSeed), '--shardOut', shardFile],
              { stdio: ['ignore', 'inherit', 'inherit'] }
            );
            child.on('exit', (code) => {
              if (code === 0) resolve(shardFile);
              else reject(new Error(`Builtin audit shard ${w} exited with ${code}`));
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
      try {
        fs.rmdirSync(tmpDir);
      } catch {
        // ignore
      }
    }
  } else {
    const rawEntrants = args.entrants ?? '';
    const entrants: EntrantSpec[] = rawEntrants
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((pair, idx) => {
        const eq = pair.indexOf('=');
        if (eq > 0) {
          const name = pair.slice(0, eq).trim();
          const entryPath = pair.slice(eq + 1).trim();
          return { id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name, entryPath };
        }
        return { id: `guest_${idx + 1}`, name: `Guest_${idx + 1}`, entryPath: pair };
      });
    if (entrants.length === 0) {
      throw new Error('--entrants is required in external mode (format: Name1=path1,Name2=path2,...)');
    }
    const concurrency = Math.max(1, Math.min(Number(args.workers ?? 8), games));
    const workerScript = path.resolve(process.cwd(), 'competitors/worker.mjs');
    console.log(
      `[balanceAudit] Starting EXTERNAL suite: ${games} games, ${entrants.length} entrants (${entrants.map((e) => e.name).join(' vs ')}), concurrency=${concurrency}, seed=${baseSeed}`
    );

    let doneCount = 0;
    const indices = Array.from({ length: games }, (_, i) => i);
    const results = await runPool(indices, concurrency, async (gIdx) => {
      try {
        const rec = await runExternalAuditMatch(gIdx, baseSeed, entrants, workerScript);
        doneCount++;
        if (doneCount % 10 === 0 || doneCount === games) {
          const el = ((performance.now() - t0) / 1000).toFixed(1);
          console.log(`[balanceAudit] Progress: ${doneCount}/${games} (${el}s elapsed)`);
        }
        return rec;
      } catch (err) {
        failedGames++;
        doneCount++;
        console.error(`[balanceAudit] Game ${gIdx} failed:`, (err as Error).message);
        return null;
      }
    });
    for (const r of results) {
      if (r) matches.push(r);
    }
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  const summary = aggregateBalanceAudit({
    suiteName,
    mode,
    gameVersion: SEASON1_RULES.gameVersion,
    rulesVersion: SEASON1_RULES.rulesVersion,
    gitCommit: getGitCommit(),
    matches,
    failedGames,
    elapsedSec,
  });

  fs.writeFileSync(outJson, JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(outMd, renderCombinedBalanceMarkdown([summary]), 'utf8');
  console.log(`[balanceAudit] Completed ${summary.games}/${games} games in ${summary.elapsedSec}s.`);
  console.log(`[balanceAudit] Pool conservation: ${summary.poolConservationRatePct}% | OP flags: ${summary.watchlistOP.length} | Weak flags: ${summary.watchlistWeak.length}`);
  console.log(`[balanceAudit] Saved JSON -> ${outJson}`);
  console.log(`[balanceAudit] Saved MD   -> ${outMd}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
