import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerStateInternal, UnitInstance } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { MatchEngine } from '@arena/game-core';
import { runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import {
  MatchReplayFile,
  ReplayVerificationResult,
  exportMatchReplay,
  verifyAndReplayMatch,
} from '@arena/replay';
import { ArenaCanvas } from '../pixi/ArenaCanvas';
import { soundEngine } from '../audio/soundEngine';
import {
  ClientSettings,
  deleteReplayFromLibrary,
  loadSavedReplays,
  saveReplayToLibrary,
} from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';
import { CombatStatsDrawer } from '../ui/CombatStatsDrawer';
import {
  CommentaryControls,
  LiveCommentarySubtitle,
  StoryScriptStudioPanel,
} from '../ui/CommentaryPanel';
import { FloatingTooltip, HoverPayload } from '../ui/FloatingTooltip';
import { LlmConfigModal } from '../ui/LlmConfigModal';
import { SpectatorBottomDock } from '../ui/SpectatorBottomDock';
import { UnitInspectorCard } from '../ui/UnitInspectorCard';
import {
  createMatchNameResolver,
  resolvePlayerDisplayName,
} from '../commentary/commentaryEngine';
import {
  extractMatchStoryDossier,
  generateLocalBroadcastScript,
  type AiMoodFace,
  type CommentaryEmotion,
  type MatchBroadcastScript,
} from '../commentary/storyScriptEngine';
import {
  generateLlmBroadcastScript,
  isLlmConfigReady,
  loadCachedScript,
  mergeLlmScriptWithBaseline,
  saveCachedScript,
} from '../commentary/llmScriptGenerator';
import { speechNarrator } from '../commentary/speechNarrator';

interface ReplayViewProps {
  settings: ClientSettings;
  onUpdateSettings: (next: ClientSettings) => void;
  initialReplay?: MatchReplayFile | null;
  onExitMenu: () => void;
}

interface DiskReplayMeta {
  filename: string;
  matchId: string;
  seed: number;
  rounds: number;
  champion: string;
  championBotId: string;
  championHp: number;
  finalRoundKey: string;
  hasCuratedScript?: boolean;
}

function formatPlayerTitle(name: string, botId?: string): string {
  return resolvePlayerDisplayName({ name, botId });
}

export const ReplayView: React.FC<ReplayViewProps> = ({ settings, onUpdateSettings, initialReplay, onExitMenu }) => {
  const [library, setLibrary] = useState<MatchReplayFile[]>(() => loadSavedReplays());
  const [diskReplays, setDiskReplays] = useState<DiskReplayMeta[]>([]);
  const [activeReplay, setActiveReplay] = useState<MatchReplayFile | null>(initialReplay ?? null);
  const [leftTab, setLeftTab] = useState<'commentary' | 'library'>(() => (initialReplay ? 'commentary' : 'library'));
  const [frameIdx, setFrameIdx] = useState(0);
  const [povId, setPovId] = useState<string>('');
  const [smartDirector, setSmartDirector] = useState<boolean>(settings.smartDirector ?? true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2 | 4>(() => {
    const sp = Number(new URLSearchParams(window.location.search).get('speed'));
    return sp === 0.5 || sp === 1 || sp === 2 || sp === 4 ? sp : 1;
  });
  const [paused, setPaused] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(Boolean(initialReplay));
  const [replayNonce, setReplayNonce] = useState(0);
  const [combatClock, setCombatClock] = useState<{ cur: number; total: number }>({ cur: 0, total: 0 });
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);
  const [inspectedUnit, setInspectedUnit] = useState<{ unit: UnitInstance; team: 0 | 1 } | null>(null);
  const [loadMsg, setLoadMsg] = useState<string>('');
  const [showLlmModal, setShowLlmModal] = useState(false);
  const [llmScript, setLlmScript] = useState<MatchBroadcastScript | null>(null);
  const [curatedScript, setCuratedScript] = useState<MatchBroadcastScript | null>(null);
  const [llmGenerating, setLlmGenerating] = useState(false);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [dubbing, setDubbing] = useState(false);
  const [dubMessage, setDubMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scriptFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRoundKeyRef = useRef<string | null>(new URLSearchParams(window.location.search).get('round'));
  const pendingPovRef = useRef<string | null>(new URLSearchParams(window.location.search).get('pov'));
  const lastSpokenStageKeyRef = useRef<string>('');
  const autoRequestedKeyRef = useRef<string>('');
  const advanceGuardRef = useRef<number>(0);

  const style = settings.commentaryStyle ?? 'douququ';
  const llmReady = isLlmConfigReady(settings.llmCommentary);

  useEffect(() => {
    speechNarrator.setMode(settings.commentarySpeech ?? 'off');
  }, [settings.commentarySpeech]);

  useEffect(() => {
    if (settings.commentaryVoice) {
      speechNarrator.setVoice(settings.commentaryVoice);
    }
  }, [settings.commentaryVoice]);

  useEffect(() => {
    speechNarrator.setPlaybackSpeed(speed);
  }, [speed]);

  useEffect(() => {
    if (paused) speechNarrator.stop();
  }, [paused]);

  useEffect(() => {
    return () => {
      speechNarrator.stop();
    };
  }, []);

  const loadReplayFromUrl = async (filename: string, roundKey?: string | null, povName?: string | null) => {
    try {
      setLoadMsg(`正在加载回放 ${filename} ...`);
      const resp = await fetch(`/replays/${encodeURIComponent(filename)}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const rep = (await resp.json()) as MatchReplayFile;
      if (!Number.isSafeInteger(rep?.seed) || !Array.isArray(rep?.actions)) throw new Error('无效回放格式');
      pendingRoundKeyRef.current = roundKey ?? null;
      pendingPovRef.current = povName ?? null;
      setActiveReplay(rep);
      setLeftTab('commentary');
      setPaused(false);
      setReplayNonce((n) => n + 1);
      setLoadMsg('');
    } catch (err) {
      setLoadMsg(`加载失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch('/api/replays')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: DiskReplayMeta[]) => {
        if (!cancelled && Array.isArray(list)) {
          setDiskReplays(list);
        }
      })
      .catch(() => {
        // optional endpoint when running under serve-client.mjs
      });

    const params = new URLSearchParams(window.location.search);
    const urlReplay = params.get('replay');
    if (urlReplay && !initialReplay) {
      loadReplayFromUrl(urlReplay, params.get('round'), params.get('pov'));
    }
    return () => {
      cancelled = true;
    };
  }, [initialReplay]);

  const verification: ReplayVerificationResult | null = useMemo(() => {
    if (!activeReplay) return null;
    return verifyAndReplayMatch(activeReplay, true);
  }, [activeReplay]);

  // Apply requested roundKey / pov once verification finishes
  useEffect(() => {
    if (!verification || !activeReplay) return;
    const targetRound = pendingRoundKeyRef.current;
    if (targetRound) {
      const idx = verification.frames.findIndex((f) => f.roundKey === targetRound);
      if (idx >= 0) setFrameIdx(idx);
      else setFrameIdx(0);
      pendingRoundKeyRef.current = null;
    } else {
      setFrameIdx(0);
    }

    const targetPov = pendingPovRef.current;
    if (targetPov) {
      const found = activeReplay.players.find(
        (p) => p.playerId === targetPov || p.name === targetPov || p.botId === targetPov
      );
      if (found) setPovId(found.playerId);
      pendingPovRef.current = null;
    } else {
      const champId = activeReplay.finalStandings?.[0]?.playerId ?? activeReplay.players[0]?.playerId ?? 'p0';
      setPovId(champId);
    }
    setLeftTab('commentary');
    setReplayNonce((n) => n + 1);
  }, [verification, activeReplay]);

  // Full-match post-processing dossier (story arcs, rivalries, comebacks, per-round spotlights)
  const dossier = useMemo(() => {
    if (!verification || !activeReplay) return null;
    return extractMatchStoryDossier(activeReplay.matchId, verification);
  }, [verification, activeReplay]);

  // Offline dramatic fallback script (updates instantly when style toggles)
  const localScript = useMemo(() => {
    if (!dossier) return null;
    return generateLocalBroadcastScript(dossier, style);
  }, [dossier, style]);

  // Check localStorage cache AND bundled curated .script.json whenever match or style changes
  useEffect(() => {
    if (!activeReplay || !dossier) {
      setLlmScript(null);
      setCuratedScript(null);
      setLlmError(null);
      return;
    }
    const cached = loadCachedScript(activeReplay.matchId, style);
    setLlmScript(cached);
    setCuratedScript(null);
    setLlmError(null);

    let cancelled = false;
    const candidates = [
      `/replays/${encodeURIComponent(activeReplay.matchId)}.script.json`,
      ...diskReplays
        .filter((d) => d.matchId === activeReplay.matchId)
        .map((d) => `/replays/${encodeURIComponent(d.filename.replace(/\.json$/i, ''))}.script.json`),
    ];
    (async () => {
      for (const url of candidates) {
        try {
          const resp = await fetch(url);
          if (!resp.ok) continue;
          const raw = (await resp.json()) as Record<string, unknown>;
          if (cancelled) return;
          const merged = mergeLlmScriptWithBaseline(
            raw,
            dossier,
            (typeof raw.style === 'string' ? raw.style : style) as any,
            typeof raw.modelLabel === 'string' ? raw.modelLabel : 'Antigravity 亲笔精修'
          );
          setCuratedScript({ ...merged, source: 'curated' });
          return;
        } catch {
          // optional curated script file
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeReplay?.matchId, style, dossier, diskReplays]);

  const handleGenerateLlmScript = useCallback(async () => {
    if (!dossier) return;
    if (!isLlmConfigReady(settings.llmCommentary)) {
      setShowLlmModal(true);
      return;
    }
    setLlmGenerating(true);
    setLlmError(null);
    try {
      const generated = await generateLlmBroadcastScript(dossier, style, settings.llmCommentary);
      setLlmScript(generated);
      soundEngine.play('star_up_3');
      if (speechNarrator.getMode() !== 'off') {
        speechNarrator.speak(
          generated.openingMonologue,
          'critical',
          `llm-ready-${generated.matchId}-${Date.now()}`,
          'hype'
        );
      }
    } catch (err) {
      setLlmError(err instanceof Error ? err.message : String(err));
    } finally {
      setLlmGenerating(false);
    }
  }, [dossier, settings.llmCommentary, style]);

  // Optional auto-generation when user explicitly opts in via LlmConfigModal
  useEffect(() => {
    if (!dossier || !activeReplay || !llmReady || !settings.llmCommentary.autoGenerateOnReplay) return;
    const key = `${activeReplay.matchId}__${style}`;
    if (llmScript || llmGenerating || autoRequestedKeyRef.current === key) return;
    autoRequestedKeyRef.current = key;
    void handleGenerateLlmScript();
  }, [
    dossier,
    activeReplay,
    llmReady,
    settings.llmCommentary.autoGenerateOnReplay,
    style,
    llmScript,
    llmGenerating,
    handleGenerateLlmScript,
  ]);

  const activeScript = llmScript ?? curatedScript ?? localScript;

  const handleDubFullScript = useCallback(async () => {
    if (!activeScript) return;
    setDubbing(true);
    setDubMessage('正在用真人神经网络声优批量配音整局，请稍候...');
    setLlmError(null);
    try {
      await speechNarrator.dubFullScript(activeScript, settings.commentaryVoice);
      setDubMessage('✓ 整局高清真人配音包已生成并缓存到本地！');
      soundEngine.play('star_up_3');
      window.setTimeout(() => setDubMessage(null), 4000);
    } catch (err) {
      setDubMessage(null);
      setLlmError(err instanceof Error ? err.message : String(err));
    } finally {
      setDubbing(false);
    }
  }, [activeScript, settings.commentaryVoice]);

  const handleImportScriptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !dossier) return;
    try {
      const raw = JSON.parse(await file.text()) as Record<string, unknown>;
      const merged = mergeLlmScriptWithBaseline(
        raw,
        dossier,
        style,
        typeof raw.modelLabel === 'string' ? raw.modelLabel : '外部精修剧本'
      );
      const curated: MatchBroadcastScript = { ...merged, source: 'curated' };
      saveCachedScript(curated);
      setLlmScript(curated);
      setLlmError(null);
      soundEngine.play('star_up_3');
    } catch (err) {
      setLlmError(`导入剧本失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const currentFrame =
    verification?.frames[Math.min(frameIdx, Math.max(0, (verification?.frames.length ?? 1) - 1))] ?? null;
  const effectivePov = povId || activeReplay?.players[0]?.playerId || 'p0';

  const displayNameById = useMemo(() => {
    const map = new Map<string, string>();
    if (activeReplay) {
      const resolver = createMatchNameResolver(activeReplay.players);
      for (const p of activeReplay.players) {
        map.set(p.playerId, resolver(p as PlayerStateInternal));
      }
    }
    return map;
  }, [activeReplay]);

  const currentRoundDigest = dossier?.rounds[Math.min(frameIdx, Math.max(0, (dossier?.rounds.length ?? 1) - 1))] ?? null;
  const currentSpotlight = currentRoundDigest?.spotlight ?? null;
  const currentProfiles = currentRoundDigest?.profilesByPlayerId ?? null;
  const currentRoundScript = currentFrame && activeScript ? activeScript.rounds[currentFrame.roundIndex] ?? null : null;

  // Smart Director auto-tracks spotlight player on round switch in Replay mode
  useEffect(() => {
    if (!smartDirector || !currentSpotlight) return;
    setPovId(currentSpotlight.focusPlayerId);
  }, [smartDirector, frameIdx, currentSpotlight]);

  const handleToggleDirector = useCallback(() => {
    setSmartDirector((prev) => {
      const next = !prev;
      onUpdateSettings({ ...settings, smartDirector: next });
      return next;
    });
  }, [onUpdateSettings, settings]);

  const handleManualSelectPov = useCallback(
    (playerId: string, keepDirector = false) => {
      if (playerId !== effectivePov) {
        setPovId(playerId);
        if (!keepDirector && smartDirector) {
          setSmartDirector(false);
          onUpdateSettings({ ...settings, smartDirector: false });
        }
      }
    },
    [effectivePov, onUpdateSettings, settings, smartDirector]
  );

  const povSnapshot = useMemo(() => {
    if (!currentFrame) return null;
    return currentFrame.snapshotBeforeResolve.players.find((p) => p.playerId === effectivePov) ?? null;
  }, [currentFrame, effectivePov]);

  const povProfile = useMemo(() => {
    if (!currentProfiles) return null;
    return currentProfiles[effectivePov] ?? null;
  }, [currentProfiles, effectivePov]);

  useEffect(() => {
    advanceGuardRef.current++;
    setHoverPayload(null);
    setInspectedUnit(null);
    setCombatClock({ cur: 0, total: 0 });
    lastSpokenStageKeyRef.current = '';
    if (currentFrame?.auctionResult) {
      soundEngine.play('auction_gavel');
    }
  }, [currentFrame]);

  const currentPairing = useMemo(() => {
    if (!currentFrame) return null;
    return (
      currentFrame.combatPairings.find((p) => p.team0PlayerId === effectivePov || p.team1PlayerId === effectivePov) ??
      currentFrame.combatPairings[0] ??
      null
    );
  }, [currentFrame, effectivePov]);

  const team0Meta = useMemo(() => {
    if (!currentPairing || !activeReplay) return null;
    return activeReplay.players.find((p) => p.playerId === currentPairing.team0PlayerId) ?? null;
  }, [currentPairing, activeReplay]);

  const team1Meta = useMemo(() => {
    if (!currentPairing || !activeReplay || !currentPairing.team1PlayerId) return null;
    return activeReplay.players.find((p) => p.playerId === currentPairing.team1PlayerId) ?? null;
  }, [currentPairing, activeReplay]);

  const team0Label = currentPairing
    ? (displayNameById.get(currentPairing.team0PlayerId) ??
        (team0Meta ? formatPlayerTitle(team0Meta.name, team0Meta.botId) : currentPairing.team0PlayerId))
    : '蓝方';
  const team1Label = currentPairing
    ? currentPairing.isPve
      ? currentPairing.team1Name
      : (() => {
          const base =
            displayNameById.get(currentPairing.team1PlayerId) ??
            formatPlayerTitle(team1Meta?.name ?? currentPairing.team1Name, team1Meta?.botId);
          return currentPairing.isGhost ? `${base} (镜像)` : base;
        })()
    : '红方';

  // Determine which of the 3 post-processed script acts (opening / callout / closing) is currently active
  const activeScriptStage = useMemo<'opening' | 'callout' | 'closing'>(() => {
    if (!currentRoundScript) return 'opening';
    if (currentFrame?.auctionResult) return 'closing';
    const dur = currentPairing?.result.durationSec ?? combatClock.total;
    if (dur <= 0) return 'opening';
    const cur = combatClock.cur;
    if (cur >= Math.max(1.2, dur - 1.5)) return 'closing';
    if (currentRoundScript.combatCallout && cur >= Math.max(2.0, dur * 0.38)) return 'callout';
    return 'opening';
  }, [currentRoundScript, currentFrame?.auctionResult, currentPairing?.result.durationSec, combatClock.cur, combatClock.total]);

  const activeScriptSubtitle = useMemo<{ badge: string; text: string; emotion: CommentaryEmotion; moodFace: AiMoodFace } | null>(() => {
    if (!currentRoundScript) return null;
    const isFinal =
      dossier &&
      dossier.rounds.length > 0 &&
      dossier.rounds[dossier.rounds.length - 1].roundIndex === currentRoundScript.roundIndex;

    if (activeScriptStage === 'callout' && currentRoundScript.combatCallout) {
      return {
        badge: `${currentRoundScript.roundKey} ${currentRoundScript.moodLabel}`,
        text: currentRoundScript.combatCallout,
        emotion: currentRoundScript.emotion === 'calm' ? 'hype' : currentRoundScript.emotion,
        moodFace: currentRoundScript.moodFace,
      };
    }
    if (activeScriptStage === 'closing') {
      return {
        badge: isFinal ? `${currentRoundScript.roundKey} 封神终局` : `${currentRoundScript.roundKey} ${currentRoundScript.moodLabel}`,
        text: currentRoundScript.closingVerdict,
        emotion: isFinal ? 'triumph' : currentRoundScript.emotion,
        moodFace: isFinal ? 'crown' : currentRoundScript.moodFace,
      };
    }
    return {
      badge: currentRoundScript.chapterTitle ?? `${currentRoundScript.roundKey} ${currentRoundScript.moodLabel}`,
      text: currentRoundScript.openingHook,
      emotion: currentRoundScript.emotion,
      moodFace: currentRoundScript.moodFace,
    };
  }, [currentRoundScript, activeScriptStage, dossier]);

  // Pre-warm audio clips for current round (callout + closing) & next round opening so playback has zero lag
  useEffect(() => {
    if (!currentFrame || !activeScript || !currentRoundScript) return;
    const matchId = activeScript.matchId;
    if (currentRoundScript.combatCallout) {
      speechNarrator.prefetch(
        currentRoundScript.combatCallout,
        currentRoundScript.emotion === 'calm' ? 'hype' : currentRoundScript.emotion,
        { matchId, clipKey: `r${currentRoundScript.roundIndex}_callout` }
      );
    }
    if (currentRoundScript.closingVerdict) {
      speechNarrator.prefetch(currentRoundScript.closingVerdict, currentRoundScript.emotion, {
        matchId,
        clipKey: `r${currentRoundScript.roundIndex}_closing`,
      });
    }
    const nextRound = dossier?.rounds[frameIdx + 1];
    const nextEntry = nextRound ? activeScript.rounds[nextRound.roundIndex] : null;
    if (nextEntry?.openingHook) {
      speechNarrator.prefetch(nextEntry.openingHook, nextEntry.emotion, {
        matchId,
        clipKey: `r${nextEntry.roundIndex}_opening`,
      });
    }
  }, [currentFrame, activeScript, currentRoundScript, dossier, frameIdx, settings.commentarySpeech, settings.commentaryVoice]);

  // Speak emotional neural dubbing clips synchronously during replay playback
  useEffect(() => {
    if (paused || !activeScriptSubtitle || !currentFrame || !currentRoundScript || !activeScript) return;
    const key = `${activeReplay?.matchId}-${style}-${activeScript.source}-${settings.commentaryVoice}-${frameIdx}-${activeScriptStage}`;
    if (lastSpokenStageKeyRef.current === key) return;
    lastSpokenStageKeyRef.current = key;
    const priority =
      currentRoundScript.emotion === 'climax' || currentRoundScript.emotion === 'triumph'
        ? 'critical'
        : currentRoundScript.emotion === 'hype' || currentRoundScript.emotion === 'tragic' || activeScriptStage === 'closing'
          ? 'important'
          : 'normal';
    const clipKey = `r${currentRoundScript.roundIndex}_${activeScriptStage}`;
    speechNarrator.speak(
      activeScriptSubtitle.text,
      priority,
      key,
      activeScriptSubtitle.emotion,
      false,
      { matchId: activeScript.matchId, clipKey }
    );
  }, [
    paused,
    activeScriptSubtitle,
    currentFrame,
    currentRoundScript,
    activeReplay?.matchId,
    style,
    activeScript,
    settings.commentaryVoice,
    frameIdx,
    activeScriptStage,
  ]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const rep = JSON.parse(text) as MatchReplayFile;
      if (!Number.isSafeInteger(rep?.seed) || !Array.isArray(rep?.actions)) throw new Error('JSON 缺少 seed 或 actions 字段');
      saveReplayToLibrary(rep);
      setLibrary(loadSavedReplays());
      pendingRoundKeyRef.current = null;
      pendingPovRef.current = rep.finalStandings?.[0]?.playerId ?? null;
      setActiveReplay(rep);
      setLeftTab('commentary');
      setPaused(false);
      setReplayNonce((n) => n + 1);
      setLoadMsg('');
    } catch (err) {
      setLoadMsg(`导入失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const generateDemoReplay = () => {
    const seed = 777000 + Math.floor(Date.now() % 10000);
    const engine = new MatchEngine({
      matchId: `demo_ai_${seed}`,
      seed,
      recordCombatEvents: false,
      players: EIGHT_ARENA_BOTS.map((b, i) => ({
        playerId: `p${i}`,
        name: b.meta.name,
        isHuman: false,
        botId: b.meta.id,
      })),
    });
    const botMap = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    const aiRng = new SeededRng(seed ^ 0x424242);
    while (!engine.isFinished()) {
      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }
    const rep = exportMatchReplay(engine);
    saveReplayToLibrary(rep);
    setLibrary(loadSavedReplays());
    setActiveReplay(rep);
    setLeftTab('commentary');
    setFrameIdx(0);
    setPovId(rep.players[0].playerId);
  };

  const downloadReplayJson = (rep: MatchReplayFile) => {
    const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rep.matchId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="game-layout"
      style={{ gridTemplateRows: currentFrame ? '48px minmax(0, 1fr) 132px' : '48px minmax(0, 1fr)' }}
    >
      <header className="top-hud">
        <div className="hud-group">
          <button className="btn btn-sm" onClick={onExitMenu}>
            ← 主菜单
          </button>
          <span className="round-pill">赛事演播与回放</span>
          {verification && (
            <span
              className="phase-badge"
              style={{
                borderColor: verification.ok ? '#10b981' : '#f43f5e',
                color: verification.ok ? '#34d399' : '#fb7185',
              }}
            >
              {verification.versionMismatch
                ? `旧版 ${verification.versionMismatch.replayGameVersion} 重演`
                : verification.ok
                  ? `✓ ${verification.verifiedRounds} 回合一致`
                  : `✗ 校验失败 · ${verification.mismatchRound ?? '未结束'}`}
            </span>
          )}
        </div>
        <div className="hud-group">
          <CommentaryControls
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            smartDirector={smartDirector}
            onToggleDirector={handleToggleDirector}
            onOpenLlmConfig={() => setShowLlmModal(true)}
          />
          <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <input
            ref={scriptFileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleImportScriptFile}
          />
          <button className="btn btn-cyan btn-sm" onClick={() => { soundEngine.play('ui_click'); fileInputRef.current?.click(); }}>
            导入
          </button>
          <button className="btn btn-gold btn-sm" onClick={() => { soundEngine.play('ui_click'); generateDemoReplay(); }}>
            新赛事
          </button>
          {activeReplay && (
            <button className="btn btn-sm" onClick={() => { soundEngine.play('ui_click'); downloadReplayJson(activeReplay); }}>
              导出
            </button>
          )}
        </div>
      </header>

      <div className="middle-grid" style={{ gridTemplateColumns: '316px minmax(0, 1fr) 244px' }}>
        {/* Left: Switchable Post-Processed Story Script Studio / Replay Library */}
        <aside className="panel left-rail">
          <div className="rail-tabs">
            <button
              className={`btn btn-sm ${leftTab === 'commentary' ? 'btn-gold' : ''}`}
              disabled={!currentFrame}
              onClick={() => setLeftTab('commentary')}
            >
              🎙 剧情解说台
            </button>
            <button
              className={`btn btn-sm ${leftTab === 'library' ? 'btn-gold' : ''}`}
              onClick={() => setLeftTab('library')}
            >
              📂 回放库 ({diskReplays.length + library.length})
            </button>
          </div>

          {leftTab === 'commentary' && currentFrame && dossier && activeScript ? (
            <StoryScriptStudioPanel
              dossier={dossier}
              script={activeScript}
              currentRoundIndex={currentFrame.roundIndex}
              activeStage={activeScriptStage}
              currentPovId={effectivePov}
              povProfile={povProfile}
              llmReady={llmReady}
              llmGenerating={llmGenerating}
              llmError={llmError}
              dubbing={dubbing}
              dubMessage={dubMessage}
              onGenerateLlm={handleGenerateLlmScript}
              onDubScript={handleDubFullScript}
              onOpenLlmConfig={() => setShowLlmModal(true)}
              onImportScript={() => scriptFileInputRef.current?.click()}
              onSelectPlayer={(pid) => handleManualSelectPov(pid)}
              onJumpToFrameIndex={(idx) => {
                setFrameIdx(idx);
                setPaused(false);
              }}
              smartDirector={smartDirector}
              onEnableDirector={() => {
                setSmartDirector(true);
                onUpdateSettings({ ...settings, smartDirector: true });
              }}
            />
          ) : (
            <>
              {diskReplays.length > 0 && (
                <>
                  <div className="rail-title">本地赛事回放 ({diskReplays.length})</div>
                  {diskReplays.map((d) => (
                    <div
                      key={d.filename}
                      className={`standings-card ${activeReplay?.matchId === d.matchId ? 'is-self is-viewing' : ''}`}
                      onClick={() => loadReplayFromUrl(d.filename, d.finalRoundKey || null, d.champion)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 6 }}>
                        <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.matchId}</b>
                        <span style={{ color: d.hasCuratedScript ? '#e9d5ff' : '#fde047', fontSize: 10, whiteSpace: 'nowrap' }}>
                          {d.hasCuratedScript ? '✨ 精修剧本 · ' : ''}
                          {d.finalRoundKey}
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>
                        冠军：{formatPlayerTitle(d.champion, d.championBotId)} ({d.championHp} HP) · {d.rounds} 回合
                      </div>
                    </div>
                  ))}
                </>
              )}

              <div className="rail-title" style={{ marginTop: diskReplays.length > 0 ? 10 : 0 }}>
                浏览器回放库 ({library.length})
              </div>
              {library.length === 0 && diskReplays.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.5 }}>
                  暂无已保存对局。可点击右上角「导入」加载本地赛事文件，或点击「新赛事」生成 8-AI 演播局。
                </div>
              )}
              {library.map((rep) => (
                <div
                  key={rep.matchId}
                  className={`standings-card ${activeReplay?.matchId === rep.matchId ? 'is-self is-viewing' : ''}`}
                  onClick={() => {
                    pendingRoundKeyRef.current = null;
                    pendingPovRef.current = rep.finalStandings?.[0]?.playerId ?? null;
                    setActiveReplay(rep);
                    setLeftTab('commentary');
                    setPaused(false);
                    setReplayNonce((n) => n + 1);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <b>{rep.matchId}</b>
                    <button
                      className="btn btn-sm"
                      style={{ padding: '1px 5px', fontSize: 10 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteReplayFromLibrary(rep.matchId);
                        setLibrary(loadSavedReplays());
                        if (activeReplay?.matchId === rep.matchId) setActiveReplay(null);
                      }}
                    >
                      删
                    </button>
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                    {rep.mode === 'competitive' ? '公平竞技' : rep.mode === 'casual' ? '休闲对战' : '旧版'} · 冠军：{formatPlayerTitle(rep.finalStandings[0]?.name ?? '', rep.finalStandings[0]?.botId)} · Seed #{rep.seed}
                  </div>
                </div>
              ))}
            </>
          )}
        </aside>

        {/* Center: Replay Player */}
        <main className="arena-stage">
          {!currentFrame ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-dim)' }}>
              <p>{loadMsg || '选择左侧一场赛事回放，或点击右上角「新赛事」即可开启后处理剧情解说与大模型润色演播。'}</p>
            </div>
          ) : (
            <>
              <div className="arena-stage-header" style={{ flexWrap: 'wrap', gap: 6 }}>
                <span style={{ color: '#fde047', fontWeight: 700 }}>
                  回合 {currentFrame.roundKey} ({currentFrame.roundType.toUpperCase()})
                </span>
                <button className="btn btn-sm" disabled={frameIdx <= 0} onClick={() => { setFrameIdx((i) => Math.max(0, i - 1)); setPaused(false); }}>
                  ◀ 上一回合
                </button>
                <button
                  className="btn btn-sm"
                  disabled={!verification || frameIdx >= verification.frames.length - 1}
                  onClick={() => { setFrameIdx((i) => i + 1); setPaused(false); }}
                >
                  下一回合 ▶
                </button>
                <button className="btn btn-sm" onClick={() => { setReplayNonce((n) => n + 1); setPaused(false); }}>
                  ↻ 重播
                </button>
                <button className="btn btn-sm" onClick={() => setPaused((p) => !p)}>
                  {paused ? '▶ 继续' : '⏸ 暂停'}
                </button>
                <button className={`btn btn-sm ${autoAdvance ? 'btn-gold' : ''}`} onClick={() => setAutoAdvance((a) => !a)}>
                  {autoAdvance ? '连播:开' : '连播:关'}
                </button>
                {([0.5, 1, 2, 4] as const).map((s) => (
                  <button key={s} className={`btn btn-sm ${speed === s ? 'btn-cyan' : ''}`} onClick={() => setSpeed(s)}>
                    {s}x
                  </button>
                ))}
                {currentPairing && (
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: '#e2e8f0', fontWeight: 600 }}>
                    <span style={{ color: '#38bdf8' }}>蓝方(下)：{team0Label}</span>
                    {' VS '}
                    <span style={{ color: '#fb7185' }}>红方(上)：{team1Label}</span>
                    {' · '}
                    <span style={{ color: '#fde047' }}>
                      {combatClock.cur.toFixed(1)}s / {currentPairing.result.durationSec.toFixed(1)}s
                    </span>
                  </span>
                )}
              </div>

              <LiveCommentarySubtitle
                roundKey={currentFrame.roundKey}
                phase={currentFrame.auctionResult ? 'auction' : currentPairing ? 'combat' : 'prep'}
                activeBeat={null}
                scriptLine={activeScriptSubtitle}
                povProfile={povProfile}
                spotlight={currentSpotlight}
                currentPovId={effectivePov}
                onJumpToPlayer={(pid) => handleManualSelectPov(pid, true)}
              />

              <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                {currentFrame.auctionResult ? (
                  <div style={{ margin: 'auto', maxWidth: 680, padding: 20 }} className="panel">
                    <h3 style={{ marginTop: 0, color: 'var(--gold-bright)' }}>
                      阶段 {currentFrame.roundKey} 公共拍卖结果回放
                    </h3>
                    {currentFrame.auctionResult.lots.map((l) => (
                      <div key={l.lotIndex} style={{ marginBottom: 10, fontSize: 13 }}>
                        <b>拍品 #{l.lotIndex + 1} {l.lot.name}</b>（底价 {l.lot.reservePrice}g）：
                        {l.unsold ? (
                          <span style={{ color: 'var(--text-muted)' }}>流拍</span>
                        ) : (
                          <span style={{ color: '#34d399' }}>
                            {(l.winnerId && displayNameById.get(l.winnerId)) || formatPlayerTitle(l.winnerName ?? '')} 暗标 {l.winningBid}g 胜出，次价实付 {l.paidPrice}g（现金 {l.cashPaid}g + 抵扣券 {l.voucherUsed}g）
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <ArenaCanvas
                    key={`${activeReplay?.matchId}-${frameIdx}-${effectivePov}-${replayNonce}`}
                    mode={currentPairing ? 'combat' : 'planning'}
                    friendlyUnits={currentFrame.snapshotBeforeResolve.players.find((p) => p.playerId === effectivePov)?.board ?? []}
                    combatResult={currentPairing?.result ?? null}
                    combatSpeed={speed}
                    combatPaused={paused}
                    simplifiedVfx={settings.simplifiedVfx}
                    allowDrag={false}
                    onHoverUnit={(info) => {
                      if (!info) {
                        setHoverPayload(null);
                        return;
                      }
                      setHoverPayload({
                        kind: 'unit',
                        unit: info.unit,
                        team: info.team,
                        isOwn: false,
                        liveStats: info.liveStats,
                        hintText: '回放模式 · 悬停实时查看装备与属性 · 右键固定详情卡片',
                        x: info.clientX,
                        y: info.clientY,
                      });
                    }}
                    onRightClickUnit={(u, team) => {
                      setHoverPayload(null);
                      setInspectedUnit({ unit: u, team });
                    }}
                    onCombatProgress={(cur, total) => setCombatClock({ cur, total })}
                    onCombatComplete={() => {
                      if (autoAdvance && verification && frameIdx < verification.frames.length - 1) {
                        const token = ++advanceGuardRef.current;
                        const targetNext = frameIdx + 1;
                        void speechNarrator.waitUntilIdle(4200).then(() => {
                          if (advanceGuardRef.current === token) {
                            setFrameIdx(targetNext);
                          }
                        });
                      }
                    }}
                  />
                )}

                {inspectedUnit && (
                  <UnitInspectorCard
                    unit={inspectedUnit.unit}
                    team={inspectedUnit.team}
                    onClose={() => setInspectedUnit(null)}
                  />
                )}

                <CombatStatsDrawer
                  combatResult={currentPairing?.result ?? null}
                  team0Label={team0Label}
                  team1Label={team1Label}
                />
              </div>

              {/* Round timeline bar */}
              {verification && (
                <div style={{ padding: '6px 12px', background: 'rgba(11,17,30,0.94)', borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 11, color: 'var(--gold)', whiteSpace: 'nowrap' }}>
                    时间轴 {frameIdx + 1}/{verification.frames.length}（{currentFrame.roundKey}）
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, verification.frames.length - 1)}
                    value={frameIdx}
                    onChange={(e) => { setFrameIdx(Number(e.target.value)); setPaused(false); }}
                    style={{ flex: 1 }}
                  />
                </div>
              )}
            </>
          )}
        </main>

        {/* Right: POV Switcher & Tactical Intent Tags */}
        <aside className="panel right-rail">
          <div className="rail-title">
            <span>切换玩家视角</span>
            <span style={{ fontSize: 10, color: smartDirector ? '#d8b4fe' : 'var(--text-dim)' }}>
              {smartDirector ? '导播跟踪中' : '手动锁定'}
            </span>
          </div>
          {currentFrame?.snapshotBeforeResolve.players
            .slice()
            .sort((a, b) => (a.alive !== b.alive ? (a.alive ? -1 : 1) : b.hp - a.hp || a.placement - b.placement))
            .map((p) => {
              const prof = currentProfiles?.[p.playerId];
              const isSpotlight =
                Boolean(currentSpotlight) &&
                (currentSpotlight!.focusPlayerId === p.playerId || currentSpotlight!.opponentPlayerId === p.playerId);
              return (
                <div
                  key={p.playerId}
                  className={`standings-card ${p.playerId === effectivePov ? 'is-self is-viewing' : ''} ${!p.alive ? 'is-dead' : ''}`}
                  onClick={() => handleManualSelectPov(p.playerId)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 4 }}>
                    <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {displayNameById.get(p.playerId) ?? formatPlayerTitle(p.name, p.botId)}
                    </b>
                    <span style={{ color: '#fde047', whiteSpace: 'nowrap' }}>{p.alive ? `${p.hp} HP` : `#${p.placement}`}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-dim)', gap: 4 }}>
                    <span>Lv.{p.level} · {p.gold}g · {p.board.length}人</span>
                    {prof && p.alive && (
                      <span style={{ color: isSpotlight ? '#e9d5ff' : '#7dd3fc', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {isSpotlight ? '🎬 ' : ''}
                        {prof.intentTag}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
        </aside>
      </div>
      {currentFrame && (
        <SpectatorBottomDock
          player={povSnapshot}
          roundKey={currentFrame.roundKey}
          roundActions={currentFrame.roundActions ?? []}
          phaseLabel="回放记录"
          onHover={setHoverPayload}
          onInspectUnit={(u) => setInspectedUnit({ unit: u, team: 0 })}
        />
      )}
      <FloatingTooltip payload={hoverPayload} />
      {showLlmModal && (
        <LlmConfigModal
          settings={settings}
          onSave={onUpdateSettings}
          onClose={() => setShowLlmModal(false)}
        />
      )}
    </div>
  );
};
