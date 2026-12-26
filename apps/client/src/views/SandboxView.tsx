import React, { useMemo, useState } from 'react';
import type { CombatResult, TargetingMode, UnitInstance } from '@arena/shared';
import { CHAMPIONS, CHAMPION_BY_ID, CRAFTED_ITEMS, EMBLEM_ITEMS, ITEM_BY_ID, TRAIT_BY_ID } from '@arena/content';
import { simulateCombat } from '@arena/combat-engine';
import { ArenaCanvas } from '../pixi/ArenaCanvas';
import { soundEngine } from '../audio/soundEngine';
import { COST_COLORS, ClientSettings } from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';
import { ChampionArt } from '../ui/ChampionArt';
import { ItemIcon } from '../ui/ItemIcon';
import { CombatStatsDrawer } from '../ui/CombatStatsDrawer';
import { FloatingTooltip, HoverPayload } from '../ui/FloatingTooltip';
import { ROLE_TAG_STYLE, getItemHumanGuide } from '../ui/itemTags';
import { UnitInspectorCard } from '../ui/UnitInspectorCard';

interface SandboxViewProps {
  settings: ClientSettings;
  onUpdateSettings: (next: ClientSettings) => void;
  onExitMenu: () => void;
}

let sbSeq = 1;
function mkUnit(champId: string, row: number, col: number, star: 1 | 2 | 3 = 2, items: string[] = []): UnitInstance {
  const def = CHAMPION_BY_ID[champId];
  return {
    instanceId: `sb_${sbSeq++}`,
    championId: champId,
    star,
    items,
    location: 'board',
    row,
    col,
    benchSlot: -1,
    growth: def?.permanentGrowth
      ? { kind: def.permanentGrowth.kind, progress: 0, bonusValue: 0, maxBonus: def.permanentGrowth.maxBonus, sourceLog: 'sandbox' }
      : undefined,
  };
}

interface PresetDef {
  name: string;
  team0: () => UnitInstance[];
  team1: () => UnitInstance[];
}

const PRESETS: PresetDef[] = [
  {
    name: '花果齐天 vs 昆仑仙庭',
    team0: () => [
      mkUnit('tielei', 0, 2, 2, ['vanguard_buckler_blade']),
      mkUnit('tiexue', 0, 4, 2, ['bloodforged_glaive']),
      mkUnit('chiyu', 0, 3, 2, ['titans_greatsword', 'crimson_vow_axe']),
      mkUnit('zhanwang', 1, 3, 2, ['warlord_cleaver', 'executioner_edge']),
    ],
    team1: () => [
      mkUnit('xingfu', 0, 2, 2, ['vanguard_buckler_blade']),
      mkUnit('xinghuo', 3, 1, 2, ['battle_hymn_spear']),
      mkUnit('liuguang', 3, 3, 2, ['chrono_accelerator']),
      mkUnit('xingzhu', 3, 5, 2, ['battle_hymn_spear', 'runeblade_siphon']),
    ],
  },
  {
    name: '7v7 近战肉搏寻敌对比',
    team0: () => [
      mkUnit('tielei', 0, 2, 2),
      mkUnit('huiya', 0, 3, 2),
      mkUnit('chiyu', 0, 4, 2),
      mkUnit('fenfeng', 1, 2, 2),
      mkUnit('taiwei', 1, 3, 2),
      mkUnit('yanmu', 1, 4, 2),
      mkUnit('tongquan', 2, 3, 2),
    ],
    team1: () => [
      mkUnit('tielei', 0, 2, 2),
      mkUnit('huiya', 0, 3, 2),
      mkUnit('chiyu', 0, 4, 2),
      mkUnit('fenfeng', 1, 2, 2),
      mkUnit('taiwei', 1, 3, 2),
      mkUnit('yanmu', 1, 4, 2),
      mkUnit('tongquan', 2, 3, 2),
    ],
  },
  {
    name: '幽冥4地府还魂 vs 四海灵林',
    team0: () => [
      mkUnit('guzu', 0, 2, 2),
      mkUnit('hundeng', 3, 2, 2, ['battle_hymn_spear']),
      mkUnit('zhougu', 3, 4, 2),
      mkUnit('minghuang', 2, 3, 2, ['runeblade_siphon']),
    ],
    team1: () => [
      mkUnit('taiwei', 0, 2, 2),
      mkUnit('yanmu', 0, 4, 2),
      mkUnit('gushu', 0, 3, 2, ['vanguard_buckler_blade']),
      mkUnit('luming', 3, 3, 2, ['battle_hymn_spear']),
      mkUnit('fengji', 1, 3, 2, ['crimson_vow_axe']),
    ],
  },
  {
    name: '神话巅峰：悟空·姜子牙·二郎神 vs 阎罗王·嫦娥·大鹏 (5v5)',
    team0: () => [
      mkUnit('tiexue', 0, 2, 2, ['vanguard_buckler_blade', 'thorn_bastion']),
      mkUnit('zhanwang', 0, 4, 2, ['warlord_cleaver', 'crimson_vow_axe']),
      mkUnit('tiangong', 1, 3, 2, ['sunfire_cuirass', 'bulwark_mantle']),
      mkUnit('xingzhu', 3, 1, 2, ['battle_hymn_spear', 'sovereign_crown']),
      mkUnit('chuanyun', 3, 5, 2, ['chrono_accelerator', 'executioner_edge']),
    ],
    team1: () => [
      mkUnit('gushu', 0, 2, 2, ['thorn_bastion', 'heart_of_monolith']),
      mkUnit('yexiao', 0, 5, 2, ['executioner_edge', 'bloodforged_glaive']),
      mkUnit('shuangya', 1, 1, 2, ['warlord_cleaver', 'crimson_vow_axe']),
      mkUnit('yueshi', 3, 2, 2, ['sovereign_crown', 'battle_hymn_spear']),
      mkUnit('minghuang', 3, 4, 2, ['runeblade_siphon', 'battle_hymn_spear']),
    ],
  },
];

