import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuctionResult, CombatResult, PlayerStateInternal, TraitId, UnitInstance } from '@arena/shared';
import { SeededRng, deepClone } from '@arena/shared';
import { TRAIT_BY_ID, getActiveBreakpoint } from '@arena/content';
import { CombatPairingRecord, MatchEngine, RecordedActionEntry } from '@arena/game-core';
import { createBotStats, runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import { exportMatchReplay, MatchReplayFile } from '@arena/replay';
import { ArenaCanvas } from '../pixi/ArenaCanvas';
import { soundEngine } from '../audio/soundEngine';
import { ClientSettings, saveReplayToLibrary } from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';
import { CombatStatsDrawer } from '../ui/CombatStatsDrawer';
import { CommentaryControls, CommentaryPanel, LiveCommentarySubtitle } from '../ui/CommentaryPanel';
import { FloatingTooltip, HoverPayload } from '../ui/FloatingTooltip';
import { LlmConfigModal } from '../ui/LlmConfigModal';
import { SpectatorBottomDock } from '../ui/SpectatorBottomDock';
import { UnitInspectorCard } from '../ui/UnitInspectorCard';
import {
  analyzePlayerIntent,
  buildAuctionCommentary,
  buildCombatBeats,
  buildPrepCommentary,
  buildRoundPostCombatCommentary,
  identifyCompLabel,
  pickDirectorSpotlight,
  type CombatSubtitleBeat,
  type CommentaryItem,
  type DirectorSpotlight,
  type PlayerTacticalProfile,
} from '../commentary/commentaryEngine';
import { speechNarrator } from '../commentary/speechNarrator';

function flipCombatPerspective(res: CombatResult): CombatResult {
  return {
    ...res,
    winner: res.winner === 0 ? 1 : res.winner === 1 ? 0 : 'tie',
    survivingTeam0: res.survivingTeam1,
    survivingTeam1: res.survivingTeam0,
    playerDamageToTeam0: res.playerDamageToTeam1,
    playerDamageToTeam1: res.playerDamageToTeam0,
    initialUnits: res.initialUnits.map((u) => ({
      ...u,
      team: u.team === 0 ? 1 : 0,
      row: 7 - u.row,
      col: 6 - u.col,
    })),
    unitStats: res.unitStats.map((s) => ({
      ...s,
      team: s.team === 0 ? 1 : 0,
    })),
    events: res.events.map((ev) => ({
      ...ev,
      fromRow: ev.fromRow !== undefined ? 7 - ev.fromRow : undefined,
      fromCol: ev.fromCol !== undefined ? 6 - ev.fromCol : undefined,
      toRow: ev.toRow !== undefined ? 7 - ev.toRow : undefined,
      toCol: ev.toCol !== undefined ? 6 - ev.toCol : undefined,
      extra:
        ev.extra && typeof ev.extra.team === 'number'
          ? { ...ev.extra, team: ev.extra.team === 0 ? 1 : 0 }
          : ev.extra,
    })),
  };
}

interface ArenaSpectatorViewProps {
  settings: ClientSettings;
  onUpdateSettings: (next: ClientSettings) => void;
  onExitMenu: () => void;
  onOpenReplay: (replay: MatchReplayFile) => void;
}

function createAiMatch(seed: number) {
  const engine = new MatchEngine({
    matchId: `arena_${seed}`,
    seed,
    recordCombatEvents: true,
    players: EIGHT_ARENA_BOTS.map((b, i) => ({
      playerId: `p${i}`,
      name: b.meta.name,
      isHuman: false,
      botId: b.meta.id,
    })),
  });
  const botMap = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
  return { engine, botMap, aiRng: new SeededRng(seed ^ 0x51a7b3) };
}

interface MiniBenchRow {
  botId: string;
  botName: string;
  games: number;
  avgPlacement: number;
  top4Pct: number;
  winPct: number;
  avgLevel: number;
  avgRollGold: number;
  avgXpGold: number;
  avgAuctionSpent: number;
}

interface ActiveSpectatorCombat {
  roundIndex: number;
  roundKey: string;
  pairings: CombatPairingRecord[];
  playersBefore: PlayerStateInternal[];
}

function pickTopSpeechItem(items: CommentaryItem[]): CommentaryItem | null {
  if (items.length === 0) return null;
  const order = { critical: 3, important: 2, normal: 1 };
  return [...items].sort((a, b) => order[b.priority] - order[a.priority])[0] ?? null;
}

export const ArenaSpectatorView: React.FC<ArenaSpectatorViewProps> = ({
  settings,
  onUpdateSettings,
  onExitMenu,
  onOpenReplay,
}) => {
  const [tab, setTab] = useState<'spectate' | 'batch'>('spectate');
  const [leftTab, setLeftTab] = useState<'commentary' | 'detail'>('commentary');
  const sessRef = useRef<ReturnType<typeof createAiMatch> | null>(null);
  if (!sessRef.current) sessRef.current = createAiMatch(Math.floor(Date.now() % 10000000));

  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((v) => v + 1), []);

  const [povId, setPovId] = useState('p0');
  const povIdRef = useRef(povId);
  povIdRef.current = povId;

  const [smartDirector, setSmartDirector] = useState<boolean>(settings.smartDirector ?? true);
  const smartDirectorRef = useRef(smartDirector);
  smartDirectorRef.current = smartDirector;

  const [autoPlay, setAutoPlay] = useState(true);
  const [speed, setSpeed] = useState<number>(2);
  const [spectateStage, setSpectateStage] = useState<'idle' | 'prep_preview' | 'combat'>('idle');
  const [roundActions, setRoundActions] = useState<RecordedActionEntry[]>([]);
  const [activeCombat, setActiveCombat] = useState<ActiveSpectatorCombat | null>(null);
  const [combatClockSec, setCombatClockSec] = useState(0);
  const [lastAuction, setLastAuction] = useState<AuctionResult | null>(null);
  const [savedReplay, setSavedReplay] = useState<MatchReplayFile | null>(null);
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);
  const [inspectedUnit, setInspectedUnit] = useState<{ unit: UnitInstance; team: 0 | 1 } | null>(null);

  // Commentary & Director state
  const [commentaryFeed, setCommentaryFeed] = useState<CommentaryItem[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, PlayerTacticalProfile>>({});
  const [spotlight, setSpotlight] = useState<DirectorSpotlight | null>(null);
  const [showLlmModal, setShowLlmModal] = useState(false);
  const lastSpokenBeatIdRef = useRef<string>('');

  // Batch runner state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [batchRows, setBatchRows] = useState<MiniBenchRow[]>([]);

  const engine = sessRef.current.engine;
  const povPlayer = engine.getPlayer(povId) ?? engine.players[0];

  // Sync speech synthesizer settings & cleanup on unmount / tab switch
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
    if (tab !== 'spectate') speechNarrator.stop();
    return () => {
      speechNarrator.stop();
    };
  }, [tab]);

  const appendCommentary = useCallback((incoming: CommentaryItem[]) => {
    if (incoming.length === 0) return;
    setCommentaryFeed((prev) => {
      const seen = new Set(prev.map((x) => x.id));
      const fresh = incoming.filter((x) => !seen.has(x.id));
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh].slice(-160);
    });
  }, []);

  const handleToggleDirector = useCallback(() => {
    setSmartDirector((prev) => {
      const next = !prev;
      onUpdateSettings({ ...settings, smartDirector: next });
      return next;
    });
  }, [onUpdateSettings, settings]);

  const handleManualSelectPov = useCallback(
    (playerId: string, keepDirector = false) => {
      if (playerId !== povIdRef.current) {
        setPovId(playerId);
        if (!keepDirector && smartDirectorRef.current) {
          setSmartDirector(false);
          onUpdateSettings({ ...settings, smartDirector: false });
        }
      }
    },
    [onUpdateSettings, settings]
  );

  // Orient active combat pairing for whichever AI the spectator is currently watching
  const orientedCombat = useMemo(() => {
    if (!activeCombat) return null;
    const { pairings, playersBefore, roundKey } = activeCombat;
    const pairing =
      pairings.find((p) => p.team0PlayerId === povId || (!p.isGhost && p.team1PlayerId === povId)) ??
      pairings.find((p) => p.team1PlayerId === povId) ??
      pairings[0];
    if (!pairing) return null;
    const isPovTeam1 = pairing.team1PlayerId === povId && !pairing.isGhost;
    const result = isPovTeam1 ? flipCombatPerspective(pairing.result) : pairing.result;
    const byId = new Map(playersBefore.map((p) => [p.playerId, p]));
    const team0Player = isPovTeam1 ? byId.get(pairing.team1PlayerId) : byId.get(pairing.team0PlayerId);
    const team1Player = isPovTeam1 ? byId.get(pairing.team0PlayerId) : byId.get(pairing.team1PlayerId);
    const team0Name = team0Player?.name ?? povPlayer.name;
    const team1Name = isPovTeam1
      ? (team1Player?.name ?? '对手')
      : pairing.team1Name;

    return {
      pairing,
      result,
      roundKey,
      team0Name,
      team1Name,
      team0Comp: team0Player ? identifyCompLabel(team0Player) : undefined,
      team1Comp: !pairing.isPve && team1Player ? identifyCompLabel(team1Player) : undefined,
      isPve: pairing.isPve,
    };
  }, [activeCombat, povId, povPlayer.name]);

  // Reset combat subtitle clock when switching POV to another battle mid-combat
  useEffect(() => {
    setCombatClockSec(0);
    lastSpokenBeatIdRef.current = '';
  }, [orientedCombat?.result]);

  // Pre-computed synced in-combat subtitle beats for the currently viewed battle
  const combatBeats = useMemo<CombatSubtitleBeat[]>(() => {
    if (!orientedCombat) return [];
    const matchesSpotlight =
      Boolean(spotlight) &&
      spotlight!.roundKey === orientedCombat.roundKey &&
      (spotlight!.focusPlayerId === povId || spotlight!.opponentPlayerId === povId);
    return buildCombatBeats({
      combatResult: orientedCombat.result,
      roundKey: orientedCombat.roundKey,
      team0Name: orientedCombat.team0Name,
      team1Name: orientedCombat.team1Name,
      team0Comp: orientedCombat.team0Comp,
      team1Comp: orientedCombat.team1Comp,
      spotlightBadge: matchesSpotlight ? spotlight?.badge : undefined,
      isPve: orientedCombat.isPve,
    });
  }, [orientedCombat, spotlight, povId]);

  const activeCombatBeat = useMemo<CombatSubtitleBeat | null>(() => {
    if (combatBeats.length === 0) return null;
    let cur = combatBeats[0];
    for (const b of combatBeats) {
      if (b.t <= combatClockSec + 0.08) cur = b;
      else break;
    }
    return cur;
  }, [combatBeats, combatClockSec]);

  // Trigger speech narration as new in-combat subtitle beats arrive
  useEffect(() => {
    if (tab !== 'spectate' || spectateStage !== 'combat' || !activeCombatBeat) return;
    if (lastSpokenBeatIdRef.current === activeCombatBeat.id) return;
    lastSpokenBeatIdRef.current = activeCombatBeat.id;
    speechNarrator.speak(
      activeCombatBeat.speechText ?? activeCombatBeat.text,
      activeCombatBeat.priority,
      activeCombatBeat.id
    );
  }, [tab, spectateStage, activeCombatBeat]);

  // Live fallback tactical profile for POV (even before first round advances)
  const povProfile = useMemo<PlayerTacticalProfile>(() => {
    return (
      profilesById[povPlayer.playerId] ??
      analyzePlayerIntent(povPlayer, roundActions, engine.stage)
    );
  }, [profilesById, povPlayer, roundActions, engine.stage]);

  // Beat 1: Run all 8 AIs' planning/buying turns and pause briefly to show their purchases, shops & benches!
  const runPrepShoppingPhase = useCallback(() => {
    const sess = sessRef.current!;
    const eng = sess.engine;
    if (eng.isFinished()) return;

    const rIndex = eng.roundIndex;
    const rKey = eng.roundKey;
    const rStage = eng.stage;
    const logStart = eng.actionLog.length;

    runAiTurnsForCurrentPhase(eng, sess.botMap, sess.aiRng);
    if (eng.phase === 'augment_select') {
      eng.resolveAugmentPhase();
      runAiTurnsForCurrentPhase(eng, sess.botMap, sess.aiRng);
    }
    const acts = eng.actionLog.slice(logStart);
    setRoundActions(acts);

    if (eng.phase === 'auction') {
      const aRes = eng.resolveAuctionPhase();
      soundEngine.play('auction_gavel');
      setLastAuction(aRes);
      setActiveCombat(null);
      setSpotlight(null);
      setSpectateStage('idle');

      const aucItems = buildAuctionCommentary(rIndex, aRes, eng.players);
      appendCommentary(aucItems);
      const topSpeech = pickTopSpeechItem(aucItems);
      if (topSpeech) {
        speechNarrator.speak(topSpeech.speechText ?? topSpeech.headline, topSpeech.priority, topSpeech.id);
      }
    } else {
      const { profilesByPlayerId, items } = buildPrepCommentary({
        roundIndex: rIndex,
        roundKey: rKey,
        stage: rStage,
        players: eng.players,
        roundActions: acts,
        povPlayerId: povIdRef.current,
      });
      setProfilesById(profilesByPlayerId);
      appendCommentary(items);

      // If Smart Director is on and someone just hit a 3-star in prep, immediately cut camera to them!
      if (smartDirectorRef.current) {
        const starHighlight = items.find((i) => i.badge === '三星降临' && i.players.length > 0);
        if (starHighlight) {
          setPovId(starHighlight.players[0].playerId);
        }
      }

      const topSpeech = pickTopSpeechItem(items);
      if (topSpeech) {
        speechNarrator.speak(topSpeech.speechText ?? topSpeech.headline, topSpeech.priority, topSpeech.id);
      }

      setActiveCombat(null);
      setSpectateStage('prep_preview');
    }
    refresh();
  }, [appendCommentary, refresh]);

  // Beat 2: Launch live combat animation (without refreshing shops yet!)
  const startSpectatorCombat = useCallback(() => {
    const sess = sessRef.current!;
    const eng = sess.engine;
    if (eng.isFinished()) return;

    const roundIndexNow = eng.roundIndex;
    const roundKeyNow = eng.roundKey;
    const playersBefore = deepClone(eng.players);
    const pairings = eng.beginCombatPhase();

    if (pairings.length > 0) {
      const spot = pickDirectorSpotlight({
        roundKey: roundKeyNow,
        pairings,
        playersBefore,
        roundActions,
      });
      setSpotlight(spot);

      if (smartDirectorRef.current && spot) {
        setPovId(spot.focusPlayerId);
        if (spot.score >= 70) {
          appendCommentary([
            {
              id: `dir-${roundIndexNow}-${spot.focusPlayerId}`,
              roundIndex: roundIndexNow,
              roundKey: roundKeyNow,
              category: 'director',
              priority: spot.score >= 95 ? 'important' : 'normal',
              badge: `导播·${spot.badge}`,
              headline: spot.reason,
              players: [
                { playerId: spot.focusPlayerId, name: spot.focusName },
                ...(spot.opponentPlayerId !== 'pve'
                  ? [{ playerId: spot.opponentPlayerId, name: spot.opponentName }]
                  : []),
              ],
            },
          ]);
        }
      }

      lastSpokenBeatIdRef.current = '';
      setCombatClockSec(0);
      setActiveCombat({
        roundIndex: roundIndexNow,
        roundKey: roundKeyNow,
        pairings,
        playersBefore,
      });
      setSpectateStage('combat');
    } else {
      eng.finishCombatPhase();
      setSpectateStage('idle');
    }
    refresh();
  }, [appendCommentary, refresh, roundActions]);

  // Beat 3: Settle combat damage, economy & refresh next-round shops at COMBAT END!
  const finishSpectatorCombat = useCallback(() => {
    const eng = sessRef.current!.engine;
    const prevCombat = activeCombat;
    let elimIds: string[] = [];

    if (eng.phase === 'combat') {
      const summary = eng.finishCombatPhase();
      elimIds = summary.eliminatedPlayerIds;
    }

    if (prevCombat) {
      const postItems = buildRoundPostCombatCommentary({
        roundIndex: prevCombat.roundIndex,
        roundKey: prevCombat.roundKey,
        pairings: prevCombat.pairings,
        playersBefore: prevCombat.playersBefore,
        playersAfter: eng.players,
        eliminatedPlayerIds: elimIds,
        povPlayerId: povIdRef.current,
      });
      appendCommentary(postItems);
      const topPost = pickTopSpeechItem(postItems);
      if (topPost && topPost.priority !== 'normal') {
        speechNarrator.speak(topPost.speechText ?? topPost.headline, topPost.priority, topPost.id);
      }
    }

    if (eng.isFinished()) {
      const champ = [...eng.players].sort((a, b) => a.placement - b.placement)[0];
      if (champ) {
        const finale: CommentaryItem = {
          id: `finale-${eng.matchId}`,
          roundIndex: eng.roundIndex,
          roundKey: eng.roundKey,
          category: 'summary',
          priority: 'critical',
          badge: '冠军加冕',
          headline: `🏆 ${champ.name} 夺得本场 AI 竞技场冠军！`,
          detail: `终局阵容：${identifyCompLabel(champ)} · Lv.${champ.level} · 剩余 ${champ.hp} HP · ${champ.totalWins}胜${champ.totalLosses}负`,
          players: [{ playerId: champ.playerId, name: champ.name }],
          speechText: `比赛结束！恭喜 ${champ.name} 凭借 ${identifyCompLabel(champ)} 夺得本场冠军！`,
        };
        appendCommentary([finale]);
        speechNarrator.speak(finale.speechText ?? finale.headline, 'critical', finale.id);
      }
      const rep = exportMatchReplay(eng);
      saveReplayToLibrary(rep);
      setSavedReplay(rep);
    }
    setActiveCombat(null);
    setSpectateStage('idle');
    refresh();
  }, [activeCombat, appendCommentary, refresh]);

  const stepOnePhase = useCallback(() => {
    if (spectateStage === 'prep_preview') {
      startSpectatorCombat();
    } else if (spectateStage === 'idle') {
      runPrepShoppingPhase();
    }
  }, [runPrepShoppingPhase, spectateStage, startSpectatorCombat]);

  // Auto-step timer: Idle -> AI Prep Shopping Showcase (1.4-2.4s) -> Combat -> Combat End Shop Refresh
  useEffect(() => {
    if (tab !== 'spectate' || !autoPlay || spectateStage === 'combat' || engine.isFinished()) return;
    if (spectateStage === 'idle') {
      const id = window.setTimeout(() => runPrepShoppingPhase(), Math.max(260, Math.round(700 / speed)));
      return () => window.clearTimeout(id);
    }
    if (spectateStage === 'prep_preview') {
      const id = window.setTimeout(() => startSpectatorCombat(), Math.max(950, Math.round(2500 / speed)));
      return () => window.clearTimeout(id);
    }
  }, [tab, autoPlay, spectateStage, engine.roundIndex, engine.phase, speed, runPrepShoppingPhase, startSpectatorCombat]);

  const startNewSpectatorMatch = () => {
    speechNarrator.stop();
    sessRef.current = createAiMatch(Math.floor(Date.now() % 10000000) + 77);
    setActiveCombat(null);
    setCombatClockSec(0);
    setSpectateStage('idle');
    setRoundActions([]);
    setLastAuction(null);
    setSavedReplay(null);
    setCommentaryFeed([]);
    setProfilesById({});
    setSpotlight(null);
    lastSpokenBeatIdRef.current = '';
    setPovId('p0');
    refresh();
  };

  // Run a complete 8-AI match instantly in background and open it in the Post-Processed Broadcast Studio
  const launchPostProcessedBroadcast = () => {
    speechNarrator.stop();
    soundEngine.play('ui_click');
    const seed = Math.floor(Date.now() % 10000000) + 331;
    const eng = new MatchEngine({
      matchId: `broadcast_${seed}`,
      seed,
      recordCombatEvents: false,
      players: EIGHT_ARENA_BOTS.map((b, i) => ({
        playerId: `p${i}`,
        name: b.meta.name,
        isHuman: false,
        botId: b.meta.id,
      })),
    });
    const bm = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
    const rng = new SeededRng(seed ^ 0x71a5c9);
    while (!eng.isFinished()) {
      runAiTurnsForCurrentPhase(eng, bm, rng);
      if (eng.phase === 'augment_select') eng.resolveAugmentPhase();
      else if (eng.phase === 'auction') eng.resolveAuctionPhase();
      else eng.resolveCombatPhase();
    }
    const rep = exportMatchReplay(eng);
    saveReplayToLibrary(rep);
    onOpenReplay(rep);
  };

  // In-browser chunked mini-tournament runner (8 or 16 games)
  const runInBrowserBatch = (totalGames: number) => {
    if (batchRunning) return;
    setBatchRunning(true);
    setBatchProgress({ done: 0, total: totalGames });
    const acc = new Map<string, any>();
    let g = 0;

    const runChunk = () => {
      const end = Math.min(totalGames, g + 2);
      for (; g < end; g++) {
        const seed = 310000 + g * 197;
        const rotated = EIGHT_ARENA_BOTS.map((_, i) => EIGHT_ARENA_BOTS[(i + g) % 8]);
        const eng = new MatchEngine({
          matchId: `mini_${g}`,
          seed,
          recordCombatEvents: false,
          players: rotated.map((b, i) => ({ playerId: `p${i}`, name: b.meta.name, isHuman: false, botId: b.meta.id })),
        });
        const bm = new Map(rotated.map((b, i) => [`p${i}`, b]));
        const sm = new Map(rotated.map((b, i) => [`p${i}`, createBotStats(b.meta.id)]));
        const rng = new SeededRng(seed ^ 0x112233);
        while (!eng.isFinished()) {
          runAiTurnsForCurrentPhase(eng, bm, rng, sm);
          if (eng.phase === 'augment_select') eng.resolveAugmentPhase();
          else if (eng.phase === 'auction') eng.resolveAuctionPhase();
          else eng.resolveCombatPhase();
        }
        for (const p of eng.players) {
          const meta = bm.get(p.playerId)!.meta;
          const row = acc.get(p.botId) ?? {
            botId: p.botId,
            botName: meta.name,
            games: 0,
            rankSum: 0,
            top4: 0,
            wins: 0,
            lvlSum: 0,
            rollSum: 0,
            xpSum: 0,
            aucSum: 0,
          };
          row.games++;
          row.rankSum += p.placement;
          if (p.placement <= 4) row.top4++;
          if (p.placement === 1) row.wins++;
          row.lvlSum += p.level;
          row.rollSum += p.totalGoldRolled;
          row.xpSum += p.totalGoldLeveled;
          row.aucSum += p.totalAuctionSpent;
          acc.set(p.botId, row);
        }
      }

      setBatchProgress({ done: g, total: totalGames });
      const rows: MiniBenchRow[] = [...acc.values()]
        .map((r) => ({
          botId: r.botId,
          botName: r.botName,
          games: r.games,
          avgPlacement: Number((r.rankSum / r.games).toFixed(2)),
          top4Pct: Number(((r.top4 / r.games) * 100).toFixed(1)),
          winPct: Number(((r.wins / r.games) * 100).toFixed(1)),
          avgLevel: Number((r.lvlSum / r.games).toFixed(2)),
          avgRollGold: Number((r.rollSum / r.games).toFixed(1)),
          avgXpGold: Number((r.xpSum / r.games).toFixed(1)),
          avgAuctionSpent: Number((r.aucSum / r.games).toFixed(1)),
        }))
        .sort((a, b) => a.avgPlacement - b.avgPlacement);
      setBatchRows(rows);

      if (g < totalGames) {
        window.setTimeout(runChunk, 12);
      } else {
        setBatchRunning(false);
      }
    };
    window.setTimeout(runChunk, 12);
  };

  return (
    <div
      className="game-layout"
      style={{ gridTemplateRows: tab === 'spectate' ? '48px minmax(0, 1fr) 132px' : '48px minmax(0, 1fr)' }}
    >
      <header className="top-hud">
        <div className="hud-group">
          <button className="btn btn-sm" onClick={onExitMenu}>
            ← 主菜单
          </button>
          <span className="round-pill">AI 竞技场</span>
          <button className={`btn btn-sm ${tab === 'spectate' ? 'btn-gold' : ''}`} onClick={() => setTab('spectate')}>
            8-AI 实时观战
          </button>
          <button className={`btn btn-sm ${tab === 'batch' ? 'btn-gold' : ''}`} onClick={() => setTab('batch')}>
            多局评测
          </button>
          <button
            className="btn btn-sm btn-audio-amb"
            title="先完整跑完一局8-AI赛事，再以上帝视角后处理生成跌宕起伏的解说剧本（支持大模型润色）"
            onClick={launchPostProcessedBroadcast}
          >
            🎬 后处理演播室
          </button>
        </div>

        {tab === 'spectate' ? (
          <div className="hud-group">
            <span className="phase-badge">
              {engine.roundKey} · {povPlayer.name}
            </span>
            <CommentaryControls
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              smartDirector={smartDirector}
              onToggleDirector={handleToggleDirector}
              onOpenLlmConfig={() => setShowLlmModal(true)}
            />
            <button
              className="btn btn-sm btn-cyan"
              onClick={() => {
                soundEngine.play('ui_click');
                setAutoPlay((v) => !v);
              }}
            >
              {autoPlay ? '暂停' : '自动'}
            </button>
            <button
              className="btn btn-sm"
              disabled={Boolean(activeCombat) || engine.isFinished()}
              onClick={() => {
                soundEngine.play('ui_click');
                stepOnePhase();
              }}
            >
              {spectateStage === 'prep_preview' ? '开战 ▶' : '备战 ▶'}
            </button>
            {([1, 2, 4] as const).map((s) => (
              <button
                key={s}
                className={`btn btn-sm ${speed === s ? 'btn-gold' : ''}`}
                onClick={() => {
                  soundEngine.play('ui_click');
                  setSpeed(s);
                }}
              >
                {s}x
              </button>
            ))}
            <button
              className="btn btn-sm"
              onClick={() => {
                soundEngine.play('ui_click');
                startNewSpectatorMatch();
              }}
            >
              新局
            </button>
            <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
          </div>
        ) : (
          <div className="hud-group">
            <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
          </div>
        )}
      </header>

      {tab === 'spectate' ? (
        <div className="middle-grid" style={{ gridTemplateColumns: '272px minmax(0, 1fr) 248px' }}>
          {/* Left: Live Commentary Studio & Selected AI Detail */}
          <aside className="panel left-rail">
            <div className="rail-tabs">
              <button
                className={`btn btn-sm ${leftTab === 'commentary' ? 'btn-gold' : ''}`}
                onClick={() => setLeftTab('commentary')}
              >
                🎙 赛事解说
              </button>
              <button
                className={`btn btn-sm ${leftTab === 'detail' ? 'btn-gold' : ''}`}
                onClick={() => setLeftTab('detail')}
              >
                📊 羁绊详情
              </button>
            </div>

            {leftTab === 'commentary' ? (
              <CommentaryPanel
                povProfile={povProfile}
                spotlight={spotlight}
                items={commentaryFeed}
                currentPovId={povId}
                onSelectPlayer={(pid) => handleManualSelectPov(pid)}
                smartDirector={smartDirector}
                onEnableDirector={() => {
                  setSmartDirector(true);
                  onUpdateSettings({ ...settings, smartDirector: true });
                }}
              />
            ) : (
              <>
                <div className="rail-title">
                  <span>{povPlayer.name}</span>
                  <span style={{ color: '#fde047' }}>{povPlayer.gold}g</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 6 }}>
                  Lv.{povPlayer.level} · HP {povPlayer.hp} · {povPlayer.totalWins}胜 {povPlayer.totalLosses}负
                  <br />
                  D牌金 {povPlayer.totalGoldRolled}g · 经验金 {povPlayer.totalGoldLeveled}g · 拍卖 {povPlayer.totalAuctionSpent}g
                </div>

                <div className="rail-title">激活羁绊</div>
                {Object.entries(povPlayer.activeTraits)
                  .filter(([tid, c]) => getActiveBreakpoint(tid as TraitId, c) !== null)
                  .map(([tid, c]) => (
                    <div key={tid} className="trait-row active" style={{ borderLeftColor: TRAIT_BY_ID[tid as TraitId]?.color }}>
                      <span>{TRAIT_BY_ID[tid as TraitId]?.name}</span>
                      <span className="pill">{c}</span>
                    </div>
                  ))}

                {lastAuction && (
                  <div style={{ marginTop: 8 }}>
                    <div className="rail-title">最近公共拍卖 ({lastAuction.roundKey})</div>
                    {lastAuction.lots.map((l) => (
                      <div key={l.lotIndex} style={{ fontSize: 11, color: '#cbd5e1', marginBottom: 5 }}>
                        <b>{l.lot.name}</b>：
                        {l.unsold ? '流拍' : `${l.winnerName} 实付 ${l.paidPrice}g (标${l.winningBid}g)`}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {savedReplay ? (
              <button className="btn btn-gold btn-sm" style={{ marginTop: 'auto', flexShrink: 0 }} onClick={() => onOpenReplay(savedReplay)}>
                ✨ 进入后处理解说演播室 →
              </button>
            ) : (
              <button
                className="btn btn-sm"
                style={{ marginTop: 'auto', flexShrink: 0, fontSize: 11, color: '#e9d5ff', borderColor: 'rgba(168,85,247,0.45)' }}
                onClick={launchPostProcessedBroadcast}
              >
                ✨ 一键生成完整后处理剧本局 →
              </button>
            )}
          </aside>

          {/* Center: Live PixiJS Arena */}
          <main className="arena-stage">
            <div
              className="arena-stage-header"
              style={{
                color: spectateStage === 'prep_preview' ? '#fef08a' : '#7dd3fc',
                borderBottomColor: spectateStage === 'prep_preview' ? 'rgba(250,204,21,0.35)' : undefined,
              }}
            >
              <span>
                {spectateStage === 'prep_preview'
                  ? `🛒 AI 备战采购展示 (回合 ${engine.roundKey}) · ${povPlayer.name} [${povProfile.intentTag}]`
                  : orientedCombat
                    ? `⚔️ ${orientedCombat.roundKey} · ${orientedCombat.team0Name} vs ${orientedCombat.team1Name}${spotlight && (spotlight.focusPlayerId === povId || spotlight.opponentPlayerId === povId) ? ` · 🎬 ${spotlight.badge}` : ''}`
                    : `回合 ${engine.roundKey} · 准备进入 AI 采购阶段`}
              </span>
            </div>
            <LiveCommentarySubtitle
              roundKey={orientedCombat?.roundKey ?? engine.roundKey}
              phase={orientedCombat ? 'combat' : spectateStage === 'prep_preview' ? 'prep' : 'idle'}
              activeBeat={activeCombatBeat}
              povProfile={povProfile}
              spotlight={spotlight}
              currentPovId={povId}
              onJumpToPlayer={(pid) => handleManualSelectPov(pid, true)}
            />
            <ArenaCanvas
              mode={orientedCombat ? 'combat' : 'planning'}
              friendlyUnits={povPlayer.board}
              constructChoice={povPlayer.constructChoice}
              showConstruct={(povPlayer.activeTraits.clockwork_forge ?? 0) >= 2}
              combatResult={orientedCombat?.result ?? null}
              combatSpeed={speed}
              combatPaused={!autoPlay && Boolean(orientedCombat)}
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
                  hintText: 'AI 观战 · 悬停查看装备与属性 · 右键固定详情卡片',
                  x: info.clientX,
                  y: info.clientY,
                });
              }}
              onRightClickUnit={(u, team) => {
                setHoverPayload(null);
                setInspectedUnit({ unit: u, team });
              }}
              onCombatProgress={(cur) => setCombatClockSec(cur)}
              onCombatComplete={finishSpectatorCombat}
            />

            {inspectedUnit && (
              <UnitInspectorCard
                unit={inspectedUnit.unit}
                team={inspectedUnit.team}
                onClose={() => setInspectedUnit(null)}
              />
            )}
            <CombatStatsDrawer
              combatResult={orientedCombat?.result ?? null}
              team0Label={orientedCombat?.team0Name ?? povPlayer.name}
              team1Label={orientedCombat?.team1Name ?? '对手'}
            />
          </main>

          {/* Right: 8 AI POV Switcher with Live Intent Badges */}
          <aside className="panel right-rail">
            <div className="rail-title">
              <span>8 AI 实时排行</span>
              <span style={{ fontSize: 10, color: smartDirector ? '#d8b4fe' : 'var(--text-dim)' }}>
                {smartDirector ? '导播跟踪中' : '手动锁定'}
              </span>
            </div>
            {[...engine.players]
              .sort((a, b) => (a.alive !== b.alive ? (a.alive ? -1 : 1) : b.hp - a.hp || a.placement - b.placement))
              .map((p, idx) => {
                const prof = profilesById[p.playerId];
                const isSpotlight =
                  Boolean(spotlight) &&
                  (spotlight!.focusPlayerId === p.playerId || spotlight!.opponentPlayerId === p.playerId);
                return (
                  <div
                    key={p.playerId}
                    className={`standings-card ${p.playerId === povId ? 'is-viewing is-self' : ''} ${!p.alive ? 'is-dead' : ''}`}
                    onClick={() => handleManualSelectPov(p.playerId)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 4 }}>
                      <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        #{p.alive ? idx + 1 : p.placement} {p.name}
                      </b>
                      <span style={{ color: '#fde047', whiteSpace: 'nowrap' }}>{p.alive ? `${p.hp} HP` : '淘汰'}</span>
                    </div>
                    <div className="hp-bar-track">
                      <div
                        className={`hp-bar-fill ${p.hp <= 25 ? 'low' : p.hp <= 55 ? 'mid' : ''}`}
                        style={{ width: `${Math.max(0, Math.min(100, p.hp))}%` }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: 'var(--text-dim)', gap: 4 }}>
                      <span>
                        Lv.{p.level} · {p.gold}g
                        {p.winStreak >= 3 ? ` · ${p.winStreak}连胜` : p.lossStreak >= 3 ? ` · ${p.lossStreak}连败` : ''}
                      </span>
                      {prof && p.alive && (
                        <span
                          style={{
                            color: isSpotlight ? '#e9d5ff' : '#7dd3fc',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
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
      ) : (
        <div className="panel" style={{ padding: 20, overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, color: 'var(--gold-bright)' }}>AI 竞技场批量对称联赛</h2>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>
                8 名风格迥异的 AI 轮换席位公平对决（如需运行 1,000 局大型联赛，请双击根目录 <code>运行批量比赛.bat</code>）
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-cyan" disabled={batchRunning} onClick={() => runInBrowserBatch(8)}>
                运行 8 局测试
              </button>
              <button className="btn btn-gold" disabled={batchRunning} onClick={() => runInBrowserBatch(16)}>
                运行 16 局联赛
              </button>
            </div>
          </div>

          {batchRunning && (
            <div style={{ marginBottom: 12, color: '#7dd3fc', fontWeight: 700 }}>
              正在后台计算对局：{batchProgress.done} / {batchProgress.total} ...
            </div>
          )}

          {batchRows.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-gold)', color: 'var(--gold)' }}>
                  <th style={{ padding: 8, textAlign: 'left' }}>排名</th>
                  <th style={{ padding: 8, textAlign: 'left' }}>AI 角色</th>
                  <th style={{ padding: 8 }}>平均名次</th>
                  <th style={{ padding: 8 }}>前四率</th>
                  <th style={{ padding: 8 }}>登顶率</th>
                  <th style={{ padding: 8 }}>平均人口</th>
                  <th style={{ padding: 8 }}>平均 D 牌金</th>
                  <th style={{ padding: 8 }}>平均经验金</th>
                  <th style={{ padding: 8 }}>平均拍卖耗资</th>
                </tr>
              </thead>
              <tbody>
                {batchRows.map((r, i) => (
                  <tr key={r.botId} style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'center' }}>
                    <td style={{ padding: 8, textAlign: 'left', fontWeight: 800, color: i === 0 ? '#fde047' : '#cbd5e1' }}>
                      #{i + 1}
                    </td>
                    <td style={{ padding: 8, textAlign: 'left', fontWeight: 700 }}>{r.botName}</td>
                    <td style={{ padding: 8, fontWeight: 800, color: '#7dd3fc' }}>{r.avgPlacement}</td>
                    <td style={{ padding: 8 }}>{r.top4Pct}%</td>
                    <td style={{ padding: 8, color: '#34d399' }}>{r.winPct}%</td>
                    <td style={{ padding: 8 }}>{r.avgLevel}</td>
                    <td style={{ padding: 8 }}>{r.avgRollGold}g</td>
                    <td style={{ padding: 8 }}>{r.avgXpGold}g</td>
                    <td style={{ padding: 8, color: '#c084fc' }}>{r.avgAuctionSpent}g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {tab === 'spectate' && (
        <SpectatorBottomDock
          player={povPlayer}
          roundKey={orientedCombat?.roundKey ?? engine.roundKey}
          roundActions={roundActions}
          phaseLabel={spectateStage === 'prep_preview' ? '备战采购' : orientedCombat ? '战斗中' : '准备中'}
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
