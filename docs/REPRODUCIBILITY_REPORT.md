# REPRODUCIBILITY_REPORT.md — V0.3.2 确定性、统一裁判与跨版本回放验证报告

> 覆盖任务：第六节（语义一致性与统一裁判）、第七节（可复现元数据与统计可靠性）、**EXP-08**（上一版本回放兼容性 + 跨入口/跨进程确定性）。

---

## 1. 全项目运行入口与裁判一致性审计

逐一核查仓库中全部 7 个运行入口，确认均直接调用唯一权威引擎 `packages/game-core/src/matchEngine.ts`（以及 `@arena/combat-engine`、`@arena/economy-engine`、`@arena/content`）：

| 运行入口 | 文件路径 | 核心引擎来源 | 动作校验与观察边界 | 审计状态 |
| :--- | :--- | :--- | :--- | :---: |
| 1. 单机客户端（1v7 / 沙盒 / 回放） | `apps/client/src/ui/{GameView,SandboxView,ReplayView}.tsx` | `@arena/game-core` + `@arena/combat-engine` | `MatchEngine.applyAction()` / `getObservation()` | **一致 ✅** |
| 2. 客户端内置 AI 竞技场 | `apps/client/src/ui/ArenaSpectatorView.tsx` | `@arena/game-core` + `@arena/ai-sdk` | `runAiTurnsForCurrentPhase()` | **一致 ✅** |
| 3. 无界面模拟器 CLI | `apps/simulator/src/cli.ts` | `@arena/game-core` + `@arena/ai-sdk` | `runAiTurnsForCurrentPhase()` | **一致 ✅** |
| 4. 锦标赛 CLI | `apps/tournament/src/{cli,runner}.ts` | `@arena/game-core` + `@arena/ai-sdk` | `runAiTurnsForCurrentPhase()` | **一致 ✅** |
| 5. 平衡性体检器 | `apps/tournament/src/balanceAudit.ts` | `@arena/game-core` + `competitors/contract.mjs` | **已统一复用** `viewV1` / `cleanAction` / `validateAugmentReply` / `validateAuctionBidReply` | **已统一 ✅** |
| 6. 公共外部 AI 裁判 | `competitors/{judge,local,worker}.mjs` | `packages/game-core` + `competitors/contract.mjs` | **唯一权威** `contract.mjs` 投影与动作净化 | **已统一 ✅** |
| 7. 确定性回放引擎 | `packages/replay/src/index.ts` | `@arena/game-core` | 按 `seed + actionLog` 逐回合复演并校验 `stateHash`，新增 `versionMismatch` 诊断字段 | **一致 ✅** |

> **V0.3.2 消除的重复代码**：原先 `competitors/judge.mjs` 与 `apps/tournament/src/balanceAudit.ts` 各自维护一套 `ACTION_SCHEMA` 与 `clean()` 函数，存在漂移风险；现已抽离为 `competitors/contract.mjs` 的唯一导出，两个裁判入口零重复维护。

---

## 2. `Commit unknown` 根治与完整实验元数据记录

V0.3.1 报告中因无 git PATH 环境导致出现 `Commit unknown`。V0.3.2 在 `apps/tournament/src/balanceAudit.ts` 新增完整 `ReproducibilityMetadata` 结构，每次正式实验自动写入 JSON 与 Markdown 头部：

- **实际记录字段**：
  - `gameVersion`: `0.3.2` ｜ `rulesVersion`: `s1-xiyou-v0.3.2`
  - `gitCommit`: **`f689131`**（支持 `--commit` 显式传入 + `git rev-parse --short HEAD` + `.git/HEAD` 文件直接回退解析）
  - `rulesConfigSha256`: `654ff292e3d7fce4...`（`configs/season1_rules.json` 完整 SHA-256）
  - `entrantsMeta`: 含每位外部参赛者 `entry.mjs` 字节级 SHA-256（仅做哈希指纹，严禁读取/记录策略源码）：
    - `Antigravity_V1`: `89837fdfb2d9...`
    - `GPT_Tide_V1`: `b1ad6652f64f...`
    - `Apex_V2.0`: `f2c729f603e5...`
    - `Apex_V3.1`: `fc522014c1e1...`
  - `baseSeed`、`seedFormula`（`baseSeed + gameIndex * 7919`）、`seatRotationPolicy`（`seat = (slot + gameIndex) % 8`）、`startedAt` / `finishedAt`、`hostEnv`（Node `v22.14.0`、`win32-x64`、`16 CPUs`）、`plannedGames` / `completedGames` / `failedGames` / `retriedGames`。
- **计算节点说明（诚实记录）**：实验启动期间，原 SSH 服务器 `jcc-server (192.168.3.20)` 持续在 TCP 22 端口握手阶段出现 `kex_exchange_identification: Connection closed / banner timeout`（推测远端机器休眠或 OpenSSH 服务无响应），为保障研发连续性，EXP-01~EXP-08 全部在本地 16 核宿主（`LAPTOP-N2IBNR0A`，Node v22.14.0）通过多进程 CPU 并行完成，所有元数据均如实记录。

