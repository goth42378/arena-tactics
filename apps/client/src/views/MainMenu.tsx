import React from 'react';
import { SEASON1_RULES } from '@arena/content';
import { soundEngine } from '../audio/soundEngine';
import type { ClientSettings } from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';

export type AppRoute = 'menu' | 'solo' | 'arena' | 'sandbox' | 'replay';

interface MainMenuProps {
  settings: ClientSettings;
  onUpdateSettings: (next: ClientSettings) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenCodex: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  settings,
  onUpdateSettings,
  onNavigate,
  onOpenCodex,
  onOpenSettings,
}) => {
  const nav = (route: AppRoute) => {
    soundEngine.unlock();
    soundEngine.play('ui_click');
    onNavigate(route);
  };
  return (
    <div className="menu-shell">
      <div className="menu-hero">
        <div className="menu-badge">PROJECT ARENA · 第一赛季 V{SEASON1_RULES.gameVersion}</div>
        <h1 className="menu-title">弈境：诸王纷争</h1>
        <p className="menu-sub">
          八大势力争夺古代能源遗迹 · 40 原创英雄 · 36 合成装备 · 暗标次价公共拍卖 · 7 大独立不作弊 AI 对手
        </p>
      </div>

      <div className="menu-grid">
        <button className="mode-card" onClick={() => nav('solo')}>
          <h3>
            单机游戏
            <span className="mode-tag">1 人 vs 7 AI</span>
          </h3>
          <p>
            与 7 名风格鲜明的独立 AI 从 1-1 激战至终局：构筑八大势力羁绊、暗标竞拍遗迹珍宝、运营利息与人口节奏。
          </p>
        </button>

        <button className="mode-card" onClick={() => nav('arena')}>
          <h3>
            AI 竞技场
            <span className="mode-tag">8 AI 联赛</span>
          </h3>
          <p>
            实时观战 8 名不同策略流派 AI 自动博弈，或一键运行多局对称联赛对比胜率、经济曲线与拍卖行为。
          </p>
        </button>

        <button className="mode-card" onClick={() => nav('sandbox')}>
          <h3>
            战斗沙盒
            <span className="mode-tag">8×7 自由测试</span>
          </h3>
          <p>
            自由配置双方英雄、星级、36 件成装与站位，直观演示技能机制并对比 4 种近战寻敌算法与 30 场胜率。
          </p>
        </button>

        <button className="mode-card" onClick={() => nav('replay')}>
          <h3>
            比赛回放
            <span className="mode-tag">确定性复现</span>
          </h3>
          <p>
            基于随机种子与操作日志逐回合哈希校验复现历史比赛，自由切换 8 名玩家视角复盘每场战斗与拍卖。
          </p>
        </button>
      </div>

      <div className="menu-footer">
        <button className="btn btn-gold" onClick={() => { soundEngine.play('ui_click'); onOpenCodex(); }}>
          第一赛季全图鉴（英雄 / 装备矩阵 / 羁绊 / 符文）
        </button>
        <button className="btn" onClick={() => { soundEngine.play('ui_click'); onOpenSettings(); }}>
          游戏设置与快捷键
        </button>
        <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
      </div>
    </div>
  );
};
