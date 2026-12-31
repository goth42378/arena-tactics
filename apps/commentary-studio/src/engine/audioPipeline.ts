import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type {
  AudioTimelineClip,
  AudioTimelineManifest,
  SpeakerConfig,
  StudioBroadcastScript,
} from '../shared/types';
import { PROJECT_ROOT, WORKSPACE_ROOT } from './matchLoader';
import { cleanSpeechText, flattenScriptLines } from './scriptEngine';

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, '0');
}

export function formatSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const mins = Math.floor((clamped % 3600000) / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(millis)}`;
}

export function formatAssTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const mins = Math.floor((clamped % 3600000) / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);
  return `${hours}:${pad2(mins)}:${pad2(secs)}.${pad2(centis)}`;
}

/** Split long broadcast lines cleanly at natural Chinese punctuation for crisp 1-2 line subtitles. */
export function wrapSubtitleText(text: string, maxCharsPerLine: number): string {
  const clean = text.trim();
  if (clean.length <= maxCharsPerLine) return clean;
  const mid = Math.floor(clean.length / 2);
  let bestBreak = -1;
  let bestDist = Infinity;
  const punct = /[，。！？；、：,!?;]/;
  for (let i = 4; i < clean.length - 4; i++) {
    if (punct.test(clean[i])) {
      const dist = Math.abs(i - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestBreak = i + 1;
      }
    }
  }
  const splitAt = bestBreak > 0 && bestBreak <= maxCharsPerLine + 6 ? bestBreak : maxCharsPerLine;
  return `${clean.slice(0, splitAt).trim()}\\N${clean.slice(splitAt).trim()}`;
}

export function buildSrtContent(clips: AudioTimelineClip[]): string {
  return clips
    .map((c, idx) => {
      const prefix = c.speakerName ? `【${c.speakerName}】` : '';
      return `${idx + 1}\n${formatSrtTime(c.startMs)} --> ${formatSrtTime(c.endMs)}\n${prefix}${c.text}\n`;
    })
    .join('\n');
}

export function buildAssContent(
  clips: AudioTimelineClip[],
  options: { width?: number; height?: number; aspect?: '16:9' | '9:16' } = {}
): string {
  const aspect = options.aspect ?? '16:9';
  const playResX = options.width ?? (aspect === '9:16' ? 1080 : 1920);
  const playResY = options.height ?? (aspect === '9:16' ? 1920 : 1080);
  const fontSize = aspect === '9:16' ? 46 : 44;
  const marginV = aspect === '9:16' ? 230 : 48;
  const maxChars = aspect === '9:16' ? 18 : 30;

  // ASS colors are &HAABBGGRR (HostA = warm ivory/cinnabar border, HostB = mint-jade ivory, Announcer = celestial gold)
  const header = `[Script Info]
Title: ArenaTacticsCommentary Subtitles
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: HostA,Microsoft YaHei UI,${fontSize},&H00F3EFE6,&H0050B4E6,&H001A1412,&H90080A0F,-1,0,0,0,100,100,1,0,1,3.5,1.5,2,64,64,${marginV},1
Style: HostB,Microsoft YaHei UI,${fontSize},&H00E4FAF5,&H00BFA42D,&H00162220,&H90080A0F,-1,0,0,0,100,100,1,0,1,3.5,1.5,2,64,64,${marginV},1
Style: Announcer,Microsoft YaHei UI,${fontSize + 4},&H0060D2F8,&H00F3EFE6,&H00120F0A,&H90080A0F,-1,0,0,0,100,100,2,0,1,4,2,2,64,64,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events = clips.map((c) => {
    const styleName = c.speaker === 'hostB' ? 'HostB' : c.speaker === 'announcer' ? 'Announcer' : 'HostA';
    const badgeColor =
      c.speaker === 'hostB' ? '&H00BFD42D&' : c.speaker === 'announcer' ? '&H0050B4E6&' : '&H004B53E5&';
    const safeText = wrapSubtitleText(c.text.replace(/[{}]/g, ''), maxChars);
    const tagged = `{\\c${badgeColor}}[${c.speakerName}]{\\r} ${safeText}`;
    return `Dialogue: 0,${formatAssTime(c.startMs)},${formatAssTime(c.endMs)},${styleName},${c.speakerName},0,0,0,,${tagged}`;
  });

  return header + events.join('\n') + '\n';
}

