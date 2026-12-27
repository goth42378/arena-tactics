# ARENA_FAIRNESS_AUDIT.md — V0.3.2 真人、内置 AI 与外部 AI 公平性专项审计报告

> 审计范围：`packages/game-core/src/matchEngine.ts`、`packages/ai-sdk/src/{runner,legality,types}.ts`、`competitors/{contract,judge,local,worker}.mjs`、`apps/tournament/src/balanceAudit.ts`、`apps/client/src/ui/GameView.tsx`  
> 验证依据：EXP-04（400 局 8 副本镜像）、EXP-03（1,000 局内置轮换）、EXP-07（100 局四强外部 AI）、EXP-08 观察结构全字段比对测试。

---

## 1. 十一项公平性逐条核查结论

| # | 公平性核查项 | 状态 | 源码核实与实测证据 |
| :-: | :--- | :---: | :--- |
| 1 | **真人与 AI 经济操作机会是否一致** | **存在已知差异（详见 §2）** | 单机模式（真人 vs 7 AI）中，真人可在战斗动画播放期间（`phase === 'combat'`）继续买牌、刷店、买经验、卖备战席、锁店；而无界面 AI 竞技场直接连续执行 `beginCombatPhase() + finishCombatPhase()`，**所有 AI（内置与外部）均仅在 `planning` 阶段行动**。AI 之间 100% 公平；真人 vs AI 单机模式中真人获得额外战斗期操作窗口（详见 §2 规则建议）。 |
| 2 | **内置 AI 与外部 AI 观察信息是否完全一致** | **完全一致 ✅** | `tests/reproducibility_and_fairness.test.ts` Test 1 逐回合覆盖 `planning` / `augment_select` / `auction` 三阶段，断言 `viewV1(engine.getObservation(pid))` 与 `engine.getObservation(pid)` **深相等（`toEqual`）**。 |
| 3 | **内置 AI 是否读取真实卡池/完整 GameState/未来随机数** | **严禁且未读取 ✅** | 全部内置 AI（`packages/bots`）均只接收只读 `PlayerObservation` 与独立 `rng`，不引用 `MatchEngine` 实例、真实 `SharedChampionPool` 或对手隐藏状态；新增 `packages/ai-sdk/src/legality.ts` 也纯基于 `PlayerObservation` 计算，内置与外部 AI 享有完全相同的辅助能力。 |
| 4 | **外部 `viewV1` 与内置 `getObservation` 一致性** | **100% 一致 ✅** | `competitors/contract.mjs:viewV1()` 显式白名单投影并深拷贝所有嵌套对象，零隐藏字段泄露（对手 `shop`、`ledger`、`pendingAugmentChoices` 全部 `undefined`）。 |
| 5 | **内置 AI 是否有额外决策次数或特殊权限** | **无任何特权 ✅** | 内置 AI 与外部 AI 走同一套 `MatchEngine.applyAction()` 规则判定，无任何特殊通道、免费刷新或状态修改权限。 |
| 6 | **48 次行动上限是否对所有 AI 一致** | **完全一致 ✅** | 统一常量 `MAX_ACTIONS_PER_PLANNING_ROUND = 48`（`packages/ai-sdk/src/runner.ts`）与 `competitors/judge.mjs` / `balanceAudit.ts` 中的 `left = 48` 完全一致；失败动作同样消耗 1 次额度，且可选钩子 `SET_CONSTRUCT` / `REDEEM_MERCHANT` 共享该 48 次额度。 |
| 7 | **拍卖报价是否严格保密** | **严格保密 ✅** | 暗标阶段报价写入私有 `pendingAuctionBids` Map，不暴露于 `getObservation()` / `viewV1()`；仅在全部玩家报价完毕结算后通过 `lastAuctionResult` 公开历史结果。 |
| 8 | **已淘汰玩家棋子是否及时归还卡池** | **立即归还 ✅** | `finishCombatPhase()` 在玩家 `hp <= 0` 淘汰当回合立即调用 `this.pool.returnPlayerAssets(elim)` 将其场上/备战席/未购商店全部牌归还共享卡池，1,900+ 局测试卡池守恒率 **100.00%**。 |
| 9 | **同阶段各 AI 行动顺序是否公平** | **每回合随机洗牌 ✅** | `runAiTurnsForCurrentPhase()`、`judge.mjs` 与 `balanceAudit.ts` 每阶段均以确定性随机顺序 `shuffle(alivePlayers)` 依次执行各玩家行动，且 `MatchEngine` 开局 1-1 与回合商店刷新同样随机洗牌座位顺序；正式联赛额外执行每局 `seat = (slot + gameIndex) % 8` 座位轮换。 |
| 10 | **不同计算速度的 AI 是否影响游戏结果** | **完全不影响 ✅** | 裁判采用严格同步请求-响应（逐回合锁定状态，不按墙钟时间抢跑），任何慢速 AI（只要未超过 10s/15s 单步超时阈值）与毫秒级 AI 在规则逻辑上 100% 等价。 |
| 11 | **多进程与单进程比赛是否可复现同一结果** | **100% 比特级一致 ✅** | EXP-08 跨进程验证（`exp08_cross_process.json`）证明同一随机种子在不同 OS 进程中产生完全一致的逐回合哈希与最终排名。 |

