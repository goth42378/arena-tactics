import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AudioTimelineClip,
  AudioTimelineManifest,
  CommentaryStyle,
  DialogueLine,
  HostMode,
  LlmSettings,
  MatchWorkspaceBundle,
  StudioBroadcastScript,
  VideoExportConfig,
  VideoExportResult,
} from '../shared/types';
import type { ReplayCatalogEntry } from '../engine/matchLoader';
import type { VoicePresetOption } from '../engine/scriptEngine';
import type { LlmProviderPreset } from '../engine/llmPolisher';
import { BroadcastStage } from './components/BroadcastStage';
import { TacticalCharts } from './components/TacticalCharts';
import { ScriptWorkbench } from './components/ScriptWorkbench';
import { ProductionDrawer } from './components/ProductionDrawer';
import { LlmSettingsModal } from './components/LlmSettingsModal';

declare global {
  interface Window {
    __STUDIO_READY__?: boolean;
    __STUDIO_SEEK__?: (ms: number) => void;
    __STUDIO_SET_COVER__?: (show: boolean) => void;
  }
}

interface SyntheticTimelineSlot {
  line: DialogueLine;
  startMs: number;
  endMs: number;
  audioUrl?: string;
}

/** Build a unified timeline either from exact ffprobe AudioTimelineManifest or estimated Chinese reading pace. */
function buildPlaybackSlots(
  script: StudioBroadcastScript,
  audioTimeline: AudioTimelineManifest | null | undefined,
  cutMode: 'full' | 'highlights'
): { slots: SyntheticTimelineSlot[]; totalDurationMs: number; hasMasterAudio: boolean } {
  if (audioTimeline && audioTimeline.clips.length > 0 && audioTimeline.cutMode === cutMode) {
    const lineById = new Map<string, DialogueLine>();
    for (const l of [...script.openingLines, ...script.awardsLines, ...script.closingLines]) {
      lineById.set(l.id, l);
    }
    for (const r of Object.values(script.rounds)) {
      for (const l of r.lines) lineById.set(l.id, l);
    }

    const slots: SyntheticTimelineSlot[] = audioTimeline.clips.map((c: AudioTimelineClip) => ({
      line: lineById.get(c.lineId) ?? {
        id: c.lineId,
        speaker: c.speaker,
        speakerName: c.speakerName,
        text: c.text,
        emotion: c.emotion,
        beat: c.beat,
        roundIndex: c.roundIndex,
        roundKey: c.roundKey,
        cameraFocusPlayerId: c.cameraFocusPlayerId,
        danmakuBurst: c.danmakuBurst,
      },
      startMs: c.startMs,
      endMs: c.endMs,
      audioUrl: c.audioUrl,
    }));
    return {
      slots,
      totalDurationMs: audioTimeline.totalDurationMs,
      hasMasterAudio: true,
    };
  }

  // Fallback synthetic playback timeline when audio isn't dubbed yet
  const allLines: DialogueLine[] = [...script.openingLines];
  const sortedRounds = Object.values(script.rounds).sort((a, b) => a.roundIndex - b.roundIndex);
  for (const r of sortedRounds) {
    if (cutMode === 'highlights' && !r.includedInHighlight) continue;
    allLines.push(...r.lines);
  }
  allLines.push(...script.awardsLines, ...script.closingLines);

  let cursor = 350;
  const slots: SyntheticTimelineSlot[] = [];
  let prevRound: number | undefined;
  for (const line of allLines) {
    if (prevRound !== undefined && line.roundIndex !== prevRound) cursor += 420;
    prevRound = line.roundIndex;
    const estMs = Math.max(1800, Math.round(line.text.length * 165));
    slots.push({ line, startMs: cursor, endMs: cursor + estMs });
    cursor += estMs + (line.pauseAfterMs ?? 240);
  }
  return { slots, totalDurationMs: Math.max(2000, cursor + 600), hasMasterAudio: false };
}

