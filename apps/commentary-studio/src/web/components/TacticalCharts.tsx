import React, { useState } from 'react';
import type { MatchIntelligenceDossier } from '../../shared/types';

interface Props {
  dossier: MatchIntelligenceDossier;
  currentRoundIndex: number;
  onJumpToRound: (roundIndex: number) => void;
}

const SEAT_COLORS = [
  '#e6b450',
  '#2dd4bf',
  '#e5534b',
  '#a78bfa',
  '#38bdf8',
  '#fb923c',
  '#34d399',
  '#f472b6',
];

export const TacticalCharts: React.FC<Props> = ({
  dossier,
  currentRoundIndex,
  onJumpToRound,
}) => {
  const [metric, setMetric] = useState<'winProb' | 'hp'>('winProb');

  const series = metric === 'winProb' ? dossier.winProbSeries : dossier.hpSeries;
  const maxY = 100;
  const svgW = 540;
  const svgH = 210;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const xOf = (idx: number) =>
    series.length <= 1 ? padL : padL + (idx / (series.length - 1)) * plotW;
  const yOf = (val: number) => padT + (1 - Math.max(0, Math.min(maxY, val)) / maxY) * plotH;

  const curIdx = Math.max(
    0,
    series.findIndex((s) => s.roundIndex === currentRoundIndex)
  );

  return (
    <div>
      {/* Story Arcs Summary */}
      <div className="card">
        <div className="card-title">
          <span>🔥 本局深度叙事线索（{dossier.storyArcs.length} 条）</span>
          <span className="mono" style={{ fontSize: 11, color: '#2dd4bf' }}>
            {dossier.verified ? '✓ 规则哈希100%校验' : '⚠ 跨版本回放'}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {dossier.storyArcs.map((arc, idx) => (
            <div
              key={idx}
              style={{
                background: 'rgba(20, 28, 42, 0.72)',
                borderRadius: 7,
                padding: '7px 10px',
                fontSize: 12,
                lineHeight: 1.45,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div>
                <strong style={{ color: '#e6b450' }}>{arc.title}</strong>
                <div style={{ color: '#cbd5e1', marginTop: 2 }}>{arc.summary}</div>
              </div>
              {arc.pivotRoundIndex && (
                <button
                  className="btn btn-sm"
                  onClick={() => onJumpToRound(arc.pivotRoundIndex!)}
                >
                  跳至转折
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Win Probability / HP Trajectory SVG Chart */}
      <div className="card">
        <div className="card-title">
          <span>📈 全场八席走势曲线</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={`btn btn-sm ${metric === 'winProb' ? 'btn-gold' : ''}`}
              onClick={() => setMetric('winProb')}
            >
              夺冠胜率 %
            </button>
            <button
              className={`btn btn-sm ${metric === 'hp' ? 'btn-gold' : ''}`}
              onClick={() => setMetric('hp')}
            >
              血量 HP
            </button>
          </div>
        </div>

        <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line
                x1={padL}
                y1={yOf(v)}
                x2={svgW - padR}
                y2={yOf(v)}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={yOf(v) + 3}
                textAnchor="end"
                fill="#6f7c91"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {v}
              </text>
            </g>
          ))}

          {/* Current round cursor */}
          {series.length > 0 && (
            <line
              x1={xOf(curIdx)}
              y1={padT}
              x2={xOf(curIdx)}
              y2={svgH - padB}
              stroke="#e6b450"
              strokeWidth="1.5"
              strokeDasharray="4 2"
            />
          )}

          {/* Per-player polylines */}
          {dossier.standings.map((p, pIdx) => {
            const color = SEAT_COLORS[pIdx % SEAT_COLORS.length];
            const pts = series
              .map((s, idx) => `${xOf(idx).toFixed(1)},${yOf(s.values[p.playerId] ?? 0).toFixed(1)}`)
              .join(' ');
            return (
              <polyline
                key={p.playerId}
                fill="none"
                stroke={color}
                strokeWidth={p.placement <= 2 ? 2.4 : 1.3}
                strokeOpacity={p.placement <= 4 ? 0.95 : 0.45}
                points={pts}
              />
            );
          })}

          {/* X-axis round labels */}
          {series
            .filter((_, idx) => idx === 0 || idx === series.length - 1 || idx % Math.max(1, Math.floor(series.length / 6)) === 0)
            .map((s) => {
              const idx = series.indexOf(s);
              return (
                <text
                  key={s.roundIndex}
                  x={xOf(idx)}
                  y={svgH - 8}
                  textAnchor="middle"
                  fill="#8a96ab"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {s.roundKey}
                </text>
              );
            })}
        </svg>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          {dossier.standings.map((p, pIdx) => (
            <span
              key={p.playerId}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                color: '#cbd5e1',
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: SEAT_COLORS[pIdx % SEAT_COLORS.length],
                }}
              />
              #{p.placement} {p.name}
            </span>
          ))}
        </div>
      </div>

      {/* Economy & Efficiency Diagnostic Table */}
      <div className="card">
        <div className="card-title">📊 八席经济与运营透视表</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
            <thead>
              <tr style={{ color: '#8a96ab', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <th style={{ textAlign: 'left', padding: '5px 4px' }}>排名/棋手</th>
                <th style={{ textAlign: 'left', padding: '5px 4px' }}>终局阵容</th>
                <th style={{ textAlign: 'right', padding: '5px 4px' }}>战绩</th>
                <th style={{ textAlign: 'right', padding: '5px 4px' }}>峰值战力</th>
                <th style={{ textAlign: 'right', padding: '5px 4px' }}>D牌/拍卖</th>
                <th style={{ textAlign: 'right', padding: '5px 4px' }}>利息率</th>
              </tr>
            </thead>
            <tbody>
              {dossier.standings.map((p) => (
                <tr key={p.playerId} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  <td style={{ padding: '6px 4px', fontWeight: 700 }}>
                    <span style={{ color: p.placement === 1 ? '#e6b450' : '#a7b1c2', marginRight: 4 }}>
                      #{p.placement}
                    </span>
                    {p.name}
                    <div style={{ fontSize: 10, color: '#2dd4bf', fontWeight: 400 }}>{p.personaTag}</div>
                  </td>
                  <td style={{ padding: '6px 4px', color: '#cbd5e1' }}>
                    {p.finalComp}
                    <div style={{ fontSize: 10, color: '#8a96ab' }}>{p.finalCarry}</div>
                  </td>
                  <td className="mono" style={{ textAlign: 'right', padding: '6px 4px' }}>
                    {p.totalWins}W-{p.totalLosses}L
                  </td>
                  <td className="mono" style={{ textAlign: 'right', padding: '6px 4px', color: '#e6b450' }}>
                    {p.peakBoardPower}
                  </td>
                  <td className="mono" style={{ textAlign: 'right', padding: '6px 4px' }}>
                    {p.totalGoldRolled}g / {p.totalAuctionSpent}g
                  </td>
                  <td className="mono" style={{ textAlign: 'right', padding: '6px 4px', color: '#2dd4bf' }}>
                    {p.interestEfficiencyPct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Comedy Blunders & Rivalry Matrix */}
      {dossier.topBlunders.length > 0 && (
        <div className="card">
          <div className="card-title">🤡 牌桌名场面与槽点雷达</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {dossier.topBlunders.slice(0, 6).map((b) => (
              <div
                key={b.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: 'rgba(229, 83, 75, 0.09)',
                  border: '1px solid rgba(229, 83, 75, 0.25)',
                  fontSize: 12,
                }}
              >
                <span>
                  <strong className="mono" style={{ color: '#e6b450', marginRight: 6 }}>
                    [{b.roundKey}]
                  </strong>
                  {b.summary}
                </span>
                {b.roundIndex <= dossier.totalRounds && (
                  <button className="btn btn-sm" onClick={() => onJumpToRound(b.roundIndex)}>
                    定位
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
