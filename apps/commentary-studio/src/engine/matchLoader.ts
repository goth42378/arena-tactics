import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SeededRng } from '@arena/shared';
import { MatchEngine, type MatchPlayerConfig } from '@arena/game-core';
import { runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import {
  exportMatchReplay,
  verifyAndReplayMatch,
  type MatchReplayFile,
  type ReplayVerificationResult,
} from '@arena/replay';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '../..');
export const UPSTREAM_ROOT = path.resolve(PROJECT_ROOT, '../..');
export const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, 'workspace');
export const OUTPUT_ROOT = path.resolve(PROJECT_ROOT, 'output');

export interface ReplayCatalogEntry {
  id: string;
  matchId: string;
  label: string;
  source: 'upstream' | 'workspace';
  filePath: string;
  createdAt: string;
  rounds: number;
  championName: string;
  sizeBytes: number;
}

export function ensureStudioDirs(): void {
  for (const dir of [
    WORKSPACE_ROOT,
    path.join(WORKSPACE_ROOT, 'replays'),
    path.join(WORKSPACE_ROOT, 'matches'),
    OUTPUT_ROOT,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function listAvailableReplays(): ReplayCatalogEntry[] {
  ensureStudioDirs();
  const entries: ReplayCatalogEntry[] = [];
  const scanDirs: Array<{ dir: string; source: 'upstream' | 'workspace' }> = [
    { dir: path.join(WORKSPACE_ROOT, 'replays'), source: 'workspace' },
    { dir: path.join(UPSTREAM_ROOT, 'replays'), source: 'upstream' },
  ];

  for (const { dir, source } of scanDirs) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.script.json'));
    for (const file of files) {
      const fullPath = path.join(dir, file);
      try {
        const stat = fs.statSync(fullPath);
        const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as Partial<MatchReplayFile>;
        if (!raw.matchId || !Array.isArray(raw.players) || !Array.isArray(raw.actions)) continue;
        const champ = raw.finalStandings?.find((s) => s.placement === 1)?.name ?? '未知冠军';
        entries.push({
          id: `${source}:${file}`,
          matchId: raw.matchId,
          label: file.replace(/\.json$/i, ''),
          source,
          filePath: fullPath,
          createdAt: raw.createdAt ?? stat.mtime.toISOString(),
          rounds: raw.roundHashes?.length ?? 0,
          championName: champ,
          sizeBytes: stat.size,
        });
      } catch {
        // Ignore non-replay JSON files
      }
    }
  }

  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function loadReplayFileByPath(filePath: string): MatchReplayFile {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw) as MatchReplayFile;
  if (!parsed || !parsed.matchId || !Array.isArray(parsed.players) || !Array.isArray(parsed.actions)) {
    throw new Error(`无效的《弈境：封神西游》回放文件：${filePath}`);
  }
  return parsed;
}

export function saveUploadedReplay(filename: string, replay: MatchReplayFile): string {
  ensureStudioDirs();
  const safeBase = filename
    .replace(/\.json$/i, '')
    .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_')
    .slice(0, 64) || replay.matchId;
  const target = path.join(WORKSPACE_ROOT, 'replays', `${safeBase}.json`);
  fs.writeFileSync(target, JSON.stringify(replay), 'utf8');
  return target;
}

export function replayAndVerify(
  replay: MatchReplayFile,
  recordCombatEvents = true
): ReplayVerificationResult {
  return verifyAndReplayMatch(replay, recordCombatEvents);
}

export interface LiveMatchOptions {
  seed?: number;
  mode?: 'competitive' | 'casual';
  matchId?: string;
  customNames?: string[];
}

/**
 * Simulate a complete, rule-authoritative 8-AI Arena match live using the upstream V0.4.0 engine,
 * save the verified replay JSON into workspace/replays, and return both replay & full combat trace.
 */
export function simulateNewArenaMatch(options: LiveMatchOptions = {}): {
  replay: MatchReplayFile;
  verification: ReplayVerificationResult;
  filePath: string;
} {
  ensureStudioDirs();
  const seed = options.seed ?? Math.floor(10000000 + Math.random() * 89999999);
  const mode = options.mode ?? 'competitive';
  const matchId = options.matchId ?? `live_arena_${seed}`;

  const shuffledBots = [...EIGHT_ARENA_BOTS];
  const seatRng = new SeededRng(seed ^ 0x5f3759df);
  for (let i = shuffledBots.length - 1; i > 0; i--) {
    const j = Math.floor(seatRng.next() * (i + 1));
    [shuffledBots[i], shuffledBots[j]] = [shuffledBots[j], shuffledBots[i]];
  }

  const players: MatchPlayerConfig[] = shuffledBots.map((bot, idx) => ({
    playerId: `p${idx}`,
    name: options.customNames?.[idx] || bot.meta.name,
    isHuman: false,
    botId: bot.meta.id,
  }));

  const botsByPlayerId = new Map(shuffledBots.map((bot, idx) => [`p${idx}`, bot]));

  const engine = new MatchEngine({
    mode,
    matchId,
    seed,
    targetingMode: 'full_smart',
    recordCombatEvents: true,
    players,
  });

  const aiRng = new SeededRng(seed ^ 0x9e3779b9);
  let guard = 0;
  while (!engine.isFinished() && guard < 140) {
    guard++;
    if (engine.phase === 'augment_select') {
      runAiTurnsForCurrentPhase(engine, botsByPlayerId, aiRng);
      if (engine.phase === 'augment_select') {
        engine.resolveAugmentPhase();
      }
    }
    if (engine.phase === 'auction') {
      runAiTurnsForCurrentPhase(engine, botsByPlayerId, aiRng);
      engine.resolveAuctionPhase();
    } else if (engine.phase === 'planning') {
      runAiTurnsForCurrentPhase(engine, botsByPlayerId, aiRng);
      engine.resolveCombatPhase();
    }
  }

  const replay = exportMatchReplay(engine);
  const filePath = path.join(WORKSPACE_ROOT, 'replays', `${matchId}.json`);
  fs.writeFileSync(filePath, JSON.stringify(replay), 'utf8');
  const verification = verifyAndReplayMatch(replay, true);

  return { replay, verification, filePath };
}
