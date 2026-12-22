import React, { useMemo, useState } from 'react';
import {
  ALL_TRAITS,
  AUGMENTS,
  BASE_COMPONENTS,
  CHAMPIONS,
  CRAFTED_ITEMS,
  EMBLEM_ITEMS,
  TRAIT_BY_ID,
  combineComponents,
} from '@arena/content';
import { COST_COLORS } from '../state/settings';
import { ChampionArt } from './ChampionArt';

interface CodexModalProps {
  onClose: () => void;
}

export const CodexModal: React.FC<CodexModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<'champions' | 'items' | 'matrix' | 'traits' | 'augments'>('champions');
  const [query, setQuery] = useState('');

  const filteredChamps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CHAMPIONS;
    return CHAMPIONS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.ability.name.toLowerCase().includes(q) ||
        (TRAIT_BY_ID[c.faction]?.name ?? '').includes(q) ||
        c.classes.some((cl) => (TRAIT_BY_ID[cl]?.name ?? '').includes(q))
    );
  }, [query]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 1060 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, color: 'var(--gold-bright)' }}>《弈境：诸王纷争》第一赛季图鉴</h2>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              40 原创英雄 · 8 散件 / 36 成装 / 10 纹章 · 16 羁绊 · 36 强化符文
            </div>
          </div>
          <button className="btn" onClick={onClose}>
            关闭 (Esc)
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className={`btn btn-sm ${tab === 'champions' ? 'btn-gold' : ''}`} onClick={() => setTab('champions')}>
            英雄 (40)
          </button>
          <button className={`btn btn-sm ${tab === 'items' ? 'btn-gold' : ''}`} onClick={() => setTab('items')}>
            装备详情 (46)
          </button>
          <button className={`btn btn-sm ${tab === 'matrix' ? 'btn-gold' : ''}`} onClick={() => setTab('matrix')}>
            装备合成矩阵 (8×8)
          </button>
          <button className={`btn btn-sm ${tab === 'traits' ? 'btn-gold' : ''}`} onClick={() => setTab('traits')}>
            羁绊 (16)
          </button>
          <button className={`btn btn-sm ${tab === 'augments' ? 'btn-gold' : ''}`} onClick={() => setTab('augments')}>
            强化符文 (36)
          </button>
          {tab === 'champions' && (
            <input
              placeholder="搜索英雄名 / 阵营 / 职业 / 技能..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                marginLeft: 'auto',
                padding: '5px 10px',
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
                background: '#090f1d',
                color: '#f8fafc',
                fontSize: 12,
                width: 240,
              }}
            />
          )}
        </div>

        {tab === 'champions' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))', gap: 10 }}>
            {filteredChamps.map((c) => (
              <div
                key={c.id}
                className="panel"
                style={{ padding: 10, borderColor: COST_COLORS[c.cost], display: 'flex', gap: 10 }}
              >
                <ChampionArt championId={c.id} size={56} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ color: '#fef08a' }}>
                      {String(c.code).padStart(2, '0')} {c.name}
                    </b>
                    <span style={{ fontSize: 11, fontWeight: 800, color: COST_COLORS[c.cost] }}>{c.cost}费</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--cyan)', margin: '2px 0' }}>
                    {TRAIT_BY_ID[c.faction]?.name} / {c.classes.map((cl) => TRAIT_BY_ID[cl]?.name).join('·')}
                  </div>
                  <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.4 }}>
                    <b>{c.ability.name}：</b>
                    {c.ability.description}
                  </div>
                  {c.permanentGrowth && (
                    <div style={{ fontSize: 10, color: '#fde047', marginTop: 3 }}>
                      [永久成长] {c.permanentGrowth.description}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'items' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
            {[...CRAFTED_ITEMS, ...EMBLEM_ITEMS].map((it) => (
              <div key={it.id} className="panel" style={{ padding: 10, borderLeft: `4px solid ${it.color}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <b style={{ color: '#fef08a' }}>{it.name}</b>
                  {it.meleeFocused && <span className="pill" style={{ color: '#fb923c' }}>近战推荐</span>}
                </div>
                {it.recipe && (
                  <div style={{ fontSize: 11, color: 'var(--cyan)', margin: '3px 0' }}>
                    合成：{BASE_COMPONENTS.find((b) => b.id === it.recipe![0])?.name} +{' '}
                    {BASE_COMPONENTS.find((b) => b.id === it.recipe![1])?.name}
                  </div>
                )}
                <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.4 }}>{it.description}</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'matrix' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr>
                  <th style={{ padding: 6, border: '1px solid var(--border-subtle)' }}>散件</th>
                  {BASE_COMPONENTS.map((c) => (
                    <th key={c.id} style={{ padding: 6, border: '1px solid var(--border-subtle)', color: c.color }}>
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {BASE_COMPONENTS.map((r) => (
                  <tr key={r.id}>
                    <td style={{ padding: 6, border: '1px solid var(--border-subtle)', fontWeight: 700, color: r.color }}>
                      {r.name}
                    </td>
                    {BASE_COMPONENTS.map((c) => {
                      const crafted = combineComponents(r.id, c.id);
                      return (
                        <td
                          key={c.id}
                          title={crafted?.description}
                          style={{
                            padding: 6,
                            border: '1px solid var(--border-subtle)',
                            background: crafted?.meleeFocused ? 'rgba(249,115,22,0.12)' : 'transparent',
                          }}
                        >
                          {crafted?.name ?? '-'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'traits' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
            {ALL_TRAITS.map((tr) => (
              <div key={tr.id} className="panel" style={{ padding: 10, borderLeft: `4px solid ${tr.color}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <b style={{ color: tr.color, fontSize: 15 }}>{tr.name}</b>
                  <span className="pill">{tr.kind === 'faction' ? '阵营' : '职业'}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', margin: '4px 0 6px' }}>{tr.description}</div>
                {tr.breakpoints.map((bp) => (
                  <div key={bp.count} style={{ fontSize: 11, color: '#e2e8f0', marginBottom: 2 }}>
                    <b style={{ color: 'var(--gold)' }}>({bp.count})</b> {bp.summary}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {tab === 'augments' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 8 }}>
            {AUGMENTS.map((a) => (
              <div key={a.id} className="panel" style={{ padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <b style={{ color: '#fef08a' }}>{a.name}</b>
                  <span className="pill">{a.category === 'economy' ? '经济' : a.category === 'combat' ? '战斗' : '羁绊'}</span>
                </div>
                <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4, lineHeight: 1.4 }}>{a.description}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