export const SandboxView: React.FC<SandboxViewProps> = ({ settings, onUpdateSettings, onExitMenu }) => {
  const [team0, setTeam0] = useState<UnitInstance[]>(() => PRESETS[0].team0());
  const [team1, setTeam1] = useState<UnitInstance[]>(() => PRESETS[0].team1());
  const [brushChamp, setBrushChamp] = useState<string>('chiyu');
  const [brushStar, setBrushStar] = useState<1 | 2 | 3>(2);
  const [targetingMode, setTargetingMode] = useState<TargetingMode>('full_smart');
  const [selected, setSelected] = useState<{ unitId: string; team: 0 | 1 } | null>(null);
  const [combatResult, setCombatResult] = useState<CombatResult | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);
  const [inspectedUnit, setInspectedUnit] = useState<{ unit: UnitInstance; team: 0 | 1 } | null>(null);
  const [mcSummary, setMcSummary] = useState<{
    trials: number;
    win0Pct: number;
    win1Pct: number;
    tiePct: number;
    avgDur: number;
    avgBlocked: number;
    avgUptime: number;
  } | null>(null);

  const selectedUnit = useMemo(() => {
    if (!selected) return null;
    const arr = selected.team === 0 ? team0 : team1;
    return arr.find((u) => u.instanceId === selected.unitId) ?? null;
  }, [selected, team0, team1]);

  const handleHexClick = (arenaRow: number, col: number) => {
    if (isPlaying) return;
    soundEngine.play('ui_click');
    if (arenaRow >= 4) {
      const ownR = arenaRow - 4;
      setTeam0((prev) => [...prev.filter((u) => !(u.row === ownR && u.col === col)), mkUnit(brushChamp, ownR, col, brushStar)]);
    } else {
      const ownR = 3 - arenaRow;
      const ownC = 6 - col;
      setTeam1((prev) => [...prev.filter((u) => !(u.row === ownR && u.col === ownC)), mkUnit(brushChamp, ownR, ownC, brushStar)]);
    }
  };

  const runSingleAnimatedFight = () => {
    if (team0.length === 0 || team1.length === 0) return;
    const res = simulateCombat(
      { playerId: 'team0', playerHp: 100, units: team0, augments: [] },
      { playerId: 'team1', playerHp: 100, units: team1, augments: [] },
      { seed: Math.floor(Date.now() % 1000000), stage: 4, targetingMode, recordEvents: true }
    );
    setCombatResult(res);
    setIsPlaying(true);
  };

  const runMonteCarlo = (trials = 30) => {
    if (team0.length === 0 || team1.length === 0) return;
    let w0 = 0;
    let w1 = 0;
    let tie = 0;
    let durSum = 0;
    let blockedSum = 0;
    let uptimeSum = 0;
    let unitCount = 0;
    for (let i = 0; i < trials; i++) {
      const r = simulateCombat(
        { playerId: 'team0', playerHp: 100, units: team0, augments: [] },
        { playerId: 'team1', playerHp: 100, units: team1, augments: [] },
        { seed: 50000 + i * 19, stage: 4, targetingMode, recordEvents: false }
      );
      if (r.winner === 0) w0++;
      else if (r.winner === 1) w1++;
      else tie++;
      durSum += r.durationSec;
      for (const s of r.unitStats) {
        if (s.isSummon) continue;
        blockedSum += s.pathBlockedTimeSec;
        uptimeSum += s.effectiveDpsUptimeRatio;
        unitCount++;
      }
    }
    setMcSummary({
      trials,
      win0Pct: Number(((w0 / trials) * 100).toFixed(1)),
      win1Pct: Number(((w1 / trials) * 100).toFixed(1)),
      tiePct: Number(((tie / trials) * 100).toFixed(1)),
      avgDur: Number((durSum / trials).toFixed(2)),
      avgBlocked: Number((blockedSum / Math.max(1, unitCount)).toFixed(3)),
      avgUptime: Number(((uptimeSum / Math.max(1, unitCount)) * 100).toFixed(1)),
    });
  };

  const mutateSelected = (fn: (u: UnitInstance) => UnitInstance | null) => {
    if (!selected) return;
    const setter = selected.team === 0 ? setTeam0 : setTeam1;
    setter((prev) =>
      prev
        .map((u) => (u.instanceId === selected.unitId ? fn(u) : u))
        .filter((u): u is UnitInstance => u !== null)
    );
  };

  return (
    <div className="game-layout" style={{ gridTemplateRows: '48px minmax(0, 1fr)' }}>
      <header className="top-hud">
        <div className="hud-group">
          <button className="btn btn-sm" onClick={onExitMenu}>
            ← 主菜单
          </button>
          <span className="round-pill">战斗沙盒</span>
          <select
            defaultValue="0"
            onChange={(e) => {
              const pr = PRESETS[Number(e.target.value)];
              if (!pr) return;
              setIsPlaying(false);
              setCombatResult(null);
              setTeam0(pr.team0());
              setTeam1(pr.team1());
              setMcSummary(null);
            }}
            style={{ background: '#0f172a', color: '#e0f2fe', border: '1px solid var(--border-cyan)', borderRadius: 6, padding: '4px 8px', fontSize: 12 }}
          >
            {PRESETS.map((pr, i) => (
              <option key={pr.name} value={i}>
                预设: {pr.name}
              </option>
            ))}
          </select>
        </div>

        <div className="hud-group">
          <select
            value={targetingMode}
            onChange={(e) => setTargetingMode(e.target.value as TargetingMode)}
            style={{ background: '#0f172a', color: '#fef08a', border: '1px solid var(--border-gold)', borderRadius: 6, padding: '4px 8px', fontSize: 12 }}
          >
            <option value="full_smart">寻敌: 完整智能 (full_smart)</option>
            <option value="with_reservation">寻敌: 仅攻击位预约</option>
            <option value="shortest_travel">寻敌: 最短路径</option>
            <option value="nearest_only">寻敌: 纯最近基线</option>
          </select>
          <button className="btn btn-gold btn-sm" onClick={runSingleAnimatedFight}>
            开始演示战斗 ▶
          </button>
          <button className="btn btn-cyan btn-sm" onClick={() => { soundEngine.play('ui_click'); runMonteCarlo(30); }}>
            30场胜率评测
          </button>
          {isPlaying && (
            <button className="btn btn-sm" onClick={() => { soundEngine.play('ui_click'); setIsPlaying(false); }}>
              返回布阵
            </button>
          )}
          <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
        </div>
      </header>

      <div className="middle-grid" style={{ gridTemplateColumns: '250px minmax(0, 1fr) 260px' }}>
        {/* Left: Champion Brush Picker */}
        <aside className="panel left-rail">
          <div className="rail-title">
            <span>点选棋子再点击六边形放置</span>
          </div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            {([1, 2, 3] as const).map((st) => (
              <button key={st} className={`btn btn-sm ${brushStar === st ? 'btn-gold' : ''}`} onClick={() => setBrushStar(st)}>
                {'★'.repeat(st)}
              </button>
            ))}
            <button
              className="btn btn-sm btn-crimson"
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                setTeam0([]);
                setTeam1([]);
                setSelected(null);
              }}
            >
              清空
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
            {CHAMPIONS.map((c) => (
              <button
                key={c.id}
                onClick={() => setBrushChamp(c.id)}
                className="panel"
                style={{
                  padding: '4px 6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  borderColor: brushChamp === c.id ? '#fde047' : COST_COLORS[c.cost],
                  background: brushChamp === c.id ? 'rgba(229,184,87,0.2)' : undefined,
                  color: '#f8fafc',
                  fontSize: 11,
                }}
              >
                <ChampionArt championId={c.id} size={32} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Center: Sandbox Arena */}
        <main className="arena-stage">
          <div className="arena-stage-header">
            <span>上半区放置敌方 ({team1.length}人) · 下半区放置我方 ({team0.length}人) · 点已放棋子可配装备/改星级</span>
          </div>
          <ArenaCanvas
            mode={isPlaying && combatResult ? 'combat' : 'sandbox'}
            friendlyUnits={team0}
            enemyUnits={team1}
            combatResult={combatResult}
            combatSpeed={1.5}
            simplifiedVfx={settings.simplifiedVfx}
            selectedUnitId={selected?.unitId ?? null}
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
                hintText: isPlaying ? '战斗演示中 · 右键固定查看完整装备与属性' : '左键选中配装 · 右键固定详情面板',
                x: info.clientX,
                y: info.clientY,
              });
            }}
            onRightClickUnit={(u, team) => {
              setHoverPayload(null);
              setInspectedUnit({ unit: u, team });
            }}
            onSelectUnit={(u, team) => setSelected(u ? { unitId: u.instanceId, team } : null)}
            onHexClick={handleHexClick}
            onMoveUnit={(instanceId, ownRow, col) => {
              setTeam0((prev) => prev.map((u) => (u.instanceId === instanceId ? { ...u, row: ownRow, col } : u)));
            }}
            onCombatComplete={() => setIsPlaying(false)}
          />
          {inspectedUnit && (
            <UnitInspectorCard
              unit={inspectedUnit.unit}
              team={inspectedUnit.team}
              onClose={() => setInspectedUnit(null)}
            />
          )}
          <CombatStatsDrawer combatResult={combatResult} team0Label="我方(下)" team1Label="敌方(上)" />
        </main>

        {/* Right: Selected Unit Equipment + Monte Carlo Report */}
        <aside className="panel right-rail">
          {mcSummary && (
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(56,189,248,0.12)', border: '1px solid var(--cyan)', marginBottom: 8, fontSize: 12 }}>
              <div style={{ fontWeight: 800, color: '#7dd3fc', marginBottom: 4 }}>
                {mcSummary.trials} 场蒙特卡洛评测 ({targetingMode})
              </div>
              <div>
                我方胜率：<b style={{ color: '#34d399' }}>{mcSummary.win0Pct}%</b> · 敌方：<b>{mcSummary.win1Pct}%</b> · 平局：{mcSummary.tiePct}%
              </div>
              <div style={{ color: 'var(--text-dim)', marginTop: 3 }}>
                均时 {mcSummary.avgDur}s · 均受阻 {mcSummary.avgBlocked}s · 有效输出占比 {mcSummary.avgUptime}%
              </div>
            </div>
          )}

          <div className="rail-title">选中棋子装备与星级编辑</div>
          {!selectedUnit ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>点击棋盘上的任意己方或敌方棋子进行编辑</div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <b style={{ color: '#fef08a' }}>
                  {CHAMPION_BY_ID[selectedUnit.championId]?.name} {'★'.repeat(selectedUnit.star)}
                </b>
                <button
                  className="btn btn-sm btn-crimson"
                  onClick={() => {
                    mutateSelected(() => null);
                    setSelected(null);
                  }}
                >
                  移除
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--cyan)', marginBottom: 6 }}>
                {TRAIT_BY_ID[CHAMPION_BY_ID[selectedUnit.championId]?.faction]?.name}
              </div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                {([1, 2, 3] as const).map((st) => (
                  <button
                    key={st}
                    className={`btn btn-sm ${selectedUnit.star === st ? 'btn-gold' : ''}`}
                    onClick={() => {
                      soundEngine.play(st === 3 ? 'star_up_3' : st === 2 ? 'star_up_2' : 'ui_click');
                      mutateSelected((u) => ({ ...u, star: st }));
                    }}
                  >
                    {st}★
                  </button>
                ))}
                <button
                  className="btn btn-sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => mutateSelected((u) => ({ ...u, items: [] }))}
                >
                  卸空装备
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, marginBottom: 8, minHeight: 34 }}>
                <span style={{ color: 'var(--text-dim)', flexShrink: 0 }}>已装 ({selectedUnit.items.length}/3)：</span>
                {selectedUnit.items.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)' }}>无（点击下方图标穿戴）</span>
                ) : (
                  <div style={{ display: 'flex', gap: 5 }}>
                    {selectedUnit.items.map((id, idx) => (
                      <button
                        key={`${id}_${idx}`}
                        title="点击卸下此件法宝"
                        style={{
                          padding: 0,
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                        }}
                        onMouseMove={(e) => setHoverPayload({ kind: 'item', itemId: id, hideEquipHint: true, x: e.clientX, y: e.clientY })}
                        onMouseLeave={() => setHoverPayload(null)}
                        onClick={() => {
                          soundEngine.play('ui_click');
                          mutateSelected((u) => ({ ...u, items: u.items.filter((_, k) => k !== idx) }));
                        }}
                      >
                        <ItemIcon itemId={id} size={32} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 5 }}>
                悬停图标查看法宝详情与推荐职业，点击立即穿戴：
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
                {[...CRAFTED_ITEMS, ...EMBLEM_ITEMS].map((it) => {
                  const guide = getItemHumanGuide(it.id);
                  const firstRole = guide.roles[0];
                  return (
                    <button
                      key={it.id}
                      className="btn btn-sm"
                      disabled={selectedUnit.items.length >= 3}
                      style={{
                        padding: 3,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 2,
                        position: 'relative',
                        borderColor: firstRole ? ROLE_TAG_STYLE[firstRole].border : undefined,
                      }}
                      onMouseMove={(e) => setHoverPayload({ kind: 'item', itemId: it.id, hideEquipHint: true, x: e.clientX, y: e.clientY })}
                      onMouseLeave={() => setHoverPayload(null)}
                      onClick={() => {
                        soundEngine.play('equip_item');
                        mutateSelected((u) => (u.items.length < 3 ? { ...u, items: [...u.items, it.id] } : u));
                      }}
                    >
                      <ItemIcon itemId={it.id} size={34} />
                      {firstRole && (
                        <span
                          style={{
                            width: '100%',
                            height: 3,
                            borderRadius: 2,
                            background: ROLE_TAG_STYLE[firstRole].color,
                            opacity: 0.85,
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
      <FloatingTooltip payload={hoverPayload} />
    </div>
  );
};