---

## 2. 真人战斗期操作权限差异说明与 V0.4 建议

- **现状核实**：
  - 在**单机游戏（1 真人 vs 7 AI）**中，为了提升人类玩家在 30 秒准备期操作不完的体验，V0.2 在 `MatchEngine` 拆分了 `beginCombatPhase()` 与 `finishCombatPhase()`，允许真人在战斗播放期间继续 `BUY_SHOP`、`REFRESH_SHOP`、`BUY_XP`、`SELL_UNIT(备战席)`、`COMBINE_ITEMS`、`TOGGLE_LOCK_SHOP`（已上阵战斗单位严格锁定，战斗结果不受影响）。
  - 在**AI 竞技场 / 外部 AI 锦标赛（8 AI）**中，所有参赛者都是 AI，全部在 `planning` 阶段拥有同等 `48` 次动作额度，因此 **AI 竞赛内部 100% 公平**。
  - **严格差异**：真人单机模式下，玩家在战斗中刷新的商店会先于对手消费卡池并提前完成备战席合星（但备战席+场上合星需等战斗结束才生效），相当于比单机里的 7 名内置 AI 多出一个「战斗后置经济微调窗口」。
- **V0.4 决策建议（待用户确认，V0.3.2 未改规则）**：
  - 方案 A（推荐）：单机模式定位为人类休闲/训练体验，保留人类战斗期操作作为「人类手速补偿」，在界面说明中明确标注「仅单机人类辅助体验；正式 AI 竞技赛严格统一为准备期 48 步」。
  - 方案 B：若希望单机人机绝对严格对等，可在单机设置中增加「竞技严格模式（关闭战斗期商店操作）」开关，或在 `ArenaBot v2` 协议中增加可选 `combatWindow` 钩子。

---

## 3. EXP-04 座位公平性与跨实验汇总检验

### 3.1 EXP-04：完全相同策略 8 副本（`8 × BaselineBalancedBot`，400 局，`seed=20261228`）

| 座位 | 局数 | 均名 | 95% Bootstrap CI | 前四率 | 吃鸡率 | 偏离 4.50 |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Seat 0 | 400 | 4.26 | [4.06, 4.48] | 54.00% | 14.75% | -0.24 |
| Seat 1 | 400 | 4.58 | [4.35, 4.82] | 50.75% | 10.00% | +0.08 |
| Seat 2 | 400 | 4.54 | [4.32, 4.75] | 49.75% | 11.50% | +0.04 |
| Seat 3 | 400 | 4.56 | [4.34, 4.78] | 45.25% | 13.75% | +0.06 |
| Seat 4 | 400 | 4.59 | [4.36, 4.81] | 48.25% | 11.50% | +0.09 |
| Seat 5 | 400 | 4.63 | [4.41, 4.87] | 48.00% | 10.50% | +0.13 |
| Seat 6 | 400 | 4.41 | [4.21, 4.64] | 53.00% | 14.00% | -0.09 |
| Seat 7 | 400 | 4.43 | [4.18, 4.65] | 51.00% | 14.00% | -0.07 |

