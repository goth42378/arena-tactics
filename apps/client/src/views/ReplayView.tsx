import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { UnitInstance } from '@arena/shared';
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
import { FloatingTooltip, HoverPayload } from '../ui/FloatingTooltip';
import { SpectatorBottomDock } from '../ui/SpectatorBottomDock';
import { UnitInspectorCard } from '../ui/UnitInspectorCard';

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
}

const TEAM_DISPLAY_NAMES: Record<string, string> = {
  gpt_tide_v1: 'GPT 潮汐 V1',
  apex_v31: 'AI-APEX v3.1',
  apex_v2: 'AI-APEX v2.0',
  antigravity_v1: 'Antigravity V1',
};

function formatPlayerTitle(name: string, botId?: string): string {
  const cn = botId ? TEAM_DISPLAY_NAMES[botId] : undefined;
  return cn ? `${cn} (${name})` : name;
}

export const ReplayView: React.FC<ReplayViewProps> = ({ settings, onUpdateSettings, initialReplay, onExitMenu }) => {
  const [library, setLibrary] = useState<MatchReplayFile[]>(() => loadSavedReplays());
  const [diskReplays, setDiskReplays] = useState<DiskReplayMeta[]>([]);
  const [activeReplay, setActiveReplay] = useState<MatchReplayFile | null>(initialReplay ?? null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [povId, setPovId] = useState<string>('');
  const [speed, setSpeed] = useState<0.5 | 1 | 2 | 4>(() => {
    const sp = Number(new URLSearchParams(window.location.search).get('speed'));
    return sp === 0.5 || sp === 1 || sp === 2 || sp === 4 ? sp : 1;
  });
  const [paused, setPaused] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [combatClock, setCombatClock] = useState<{ cur: number; total: number }>({ cur: 0, total: 0 });
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);
  const [inspectedUnit, setInspectedUnit] = useState<{ unit: UnitInstance; team: 0 | 1 } | null>(null);
  const [loadMsg, setLoadMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRoundKeyRef = useRef<string | null>(new URLSearchParams(window.location.search).get('round'));
  const pendingPovRef = useRef<string | null>(new URLSearchParams(window.location.search).get('pov'));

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
    const res = verifyAndReplayMatch(activeReplay, true);
    return res;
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
    setReplayNonce((n) => n + 1);
  }, [verification, activeReplay]);

  const currentFrame = verification?.frames[Math.min(frameIdx, Math.max(0, (verification?.frames.length ?? 1) - 1))] ?? null;
  const effectivePov = povId || activeReplay?.players[0]?.playerId || 'p0';
  const povSnapshot = useMemo(() => {
    if (!currentFrame) return null;
    return currentFrame.snapshotBeforeResolve.players.find((p) => p.playerId === effectivePov) ?? null;
  }, [currentFrame, effectivePov]);

  useEffect(() => {
    setHoverPayload(null);
    setInspectedUnit(null);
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
        name: `${b.meta.code} ${b.meta.name}`,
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
          <span className="round-pill">比赛回放 (确定性校验)</span>
          {verification && (
            <span
              className="phase-badge"
              style={{
                borderColor: verification.ok ? '#10b981' : '#f43f5e',
                color: verification.ok ? '#34d399' : '#fb7185',
              }}
            >
              {verification.versionMismatch
                ? `旧版本 ${verification.versionMismatch.replayGameVersion} · 当前规则重演，结果可能不同`
                : verification.ok
                  ? `✓ ${verification.verifiedRounds} 个回合状态、操作及排名一致`
                  : `✗ 校验失败 · ${verification.mismatchRound ?? '对局未结束'}`}
            </span>
          )}
        </div>
        <div className="hud-group">
          <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button className="btn btn-cyan btn-sm" onClick={() => { soundEngine.play('ui_click'); fileInputRef.current?.click(); }}>
            导入回放 JSON
          </button>
          <button className="btn btn-gold btn-sm" onClick={() => { soundEngine.play('ui_click'); generateDemoReplay(); }}>
            一键生成 8-AI 演示回放
          </button>
          {activeReplay && (
            <button className="btn btn-sm" onClick={() => { soundEngine.play('ui_click'); downloadReplayJson(activeReplay); }}>
              导出 JSON
            </button>
          )}
        </div>
      </header>

      <div className="middle-grid" style={{ gridTemplateColumns: '268px minmax(0, 1fr) 252px' }}>
        {/* Left: Disk Tournament Replays + Browser Library */}
        <aside className="panel left-rail">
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
                    <span style={{ color: '#fde047', fontSize: 10, whiteSpace: 'nowrap' }}>{d.finalRoundKey}</span>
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
              暂无已保存对局。可点击上方「导入回放 JSON」加载本地赛事文件，或点击「一键生成 8-AI 演示回放」。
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
                {rep.mode === 'competitive' ? '公平竞技' : rep.mode === 'casual' ? '休闲对战' : '旧版'} · 冠军：{rep.finalStandings[0]?.name} · Seed #{rep.seed}
              </div>
            </div>
          ))}
        </aside>

        {/* Center: Replay Player */}
        <main className="arena-stage">
          {!currentFrame ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-dim)' }}>
              <p>{loadMsg || '选择左侧一场回放，或点击右上角「导入回放 JSON」观看确定性复现动画。'}</p>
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
                  {autoAdvance ? '自动连播:开' : '自动连播:关'}
                </button>
                {([0.5, 1, 2, 4] as const).map((s) => (
                  <button key={s} className={`btn btn-sm ${speed === s ? 'btn-cyan' : ''}`} onClick={() => setSpeed(s)}>
                    {s}x
                  </button>
                ))}
                {currentPairing && (
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: '#e2e8f0', fontWeight: 600 }}>
                    <span style={{ color: '#38bdf8' }}>
                      蓝方(下)：{formatPlayerTitle(team0Meta?.name ?? currentPairing.team0PlayerId, team0Meta?.botId)}
                    </span>
                    {' VS '}
                    <span style={{ color: '#fb7185' }}>
                      红方(上)：{currentPairing.isGhost ? `${currentPairing.team1Name} (镜像)` : formatPlayerTitle(team1Meta?.name ?? currentPairing.team1Name, team1Meta?.botId)}
                    </span>
                    {' · '}
                    <span style={{ color: '#fde047' }}>
                      {combatClock.cur.toFixed(1)}s / {currentPairing.result.durationSec.toFixed(1)}s
                    </span>
                  </span>
                )}
              </div>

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
                            {l.winnerName} 暗标 {l.winningBid}g 胜出，次价实付 {l.paidPrice}g（现金 {l.cashPaid}g + 抵扣券 {l.voucherUsed}g）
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
                        setFrameIdx((i) => i + 1);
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
                  team0Label={team0Meta ? formatPlayerTitle(team0Meta.name, team0Meta.botId) : '方A'}
                  team1Label={
                    currentPairing
                      ? currentPairing.isGhost
                        ? `${currentPairing.team1Name} (镜像)`
                        : formatPlayerTitle(team1Meta?.name ?? currentPairing.team1Name, team1Meta?.botId)
                      : '方B'
                  }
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

        {/* Right: POV Switcher & Final Standings */}
        <aside className="panel right-rail">
          <div className="rail-title">切换玩家视角</div>
          {currentFrame?.snapshotBeforeResolve.players.map((p) => (
            <div
              key={p.playerId}
              className={`standings-card ${p.playerId === effectivePov ? 'is-self is-viewing' : ''} ${!p.alive ? 'is-dead' : ''}`}
              onClick={() => setPovId(p.playerId)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 4 }}>
                <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {formatPlayerTitle(p.name, p.botId)}
                </b>
                <span style={{ color: '#fde047', whiteSpace: 'nowrap' }}>{p.alive ? `${p.hp} HP` : `#${p.placement}`}</span>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                Lv.{p.level} · {p.gold}g · 棋盘 {p.board.length}人
              </div>
            </div>
          ))}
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
    </div>
  );
};
