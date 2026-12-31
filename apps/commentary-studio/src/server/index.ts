import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type {
  AudioTimelineManifest,
  CommentaryStyle,
  HostMode,
  LlmSettings,
  MatchWorkspaceBundle,
  SpeakerConfig,
  StudioBroadcastScript,
  VideoExportConfig,
  VideoExportResult,
} from '../shared/types';
import type { MatchReplayFile } from '@arena/replay';
import {
  OUTPUT_ROOT,
  PROJECT_ROOT,
  UPSTREAM_ROOT,
  WORKSPACE_ROOT,
  ensureStudioDirs,
  listAvailableReplays,
  loadReplayFileByPath,
  replayAndVerify,
  saveUploadedReplay,
  simulateNewArenaMatch,
} from '../engine/matchLoader';
import { analyzeMatchIntelligence } from '../engine/intelligence';
import {
  EDGE_VOICE_CATALOG,
  generateStudioScript,
  toUpstreamScriptJson,
} from '../engine/scriptEngine';
import {
  LLM_PROVIDER_PRESETS,
  polishFullScriptWithLlm,
  regenerateSingleRoundWithLlm,
  testLlmConnection,
} from '../engine/llmPolisher';
import {
  auditionSingleLine,
  getAudioWorkspaceDir,
  synthesizeMasterAudio,
} from '../engine/audioPipeline';
import { exportBroadcastVideo } from '../engine/videoPipeline';

const PORT = Number(process.env.STUDIO_PORT || 4178);
const WEB_DIST_DIR = path.join(PROJECT_ROOT, 'dist', 'web');
const LOCAL_CONFIG_PATH = path.join(PROJECT_ROOT, 'studio.config.local.json');

interface AsyncJobState {
  jobId: string;
  kind: 'llm_polish' | 'audio_synth' | 'video_export';
  status: 'running' | 'done' | 'error';
  pct: number;
  message: string;
  result?: unknown;
  error?: string;
  updatedAt: number;
}

const matchCache = new Map<string, MatchWorkspaceBundle>();
const activeJobs = new Map<string, AsyncJobState>();

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.srt': 'text/plain; charset=utf-8',
  '.ass': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

function loadLocalLlmSettings(): LlmSettings {
  const defaults: LlmSettings = {
    enabled: false,
    providerId: 'deepseek',
    baseUrl: process.env.STUDIO_LLM_BASE_URL || 'https://api.deepseek.com/v1',
    model: process.env.STUDIO_LLM_MODEL || 'deepseek-chat',
    apiKey: process.env.STUDIO_LLM_API_KEY || '',
    temperature: 0.82,
    customPromptHint: '',
  };
  if (!fs.existsSync(LOCAL_CONFIG_PATH)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_CONFIG_PATH, 'utf8')) as { llm?: Partial<LlmSettings> };
    return { ...defaults, ...(parsed.llm ?? {}) };
  } catch {
    return defaults;
  }
}

function saveLocalLlmSettings(llm: LlmSettings): void {
  fs.writeFileSync(LOCAL_CONFIG_PATH, JSON.stringify({ llm }, null, 2), 'utf8');
}

