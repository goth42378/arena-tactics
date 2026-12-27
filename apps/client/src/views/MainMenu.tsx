import React from 'react';
import { SEASON1_RULES } from '@arena/content';
import { MAX_ACTIONS_PER_PLANNING_ROUND } from '@arena/shared';
import { soundEngine } from '../audio/soundEngine';
import type { ClientSettings } from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';

export type AppRoute = 'menu' | 'solo' | 'competitive' | 'arena' | 'sandbox' | 'replay';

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
        <div className="menu-badge">PROJECT ARENA · 东方神话赛季 V{SEASON1_RULES.gameVersion}</div>
        <h1 className="menu-title">弈境：封神西游</h1>
        <p className="menu-sub">
          西游封神八大仙魔势力逐鹿三界 · 40 位神话名将 · 36 件神兵法宝 · 暗标次价仙宝拍卖 · 7 大独立不作弊 AI 对手
        </p>
      </div>

      <div className="menu-grid">
        <button className="mode-card" onClick={() => nav('solo')}>
          <h3>
            休闲对战
            <span className="mode-tag">1 人 vs 7 AI</span>
          </h3>
          <p>
            自由备战，战斗中也能买牌、刷新、升级和整理备战席。适合熟悉阵容与法宝搭配。
          </p>
        </button>

        <button className="mode-card mode-competitive" onClick={() => nav('competitive')}>
          <h3>公平竞技<span className="mode-tag">1 人 vs 7 AI</span></h3>
          <p>随机行动顺序，每席每轮最多提交 {MAX_ACTIONS_PER_PLANNING_ROUND} 次备战操作，被拒也计次。开战后全员锁定，终局公开种子。</p>
        </button>

        <button className="mode-card mode-wide" onClick={() => nav('arena')}>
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
          封神西游全图鉴（仙魔名将 / 神兵矩阵 / 羁绊 / 天命神通）
        </button>
        <button className="btn" onClick={() => { soundEngine.play('ui_click'); onOpenSettings(); }}>
          游戏设置与快捷键
        </button>
        <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
      </div>
    </div>
  );
};
