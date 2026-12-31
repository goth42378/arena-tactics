import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type {
  AudioTimelineManifest,
  StudioBroadcastScript,
  VideoExportConfig,
  VideoExportResult,
} from '../shared/types';
import { OUTPUT_ROOT, PROJECT_ROOT, WORKSPACE_ROOT } from './matchLoader';
import { buildAssContent, getAudioWorkspaceDir, synthesizeMasterAudio } from './audioPipeline';

export function resolveResolution(
  aspect: '16:9' | '9:16',
  resolution: '720p' | '1080p'
): { width: number; height: number } {
  if (aspect === '9:16') {
    return resolution === '1080p' ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  return resolution === '1080p' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

export async function exportBroadcastVideo(params: {
  serverBaseUrl: string;
  script: StudioBroadcastScript;
  config: VideoExportConfig;
  existingAudio?: AudioTimelineManifest | null;
  customBgmPath?: string;
  onProgress?: (pct: number, message: string) => void;
}): Promise<VideoExportResult> {
  const { serverBaseUrl, script, config, onProgress } = params;
  const safeId = script.matchId.replace(/[^a-zA-Z0-9_-]/g, '_');

  // 1. Ensure matching mastered audio timeline exists
  let timeline = params.existingAudio;
  const expectedAudioDir = getAudioWorkspaceDir(script.matchId, config.cutMode);
  const expectedMaster = path.join(expectedAudioDir, 'master_mix.mp3');
  const expectedVoice = path.join(expectedAudioDir, 'voice_only.mp3');
  if (
    !timeline ||
    timeline.cutMode !== config.cutMode ||
    !fs.existsSync(config.includeBgm ? expectedMaster : expectedVoice)
  ) {
    onProgress?.(2, '正在为视频导出生成多轨神经配音与混音母带...');
    timeline = await synthesizeMasterAudio(script, {
      cutMode: config.cutMode,
      bgmMode: config.includeBgm ? (params.customBgmPath ? 'custom' : 'procedural') : 'none',
      customBgmPath: params.customBgmPath,
      bgmVolume: config.bgmVolume ?? 0.16,
      aspect: config.aspect,
      onProgress: (p, msg) => onProgress?.(Math.min(35, Math.round(p * 0.35)), msg),
    });
  }

  const { width, height } = resolveResolution(config.aspect, config.resolution);

  // Ensure ASS matches exact export resolution & aspect ratio
  const audioDir = getAudioWorkspaceDir(script.matchId, config.cutMode);
  const assFileName = config.aspect === '9:16' ? 'subtitles_9x16.ass' : 'subtitles.ass';
  const assPath = path.join(audioDir, assFileName);
  fs.writeFileSync(
    assPath,
    buildAssContent(timeline.clips, { width, height, aspect: config.aspect }),
    'utf8'
  );

  const jobId = `vid_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const outDir = path.join(OUTPUT_ROOT, safeId);
  fs.mkdirSync(outDir, { recursive: true });

  const tag = `${config.cutMode}_${config.aspect.replace(':', 'x')}_${config.resolution}`;
  const mp4FileName = `${safeId}_${tag}_${jobId}.mp4`;
  const coverFileName = `${safeId}_${tag}_${jobId}_cover.png`;
  const outMp4 = path.join(outDir, mp4FileName);
  const outCover = path.join(outDir, coverFileName);

  const audioPath = config.includeBgm
    ? path.join(audioDir, 'master_mix.mp3')
    : path.join(audioDir, 'voice_only.mp3');

  const query = new URLSearchParams({
    render: '1',
    matchId: script.matchId,
    cutMode: config.cutMode,
    aspect: config.aspect,
    showDanmaku: config.showDanmaku ? '1' : '0',
    showWinProb: config.showWinProb ? '1' : '0',
    showHosts: config.showHosts ? '1' : '0',
    burnSubtitles: config.burnSubtitles ? '1' : '0',
  });
  const stageUrl = `${serverBaseUrl.replace(/\/+$/, '')}/?${query.toString()}`;

  const specPath = path.join(WORKSPACE_ROOT, 'matches', safeId, `render_spec_${jobId}.json`);
  fs.mkdirSync(path.dirname(specPath), { recursive: true });
  fs.writeFileSync(
    specPath,
    JSON.stringify(
      {
        stageUrl,
        width,
        height,
        fps: config.fps,
        totalDurationMs: timeline.totalDurationMs,
        audioPath,
        assPath,
        burnSubtitles: config.burnSubtitles,
        outMp4,
        outCover,
      },
      null,
      2
    ),
    'utf8'
  );

  const pyScript = path.join(PROJECT_ROOT, 'scripts', 'render-video.py');
  await new Promise<void>((resolve, reject) => {
    const child = spawn('python', [pyScript, specPath], {
      cwd: PROJECT_ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const l of lines) {
        const m = l.match(/^PROGRESS\s+(\d+)\s+(.*)$/);
        if (m) {
          const mapped = 36 + Math.round((Number(m[1]) / 100) * 64);
          onProgress?.(Math.min(100, mapped), m[2].trim());
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`视频渲染进程退出码 ${code}: ${stderr.slice(-500)}`));
    });
  });

  const stat = fs.statSync(outMp4);
  const result: VideoExportResult = {
    jobId,
    matchId: script.matchId,
    mp4Url: `/output/${safeId}/${mp4FileName}`,
    mp4Path: outMp4,
    coverUrl: `/output/${safeId}/${coverFileName}`,
    coverPath: outCover,
    srtUrl: timeline.srtUrl,
    assUrl: timeline.assUrl,
    durationSec: Math.round((timeline.totalDurationMs / 1000) * 10) / 10,
    width,
    height,
    fps: config.fps,
    sizeBytes: stat.size,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(WORKSPACE_ROOT, 'matches', safeId, 'latest_video.json'),
    JSON.stringify(result, null, 2),
    'utf8'
  );
  return result;
}
