/**
 * ArenaTacticsCommentary CLI — Batch / Headless Commentary, Dubbing & Video Export Runner.
 * Usage:
 *   npm run cli -- analyze [replay.json] [--style douququ|esports|pingshu|short_clip] [--host duo|solo]
 *   npm run cli -- dub [replay.json] [--cut highlights|full] [--bgm procedural|none]
 *   npm run cli -- export [replay.json] [--cut highlights|full] [--aspect 16:9|9:16] [--res 720p|1080p]
 *   npm run cli -- sim [--seed 20261231]
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  listAvailableReplays,
  loadReplayFileByPath,
  replayAndVerify,
  simulateNewArenaMatch,
} from './engine/matchLoader';
import { analyzeMatchIntelligence } from './engine/intelligence';
import { generateStudioScript, toUpstreamScriptJson } from './engine/scriptEngine';
import { synthesizeMasterAudio } from './engine/audioPipeline';
import { exportBroadcastVideo } from './engine/videoPipeline';
import { startStudioServer } from './server/index';
import type { CommentaryStyle, HostMode } from './shared/types';

function getArg(args: string[], flag: string, fallback?: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) return args[idx + 1];
  return fallback;
}

function resolveReplayPath(inputPath?: string): string {
  if (inputPath && fs.existsSync(inputPath)) return path.resolve(inputPath);
  const replays = listAvailableReplays();
  if (replays.length === 0) {
    throw new Error('未找到可用回放文件，请先运行 npm run sync:upstream 或 npm run cli -- sim');
  }
  return replays[0].filePath;
}

async function main(): Promise<void> {
  const [, , cmd = 'help', ...rest] = process.argv;
  const positional = rest.find((a) => !a.startsWith('--'));

  if (cmd === 'sim') {
    const seedStr = getArg(rest, '--seed');
    const { replay, filePath } = simulateNewArenaMatch({
      seed: seedStr ? Number(seedStr) : undefined,
      mode: 'competitive',
    });
    const champ = replay.finalStandings.find((s) => s.placement === 1);
    console.log(`[CLI] 模拟完成: ${replay.matchId} (seed=${replay.seed}) -> ${filePath}`);
    console.log(`[CLI] 冠军: ${champ?.name} | 总回合: ${replay.roundHashes.length}`);
    return;
  }

  if (cmd === 'analyze' || cmd === 'script') {
    const replayPath = resolveReplayPath(positional);
    const style = (getArg(rest, '--style', 'douququ') as CommentaryStyle) || 'douququ';
    const hostMode = (getArg(rest, '--host', 'duo') as HostMode) || 'duo';
    const replay = loadReplayFileByPath(replayPath);
    const verification = replayAndVerify(replay, true);
    const { dossier } = analyzeMatchIntelligence(replay, verification);
    const script = generateStudioScript(dossier, { style, hostMode });
    const upstream = toUpstreamScriptJson(script);

    console.log(`=== 战局情报摘要: ${dossier.matchId} ===`);
    console.log(`验证通过: ${dossier.verified} | 总回合: ${dossier.totalRounds} (${dossier.finalRoundKey})`);
    console.log(`冠军: ${dossier.champion.name} (${dossier.champion.finalComp} / ${dossier.champion.finalCarry})`);
    console.log(`高光回合 (${dossier.highlightRoundIndices.length}): ${dossier.highlightRoundIndices.join(', ')}`);
    console.log(`标题: ${script.matchTitle}`);
    console.log(`核心故事线:`);
    for (const a of dossier.storyArcs) console.log(`  - ${a.title}`);
    console.log(`趣味奖项:`);
    for (const aw of dossier.awards) console.log(`  ${aw.icon} ${aw.title}: ${aw.winnerName} — ${aw.roast}`);

    const outOut = getArg(rest, '--out');
    if (outOut) {
      fs.writeFileSync(outOut, JSON.stringify(script, null, 2), 'utf8');
      console.log(`[CLI] 已写入脚本: ${outOut}`);
    }
    const outUp = getArg(rest, '--out-upstream');
    if (outUp) {
      fs.writeFileSync(outUp, JSON.stringify(upstream, null, 2), 'utf8');
      console.log(`[CLI] 已导出上游兼容脚本: ${outUp}`);
    }
    return;
  }

  if (cmd === 'dub') {
    const replayPath = resolveReplayPath(positional);
    const style = (getArg(rest, '--style', 'short_clip') as CommentaryStyle) || 'short_clip';
    const hostMode = (getArg(rest, '--host', 'duo') as HostMode) || 'duo';
    const cutMode = (getArg(rest, '--cut', 'highlights') === 'full' ? 'full' : 'highlights') as 'full' | 'highlights';
    const bgmMode = (getArg(rest, '--bgm', 'procedural') as 'procedural' | 'none') || 'procedural';

    const replay = loadReplayFileByPath(replayPath);
    const verification = replayAndVerify(replay, true);
    const { dossier } = analyzeMatchIntelligence(replay, verification);
    const script = generateStudioScript(dossier, { style, hostMode });
    const manifest = await synthesizeMasterAudio(script, {
      cutMode,
      bgmMode,
      onProgress: (pct, msg) => console.log(`[DUB ${pct}%] ${msg}`),
    });
    console.log(`[CLI] 配音母带生成完成: ${manifest.clips.length} 句, 总时长 ${(manifest.totalDurationMs / 1000).toFixed(1)}s`);
    console.log(`      Master: ${manifest.masterAudioUrl}`);
    console.log(`      SRT:    ${manifest.srtUrl}`);
    console.log(`      ASS:    ${manifest.assUrl}`);
    return;
  }

  if (cmd === 'export') {
    const replayPath = resolveReplayPath(positional);
    const style = (getArg(rest, '--style', 'short_clip') as CommentaryStyle) || 'short_clip';
    const hostMode = (getArg(rest, '--host', 'duo') as HostMode) || 'duo';
    const cutMode = (getArg(rest, '--cut', 'highlights') === 'full' ? 'full' : 'highlights') as 'full' | 'highlights';
    const aspect = (getArg(rest, '--aspect', '16:9') === '9:16' ? '9:16' : '16:9') as '16:9' | '9:16';
    const resolution = (getArg(rest, '--res', '720p') === '1080p' ? '1080p' : '720p') as '720p' | '1080p';
    const fps = (getArg(rest, '--fps', '24') === '30' ? 30 : 24) as 24 | 30;

    const replay = loadReplayFileByPath(replayPath);
    const verification = replayAndVerify(replay, true);
    const { dossier } = analyzeMatchIntelligence(replay, verification);
    const script = generateStudioScript(dossier, { style, hostMode });

    const port = 4189;
    const srv = await startStudioServer(port);
    try {
      const result = await exportBroadcastVideo({
        serverBaseUrl: `http://127.0.0.1:${port}`,
        script,
        config: {
          aspect,
          resolution,
          cutMode,
          fps,
          burnSubtitles: true,
          includeBgm: true,
          bgmVolume: 0.16,
          showDanmaku: true,
          showWinProb: true,
          showHosts: true,
        },
        onProgress: (pct, msg) => console.log(`[EXPORT ${pct}%] ${msg}`),
      });
      console.log(`[CLI] MP4 导出成功: ${result.mp4Path} (${(result.sizeBytes / 1024 / 1024).toFixed(2)} MB)`);
      console.log(`[CLI] 封面 PNG: ${result.coverPath}`);
    } finally {
      srv.close();
    }
    return;
  }

  console.log(`ArenaTacticsCommentary CLI:
  npm run cli -- sim [--seed 20261231]
  npm run cli -- analyze [replay.json] [--style douququ|esports|pingshu|short_clip] [--host duo|solo] [--out script.json] [--out-upstream up.script.json]
  npm run cli -- dub [replay.json] [--style short_clip] [--cut highlights|full] [--bgm procedural|none]
  npm run cli -- export [replay.json] [--style short_clip] [--cut highlights|full] [--aspect 16:9|9:16] [--res 720p|1080p] [--fps 24|30]`);
}

main().catch((err) => {
  console.error('[CLI ERROR]', err);
  process.exit(1);
});