function getMatchDir(matchId: string): string {
  const safeId = matchId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(WORKSPACE_ROOT, 'matches', safeId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function persistScript(script: StudioBroadcastScript): void {
  const dir = getMatchDir(script.matchId);
  fs.writeFileSync(path.join(dir, 'script.v2.json'), JSON.stringify(script, null, 2), 'utf8');
}

function loadPersistedScript(matchId: string): StudioBroadcastScript | null {
  const p = path.join(getMatchDir(matchId), 'script.v2.json');
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8')) as StudioBroadcastScript;
  } catch {
    return null;
  }
}

function loadPersistedAudio(matchId: string, cutMode?: 'full' | 'highlights'): AudioTimelineManifest | null {
  const modes: Array<'full' | 'highlights'> = cutMode ? [cutMode] : ['highlights', 'full'];
  for (const m of modes) {
    const p = path.join(getAudioWorkspaceDir(matchId, m), 'timeline.json');
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, 'utf8')) as AudioTimelineManifest;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function loadPersistedVideo(matchId: string): VideoExportResult | null {
  const p = path.join(getMatchDir(matchId), 'latest_video.json');
  if (!fs.existsSync(p)) return null;
  try {
    const res = JSON.parse(fs.readFileSync(p, 'utf8')) as VideoExportResult;
    if (res.mp4Path && fs.existsSync(res.mp4Path)) return res;
  } catch {
    // ignore
  }
  return null;
}

function loadOrBuildMatchBundle(
  replay: MatchReplayFile,
  sourceLabel: string,
  options: { style?: CommentaryStyle; hostMode?: HostMode; forceRegenScript?: boolean } = {}
): MatchWorkspaceBundle {
  const verification = replayAndVerify(replay, true);
  const { dossier, visuals } = analyzeMatchIntelligence(replay, verification);

  let script = options.forceRegenScript ? null : loadPersistedScript(dossier.matchId);
  if (!script || (options.style && script.style !== options.style) || (options.hostMode && script.hostMode !== options.hostMode)) {
    script = generateStudioScript(dossier, {
      style: options.style ?? script?.style ?? 'douququ',
      hostMode: options.hostMode ?? script?.hostMode ?? 'duo',
    });
    persistScript(script);
  }

  const audioTimeline = loadPersistedAudio(dossier.matchId);
  const latestVideo = loadPersistedVideo(dossier.matchId);

  const bundle: MatchWorkspaceBundle = {
    matchId: dossier.matchId,
    sourceLabel,
    dossier,
    visuals,
    script,
    audioTimeline,
    latestVideo,
  };
  matchCache.set(dossier.matchId, bundle);
  return bundle;
}

function findReplayByMatchIdOrCatalogId(idOrMatchId: string): { filePath: string; label: string } | null {
  const catalog = listAvailableReplays();
  const byCat = catalog.find((c) => c.id === idOrMatchId || c.matchId === idOrMatchId || c.label === idOrMatchId);
  if (byCat) return { filePath: byCat.filePath, label: byCat.label };
  return null;
}

function getOrLoadBundle(matchId: string): MatchWorkspaceBundle {
  const cached = matchCache.get(matchId);
  if (cached) return cached;
  const found = findReplayByMatchIdOrCatalogId(matchId);
  if (!found) throw new Error(`未找到对局：${matchId}`);
  const replay = loadReplayFileByPath(found.filePath);
  return loadOrBuildMatchBundle(replay, found.label);
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: http.IncomingMessage, limitBytes = 25 * 1024 * 1024): Promise<Record<string, unknown>> {
  let body = '';
  for await (const chunk of req) {
    body += chunk.toString('utf8');
    if (body.length > limitBytes) {
      throw new Error('请求体超出大小限制');
    }
  }
  if (!body.trim()) return {};
  return JSON.parse(body) as Record<string, unknown>;
}

function serveStaticFile(req: http.IncomingMessage, res: http.ServerResponse, rootDir: string, relPath: string): boolean {
  const cleanRel = decodeURIComponent(relPath).replace(/^\/+/, '');
  const resolved = path.resolve(rootDir, cleanRel);
  if (!resolved.startsWith(path.resolve(rootDir))) return false;
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) return false;

  const stat = fs.statSync(resolved);
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';

  // Support HTTP Range requests for smooth MP4 / MP3 seeking in browser!
  const range = req.headers.range;
  if (range && (ext === '.mp4' || ext === '.mp3' || ext === '.wav')) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': contentType,
      });
      fs.createReadStream(resolved, { start, end }).pipe(res);
      return true;
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
  });
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function createJob(kind: AsyncJobState['kind'], initialMessage: string): AsyncJobState {
  const jobId = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const job: AsyncJobState = {
    jobId,
    kind,
    status: 'running',
    pct: 1,
    message: initialMessage,
    updatedAt: Date.now(),
  };
  activeJobs.set(jobId, job);
  return job;
}

