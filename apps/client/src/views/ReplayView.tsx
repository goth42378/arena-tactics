import React, { useMemo, useState } from 'react';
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
import {
  ClientSettings,
  deleteReplayFromLibrary,
  loadSavedReplays,
  saveReplayToLibrary,
} from '../state/settings';
import { CombatStatsDrawer } from '../ui/CombatStatsDrawer';

interface ReplayViewProps {
  settings: ClientSettings;
  initialReplay?: MatchReplayFile | null;
  onExitMenu: () => void;
}

export const ReplayView: React.FC<ReplayViewProps> = ({ settings, initialReplay, onExitMenu }) => {
  const [library, setLibrary] = useState<MatchReplayFile[]>(() => loadSavedReplays());
  const [activeReplay, setActiveReplay] = useState<MatchReplayFile | null>(initialReplay ?? null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [povId, setPovId] = useState<string>('');
  const [speed, setSpeed] = useState(2);
  const [paused, setPaused] = useState(false);

  const verification: ReplayVerificationResult | null = useMemo(() => {
    if (!activeReplay) return null;
    const res = verifyAndReplayMatch(activeReplay, true);
    return res;
  }, [activeReplay]);

  const currentFrame = verification?.frames[Math.min(frameIdx, Math.max(0, (verification?.frames.length ?? 1) - 1))] ?? null;
  const effectivePov = povId || activeReplay?.players[0]?.playerId || 'p0';

  const currentPairing = useMemo(() => {
    if (!currentFrame) return null;
    return (
      currentFrame.combatPairings.find((p) => p.team0PlayerId === effectivePov || p.team1PlayerId === effectivePov) ??
      currentFrame.combatPairings[0] ??
      null
    );
  }, [currentFrame, effectivePov]);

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
    <div className="game-layout" style={{ gridTemplateRows: '48px minmax(0, 1fr)' }}>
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
              {verification.ok
                ? `✓ ${verification.verifiedRounds} 回合状态哈希 100% 校验通过`
                : `✗ 哈希不一致: ${verification.mismatchRound}`}
            </span>
          )}
        </div>
        <div className="hud-group">
          <button className="btn btn-gold btn-sm" onClick={generateDemoReplay}>
            一键生成 8-AI 演示回放
          </button>
          {activeReplay && (
            <button className="btn btn-sm" onClick={() => downloadReplayJson(activeReplay)}>
              导出 JSON
            </button>
          )}
        </div>
      </header>

      <div className="middle-grid" style={{ gridTemplateColumns: '250px minmax(0, 1fr) 240px' }}>
        {/* Left: Replay Library */}
        <aside className="panel left-rail">
          <div className="rail-title">本地回放库 ({library.length})</div>
          {library.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.5 }}>
              暂无已保存对局。完成任意单机/AI竞技场对局将自动保存，或点击上方「一键生成 8-AI 演示回放」。
            </div>
          )}
          {library.map((rep) => (
            <div
              key={rep.matchId}
              className={`standings-card ${activeReplay?.matchId === rep.matchId ? 'is-self is-viewing' : ''}`}
              onClick={() => {
                setActiveReplay(rep);
                setFrameIdx(0);
                setPovId(rep.players[0]?.playerId ?? 'p0');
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
                冠军：{rep.finalStandings[0]?.name} · {rep.roundHashes.length} 回合 · Seed #{rep.seed}
              </div>
            </div>
          ))}
        </aside>

        {/* Center: Replay Player */}
        <main className="arena-stage">
          {!currentFrame ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-dim)' }}>
              <p>选择左侧一场回放，或点击右上角「一键生成 8-AI 演示回放」验证确定性复现。</p>
            </div>
          ) : (
            <>
              <div className="arena-stage-header">
                <span style={{ color: '#fde047', fontWeight: 700 }}>
                  回合 {currentFrame.roundKey} ({currentFrame.roundType.toUpperCase()})
                </span>
                <button className="btn btn-sm" disabled={frameIdx <= 0} onClick={() => setFrameIdx((i) => Math.max(0, i - 1))}>
                  ◀ 上一回合
                </button>
                <button
                  className="btn btn-sm"
                  disabled={!verification || frameIdx >= verification.frames.length - 1}
                  onClick={() => setFrameIdx((i) => i + 1)}
                >
                  下一回合 ▶
                </button>
                <button className="btn btn-sm" onClick={() => setPaused((p) => !p)}>
                  {paused ? '继续' : '暂停'}
                </button>
                {([1, 2, 4] as const).map((s) => (
                  <button key={s} className={`btn btn-sm ${speed === s ? 'btn-cyan' : ''}`} onClick={() => setSpeed(s)}>
                    {s}x
                  </button>
                ))}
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
                            {l.winnerName} 暗标 {l.winningBid}g 胜出，次价实付 {l.paidPrice}g
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <ArenaCanvas
                    mode={currentPairing ? 'combat' : 'planning'}
                    friendlyUnits={currentFrame.snapshotBeforeResolve.players.find((p) => p.playerId === effectivePov)?.board ?? []}
                    combatResult={currentPairing?.result ?? null}
                    combatSpeed={speed}
                    combatPaused={paused}
                    simplifiedVfx={settings.simplifiedVfx}
                    allowDrag={false}
                  />
                )}

                <CombatStatsDrawer
                  combatResult={currentPairing?.result ?? null}
                  team0Label={currentPairing ? (activeReplay?.players.find((p) => p.playerId === currentPairing.team0PlayerId)?.name ?? '方A') : '方A'}
                  team1Label={currentPairing?.team1Name ?? '方B'}
                />
              </div>

              {/* Round timeline bar */}
              {verification && (
                <div style={{ padding: '6px 12px', background: 'rgba(11,17,30,0.94)', borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 11, color: 'var(--gold)', whiteSpace: 'nowrap' }}>
                    时间轴 {frameIdx + 1}/{verification.frames.length}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, verification.frames.length - 1)}
                    value={frameIdx}
                    onChange={(e) => setFrameIdx(Number(e.target.value))}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <b>{p.name}</b>
                <span style={{ color: '#fde047' }}>{p.alive ? `${p.hp} HP` : `#${p.placement}`}</span>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                Lv.{p.level} · {p.gold}g · 棋盘 {p.board.length}人
              </div>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
};
