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
import { ItemIcon } from './ItemIcon';
import { FloatingTooltip, HoverPayload } from './FloatingTooltip';
import { ALL_ITEM_ROLE_FILTERS, ItemRoleTag, ROLE_TAG_STYLE, getItemHumanGuide } from './itemTags';

interface CodexModalProps {
  onClose: () => void;
}

export const CodexModal: React.FC<CodexModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<'champions' | 'items' | 'matrix' | 'traits' | 'augments'>('champions');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<ItemRoleTag | 'ALL'>('ALL');
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);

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

  const filteredItems = useMemo(() => {
    const all = [...CRAFTED_ITEMS, ...EMBLEM_ITEMS];
    const q = query.trim().toLowerCase();
    return all.filter((it) => {
      const guide = getItemHumanGuide(it.id);
      if (roleFilter !== 'ALL' && !guide.roles.includes(roleFilter)) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        guide.tip.toLowerCase().includes(q) ||
        guide.roles.some((r) => r.includes(q))
      );
    });
  }, [query, roleFilter]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 1120 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, color: 'var(--gold-bright)' }}>《弈境：封神西游》东方神话全图鉴</h2>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
              40 位神话英雄 · 8 灵材 / 36 神兵法宝 / 10 阵营法印 · 16 羁绊 · 36 天命神通（装备职业推荐仅供人类参考）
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
          {(tab === 'champions' || tab === 'items') && (
            <input
              placeholder={tab === 'champions' ? '搜索英雄名 / 阵营 / 职业 / 技能...' : '搜索装备名 / 效果 / 射手 / 法师...'}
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
                width: 248,
              }}
            />
          )}
        </div>

        {(tab === 'items' || tab === 'matrix') && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
              marginBottom: 10,
              padding: '6px 10px',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <span style={{ fontSize: 11, color: 'var(--text-dim)', marginRight: 2 }}>
              {tab === 'matrix' ? '按适用定位高亮：' : '按适用定位筛选：'}
            </span>
            <button
              className={`btn btn-sm ${roleFilter === 'ALL' ? 'btn-gold' : ''}`}
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => setRoleFilter('ALL')}
            >
              全部
            </button>
            {ALL_ITEM_ROLE_FILTERS.map((role) => {
              const st = ROLE_TAG_STYLE[role];
              const active = roleFilter === role;
              return (
                <button
                  key={role}
                  className="btn btn-sm"
                  style={{
                    padding: '2px 9px',
                    fontSize: 11,
                    color: active ? '#ffffff' : st.color,
                    borderColor: active ? st.color : st.border,
                    background: active ? st.border : st.bg,
                    boxShadow: active ? `0 0 10px ${st.border}` : undefined,
                  }}
                  onClick={() => setRoleFilter(active ? 'ALL' : role)}
                >
                  {role}
                </button>
              );
            })}
            <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
              {tab === 'matrix' ? '鼠标悬停任意格子可查看装备属性与出装建议' : `共显示 ${filteredItems.length} 件装备`}
            </span>
          </div>
        )}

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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: 8 }}>
            {filteredItems.map((it) => {
              const guide = getItemHumanGuide(it.id);
              return (
                <div
                  key={it.id}
                  className="panel"
                  style={{ padding: 10, borderLeft: `4px solid ${it.color}`, display: 'flex', gap: 10, alignItems: 'flex-start' }}
                  onMouseMove={(e) => setHoverPayload({ kind: 'item', itemId: it.id, hideEquipHint: true, x: e.clientX, y: e.clientY })}
                  onMouseLeave={() => setHoverPayload(null)}
                >
                  <ItemIcon itemId={it.id} size={42} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <b style={{ color: '#fef08a' }}>{it.name}</b>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {guide.roles.map((role) => (
                          <span
                            key={role}
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: 4,
                              color: ROLE_TAG_STYLE[role].color,
                              background: ROLE_TAG_STYLE[role].bg,
                              border: `1px solid ${ROLE_TAG_STYLE[role].border}`,
                            }}
                          >
                            {role}
                          </span>
                        ))}
                      </div>
                    </div>
                    {it.recipe && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--cyan)', margin: '4px 0' }}>
                        <ItemIcon itemId={it.recipe[0]} size={18} />
                        <span>+</span>
                        <ItemIcon itemId={it.recipe[1]} size={18} />
                        <span style={{ color: 'var(--text-dim)', fontSize: 10 }}>
                          ({BASE_COMPONENTS.find((b) => b.id === it.recipe![0])?.name}+{BASE_COMPONENTS.find((b) => b.id === it.recipe![1])?.name})
                        </span>
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.4 }}>{it.description}</div>
                    <div style={{ fontSize: 10, color: '#a5f3fc', marginTop: 4 }}>建议：{guide.tip}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'matrix' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr>
                  <th style={{ padding: 6, border: '1px solid var(--border-subtle)', color: 'var(--text-dim)' }}>灵材</th>
                  {BASE_COMPONENTS.map((c) => (
                    <th
                      key={c.id}
                      style={{ padding: 6, border: '1px solid var(--border-subtle)', color: c.color, cursor: 'help' }}
                      onMouseMove={(e) => setHoverPayload({ kind: 'item', itemId: c.id, hideEquipHint: true, x: e.clientX, y: e.clientY })}
                      onMouseLeave={() => setHoverPayload(null)}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <ItemIcon itemId={c.id} size={28} />
                        <span style={{ fontSize: 10 }}>{c.name}</span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {BASE_COMPONENTS.map((r) => (
                  <tr key={r.id}>
                    <td
                      style={{ padding: 6, border: '1px solid var(--border-subtle)', fontWeight: 700, color: r.color, cursor: 'help', whiteSpace: 'nowrap' }}
                      onMouseMove={(e) => setHoverPayload({ kind: 'item', itemId: r.id, hideEquipHint: true, x: e.clientX, y: e.clientY })}
                      onMouseLeave={() => setHoverPayload(null)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <ItemIcon itemId={r.id} size={26} />
                        <span>{r.name}</span>
                      </div>
                    </td>
                    {BASE_COMPONENTS.map((c) => {
                      const crafted = combineComponents(r.id, c.id);
                      const guide = crafted ? getItemHumanGuide(crafted.id) : null;
                      const primaryRole = guide?.roles[0];
                      const matchesFilter = roleFilter === 'ALL' || (guide ? guide.roles.includes(roleFilter) : false);
                      const dimmed = roleFilter !== 'ALL' && !matchesFilter;
                      const cellBg =
                        roleFilter !== 'ALL' && matchesFilter
                          ? ROLE_TAG_STYLE[roleFilter].bg
                          : crafted?.meleeFocused
                            ? 'rgba(249,115,22,0.10)'
                            : 'transparent';
                      return (
                        <td
                          key={c.id}
                          onMouseMove={(e) => {
                            if (crafted) {
                              setHoverPayload({ kind: 'item', itemId: crafted.id, hideEquipHint: true, x: e.clientX, y: e.clientY });
                            }
                          }}
                          onMouseLeave={() => setHoverPayload(null)}
                          style={{
                            padding: '5px 4px',
                            border: '1px solid var(--border-subtle)',
                            background: cellBg,
                            opacity: dimmed ? 0.22 : 1,
                            cursor: crafted ? 'help' : 'default',
                            verticalAlign: 'middle',
                            transition: 'opacity 0.14s ease, background 0.14s ease',
                          }}
                        >
                          {crafted ? (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                              <ItemIcon itemId={crafted.id} size={32} />
                              {guide && (
                                <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap', justifyContent: 'center' }}>
                                  {guide.roles.slice(0, 2).map((role) => (
                                    <span
                                      key={role}
                                      style={{
                                        fontSize: 9,
                                        fontWeight: 700,
                                        padding: '0px 3px',
                                        borderRadius: 3,
                                        lineHeight: 1.3,
                                        color: ROLE_TAG_STYLE[role].color,
                                        background: ROLE_TAG_STYLE[role].bg,
                                        border: `1px solid ${primaryRole === role ? ROLE_TAG_STYLE[role].border : 'transparent'}`,
                                      }}
                                    >
                                      {role}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            '-'
                          )}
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

      <FloatingTooltip payload={hoverPayload} />
    </div>
  );
};
