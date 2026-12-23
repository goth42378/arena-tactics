import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AuctionResult, CombatResult, TraitId, UnitInstance } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import { TRAIT_BY_ID, getActiveBreakpoint } from '@arena/content';
import { MatchEngine, RecordedActionEntry } from '@arena/game-core';
import { createBotStats, runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import { exportMatchReplay, MatchReplayFile } from '@arena/replay';
import { ArenaCanvas } from '../pixi/ArenaCanvas';
import { soundEngine } from '../audio/soundEngine';
import { ClientSettings, saveReplayToLibrary } from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';
import { CombatStatsDrawer } from '../ui/CombatStatsDrawer';
import { FloatingTooltip, HoverPayload } from '../ui/FloatingTooltip';
import { SpectatorBottomDock } from '../ui/SpectatorBottomDock';
import { UnitInspectorCard } from '../ui/UnitInspectorCard';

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
      name: `${b.meta.code} ${b.meta.name}`,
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

export const ArenaSpectatorView: React.FC<ArenaSpectatorViewProps> = ({
  settings,
  onUpdateSettings,
  onExitMenu,
  onOpenReplay,
}) => {
  const [tab, setTab] = useState<'spectate' | 'batch'>('spectate');
  const sessRef = useRef<ReturnType<typeof createAiMatch> | null>(null);
  if (!sessRef.current) sessRef.current = createAiMatch(Math.floor(Date.now() % 10000000));

  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((v) => v + 1), []);

  const [povId, setPovId] = useState('p0');
  const [autoPlay, setAutoPlay] = useState(true);
  const [speed, setSpeed] = useState<number>(2);
  const [spectateStage, setSpectateStage] = useState<'idle' | 'prep_preview' | 'combat'>('idle');
  const [roundActions, setRoundActions] = useState<RecordedActionEntry[]>([]);
  const [activeCombat, setActiveCombat] = useState<{ result: CombatResult; oppName: string; roundKey: string } | null>(null);
  const [lastAuction, setLastAuction] = useState<AuctionResult | null>(null);
  const [savedReplay, setSavedReplay] = useState<MatchReplayFile | null>(null);
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);
  const [inspectedUnit, setInspectedUnit] = useState<{ unit: UnitInstance; team: 0 | 1 } | null>(null);

  // Batch runner state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [batchRows, setBatchRows] = useState<MiniBenchRow[]>([]);

  const engine = sessRef.current.engine;
  const povPlayer = engine.getPlayer(povId) ?? engine.players[0];

  // Beat 1: Run all 8 AIs' planning/buying turns and pause briefly to show their purchases, shops & benches!
  const runPrepShoppingPhase = useCallback(() => {
    const sess = sessRef.current!;
    const eng = sess.engine;
    if (eng.isFinished()) return;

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
      setSpectateStage('idle');
    } else {
      setActiveCombat(null);
      setSpectateStage('prep_preview');
    }
    refresh();
  }, [refresh]);

  // Beat 2: Launch live combat animation (without refreshing shops yet!)
  const startSpectatorCombat = useCallback(() => {
    const sess = sessRef.current!;
    const eng = sess.engine;
    if (eng.isFinished()) return;

    const roundKeyNow = eng.roundKey;
    const pairings = eng.beginCombatPhase();
    const pairing =
      pairings.find((p) => p.team0PlayerId === povId || p.team1PlayerId === povId) ?? pairings[0];
    if (pairing) {
      const isPovTeam1 = pairing.team1PlayerId === povId && !pairing.isGhost;
      const oriented = isPovTeam1 ? flipCombatPerspective(pairing.result) : pairing.result;
      const oppName = isPovTeam1
        ? (eng.getPlayer(pairing.team0PlayerId)?.name ?? '对手')
        : pairing.team1Name;
      setActiveCombat({
        result: oriented,
        oppName,
        roundKey: roundKeyNow,
      });
      setSpectateStage('combat');
    } else {
      eng.finishCombatPhase();
      setSpectateStage('idle');
    }
    refresh();
  }, [povId, refresh]);

  // Beat 3: Settle combat damage, economy & refresh next-round shops at COMBAT END!
  const finishSpectatorCombat = useCallback(() => {
    const eng = sessRef.current!.engine;
    if (eng.phase === 'combat') {
      eng.finishCombatPhase();
    }
    if (eng.isFinished()) {
      const rep = exportMatchReplay(eng);
      saveReplayToLibrary(rep);
      setSavedReplay(rep);
    }
    setActiveCombat(null);
    setSpectateStage('idle');
    refresh();
  }, [refresh]);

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
      const id = window.setTimeout(() => startSpectatorCombat(), Math.max(850, Math.round(2400 / speed)));
      return () => window.clearTimeout(id);
    }
  }, [tab, autoPlay, spectateStage, engine.roundIndex, engine.phase, speed, runPrepShoppingPhase, startSpectatorCombat]);

  const startNewSpectatorMatch = () => {
    sessRef.current = createAiMatch(Math.floor(Date.now() % 10000000) + 77);
    setActiveCombat(null);
    setSpectateStage('idle');
    setRoundActions([]);
    setLastAuction(null);
    setSavedReplay(null);
    setPovId('p0');
    refresh();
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
            botName: `${meta.code} ${meta.name}`,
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
            多局批量评测
          </button>
        </div>

        {tab === 'spectate' ? (
          <div className="hud-group">
            <span className="phase-badge">
              回合 {engine.roundKey} · 视角：{povPlayer.name}
            </span>
            <button className="btn btn-sm btn-cyan" onClick={() => { soundEngine.play('ui_click'); setAutoPlay((v) => !v); }}>
              {autoPlay ? '暂停自动观战' : '开启自动观战'}
            </button>
            <button className="btn btn-sm" disabled={Boolean(activeCombat) || engine.isFinished()} onClick={() => { soundEngine.play('ui_click'); stepOnePhase(); }}>
              {spectateStage === 'prep_preview' ? '立即开战 ▶' : '推进备战 ▶'}
            </button>
            {([1, 2, 4] as const).map((s) => (
              <button key={s} className={`btn btn-sm ${speed === s ? 'btn-gold' : ''}`} onClick={() => { soundEngine.play('ui_click'); setSpeed(s); }}>
                {s}x
              </button>
            ))}
            <button className="btn btn-sm" onClick={() => { soundEngine.play('ui_click'); startNewSpectatorMatch(); }}>
              新开一局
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
        <div className="middle-grid">
          {/* Left: Selected AI Detail & Latest Auction */}
          <aside className="panel left-rail">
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

            {savedReplay && (
              <button className="btn btn-cyan btn-sm" style={{ marginTop: 'auto' }} onClick={() => onOpenReplay(savedReplay)}>
                查看完整回放 →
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
                  ? `🛒 AI 备战采购展示 (回合 ${engine.roundKey}) · 下方可看 ${povPlayer.name} 的商店已购卡、备战席与逐条操作`
                  : activeCombat
                    ? `⚔️ 战斗进行中 (回合 ${activeCombat.roundKey}) · ${povPlayer.name} vs ${activeCombat.oppName}（战后刷新下回合商店）`
                    : `回合 ${engine.roundKey} · 准备进入 AI 采购阶段`}
              </span>
            </div>
            <ArenaCanvas
              mode={activeCombat ? 'combat' : 'planning'}
              friendlyUnits={povPlayer.board}
              constructChoice={povPlayer.constructChoice}
              showConstruct={(povPlayer.activeTraits.clockwork_forge ?? 0) >= 2}
              combatResult={activeCombat?.result ?? null}
              combatSpeed={speed}
              combatPaused={!autoPlay && Boolean(activeCombat)}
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
              combatResult={activeCombat?.result ?? null}
              team0Label={povPlayer.name}
              team1Label={activeCombat?.oppName ?? '对手'}
            />
          </main>

          {/* Right: 8 AI POV Switcher */}
          <aside className="panel right-rail">
            <div className="rail-title">8 位独立 AI 实时排行 (切换视角)</div>
            {[...engine.players]
              .sort((a, b) => (a.alive !== b.alive ? (a.alive ? -1 : 1) : b.hp - a.hp || a.placement - b.placement))
              .map((p, idx) => (
                <div
                  key={p.playerId}
                  className={`standings-card ${p.playerId === povId ? 'is-viewing is-self' : ''} ${!p.alive ? 'is-dead' : ''}`}
                  onClick={() => setPovId(p.playerId)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <b>
                      #{p.alive ? idx + 1 : p.placement} {p.name}
                    </b>
                    <span style={{ color: '#fde047' }}>{p.alive ? `${p.hp} HP` : '淘汰'}</span>
                  </div>
                  <div className="hp-bar-track">
                    <div className="hp-bar-fill" style={{ width: `${Math.max(0, Math.min(100, p.hp))}%` }} />
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                    Lv.{p.level} · {p.gold}g · 拍卖耗 {p.totalAuctionSpent}g
                  </div>
                </div>
              ))}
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
          roundKey={activeCombat?.roundKey ?? engine.roundKey}
          roundActions={roundActions}
          phaseLabel={spectateStage === 'prep_preview' ? '备战采购' : activeCombat ? '战斗中' : '准备中'}
          onHover={setHoverPayload}
          onInspectUnit={(u) => setInspectedUnit({ unit: u, team: 0 })}
        />
      )}
      <FloatingTooltip payload={hoverPayload} />
    </div>
  );
};