export function startStudioServer(port = PORT): Promise<http.Server> {
  ensureStudioDirs();

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const pathname = urlObj.pathname;

    // CORS for dev Vite proxy
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // Static workspace & output files (audio clips, master MP3, SRT/ASS, rendered MP4, cover PNG)
      if (pathname.startsWith('/workspace/')) {
        if (serveStaticFile(req, res, WORKSPACE_ROOT, pathname.slice('/workspace/'.length))) return;
        sendJson(res, 404, { error: 'Workspace file not found' });
        return;
      }
      if (pathname.startsWith('/output/')) {
        if (serveStaticFile(req, res, OUTPUT_ROOT, pathname.slice('/output/'.length))) return;
        sendJson(res, 404, { error: 'Output file not found' });
        return;
      }

      // === API ROUTES ===
      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          upstreamReady: fs.existsSync(path.join(UPSTREAM_ROOT, 'packages/replay/src/index.ts')),
          port,
        });
        return;
      }

      if (pathname === '/api/meta' && req.method === 'GET') {
        const llm = loadLocalLlmSettings();
        sendJson(res, 200, {
          replays: listAvailableReplays(),
          voices: EDGE_VOICE_CATALOG,
          llmPresets: LLM_PROVIDER_PRESETS,
          llmSettings: { ...llm, apiKey: llm.apiKey ? '***SET***' : '', hasApiKey: Boolean(llm.apiKey) },
        });
        return;
      }

      if (pathname === '/api/replays' && req.method === 'GET') {
        sendJson(res, 200, { replays: listAvailableReplays() });
        return;
      }

      // Load & analyze a replay by catalog id or matchId
      if (pathname === '/api/match/load' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = String(body.id || body.matchId || '');
        const found = findReplayByMatchIdOrCatalogId(id);
        if (!found) {
          sendJson(res, 404, { error: `找不到回放文件：${id}` });
          return;
        }
        const replay = loadReplayFileByPath(found.filePath);
        const bundle = loadOrBuildMatchBundle(replay, found.label, {
          style: body.style as CommentaryStyle | undefined,
          hostMode: body.hostMode as HostMode | undefined,
        });
        sendJson(res, 200, bundle);
        return;
      }

      // Fetch loaded bundle by matchId (used by /stage?render=1 Playwright renderer!)
      if (pathname.startsWith('/api/match/bundle/') && req.method === 'GET') {
        const matchId = decodeURIComponent(pathname.slice('/api/match/bundle/'.length));
        const cutMode = urlObj.searchParams.get('cutMode') as 'full' | 'highlights' | null;
        const bundle = getOrLoadBundle(matchId);
        if (cutMode) {
          const audio = loadPersistedAudio(matchId, cutMode);
          if (audio) bundle.audioTimeline = audio;
        }
        sendJson(res, 200, bundle);
        return;
      }

      // Upload custom replay JSON
      if (pathname === '/api/match/upload' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const filename = String(body.filename || 'uploaded_replay.json');
        const replay = body.replay as MatchReplayFile;
        if (!replay || !replay.matchId || !Array.isArray(replay.actions)) {
          sendJson(res, 400, { error: '上传文件不是有效的《弈境：封神西游》回放 JSON' });
          return;
        }
        saveUploadedReplay(filename, replay);
        const bundle = loadOrBuildMatchBundle(replay, filename.replace(/\.json$/i, ''), {
          style: body.style as CommentaryStyle | undefined,
          hostMode: body.hostMode as HostMode | undefined,
        });
        sendJson(res, 200, bundle);
        return;
      }

      // Simulate a fresh 8-AI Arena match live!
      if (pathname === '/api/match/simulate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const seed = body.seed ? Number(body.seed) : undefined;
        const mode = (body.mode === 'casual' ? 'casual' : 'competitive') as 'competitive' | 'casual';
        const { replay, verification } = simulateNewArenaMatch({ seed, mode });
        const { dossier, visuals } = analyzeMatchIntelligence(replay, verification);
        const script = generateStudioScript(dossier, {
          style: (body.style as CommentaryStyle) || 'douququ',
          hostMode: (body.hostMode as HostMode) || 'duo',
        });
        persistScript(script);
        const bundle: MatchWorkspaceBundle = {
          matchId: dossier.matchId,
          sourceLabel: `实时新局 #${replay.seed}`,
          dossier,
          visuals,
          script,
          audioTimeline: null,
          latestVideo: null,
        };
        matchCache.set(dossier.matchId, bundle);
        sendJson(res, 200, bundle);
        return;
      }

      // Regenerate local script (switch style or solo/duo host mode)
      if (pathname === '/api/script/generate' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const matchId = String(body.matchId || '');
        const bundle = getOrLoadBundle(matchId);
        const style = (body.style as CommentaryStyle) || bundle.script.style;
        const hostMode = (body.hostMode as HostMode) || bundle.script.hostMode;
        const script = generateStudioScript(bundle.dossier, {
          style,
          hostMode,
          hostsOverride: body.hostsOverride as Partial<StudioBroadcastScript['hosts']> | undefined,
        });
        persistScript(script);
        bundle.script = script;
        sendJson(res, 200, { script });
        return;
      }

      // Save user edits to script
      if (pathname === '/api/script/save' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const script = body.script as StudioBroadcastScript;
        if (!script?.matchId) {
          sendJson(res, 400, { error: '缺少脚本数据' });
          return;
        }
        const bundle = getOrLoadBundle(script.matchId);
        script.source = script.source === 'llm_polished' ? 'llm_polished' : 'user_edited';
        persistScript(script);
        bundle.script = script;
        sendJson(res, 200, { ok: true, script });
        return;
      }

      // Export upstream-compatible *.script.json
      if (pathname.startsWith('/api/script/export-upstream/') && req.method === 'GET') {
        const matchId = decodeURIComponent(pathname.slice('/api/script/export-upstream/'.length));
        const bundle = getOrLoadBundle(matchId);
        const upstreamScript = toUpstreamScriptJson(bundle.script);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${matchId}.script.json"`,
        });
        res.end(JSON.stringify(upstreamScript, null, 2));
        return;
      }

      // Save & test LLM settings
      if (pathname === '/api/llm/settings' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const prev = loadLocalLlmSettings();
        const incomingKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        const next: LlmSettings = {
          enabled: Boolean(body.enabled ?? true),
          providerId: String(body.providerId || prev.providerId),
          baseUrl: String(body.baseUrl || prev.baseUrl),
          model: String(body.model || prev.model),
          apiKey: incomingKey && incomingKey !== '***SET***' ? incomingKey : prev.apiKey,
          temperature: typeof body.temperature === 'number' ? body.temperature : prev.temperature,
          customPromptHint: typeof body.customPromptHint === 'string' ? body.customPromptHint : prev.customPromptHint,
        };
        saveLocalLlmSettings(next);
        sendJson(res, 200, {
          ok: true,
          llmSettings: { ...next, apiKey: next.apiKey ? '***SET***' : '', hasApiKey: Boolean(next.apiKey) },
        });
        return;
      }

      if (pathname === '/api/llm/test' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const saved = loadLocalLlmSettings();
        const incomingKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        const cfg: LlmSettings = {
          enabled: true,
          providerId: String(body.providerId || saved.providerId),
          baseUrl: String(body.baseUrl || saved.baseUrl),
          model: String(body.model || saved.model),
          apiKey: incomingKey && incomingKey !== '***SET***' ? incomingKey : saved.apiKey,
          temperature: typeof body.temperature === 'number' ? body.temperature : saved.temperature,
        };
        const result = await testLlmConnection(cfg);
        sendJson(res, 200, result);
        return;
      }

      // Async Job: Full LLM Polish
      if (pathname === '/api/script/polish-llm' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const matchId = String(body.matchId || '');
        const bundle = getOrLoadBundle(matchId);
        const cfg = loadLocalLlmSettings();
        if (body.llmConfig && typeof body.llmConfig === 'object') {
          const ov = body.llmConfig as Partial<LlmSettings>;
          Object.assign(cfg, ov, {
            apiKey: ov.apiKey && ov.apiKey !== '***SET***' ? ov.apiKey : cfg.apiKey,
          });
        }
        const job = createJob('llm_polish', '正在启动大模型全本润色...');
        void (async () => {
          try {
            const { script, polishedChunks, failedChunks } = await polishFullScriptWithLlm(
              bundle.dossier,
              bundle.script,
              cfg,
              (pct, msg) => {
                job.pct = pct;
                job.message = msg;
                job.updatedAt = Date.now();
              }
            );
            persistScript(script);
            bundle.script = script;
            job.status = 'done';
            job.pct = 100;
            job.message = `润色完成（成功 ${polishedChunks} 批，兜底 ${failedChunks} 批）`;
            job.result = { script, polishedChunks, failedChunks };
            job.updatedAt = Date.now();
          } catch (err) {
            job.status = 'error';
            job.error = err instanceof Error ? err.message : String(err);
            job.updatedAt = Date.now();
          }
        })();
        sendJson(res, 202, { jobId: job.jobId });
        return;
      }

      // Single-round LLM rewrite
      if (pathname === '/api/script/rewrite-round' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const matchId = String(body.matchId || '');
        const roundIndex = Number(body.roundIndex);
        const instruction = typeof body.instruction === 'string' ? body.instruction : '';
        const bundle = getOrLoadBundle(matchId);
        const cfg = loadLocalLlmSettings();
        const updatedRound = await regenerateSingleRoundWithLlm(
          bundle.dossier,
          bundle.script,
          roundIndex,
          cfg,
          instruction
        );
        bundle.script.rounds[roundIndex] = updatedRound;
        bundle.script.source = 'llm_polished';
        persistScript(bundle.script);
        sendJson(res, 200, { round: updatedRound, script: bundle.script });
        return;
      }

      // Single-line TTS Audition
      if (pathname === '/api/audio/audition' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const text = String(body.text || '');
        const speaker = body.speaker as SpeakerConfig;
        const emotion = String(body.emotion || 'hype');
        if (!text.trim() || !speaker?.voiceId) {
          sendJson(res, 400, { error: '缺少试听文本或音色配置' });
          return;
        }
        const preview = await auditionSingleLine({ text, speaker, emotion });
        sendJson(res, 200, preview);
        return;
      }

      // Async Job: Multi-Track TTS & Master Mix
      if (pathname === '/api/audio/synthesize' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const matchId = String(body.matchId || '');
        const bundle = getOrLoadBundle(matchId);
        const cutMode = (body.cutMode === 'highlights' ? 'highlights' : 'full') as 'full' | 'highlights';
        const bgmMode = (body.bgmMode || 'procedural') as 'procedural' | 'custom' | 'none';
        const bgmVolume = typeof body.bgmVolume === 'number' ? body.bgmVolume : 0.16;
        const force = Boolean(body.force);
        const job = createJob('audio_synth', '准备多轨神经语音合成...');

        void (async () => {
          try {
            const manifest = await synthesizeMasterAudio(bundle.script, {
              cutMode,
              bgmMode,
              bgmVolume,
              force,
              onProgress: (pct, msg) => {
                job.pct = pct;
                job.message = msg;
                job.updatedAt = Date.now();
              },
            });
            bundle.audioTimeline = manifest;
            job.status = 'done';
            job.pct = 100;
            job.message = `配音母带完成（${manifest.clips.length} 句，总时长 ${(manifest.totalDurationMs / 1000).toFixed(1)}s）`;
            job.result = manifest;
            job.updatedAt = Date.now();
          } catch (err) {
            job.status = 'error';
            job.error = err instanceof Error ? err.message : String(err);
            job.updatedAt = Date.now();
          }
        })();
        sendJson(res, 202, { jobId: job.jobId });
        return;
      }

      // Async Job: One-Click MP4 Video Export
      if (pathname === '/api/video/export' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const matchId = String(body.matchId || '');
        const bundle = getOrLoadBundle(matchId);
        const config: VideoExportConfig = {
          aspect: body.aspect === '9:16' ? '9:16' : '16:9',
          resolution: body.resolution === '1080p' ? '1080p' : '720p',
          cutMode: body.cutMode === 'full' ? 'full' : 'highlights',
          fps: body.fps === 30 ? 30 : 24,
          burnSubtitles: body.burnSubtitles !== false,
          includeBgm: body.includeBgm !== false,
          bgmVolume: typeof body.bgmVolume === 'number' ? body.bgmVolume : 0.16,
          showDanmaku: body.showDanmaku !== false,
          showWinProb: body.showWinProb !== false,
          showHosts: body.showHosts !== false,
        };
        const job = createJob('video_export', '初始化一键出片流水线...');
        const serverBaseUrl = `http://127.0.0.1:${port}`;

        void (async () => {
          try {
            const result = await exportBroadcastVideo({
              serverBaseUrl,
              script: bundle.script,
              config,
              existingAudio: bundle.audioTimeline,
              onProgress: (pct, msg) => {
                job.pct = pct;
                job.message = msg;
                job.updatedAt = Date.now();
              },
            });
            bundle.latestVideo = result;
            bundle.audioTimeline = loadPersistedAudio(matchId, config.cutMode) ?? bundle.audioTimeline;
            job.status = 'done';
            job.pct = 100;
            job.message = `MP4 成品导出完成！`;
            job.result = result;
            job.updatedAt = Date.now();
          } catch (err) {
            job.status = 'error';
            job.error = err instanceof Error ? err.message : String(err);
            job.updatedAt = Date.now();
          }
        })();
        sendJson(res, 202, { jobId: job.jobId });
        return;
      }

      // Poll job status
      if (pathname.startsWith('/api/jobs/') && req.method === 'GET') {
        const jobId = pathname.slice('/api/jobs/'.length);
        const job = activeJobs.get(jobId);
        if (!job) {
          sendJson(res, 404, { error: '任务不存在或已过期' });
          return;
        }
        sendJson(res, 200, job);
        return;
      }

      // Serve built React Broadcast Studio UI
      if (fs.existsSync(WEB_DIST_DIR)) {
        const rel = pathname === '/' ? 'index.html' : pathname;
        if (serveStaticFile(req, res, WEB_DIST_DIR, rel)) return;
        if (!pathname.startsWith('/api/') && serveStaticFile(req, res, WEB_DIST_DIR, 'index.html')) return;
      }

      sendJson(res, 404, { error: `Not Found: ${pathname}` });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      console.log(`[ArenaTacticsCommentary] Studio server ready at http://127.0.0.1:${port}`);
      resolve(server);
    });
  });
}

// Direct entry point (fileURLToPath properly decodes UTF-8 paths on Windows!)
const currentFile = path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
const entryFile = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (entryFile && entryFile === currentFile) {
  const shouldOpen = process.argv.includes('--open');
  void startStudioServer(PORT).then(() => {
    if (shouldOpen) {
      const url = `http://127.0.0.1:${PORT}`;
      const cmd =
        process.platform === 'win32'
          ? `start "" "${url}"`
          : process.platform === 'darwin'
          ? `open "${url}"`
          : `xdg-open "${url}"`;
      exec(cmd);
    }
  });
}