export interface AudioSynthOptions {
  cutMode?: 'full' | 'highlights';
  bgmMode?: 'procedural' | 'custom' | 'none';
  customBgmPath?: string;
  bgmVolume?: number;
  force?: boolean;
  aspect?: '16:9' | '9:16';
  onProgress?: (pct: number, message: string) => void;
}

export function getAudioWorkspaceDir(matchId: string, cutMode: 'full' | 'highlights'): string {
  const safeId = matchId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(WORKSPACE_ROOT, 'matches', safeId, `audio_${cutMode}`);
}

export async function synthesizeMasterAudio(
  script: StudioBroadcastScript,
  options: AudioSynthOptions = {}
): Promise<AudioTimelineManifest> {
  const cutMode = options.cutMode ?? (script.style === 'short_clip' ? 'highlights' : 'full');
  const bgmMode = options.bgmMode ?? 'procedural';
  const bgmVolume = options.bgmVolume ?? 0.16;
  const outDir = getAudioWorkspaceDir(script.matchId, cutMode);
  const cacheDir = path.join(WORKSPACE_ROOT, '_tts_cache');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });

  const flatLines = flattenScriptLines(script, cutMode);
  const jobLines = flatLines.map((line, idx) => {
    const spk: SpeakerConfig = script.hosts[line.speaker] ?? script.hosts.hostA;
    const clipKey = `${String(idx + 1).padStart(3, '0')}_${line.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    return {
      lineId: line.id,
      clipKey,
      speaker: line.speaker,
      speakerName: spk.displayName,
      emotion: line.emotion,
      beat: line.beat,
      roundIndex: line.roundIndex,
      roundKey: line.roundKey,
      text: line.text,
      speechText: line.speechText || cleanSpeechText(line.text),
      ttsProvider: spk.ttsProvider,
      voiceId: spk.voiceId,
      customEndpoint: spk.customEndpoint ?? '',
      customApiKey: spk.customApiKey ?? '',
      customModel: spk.customModel ?? '',
      rateDelta: spk.rateDelta ?? 0,
      pitchDelta: spk.pitchDelta ?? 0,
      pauseAfterMs: line.pauseAfterMs ?? 240,
      cameraFocusPlayerId: line.cameraFocusPlayerId,
      danmakuBurst: line.danmakuBurst,
    };
  });

  const jobFile = path.join(outDir, 'dub_job.json');
  fs.writeFileSync(
    jobFile,
    JSON.stringify(
      {
        outDir,
        cacheDir,
        bgmMode,
        customBgmPath: options.customBgmPath ?? null,
        bgmVolume,
        force: Boolean(options.force),
        concurrency: 6,
        lines: jobLines,
      },
      null,
      2
    ),
    'utf8'
  );

  const pyScript = path.join(PROJECT_ROOT, 'scripts', 'dub-tts.py');
  await new Promise<void>((resolve, reject) => {
    const child = spawn('python', [pyScript, 'batch', jobFile], {
      cwd: PROJECT_ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      const lines = chunk.toString('utf8').split(/\r?\n/);
      for (const l of lines) {
        const m = l.match(/^PROGRESS\s+(\d+)\s+(.*)$/);
        if (m) options.onProgress?.(Number(m[1]), m[2].trim());
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`语音合成引擎退出码 ${code}: ${stderr.slice(-400)}`));
    });
  });

  const measuredPath = path.join(outDir, 'clips_measured.json');
  const measured = JSON.parse(fs.readFileSync(measuredPath, 'utf8')) as {
    totalDurationMs: number;
    clips: Array<Omit<AudioTimelineClip, 'audioUrl'>>;
  };

  const safeId = script.matchId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const baseUrl = `/workspace/matches/${safeId}/audio_${cutMode}`;

  const clips: AudioTimelineClip[] = measured.clips.map((c) => ({
    ...c,
    audioUrl: `${baseUrl}/clips/${c.clipKey}.mp3`,
  }));

  // Write both SRT and ASS subtitles (16:9 default + 9:16 variant ready for export!)
  const srtPath = path.join(outDir, 'subtitles.srt');
  const assPath = path.join(outDir, 'subtitles.ass');
  const assVertPath = path.join(outDir, 'subtitles_9x16.ass');
  fs.writeFileSync(srtPath, buildSrtContent(clips), 'utf8');
  fs.writeFileSync(assPath, buildAssContent(clips, { aspect: options.aspect ?? '16:9' }), 'utf8');
  fs.writeFileSync(assVertPath, buildAssContent(clips, { aspect: '9:16' }), 'utf8');

  const manifest: AudioTimelineManifest = {
    matchId: script.matchId,
    cutMode,
    generatedAt: new Date().toISOString(),
    totalDurationMs: measured.totalDurationMs,
    masterAudioUrl: `${baseUrl}/master_mix.mp3`,
    voiceOnlyAudioUrl: `${baseUrl}/voice_only.mp3`,
    srtUrl: `${baseUrl}/subtitles.srt`,
    assUrl: `${baseUrl}/subtitles.ass`,
    bgmMode,
    clips,
  };

  fs.writeFileSync(path.join(outDir, 'timeline.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return manifest;
}

/** Synthesize a single preview line on demand for Studio auditioning. */
export async function auditionSingleLine(params: {
  text: string;
  speaker: SpeakerConfig;
  emotion?: string;
}): Promise<{ audioUrl: string; durationMs: number; filePath: string }> {
  const previewDir = path.join(WORKSPACE_ROOT, '_previews');
  fs.mkdirSync(previewDir, { recursive: true });
  const speech = cleanSpeechText(params.text);
  const sig = crypto
    .createHash('sha256')
    .update(
      `${params.speaker.ttsProvider}|${params.speaker.voiceId}|${params.speaker.customEndpoint ?? ''}|${
        params.emotion ?? 'hype'
      }|${params.speaker.rateDelta ?? 0}|${params.speaker.pitchDelta ?? 0}|${speech}`
    )
    .digest('hex')
    .slice(0, 18);

  const outFile = path.join(previewDir, `${sig}.mp3`);
  if (fs.existsSync(outFile) && fs.statSync(outFile).size > 200) {
    return {
      audioUrl: `/workspace/_previews/${sig}.mp3`,
      durationMs: 2500,
      filePath: outFile,
    };
  }

  const pyScript = path.join(PROJECT_ROOT, 'scripts', 'dub-tts.py');
  const args = [
    pyScript,
    'single',
    '--text',
    speech,
    '--voice',
    params.speaker.voiceId,
    '--emotion',
    params.emotion ?? 'hype',
    '--provider',
    params.speaker.ttsProvider,
    '--endpoint',
    params.speaker.customEndpoint ?? '',
    '--api-key',
    params.speaker.customApiKey ?? '',
    '--model',
    params.speaker.customModel ?? '',
    '--rate-delta',
    String(params.speaker.rateDelta ?? 0),
    '--pitch-delta',
    String(params.speaker.pitchDelta ?? 0),
    '--out',
    outFile,
  ];

  const stdout = await new Promise<string>((resolve, reject) => {
    const child = spawn('python', args, { cwd: PROJECT_ROOT, windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString('utf8')));
    child.stderr.on('data', (d) => (err += d.toString('utf8')));
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`试听合成失败(${code}): ${err.slice(-260)}`));
    });
  });

  let durationMs = 2500;
  try {
    const parsed = JSON.parse(stdout.trim()) as { durationMs?: number };
    if (parsed.durationMs) durationMs = parsed.durationMs;
  } catch {
    // ignore
  }

  return {
    audioUrl: `/workspace/_previews/${sig}.mp3`,
    durationMs,
    filePath: outFile,
  };
}
