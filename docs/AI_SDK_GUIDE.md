# 《弈境：诸王纷争》AI SDK 接入指南 (`AI_SDK_GUIDE.md`)

本游戏为第三方 TypeScript / Python AI 算法预留了统一、公平、防作弊的接入协议。所有内置 AI（AI-01 至 AI-07）与未来外部算法共享完全相同的观测结构与动作校验。

## 1. 公平性边界（严禁作弊）

AI 只能接收 `MatchEngine.getObservation(playerId)` 返回的只读 `PlayerObservation`：
- **可见信息**：自身全部状态（血量/金币/利息/经验/商店/备战席/棋盘/装备/海克斯/货物）、全部对手公开信息（血量/等级/金币/连胜败/棋盘/备战席预览/公开羁绊/历史胜负）、当前公共拍卖拍品、仅基于公开棋盘与自身牌库推算的 `visiblePoolCounts`。
- **严格隔离信息**：绝不包含对手隐藏商店、全局随机数种子、未来商店刷新序列、未来对阵表与未来拍卖列表。
- **动作合法性**：AI 提交的每条 `PlayerAction` 都必须通过 `MatchEngine.applyAction()` 规则校验，非法动作会被拒绝并记录至 `illegalAttempts`。

## 2. TypeScript 接入接口 (`@arena/ai-sdk`)

```ts
import type { ArenaBot, BotActionRunner } from '@arena/ai-sdk';
import type { PlayerObservation } from '@arena/shared';
import { SeededRng } from '@arena/shared';

export const myCustomBot: ArenaBot = {
  meta: {
    id: 'my_bot',
    code: 'AI-CUSTOM',
    name: '我的自定义策略',
    style: '自定义风格',
    description: '接入测试策略',
    version: '0.1.0',
    accentColor: '#38bdf8',
  },
  chooseAugment(obs: PlayerObservation, rng: SeededRng): string {
    return obs.self.pendingAugmentChoices?.[0] ?? '';
  },
  chooseAuctionBid(obs: PlayerObservation, rng: SeededRng) {
    return { lotIndex: null, amount: 0 };
  },
  planRound(runner: BotActionRunner, rng: SeededRng): void {
    const obs = runner.getObservation();
    // 仅使用 obs 与 runner.act(action)
    if (obs.self.gold >= 4 && obs.self.level < 8) {
      runner.act({ type: 'BUY_XP' });
    }
  },
};
```

## 3. 未来 Python / 外部进程 JSON 协议预留

`PlayerObservation` 与 `PlayerAction` 均为纯 JSON 可序列化对象。未来接入 Python RL/搜索模型时，可通过 stdio/本地 HTTP 交换：
- 请求：`{ "hook": "chooseAugment" | "chooseAuctionBid" | "planRound", "observation": PlayerObservation }`
- 响应：`{ "actions": PlayerAction[] }` 或 `{ "augmentId": string }` 或 `{ "lotIndex": number | null, "amount": number }`。
