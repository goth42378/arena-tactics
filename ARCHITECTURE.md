# ARCHITECTURE.md — Project Arena 技术架构说明书

## 1. 技术选型与评估

经对本地与远程主机环境核查（Windows 11 本地 + Windows 10 `PUERSAI-PC` 远程，已部署便携 Node.js `v22.14.0`），选定 **TypeScript + Vite + React + PixiJS 8 + Node.js** 单仓库（Monorepo）架构：

| 约束条件 | 本架构保障机制 |
| :--- | :--- |
| Windows 本机直接启动 | 根目录内置便携 `tools/node` + 预构建静态服务 `tools/serve-client.mjs` + 一键 `.bat` |
| 核心引擎完全脱离 UI | `packages/shared`, `content`, `combat-engine`, `economy-engine`, `game-core`, `ai-sdk`, `bots`, `replay` 零 DOM / 零 Pixi / 零 React 依赖 |
| 服务器与客户端 100% 同逻辑 | 浏览器客户端、Combat Sandbox、AI Arena 观战、Replay 回放、Node.js 批量联赛共用同一套 TypeScript 核心模块 |
| 帧率与战斗结果解耦 | 战斗引擎采用固定离散时间步 `dt = 0.05s`（20Hz），仅输出确定性 `CombatReplayEvent[]`；PixiJS 仅作为只读播放器插值渲染 |
| 固定随机种子与可复现 | 全部随机决策走命名派生 `SeededRng`（Mulberry32 + FNV-1a 哈希），全仓禁用 `Math.random()` |
| 未来 Python / 外部 Bot 接入 | `packages/ai-sdk` 定义纯 JSON 契约（`PlayerObservation` → `BotAction[]`），预留独立进程 NDJSON stdio 桥接协议 |

## 2. 模块依赖拓扑（严格有向无环图）

```text
packages/shared          (SeededRng, 公共类型, PlayerObservation, 状态哈希)
    ↓
packages/content         (configs/season1_rules.json, 40棋子, 16羁绊, 8散件+36成装, 36强化, 野怪)
    ↓
    ├── packages/combat-engine   (8×7 HexGrid, BFS寻路, 攻击位预约, 防抖索敌, 40真实技能, 装备/羁绊/强化钩子, 近战指标)
    └── packages/economy-engine  (有限共享卡池守恒, 可审计经济账本, 自动合星+永久成长继承, 密封二价拍卖, 商会货物)
            ↓
      packages/game-core         (8人权威对局状态机 MatchEngine, 信息防火墙, 合法动作校验, 匹配/淘汰)
            ↓
      ├── packages/ai-sdk        (统一只读观察接口, 动作校验, 超时兜底)
      │       ↓
      │   packages/bots          (AI-01~AI-07 七名差异化策略 + BaselineBalancedBot)
      └── packages/replay        (确定性对局录像保存/加载/逐步回放/哈希校验)
            ↓
      ├── apps/client            (React 19 + PixiJS 8 完整桌面级游戏客户端：单机/竞技场/沙盒/回放/图鉴/设置)
      ├── apps/simulator         (无界面稳定性/公平性/近战索敌对比/专项测试 CLI)
      └── apps/tournament        (多核 worker_threads 100/1000/10000 局 AI 联赛统计引擎)
```

## 3. 战斗引擎关键子系统设计

- **HexGrid (`8×7 odd-r`)**：我方半场 `row 4..7`（`row 4` 前排，`row 7` 后排），敌方半场 `row 0..3`（`row 3` 前排，`row 0` 后排）；所有格子维护占用者与短期移动/攻击位预约。
- **PathFinder + PositionReservation**：对每个可达目标执行 BFS 计算最短无穿透路径；多个近战单位同步竞争目标周围空位时通过 `PositionReservation`（带 TTL 自动释放，死亡/受控/改目标即时释放）分流至其他可攻击目标，杜绝围堵卡死。
- **TargetingSystem 防抖**：为当前合法目标赋予锁定滞回加成 + 最小切换间隔 (`0.6s`)；仅当目标死亡、不可选中、路径持续阻塞 (`>= 0.5s`)、超出射程或发生位移/脱控后立即重选。
- **防无限递归触发**：星落、装备反伤/吸血/触发伤害均携带 `triggerDepth` 与源标记（`isTraitProc` / `isItemProc`），强制禁止二次递归触发同源效果。
