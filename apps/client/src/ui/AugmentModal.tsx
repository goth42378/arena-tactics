import React from 'react';
import { AUGMENT_BY_ID } from '@arena/content';

interface AugmentModalProps {
  stage: number;
  choices: string[];
  onChoose: (augmentId: string) => void;
}

const CAT_LABEL: Record<string, { label: string; color: string }> = {
  economy: { label: '经济运营', color: '#eab308' },
  combat: { label: '战斗强化', color: '#f43f5e' },
  trait_build: { label: '羁绊构筑', color: '#38bdf8' },
};

export const AugmentModal: React.FC<AugmentModalProps> = ({ stage, choices, onChoose }) => {
  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ maxWidth: 820 }}>
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          <span className="phase-badge">阶段 {stage}-1 · 天命神通</span>
          <h2 style={{ margin: '8px 0 4px', color: 'var(--gold-bright)' }}>选择一项天命神通</h2>
          <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>
            天命神通将在本局剩余回合中持续生效，请结合当前仙魔羁绊与经济节奏决策
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
          {choices.map((id) => {
            const aug = AUGMENT_BY_ID[id];
            if (!aug) return null;
            const cat = CAT_LABEL[aug.category];
            const tierLabel = aug.tier === 3 ? '传说 · 三阶' : aug.tier === 2 ? '稀有 · 二阶' : '基础 · 一阶';
            const tierColor = aug.tier === 3 ? '#f59e0b' : aug.tier === 2 ? '#c084fc' : '#94a3b8';

            return (
              <button
                key={id}
                onClick={() => onChoose(id)}
                className="mode-card"
                style={{
                  borderColor: tierColor,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: 195,
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span className="pill" style={{ color: cat.color, border: `1px solid ${cat.color}` }}>
                      {cat.label}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: tierColor }}>{tierLabel}</span>
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#fef08a', marginBottom: 8 }}>{aug.name}</div>
                  <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>{aug.description}</div>
                </div>
                <div style={{ marginTop: 14, textAlign: 'center', color: 'var(--gold)', fontWeight: 700, fontSize: 13 }}>
                  点击选择该符文
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
