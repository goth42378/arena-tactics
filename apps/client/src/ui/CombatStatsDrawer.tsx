import React, { useState } from 'react';
import type { CombatResult } from '@arena/shared';

interface CombatStatsDrawerProps {
  combatResult: CombatResult | null;
  team0Label?: string;
  team1Label?: string;
}

export const CombatStatsDrawer: React.FC<CombatStatsDrawerProps> = ({
  combatResult,
  team0Label = '我方',
  team1Label = '敌方',
}) => {
  const [teamTab, setTeamTab] = useState<0 | 1>(0);
  const [metric, setMetric] = useState<'damage' | 'taken' | 'support'>('damage');
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);

  if (!combatResult) return null;

  const list = combatResult.unitStats
    .filter((u) => u.team === teamTab)
    .sort((a, b) => {
      if (metric === 'damage') return b.damageDealt - a.damageDealt;
      if (metric === 'taken') return b.damageTaken - a.damageTaken;
      return b.healingDone + b.shieldingDone - (a.healingDone + a.shieldingDone);
    });

  const maxVal = Math.max(
    1,
    ...list.map((u) =>
      metric === 'damage' ? u.damageDealt : metric === 'taken' ? u.damageTaken : u.healingDone + u.shieldingDone
    )
  );

  if (collapsed) {
    return (
      <button
        className="btn btn-sm"
        style={{ position: 'absolute', right: 8, bottom: 8, zIndex: 20 }}
        onClick={() => setCollapsed(false)}
      >
        展开战斗统计
      </button>
    );
  }

  return (
    <div className="panel combat-stats-drawer">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          <button className={`btn btn-sm ${teamTab === 0 ? 'btn-cyan' : ''}`} onClick={() => setTeamTab(0)}>
            {team0Label}
          </button>
          <button className={`btn btn-sm ${teamTab === 1 ? 'btn-crimson' : ''}`} onClick={() => setTeamTab(1)}>
            {team1Label}
          </button>
        </div>
        <button className="btn btn-sm" onClick={() => setCollapsed(true)}>
          收起
        </button>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
        <button className={`btn btn-sm ${metric === 'damage' ? 'btn-gold' : ''}`} onClick={() => setMetric('damage')}>
          输出
        </button>
        <button className={`btn btn-sm ${metric === 'taken' ? 'btn-gold' : ''}`} onClick={() => setMetric('taken')}>
          承伤
        </button>
        <button className={`btn btn-sm ${metric === 'support' ? 'btn-gold' : ''}`} onClick={() => setMetric('support')}>
          治疗/盾
        </button>
      </div>

      {list.map((u) => {
        const val =
          metric === 'damage' ? u.damageDealt : metric === 'taken' ? u.damageTaken : u.healingDone + u.shieldingDone;
        const pct = Math.min(100, (val / maxVal) * 100);
        const physPct = u.damageDealt > 0 ? (u.physicalDamage / u.damageDealt) * pct : 0;
        const magPct = u.damageDealt > 0 ? (u.magicDamage / u.damageDealt) * pct : 0;
        const truePct = u.damageDealt > 0 ? (u.trueDamage / u.damageDealt) * pct : 0;

        return (
          <div key={u.uid} style={{ marginBottom: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>
                {u.name} {u.isSummon ? '[召]' : `${u.star}★`}
                <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>
                  放{u.castCount}次
                </span>
              </span>
              <span style={{ fontWeight: 700, color: '#fef08a' }}>{Math.round(val)}</span>
            </div>
            <div style={{ height: 6, background: 'rgba(0,0,0,0.55)', borderRadius: 3, overflow: 'hidden', display: 'flex' }}>
              {metric === 'damage' ? (
                <>
                  <div style={{ width: `${physPct}%`, background: '#f97316' }} />
                  <div style={{ width: `${magPct}%`, background: '#38bdf8' }} />
                  <div style={{ width: `${truePct}%`, background: '#f8fafc' }} />
                </>
              ) : metric === 'taken' ? (
                <div style={{ width: `${pct}%`, background: '#94a3b8' }} />
              ) : (
                <div style={{ width: `${pct}%`, background: '#10b981' }} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