---

## 3. EXP-08：跨入口、跨进程确定性与旧版本回放兼容性实测

### 3.1 跨运行入口确定性（`tests/reproducibility_and_fairness.test.ts` Test 4）
使用相同种子（`seed=987654321`）、相同初始状态与相同操作序列，分别通过以下 4 条路径执行：
1. `MatchEngine` 标准内置运行循环（`recordCombatEvents: false`）
2. 独立第二次 `MatchEngine` 实例运行
3. `verifyAndReplayMatch(replay, true)`（开启完整客户端动画事件录制）
4. 所有 `planning` 动作逐条经由 `competitors/contract.mjs:cleanAction()` 净化后回放

- **实测结果**：4 条入口逐回合 `stateHash` **100% 比特级一致**，最终排名/血量/金币 100% 一致。

### 3.2 跨操作系统进程确定性（`exp08_cross_process.ts`）
对 3 个独立种子各启动两个全新 Node.js 子进程独立完赛并比对全部逐回合哈希：

| 随机种子 | 完整回合数 | 进程 A 终局哈希 | 进程 B 终局哈希 | 全回合哈希一致 | 最终排名一致 |
| :---: | :---: | :---: | :---: | :---: | :---: |
| `20261226` | 30 | `5beeb8bfbf95cf3d` | `5beeb8bfbf95cf3d` | **100% 一致 ✅** | **100% 一致 ✅** |
| `20269145` | 30 | `0595b1b29c40ee55` | `0595b1b29c40ee55` | **100% 一致 ✅** | **100% 一致 ✅** |
| `20277064` | 35 | `0ae5fc7cae01088b` | `0ae5fc7cae01088b` | **100% 一致 ✅** | **100% 一致 ✅** |

### 3.3 历史版本回放兼容性测试（V0.1.0 & 冻结 V0.3.1 → V0.3.2）

在 V0.3.2 引擎上加载仓库留存的 2 份 **V0.1.0 回放**（`replays/local_4way_*.json`）与 5 份由冻结 **V0.3.1（`29d12b9`）** 实时导出的回放文件：

| 回放文件 | 原规则版本 | 总回合数 | V0.3.2 无崩溃完赛 | 检测出 `versionMismatch` | 前段完全一致回合数 | 首次哈希分叉点 | 诚实原因说明 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `local_4way_g60_s7_3star5cost.json` | `s1-v0.1.0` | 40 | ✅ 是 | ✅ 是 | 0 | `1-1` | V0.2 修改了 5 费卡池数量 (`10→9`)，初始 `pool.snapshot()` 哈希必然变化 |
| `local_4way_g96_1hp_comeback.json` | `s1-v0.1.0` | 38 | ✅ 是 | ✅ 是 | 0 | `1-1` | 同上（V0.1 → V0.2 规则大改） |
| `v031_replay_20261226.json` | `s1-xiyou-v0.3.1` | 30 | ✅ 是 | ✅ 是 | **8** | `2-6` | 前 8 回合 100% 一致；至 `2-6` 触发 V0.3.2 战斗 Bug 修复（眩晕打断前摇/灼烧不叠加/紫金冠第 1 排等）后改变胜负与血量 |
| `v031_replay_20269145.json` | `s1-xiyou-v0.3.1` | 34 | ✅ 是 | ✅ 是 | **5** | `2-3` | 同上 |
| `v031_replay_20277064.json` | `s1-xiyou-v0.3.1` | 31 | ✅ 是 | ✅ 是 | **9** | `2-7` | 同上 |
| `v031_replay_20284983.json` | `s1-xiyou-v0.3.1` | 35 | ✅ 是 | ✅ 是 | **6** | `2-4` | 同上 |
| `v031_replay_20292902.json` | `s1-xiyou-v0.3.1` | 28 | ✅ 是 | ✅ 是 | **5** | `2-3` | 同上 |

- **兼容性结论**：
  1. **格式与解析 100% 向后兼容**：V0.1.0 与 V0.3.1 旧回放文件在 V0.3.2 中均可正常解析并完整跑到终局，**0 崩溃**，且 `verifyAndReplayMatch()` 会显式返回 `versionMismatch` 元数据提示版本差异。
  2. **跨补丁哈希一致性说明**：由于 V0.3.2 修复了真实的战斗机制 Bug（`BUG-C1~C9`），当旧 V0.3.1 回放进行到触发这些修复的 PvP 回合（通常在 Stage `2-3 ~ 2-7`）时，战斗结果按修复后正确逻辑结算，哈希按预期分叉；同一 V0.3.2 版本内的回放则 **100% 全回合哈希完全一致**。