### 3.2 跨 1,900 局座位均值汇总（排除单次多重检验假阳性）

| 实验 | 局数 | Seat 0 | Seat 1 | Seat 2 | Seat 3 | Seat 4 | Seat 5 | Seat 6 | Seat 7 | 最大偏离 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| EXP-02（内置配对） | 400 | 4.50 | 4.59 | 4.32 | 4.58 | 4.56 | 4.56 | 4.50 | 4.38 | 0.18 |
| EXP-03（内置千局） | 1,000 | 4.55 | 4.45 | 4.47 | 4.45 | 4.51 | 4.52 | 4.41 | 4.65 | **0.15** |
| EXP-04（8 副本镜像） | 400 | 4.26 | 4.58 | 4.54 | 4.56 | 4.59 | 4.63 | 4.41 | 4.43 | 0.24 |
| EXP-07（四强外部） | 100 | 4.89 | 4.66 | 4.77 | 4.48 | 4.23 | 4.40 | 4.22 | 4.35 | 0.39 |
| **加权合并（1,900 局）** | **1,900** | **4.50** | **4.52** | **4.47** | **4.50** | **4.52** | **4.55** | **4.42** | **4.53** | **0.08** |

- **结论**：EXP-04 中 Seat 0 单独偏低（`4.26`）属于 8 组同时检验的正常抽样波动（8 次 95% CI 至少 1 次未覆盖真值的理论概率高达 `33.7%`）。合并 1,900 局后，**Seat 0 均值恰为 `4.50`，全 8 席最大偏差仅 `0.08`**，证实无系统性座位红利。
- **细微源码发现（记录备查）**：`matchEngine.ts:1110` 同回合多人淘汰的末级平局（HP、金币、总胜场三者完全相同时）按 `a.seatIndex - b.seatIndex` 决胜，虽在 1,900 局中影响微乎其微，建议 V0.4 改为独立随机流抽签或按累计伤害决胜。

---

## 4. 随机数系统隔离审计与 V0.4 多流重构方案（待确认）

- **现状**：
  1. **AI 内部随机流已隔离**：`competitors/judge.mjs`、`balanceAudit.ts` 与 V0.3.2 更新后的 `packages/ai-sdk/src/runner.ts` 均按 `(seed, phase, playerId)` 为每位 AI 派生独立 `SeededRng`，AI 内部消耗随机数不会污染其他 AI 或引擎主 RNG。
  2. **引擎内部子系统仍共享 `MatchEngine.rng`**：商店抽取、战斗种子生成、PvP 配对、强化抽取、PvE 掉落与拍卖生成当前依次消费同一 `this.rng`。这意味着若玩家 A 本回合多刷新 1 次商店，会向前推进 `this.rng` 约 10 次调用，导致本回合后续玩家 B 的商店与下回合配对随机序列发生偏移（属于随机扰动，不偏向特定玩家，但降低了「控制变量反事实实验」的局部可复现性）。
- **V0.4 多随机流架构建议（不破坏 V0.3.x 回放兼容性，暂未合入）**：
  - 将 `MatchEngine` 拆为 7 条由 `deriveSeed(seed, streamName)` 派生的独立流：`shopRng[playerId]`（每人独立或公共商店流）、`combatRng`、`pairingRng`、`augmentRng`、`lootRng`、`auctionRng`、`tieBreakRng`。
  - 这样在 V0.4 开启后，不仅彻底消除「跨玩家 D 牌扰动」，还能在同一局内做精准反事实对比。