/** Map a global timeline millisecond to the active round, line, and deterministic combat clock! */
function resolveStageStateAtMs(
  ms: number,
  bundle: MatchWorkspaceBundle,
  slots: SyntheticTimelineSlot[]
) {
  let activeSlot = slots[0] ?? null;
  for (let i = 0; i < slots.length; i++) {
    if (ms >= slots[i].startMs) activeSlot = slots[i];
    if (ms >= slots[i].startMs && ms <= slots[i].endMs) {
      activeSlot = slots[i];
      break;
    }
  }

  const activeLine = activeSlot?.line ?? null;
  const roundIndex =
    activeLine?.roundIndex ??
    (activeLine?.beat === 'awards' || activeLine?.beat === 'closing_monologue'
      ? bundle.dossier.rounds[bundle.dossier.rounds.length - 1]?.roundIndex ?? 1
      : bundle.dossier.rounds[0]?.roundIndex ?? 1);

  const roundIntel =
    bundle.dossier.rounds.find((r) => r.roundIndex === roundIndex) ?? bundle.dossier.rounds[0] ?? null;
  const roundVisual =
    bundle.visuals.find((v) => v.roundIndex === roundIndex) ?? bundle.visuals[0] ?? null;
  const roundScript = bundle.script.rounds[roundIndex] ?? null;

  // Map span of all slots belonging to this round linearly onto [0, combatDurationSec]!
  const roundSlots = slots.filter((s) => s.line.roundIndex === roundIndex);
  let combatTimeSec = 0;
  if (roundSlots.length > 0 && roundVisual) {
    const rStart = roundSlots[0].startMs;
    const rEnd = Math.max(rStart + 1000, roundSlots[roundSlots.length - 1].endMs);
    const frac = Math.max(0, Math.min(1, (ms - rStart) / (rEnd - rStart)));
    const spotlightPair =
      roundVisual.pairings[roundVisual.spotlightPairingIndex] ?? roundVisual.pairings[0];
    const durSec = spotlightPair?.durationSec ?? 12;
    combatTimeSec = frac * durSec;
  }

  return { activeLine, roundIndex, roundIntel, roundVisual, roundScript, combatTimeSec };
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Headless clean Stage Renderer route (?render=1) used by Playwright MP4 export */
const HeadlessRenderStageApp: React.FC<{ params: URLSearchParams }> = ({ params }) => {
  const matchId = params.get('matchId') || '';
  const cutMode = (params.get('cutMode') === 'full' ? 'full' : 'highlights') as 'full' | 'highlights';
  const aspect = (params.get('aspect') === '9:16' ? '9:16' : '16:9') as '16:9' | '9:16';
  const showDanmaku = params.get('showDanmaku') !== '0';
  const showWinProb = params.get('showWinProb') !== '0';
  const showHosts = params.get('showHosts') !== '0';
  const burnSubtitles = params.get('burnSubtitles') !== '0';

  const [bundle, setBundle] = useState<MatchWorkspaceBundle | null>(null);
  const [timeMs, setTimeMs] = useState(0);
  const [coverMode, setCoverMode] = useState(false);

  useEffect(() => {
    void (async () => {
      const resp = await fetch(`/api/match/bundle/${encodeURIComponent(matchId)}?cutMode=${cutMode}`);
      const data = (await resp.json()) as MatchWorkspaceBundle;
      setBundle(data);
    })();
  }, [matchId, cutMode]);

  useEffect(() => {
    window.__STUDIO_SEEK__ = (ms: number) => setTimeMs(ms);
    window.__STUDIO_SET_COVER__ = (show: boolean) => setCoverMode(show);
    if (bundle) {
      window.__STUDIO_READY__ = true;
    }
    return () => {
      window.__STUDIO_READY__ = false;
    };
  }, [bundle]);

  const playback = useMemo(() => {
    if (!bundle) return null;
    return buildPlaybackSlots(bundle.script, bundle.audioTimeline, cutMode);
  }, [bundle, cutMode]);

  if (!bundle || !playback) {
    return <div style={{ width: '100vw', height: '100vh', background: '#070a10' }} />;
  }

  const st = resolveStageStateAtMs(timeMs, bundle, playback.slots);

  return (
    <div style={{ width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <BroadcastStage
        dossier={bundle.dossier}
        script={bundle.script}
        roundIntel={st.roundIntel}
        roundVisual={st.roundVisual}
        roundScript={st.roundScript}
        activeLine={st.activeLine}
        stageTimeMs={timeMs}
        combatTimeSec={st.combatTimeSec}
        cameraSeatId={null}
        aspect={aspect}
        coverMode={coverMode}
        showDanmaku={showDanmaku}
        showWinProb={showWinProb}
        showHosts={showHosts}
        hideHtmlSubtitles={burnSubtitles}
      />
    </div>
  );
};

export const App: React.FC = () => {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  if (urlParams.get('render') === '1') {
    return <HeadlessRenderStageApp params={urlParams} />;
  }

  return <InteractiveStudioApp />;
};

const InteractiveStudioApp: React.FC = () => {
  const [replays, setReplays] = useState<ReplayCatalogEntry[]>([]);
  const [voices, setVoices] = useState<VoicePresetOption[]>([]);
  const [llmPresets, setLlmPresets] = useState<LlmProviderPreset[]>([]);
  const [llmSettings, setLlmSettings] = useState<LlmSettings & { hasApiKey?: boolean }>({
    enabled: false,
    providerId: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: '',
    temperature: 0.82,
  });

  const [bundle, setBundle] = useState<MatchWorkspaceBundle | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(true);
  const [activeTab, setActiveTab] = useState<'script' | 'tactics' | 'audio' | 'video'>('script');
  const [llmModalOpen, setLlmModalOpen] = useState(false);

  // Playback & Live Smart Director State
  const [playCutMode, setPlayCutMode] = useState<'full' | 'highlights'>('full');
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [stageTimeMs, setStageTimeMs] = useState(0);
  const [cameraSeatId, setCameraSeatId] = useState<string | null>(null); // null = Smart Director Auto
  const [previewAspect, setPreviewAspect] = useState<'16:9' | '9:16'>('16:9');
  const [coverPreview, setCoverPreview] = useState(false);
  const [showDanmaku, setShowDanmaku] = useState(true);

  const [audioJob, setAudioJob] = useState<{ status: 'idle' | 'running' | 'done' | 'error'; pct: number; message: string }>({
    status: 'idle',
    pct: 0,
    message: '',
  });
  const [videoJob, setVideoJob] = useState<{ status: 'idle' | 'running' | 'done' | 'error'; pct: number; message: string }>({
    status: 'idle',
    pct: 0,
    message: '',
  });
  const [polishJob, setPolishJob] = useState({ running: false, pct: 0, message: '' });

  const masterAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadReplayById = useCallback(async (id: string) => {
    setLoadingMatch(true);
    setPlaying(false);
    setStageTimeMs(0);
    setCameraSeatId(null);
    try {
      const resp = await fetch('/api/match/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = (await resp.json()) as MatchWorkspaceBundle & { error?: string };
      if (!resp.ok) throw new Error(data.error || '载入失败');
      setBundle(data);
      if (data.audioTimeline?.cutMode) setPlayCutMode(data.audioTimeline.cutMode);
    } catch (err) {
      alert(`载入对局失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMatch(false);
    }
  }, []);

  // Bootstrap metadata + first replay
  useEffect(() => {
    void (async () => {
      try {
        const resp = await fetch('/api/meta');
        const meta = (await resp.json()) as {
          replays: ReplayCatalogEntry[];
          voices: VoicePresetOption[];
          llmPresets: LlmProviderPreset[];
          llmSettings: LlmSettings & { hasApiKey?: boolean };
        };
        setReplays(meta.replays);
        setVoices(meta.voices);
        setLlmPresets(meta.llmPresets);
        setLlmSettings(meta.llmSettings);
        if (meta.replays.length > 0) {
          await loadReplayById(meta.replays[0].id);
        } else {
          setLoadingMatch(false);
        }
      } catch {
        setLoadingMatch(false);
      }
    })();
  }, [loadReplayById]);

  const playback = useMemo(() => {
    if (!bundle) return { slots: [], totalDurationMs: 1000, hasMasterAudio: false };
    return buildPlaybackSlots(bundle.script, bundle.audioTimeline, playCutMode);
  }, [bundle, playCutMode]);

  // Master audio sync + smooth requestAnimationFrame clock
  useEffect(() => {
    if (!playing || !bundle) return;

    const audio = masterAudioRef.current;
    if (playback.hasMasterAudio && bundle.audioTimeline && audio) {
      audio.playbackRate = speed;
      if (Math.abs(audio.currentTime * 1000 - stageTimeMs) > 350) {
        audio.currentTime = stageTimeMs / 1000;
      }
      void audio.play().catch(() => {});
    }

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTs) * speed;
      lastTs = now;
      if (playback.hasMasterAudio && audio && !audio.paused) {
        const nextMs = Math.round(audio.currentTime * 1000);
        setStageTimeMs(nextMs);
        if (nextMs >= playback.totalDurationMs) {
          setPlaying(false);
          return;
        }
      } else {
        setStageTimeMs((prev) => {
          const next = prev + dt;
          if (next >= playback.totalDurationMs) {
            setPlaying(false);
            return playback.totalDurationMs;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (audio && !audio.paused) audio.pause();
    };
  }, [playing, speed, playback.hasMasterAudio, playback.totalDurationMs, bundle]);

  const seekToMs = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(playback.totalDurationMs, ms));
      setStageTimeMs(clamped);
      if (masterAudioRef.current && playback.hasMasterAudio) {
        masterAudioRef.current.currentTime = clamped / 1000;
      }
    },
    [playback.totalDurationMs, playback.hasMasterAudio]
  );

  const jumpToRound = useCallback(
    (roundIndex: number) => {
      const slot = playback.slots.find((s) => s.line.roundIndex === roundIndex);
      if (slot) {
        seekToMs(slot.startMs);
      } else if (playCutMode === 'highlights') {
        // Switch to full mode to view non-highlight rounds
        setPlayCutMode('full');
        if (bundle) {
          const full = buildPlaybackSlots(bundle.script, bundle.audioTimeline, 'full');
          const s = full.slots.find((x) => x.line.roundIndex === roundIndex);
          if (s) setStageTimeMs(s.startMs);
        }
      }
    },
    [playback.slots, playCutMode, bundle, seekToMs]
  );

  const pollJob = async <T,>(
    jobId: string,
    onTick: (pct: number, msg: string) => void
  ): Promise<T> => {
    while (true) {
      await new Promise((r) => setTimeout(r, 800));
      const resp = await fetch(`/api/jobs/${jobId}`);
      const data = (await resp.json()) as {
        status: 'running' | 'done' | 'error';
        pct: number;
        message: string;
        result?: T;
        error?: string;
      };
      onTick(data.pct, data.message);
      if (data.status === 'done') return data.result as T;
      if (data.status === 'error') throw new Error(data.error || '后台任务执行失败');
    }
  };

  const handleSimulateNewMatch = async () => {
    setLoadingMatch(true);
    setPlaying(false);
    try {
      const resp = await fetch('/api/match/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          style: bundle?.script.style ?? 'douququ',
          hostMode: bundle?.script.hostMode ?? 'duo',
        }),
      });
      const data = (await resp.json()) as MatchWorkspaceBundle & { error?: string };
      if (!resp.ok) throw new Error(data.error || '模拟失败');
      setBundle(data);
      setStageTimeMs(0);
      setCameraSeatId(null);
      const listResp = await fetch('/api/replays');
      const listData = (await listResp.json()) as { replays: ReplayCatalogEntry[] };
      setReplays(listData.replays);
    } catch (err) {
      alert(`实时模拟失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMatch(false);
    }
  };

  const handleUploadReplay = async (file: File) => {
    try {
      const text = await file.text();
      const replay = JSON.parse(text);
      setLoadingMatch(true);
      const resp = await fetch('/api/match/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          replay,
          style: bundle?.script.style ?? 'douququ',
          hostMode: bundle?.script.hostMode ?? 'duo',
        }),
      });
      const data = (await resp.json()) as MatchWorkspaceBundle & { error?: string };
      if (!resp.ok) throw new Error(data.error || '导入失败');
      setBundle(data);
      setStageTimeMs(0);
      const listResp = await fetch('/api/replays');
      const listData = (await listResp.json()) as { replays: ReplayCatalogEntry[] };
      setReplays(listData.replays);
    } catch (err) {
      alert(`导入回放 JSON 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingMatch(false);
    }
  };

  const handleSwitchStyleOrHost = async (style: CommentaryStyle, hostMode: HostMode) => {
    if (!bundle) return;
    setPlaying(false);
    const resp = await fetch('/api/script/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId: bundle.matchId, style, hostMode }),
    });
    const data = (await resp.json()) as { script: StudioBroadcastScript };
    setBundle({ ...bundle, script: data.script });
    if (style === 'short_clip') setPlayCutMode('highlights');
    setStageTimeMs(0);
  };

  const handleSaveScript = async (next: StudioBroadcastScript) => {
    const resp = await fetch('/api/script/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script: next }),
    });
    const data = (await resp.json()) as { script: StudioBroadcastScript };
    if (bundle && data.script) {
      setBundle({ ...bundle, script: data.script });
    }
  };

  const handleSynthesizeAudio = async (opts: {
    cutMode: 'full' | 'highlights';
    bgmMode: 'procedural' | 'none';
    bgmVolume: number;
    force: boolean;
  }) => {
    if (!bundle) return;
    setPlaying(false);
    setAudioJob({ status: 'running', pct: 3, message: '提交多轨神经配音任务...' });
    try {
      const resp = await fetch('/api/audio/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: bundle.matchId, ...opts }),
      });
      const { jobId, error } = (await resp.json()) as { jobId?: string; error?: string };
      if (!resp.ok || !jobId) throw new Error(error || '提交任务失败');
      const manifest = await pollJob<AudioTimelineManifest>(jobId, (pct, message) =>
        setAudioJob({ status: 'running', pct, message })
      );
      setBundle((prev) => (prev ? { ...prev, audioTimeline: manifest } : prev));
      setPlayCutMode(manifest.cutMode);
      setStageTimeMs(0);
      setAudioJob({
        status: 'done',
        pct: 100,
        message: `✓ 完成 ${manifest.clips.length} 句多轨配音母带（${(manifest.totalDurationMs / 1000).toFixed(1)}s），现在点击播放键即可同步有声演播！`,
      });
    } catch (err) {
      setAudioJob({
        status: 'error',
        pct: 0,
        message: `✗ 合成失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleExportVideo = async (cfg: VideoExportConfig) => {
    if (!bundle) return;
    setPlaying(false);
    setVideoJob({ status: 'running', pct: 2, message: '初始化 Playwright + FFmpeg 渲染管线...' });
    try {
      const resp = await fetch('/api/video/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: bundle.matchId, ...cfg }),
      });
      const { jobId, error } = (await resp.json()) as { jobId?: string; error?: string };
      if (!resp.ok || !jobId) throw new Error(error || '提交出片任务失败');
      const result = await pollJob<VideoExportResult>(jobId, (pct, message) =>
        setVideoJob({ status: 'running', pct, message })
      );
      setBundle((prev) => (prev ? { ...prev, latestVideo: result } : prev));
      setVideoJob({
        status: 'done',
        pct: 100,
        message: `✓ MP4 成片已输出（${result.width}×${result.height}，${(result.sizeBytes / 1024 / 1024).toFixed(2)} MB）`,
      });
    } catch (err) {
      setVideoJob({
        status: 'error',
        pct: 0,
        message: `✗ 导出失败：${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const stageState = useMemo(() => {
    if (!bundle) return null;
    return resolveStageStateAtMs(stageTimeMs, bundle, playback.slots);
  }, [bundle, stageTimeMs, playback.slots]);

  return (
    <div className="studio-shell">
      {/* Hidden synced master audio track for live studio playback */}
      {bundle?.audioTimeline && (
        <audio ref={masterAudioRef} src={bundle.audioTimeline.masterAudioUrl} preload="auto" />
      )}

      {/* === TOP BROADCAST CONTROL BAR === */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-seal">弈</div>
          <div>
            <div className="brand-title">弈境解说工坊</div>
            <div className="brand-sub">封神西游 V0.4.0 · 独立演播室</div>
          </div>
        </div>

        <div className="topbar-controls">
          <select
            className="select-ctrl"
            style={{ maxWidth: 230 }}
            value={bundle?.matchId ?? ''}
            onChange={(e) => {
              const entry = replays.find((r) => r.matchId === e.target.value);
              if (entry) void loadReplayById(entry.id);
            }}
          >
            {replays.map((r) => (
              <option key={r.id} value={r.matchId}>
                {r.source === 'workspace' ? '📁 ' : '🏛 '}
                {r.label}（{r.rounds}回合·冠:{r.championName}）
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadReplay(f);
              e.target.value = '';
            }}
          />
          <button className="btn" onClick={() => fileInputRef.current?.click()}>
            📂 导入
          </button>
          <button className="btn btn-jade" disabled={loadingMatch} onClick={() => void handleSimulateNewMatch()}>
            🎲 开一局 8-AI
          </button>

          {bundle && (
            <>
              <select
                className="select-ctrl"
                value={bundle.script.style}
                onChange={(e) =>
                  void handleSwitchStyleOrHost(e.target.value as CommentaryStyle, bundle.script.hostMode)
                }
              >
                <option value="douququ">🔥 电子斗蛐蛐</option>
                <option value="esports">🏆 职业电竞</option>
                <option value="pingshu">📜 封神评书</option>
                <option value="short_clip">⚡ 短视频快剪</option>
              </select>

              <select
                className="select-ctrl"
                value={bundle.script.hostMode}
                onChange={(e) =>
                  void handleSwitchStyleOrHost(bundle.script.style, e.target.value as HostMode)
                }
              >
                <option value="duo">🎙️ 双人搭档</option>
                <option value="solo">🎤 单人口播</option>
              </select>
            </>
          )}

          <button className="btn btn-gold" onClick={() => setLlmModalOpen(true)}>
            ✨ 大模型 {llmSettings.hasApiKey ? '●' : ''}
          </button>
        </div>
      </header>

      {/* === MAIN WORKSPACE === */}
      {loadingMatch || !bundle || !stageState ? (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: '#a7b1c2' }}>
          <div style={{ textAlign: 'center' }}>
            <div className="serif" style={{ fontSize: 22, color: '#e6b450', marginBottom: 8 }}>
              正在回放校验战局并构建深度情报档案...
            </div>
            <div style={{ fontSize: 13 }}>调用权威 V0.4.0 战斗引擎重建每一帧技能、伤害与胜率轨迹</div>
          </div>
        </div>
      ) : (
        <main className="studio-body">
          {/* LEFT: BROADCAST STAGE + SMART DIRECTOR TRANSPORT */}
          <section className="stage-column">
            <div
              className={`stage-frame-wrap ${previewAspect === '9:16' ? 'vertical-preview' : ''}`}
            >
              <BroadcastStage
                dossier={bundle.dossier}
                script={bundle.script}
                roundIntel={stageState.roundIntel}
                roundVisual={stageState.roundVisual}
                roundScript={stageState.roundScript}
                activeLine={stageState.activeLine}
                stageTimeMs={stageTimeMs}
                combatTimeSec={stageState.combatTimeSec}
                cameraSeatId={cameraSeatId}
                onSelectSeat={(pid) => setCameraSeatId((prev) => (prev === pid ? null : pid))}
                aspect={previewAspect}
                coverMode={coverPreview}
                showDanmaku={showDanmaku}
                showWinProb={true}
                showHosts={true}
              />
            </div>

            {/* SMART DIRECTOR CONTROLS + 29-ROUND DRAMA HEATMAP */}
            <div className="director-bar">
              <div className="director-top-row">
                <div className="director-btn-group">
                  <button
                    className={`btn ${playing ? 'btn-cinnabar' : 'btn-gold'}`}
                    onClick={() => setPlaying((p) => !p)}
                  >
                    {playing ? '⏸ 暂停演播' : '▶ 开始演播'}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const nextHl = bundle.dossier.highlightRoundIndices.find(
                        (idx) => idx > stageState.roundIndex
                      );
                      jumpToRound(nextHl ?? bundle.dossier.highlightRoundIndices[0] ?? 1);
                    }}
                  >
                    ⏭ 下一高光
                  </button>
                  <select
                    className="select-ctrl"
                    style={{ padding: '4px 7px', fontSize: 11.5 }}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                  >
                    <option value={0.75}>0.75x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2.0x</option>
                  </select>
                  <select
                    className="select-ctrl"
                    style={{ padding: '4px 7px', fontSize: 11.5 }}
                    value={playCutMode}
                    onChange={(e) => {
                      setPlaying(false);
                      setPlayCutMode(e.target.value as 'full' | 'highlights');
                      setStageTimeMs(0);
                    }}
                  >
                    <option value="full">全赛程演播</option>
                    <option value="highlights">高光集锦演播</option>
                  </select>
                </div>

                <div className="director-btn-group">
                  <span className="mono" style={{ fontSize: 12, color: '#e6b450' }}>
                    {formatClock(stageTimeMs)} / {formatClock(playback.totalDurationMs)}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      padding: '3px 8px',
                      borderRadius: 99,
                      background: playback.hasMasterAudio
                        ? 'rgba(45,212,191,0.16)'
                        : 'rgba(255,255,255,0.06)',
                      color: playback.hasMasterAudio ? '#8bf5e6' : '#8a96ab',
                    }}
                  >
                    {playback.hasMasterAudio ? '🔊 有声母带同步' : '🔇 未合成配音（文字演播）'}
                  </span>
                  <button
                    className={`btn btn-sm ${cameraSeatId === null ? 'btn-jade' : ''}`}
                    onClick={() => setCameraSeatId(null)}
                  >
                    🎥 {cameraSeatId ? '恢复智能导播' : '智能导播中'}
                  </button>
                  <button
                    className={`btn btn-sm ${showDanmaku ? 'btn-jade' : ''}`}
                    onClick={() => setShowDanmaku((d) => !d)}
                  >
                    💬 弹幕
                  </button>
                </div>
              </div>

              {/* Scrubber */}
              <input
                type="range"
                min={0}
                max={playback.totalDurationMs}
                value={Math.min(stageTimeMs, playback.totalDurationMs)}
                onChange={(e) => seekToMs(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#e6b450' }}
              />

              {/* Clickable Round Drama Heatmap Bar */}
              <div className="drama-timeline" title="点击任意柱条跳转到对应回合（高度与颜色代表战局戏剧热度）">
                {bundle.dossier.rounds.map((r) => {
                  const isActive = r.roundIndex === stageState.roundIndex;
                  const isHl = bundle.script.rounds[r.roundIndex]?.includedInHighlight;
                  const hPct = Math.max(18, r.dramaScore);
                  const bg =
                    r.dramaScore >= 75
                      ? 'linear-gradient(180deg, #ff5d55, #b91c1c)'
                      : r.dramaScore >= 50
                      ? 'linear-gradient(180deg, #f3ce7a, #c78b24)'
                      : r.roundType === 'auction'
                      ? 'linear-gradient(180deg, #a78bfa, #6d28d9)'
                      : 'linear-gradient(180deg, #2dd4bf, #115e59)';
                  return (
                    <button
                      key={r.roundIndex}
                      className={`drama-bar-btn ${isActive ? 'active' : ''}`}
                      style={{
                        height: `${hPct}%`,
                        background: bg,
                        opacity: isHl || isActive ? 1 : 0.45,
                      }}
                      title={`${r.roundKey} · 热度 ${r.dramaScore}${
                        r.dramaTags.length ? ` · ${r.dramaTags.join(' / ')}` : ''
                      }`}
                      onClick={() => jumpToRound(r.roundIndex)}
                    />
                  );
                })}
              </div>
            </div>
          </section>

          {/* RIGHT: SCRIPT / TACTICS / AUDIO / VIDEO WORKBENCH */}
          <aside className="workbench-column">
            <nav className="tab-nav">
              <button
                className={`tab-btn ${activeTab === 'script' ? 'active' : ''}`}
                onClick={() => setActiveTab('script')}
              >
                ✍️ 解说台本
              </button>
              <button
                className={`tab-btn ${activeTab === 'tactics' ? 'active' : ''}`}
                onClick={() => setActiveTab('tactics')}
              >
                📊 战局情报
              </button>
              <button
                className={`tab-btn ${activeTab === 'audio' ? 'active' : ''}`}
                onClick={() => setActiveTab('audio')}
              >
                🎙️ 多轨配音
              </button>
              <button
                className={`tab-btn ${activeTab === 'video' ? 'active' : ''}`}
                onClick={() => setActiveTab('video')}
              >
                🎬 一键出片
              </button>
            </nav>

            <div className="tab-body">
              {activeTab === 'script' && (
                <ScriptWorkbench
                  script={bundle.script}
                  currentRoundIndex={stageState.roundIndex}
                  activeLineId={stageState.activeLine?.id}
                  hasLlmConfigured={Boolean(llmSettings.hasApiKey || llmSettings.providerId === 'ollama')}
                  onUpdateScript={(next) => setBundle({ ...bundle, script: next })}
                  onSaveScript={handleSaveScript}
                  onRewriteRoundLlm={async (roundIndex, instruction) => {
                    const resp = await fetch('/api/script/rewrite-round', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        matchId: bundle.matchId,
                        roundIndex,
                        instruction,
                      }),
                    });
                    const data = (await resp.json()) as { script?: StudioBroadcastScript; error?: string };
                    if (!resp.ok || !data.script) {
                      alert(`重写失败：${data.error || '未知错误'}`);
                      return;
                    }
                    setBundle({ ...bundle, script: data.script });
                  }}
                  onJumpToRound={jumpToRound}
                />
              )}

              {activeTab === 'tactics' && (
                <TacticalCharts
                  dossier={bundle.dossier}
                  currentRoundIndex={stageState.roundIndex}
                  onJumpToRound={jumpToRound}
                />
              )}

              {activeTab === 'audio' && (
                <ProductionDrawer
                  mode="audio"
                  script={bundle.script}
                  voices={voices}
                  audioTimeline={bundle.audioTimeline ?? null}
                  latestVideo={bundle.latestVideo ?? null}
                  audioJob={audioJob}
                  videoJob={videoJob}
                  onUpdateScript={(next) => setBundle({ ...bundle, script: next })}
                  onSaveScript={handleSaveScript}
                  onSynthesizeAudio={handleSynthesizeAudio}
                  onExportVideo={handleExportVideo}
                  onToggleCoverPreview={setCoverPreview}
                  onSetPreviewAspect={setPreviewAspect}
                />
              )}

              {activeTab === 'video' && (
                <ProductionDrawer
                  mode="video"
                  script={bundle.script}
                  voices={voices}
                  audioTimeline={bundle.audioTimeline ?? null}
                  latestVideo={bundle.latestVideo ?? null}
                  audioJob={audioJob}
                  videoJob={videoJob}
                  onUpdateScript={(next) => setBundle({ ...bundle, script: next })}
                  onSaveScript={handleSaveScript}
                  onSynthesizeAudio={handleSynthesizeAudio}
                  onExportVideo={handleExportVideo}
                  onToggleCoverPreview={setCoverPreview}
                  onSetPreviewAspect={setPreviewAspect}
                />
              )}
            </div>
          </aside>
        </main>
      )}

      {/* LLM SHOWRUNNER SETTINGS MODAL */}
      <LlmSettingsModal
        open={llmModalOpen}
        presets={llmPresets}
        initialSettings={llmSettings}
        polishing={polishJob.running}
        polishProgress={{ pct: polishJob.pct, message: polishJob.message }}
        onClose={() => setLlmModalOpen(false)}
        onSave={async (cfg) => {
          const resp = await fetch('/api/llm/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cfg),
          });
          const data = (await resp.json()) as { llmSettings: LlmSettings & { hasApiKey?: boolean } };
          if (data.llmSettings) setLlmSettings(data.llmSettings);
        }}
        onPolishFullScript={async (cfg) => {
          if (!bundle) return;
          setPolishJob({ running: true, pct: 5, message: '提交全本大模型润色任务...' });
          try {
            const resp = await fetch('/api/script/polish-llm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ matchId: bundle.matchId, llmConfig: cfg }),
            });
            const { jobId, error } = (await resp.json()) as { jobId?: string; error?: string };
            if (!resp.ok || !jobId) throw new Error(error || '任务提交失败');
            const res = await pollJob<{ script: StudioBroadcastScript }>(jobId, (pct, message) =>
              setPolishJob({ running: true, pct, message })
            );
            if (res?.script) setBundle({ ...bundle, script: res.script });
            setPolishJob({ running: false, pct: 100, message: '✓ 全本润色完成！' });
            setLlmModalOpen(false);
          } catch (err) {
            setPolishJob({
              running: false,
              pct: 0,
              message: `✗ 失败：${err instanceof Error ? err.message : String(err)}`,
            });
          }
        }}
      />
    </div>
  );
};
