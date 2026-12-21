import React from 'react';
import type { ClientSettings } from '../state/settings';
import { DEFAULT_SETTINGS } from '../state/settings';

interface SettingsModalProps {
  settings: ClientSettings;
  onChange: (next: ClientSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onChange, onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, color: 'var(--gold-bright)' }}>游戏设置与快捷键</h2>
          <button className="btn btn-sm" onClick={onClose}>
            关闭
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>单机备战倒计时节奏</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['normal', 'fast', 'infinite'] as const).map((m) => (
                <button
                  key={m}
                  className={`btn btn-sm ${settings.prepTimerMode === m ? 'btn-gold' : ''}`}
                  onClick={() => onChange({ ...settings, prepTimerMode: m })}
                >
                  {m === 'normal' ? '标准 (25~35秒)' : m === 'fast' ? '加速 (12秒)' : '无限备战 (手动开战)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>战斗默认倍速</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {([1, 2, 4] as const).map((spd) => (
                <button
                  key={spd}
                  className={`btn btn-sm ${settings.combatSpeed === spd ? 'btn-cyan' : ''}`}
                  onClick={() => onChange({ ...settings, combatSpeed: spd })}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={settings.simplifiedVfx}
              onChange={(e) => onChange({ ...settings, simplifiedVfx: e.target.checked })}
            />
            开启特效简化模式（适合核显/低功耗笔记本流畅运行）
          </label>

          <div className="panel" style={{ padding: 10, fontSize: 12 }}>
            <div style={{ color: 'var(--gold)', fontWeight: 700, marginBottom: 6 }}>云顶 / 金铲铲同款键鼠操作</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, color: '#cbd5e1' }}>
              <div>查看棋子详情：<b>鼠标悬停 / 右键</b></div>
              <div>拖拽换位穿装：<b>左键拖动</b></div>
              <div>悬停快捷上下阵：<b>W</b></div>
              <div>悬停直接出售：<b>E</b></div>
              <div>刷新商店：<b>D</b></div>
              <div>购买经验：<b>F</b></div>
              <div>快速购买商店：<b>1 ~ 5</b></div>
              <div>返回己方棋盘：<b>Space</b></div>
              <div>关闭弹窗/取消：<b>Esc</b></div>
              <div>暂停/继续：<b>P</b></div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button className="btn btn-sm" onClick={() => onChange(DEFAULT_SETTINGS)}>
              恢复默认设置
            </button>
            <button className="btn btn-gold" onClick={onClose}>
              保存并返回
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
