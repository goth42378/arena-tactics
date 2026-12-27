# BUG_AUDIT_V032.md — 《弈境：封神西游》V0.3.2 全量缺陷审计报告

> 审计基准：`V0.3.1`（Commit `29d12b9` / `b631294`）→ 修复版本：`V0.3.2`（代码 Commit `f689131`，规则 `s1-xiyou-v0.3.2`）  
> 工作边界：**严格冻结 V0.3.1 游戏平衡数值**，仅修复明确的程序缺陷、状态同步错误、合法性校验漏洞与统计系统偏差；对涉及全局数值或接口语义变更的未定义机制，全部明确列为「待确认项 / V0.4 候选」，绝不擅自改规则。

---

## 1. 审计总览

本轮全面代码审查 + 自动化单元测试 + 2,380 局配对仿真共定位 **17 项真实问题**，按类别与修复状态汇总如下：

| 严重等级 | 总计 | V0.3.2 已彻底修复 | 延后至 V0.4 / 待确认项（因 V0.3.1 平衡或兼容性冻结） |
| :--- | :---: | :---: | :---: |
| **P0（严重影响对局/数据/平衡性评估）** | 5 | **5** | 0 |
| **P1（明确的战斗/装备/裁判逻辑错误）** | 8 | **7** | 1（`BUG-C10` 攻速前摇双扣） |
| **P2（边界/文本不一致/公平性细节）** | 4 | **1** | 3（待确认设计或兼容性权衡） |
| **合计** | **17** | **13** | **4** |

> 另注：V0.3.1 已提前修复的 3 项漏洞（`开山巨斧` 无限叠伤、`济世` 护盾二次乘算、`人参灵果` 减伤重复叠加）本轮均已补充独立数值回归单元测试（`tests/combat_correctness.test.ts` Test 10）防止复发。

---

## 2. 已彻底修复的 13 项真实程序 Bug

### 2.1 内置 AI 与 SDK 合法性缺陷（P0 — 3 项）

| 编号 | 等级 | 模块与位置 | 根因与复现条件 | V0.3.2 修复方案与验证结果 |
| :--- | :---: | :--- | :--- | :--- |
| **BUG-AI1** | **P0** | `packages/bots/src/heuristics.ts:624` | 原代码使用 `const isInstantUpgrade = c.score >= 45;` 代替真实合星判定。4 费卡与高羁绊卡在持有 `0~1` 张时评分即可达到 `>=45`，导致 AI 误以为可满备战席直接合星、跳过卖牌腾位，对满 10 格备战席反复发送 `BUY_SHOP`。EXP-01（400 局）复现 **`253,116`** 次 `BUY_SHOP \| 备战席已满`（占全部非法操作的 **83.39%**）。 | 新建公共只读合法性模块 `packages/ai-sdk/src/legality.ts`，使用与引擎同源的 `wouldStarUp()` + `canBuyShopSlot()` 精确判定 1★→2★ / 2★→3★ 连锁合星与空位变化；记录 `skippedSlots` 与本回合购入集合防止重复尝试与无意义买后即卖。EXP-02（400 局）与 EXP-03（1,000 局）该类拒绝均降至 **`0`**。 |
| **BUG-AI2** | **P0** | `packages/bots/src/heuristics.ts:276–294` | `selectOptimalBoardAndPositions()` 在换阵时先盲目调用 `MOVE_TO_BENCH`（满备战席必失败），**忽略返回结果**后继续调用 `MOVE_TO_BOARD`（满人口必失败），未利用合法的 `SWAP_UNITS` 互换操作。EXP-01 复现 **`30,883`** 次 `MOVE_TO_BENCH \| 备战席已满` 与 **`19,526`** 次 `MOVE_TO_BOARD \| 人口已满无法上阵`（合占 **16.61%**）。 | 彻底重写换阵状态机：满人口换人优先使用 `SWAP_UNITS`（即使棋盘与备战席**同时全满**也能 100% 合法完成替换），仅在 `board.length < level` 时部署到已验空位，每次动作后立即重新读取最新 `getObservation()` 并检查 `res.ok`。EXP-02/03/04 全部降至 **`0`**。 |
| **BUG-AI3** | **P0** | `packages/bots/src/heuristics.ts`（`equipItemsSmart`）& `randomLegalBot.ts` | 穿戴装备与随机合法 AI 缺少 `canEquipItem` / `canUseConsumable` 前置校验（如唯一装备冲突、消耗品空目标）及拍卖抵扣券预算边界校验。 | 全面接入 `packages/ai-sdk/src/legality.ts` 公共只读校验函数，确保内置 AI 与随机合法 AI 均只发射严格合法动作；`tests/reproducibility_and_fairness.test.ts` Test 3（8 局 8-AI + 4 局 RandomLegalBot）实测 **`0`** 非法操作。 |

### 2.2 统计与可复现基础设施缺陷（P0 — 2 项）

| 编号 | 等级 | 模块与位置 | 根因与复现条件 | V0.3.2 修复方案与验证结果 |
| :--- | :---: | :--- | :--- | :--- |
| **BUG-ST1** | **P0** | `apps/tournament/src/balanceAuditTypes.ts` | 旧流派分类使用 `hasFiveCap = distinct5 >= 2 \|\| fiveCostUnits.some(u => u.star >= 2)`，且优先级压过 4 费主 C 甚至低费三星主 C，把「4 费 2★ 主 C + 挂 1~2 张五费辅助/功能卡」全部误判为「五费大成」，导致 V0.3.1 高分段报告出现 **75% 五费大成吃鸡** 的严重失真。 | 保留旧口径作为 Legacy 对照，全新实现 **Archetype V2**（`apps/tournament/src/archetypeV2.ts`），基于真实 PvP 有效输出/承伤/治疗护盾/控制归因，将「板上有五费卡」与「靠五费卡主 C 输出」彻底解耦。EXP-06/07 证实旧口径 `74%` 中仅 `34%` 为真实五费主 C、`51%` 实为 4 费二星主 C。 |
| **BUG-ST2** | **P0** | `apps/tournament/src/balanceAudit.ts:getGitCommit()` & `competitors/judge.mjs` | (1) 此前在无 git PATH 环境跑脚本时返回 `Commit unknown`，且缺少规则文件哈希与参赛包哈希；(2) `judge.mjs` 与 `balanceAudit.ts` 各自维护一份重复的 `ACTION_SCHEMA` / `clean()` 校验逻辑。 | (1) `resolveGitCommit()` 支持 `--commit` 参数 + `git rev-parse` + `.git/HEAD` 直接读取，并增加 `rulesConfigSha256`、`entryFileSha256`、主机环境与时间戳；(2) 将 `ACTION_SCHEMA`、`cleanAction`、`validateAugmentReply`、`validateAuctionBidReply` 抽离至 `competitors/contract.mjs` 作为唯一权威源，供 `judge.mjs` 与 `balanceAudit.ts` 共同调用。 |

### 2.3 战斗引擎与装备系统缺陷（P1 — 7 项，P2 — 1 项）

| 编号 | 等级 | 模块与位置 | 根因与复现条件 | V0.3.2 修复方案与验证结果 |
| :--- | :---: | :--- | :--- | :--- |
| **BUG-C1** | **P1** | `packages/combat-engine/src/engine.ts:721` | **紫金冠（`serene_cowl`）前排第二行受击回蓝盲区**：开战双抗按 `inst.row <= 1`（前两排）生效，但受击回蓝却误写为 `startPos.row >= 3 && startPos.row <= 4`（仅覆盖第 0 排），导致放置于己方第 1 排的前排佩戴紫金冠时完全失去受击 +2.5 法力效果。 | 修正为 `target.team === 0 ? target.startPos.row <= 5 : target.startPos.row >= 2`，与开战双抗及 `aug_field_medic` 前两排定义完全对齐。`combat_correctness.test.ts` Test 3 对双队伍第 0/1 排全部实测通过。 |
| **BUG-C2** | **P1** | `packages/combat-engine/src/engine.ts:865–895` | **花果齐天（`crimson_empire`）6/8 满层控制抗性硬编码错配且漏掉沉默**：原代码硬编码 `crimsonStacks >= 15 ? 0.25 : 0`，完全忽略 `traits.ts` 中 6/8 档配置的 `maxStacks: 18` 与 `ccResistAtMax: 0.35 / 0.40`，且 `applySilence` 完全未读取该抗性。 | 改为动态读取 `defCrim.params.maxStacks` 与 `defCrim.params.ccResistAtMax`，并同步接入 `applyStun` 与 `applySilence`。Test 4 实测 8 花果齐天 1.8s 眩晕精确衰减为 `1.1s`（40% 减免）。 |
| **BUG-C3** | **P1** | `packages/combat-engine/src/runtimeUnit.ts:302` | **孙悟空（`zhanwang`）缺血攻速倍率错配**：V0.2 将孙悟空每损失 10% 生命加成由 `6%` 下调至 `5%`（`champions.ts` 与 `engine.ts` 增伤均已改为 `0.05`），唯独 `runtimeUnit.ts:getEffectiveAs()` 仍残留旧值 `0.06`。 | 对齐为 `0.05`，与技能文案及增伤计算 100% 一致。Test 5 实测 50% 血量精确获得 `+25%` 攻速。 |
| **BUG-C4** | **P1** | `packages/combat-engine/src/engine.ts:1230` | **幽冥地府（`nether_court`）4 复生残留死亡前负面状态**：单位在被眩晕/沉默/重伤/破甲/灼烧状态下阵亡，3 秒后复生时这些未到期的负面状态与未完成的普攻前摇会残留至复活后。 | 新增 `CombatUnit.clearStatusForRevive()`，复生完成时清空所有 CC、debuff、DoT、嘲讽及挂起普攻前摇。Test 6 实测通过。 |
| **BUG-C5** | **P1** | `packages/combat-engine/src/engine.ts:870` | **眩晕未打断进行中的普攻前摇**：`applyStun()` 仅设置 `stunUntil`，若单位正处于普攻前摇（`attackWindupRemaining > 0`），恢复行动后可能继续完成早先挂起的攻击。 | 在 `applyStun()` 中立即清零 `target.attackWindupRemaining = 0; target.pendingAttackTargetUid = null;`。 |
| **BUG-C6** | **P1** | `packages/combat-engine/src/engine.ts:956` | **灼烧（`burn`）类 DoT 无限叠加漏洞**：`八卦炼丹炉`（每 2 秒灼烧 4 秒）、`三昧真火炉`（技能灼烧 5 秒）与 `哪吒` 灼烧直接 `push` 新 DoT，导致同一目标身上同时叠加 2~4 层真实百分比灼烧；而设计上只有 `小龙女`/`蝎子精` 毒素（`poison`）可叠加。 | 在 `addDot()` 中区分 `kind === 'burn'`（刷新取最大 DPS 与最晚到期时间，不叠加）与 `kind === 'poison'`（保留可叠加）。Test 7 实测连续灼烧单跳数值保持平稳不再翻倍。 |
| **BUG-C7** | **P1** | `packages/combat-engine/src/engine.ts:555–582` & `abilities.ts` | **击杀触发类唯一 Buff 与高频自保 Buff 重复累加**：`霸王重剑/破阵战斧`（`warlord_cleaver`）、`蔚蓝回响杯`（`azure_chalice`）、`魅影 6`、`狮驼魔域 5` 击杀加速及 `沙僧`/`黑熊精`/`土行孙`/`招财童子`/`托塔李靖` 自身状态重复触发时用 `addTimedBuff` 直接累加。 | 改为按独立 key 的 `setOrRefreshTimedBuff()` 刷新持续时间，避免连续击杀或高蓝量连放技能出现指数级攻速/减伤溢出；同时统一 `applySilence` 的 `windstep_sash` 解控事件标签为 `'疾风解控!'`。 |
| **BUG-C8** | **P1** | `packages/economy-engine/src/starUpgrade.ts:19, 108` | **唯一装备规则漏检非纹章唯一装（`七十二变宝匣`）**：`equipItemToUnit()` 与 `tryAutoStarUp()` 仅检查 `grantsTrait` 纹章不可重复穿戴，未检查通用的 `def.stackRule === 'unique_per_unit'`，导致同一棋子可装备或合星继承两件 `phantom_gloves`。 | 统一改为检查 `def?.stackRule === 'unique_per_unit' \|\| Boolean(def?.grantsTrait)`，穿戴时拒绝、合星溢出时安全退回装备栏。Test 8 实测穿戴拒绝 + 合星弹回均通过。 |
| **BUG-C9** | **P1** | `packages/combat-engine/src/runtimeUnit.ts:223` | **召唤物错误继承阵营羁绊**：`CombatUnit.hasTrait()` 未排除 `this.isSummon`，导致 `牛头` 死亡生成的 `幽冥骨墙`（标注 `summon, no traits`）在友军阵亡时仍吃到了 `幽冥地府` 死亡属性加成。 | 在 `hasTrait()` 首行增加 `if (this.isSummon) return false;`。Test 9 实测召唤物 `hasTrait` 恒为 `false`、无装备且不计入玩家掉血星级伤。 |
| **BUG-AI4** | **P2** | `packages/ai-sdk/src/runner.ts:183` | `runAiTurnsForCurrentPhase()` 原先所有玩家共享同一 `aiRng` 实例顺序消费，与 `competitors/judge.mjs` 按 `(phase, playerId)` 派生的隔离流不一致，导致某位 AI 内部多调用一次随机数会扰动同回合后续 AI 的随机决策。 | 改为在 `runAiTurnsForCurrentPhase()` 内为每个 `(roundIndex, phase, playerId)` 派生独立 `SeededRng`，与 `judge.mjs` 隔离模型对齐。 |

---

## 3. 已发现但按 V0.3.1 平衡/兼容性冻结原则暂缓处理的 4 项问题（待确认 / V0.4 候选）

| 编号 | 等级 | 位置 | 问题描述与实测依据 | 暂不在 V0.3.2 直接修改的原因 |
| :--- | :---: | :--- | :--- | :--- |
| **BUG-C10** | **P1（延后 V0.4）** | `packages/combat-engine/src/engine.ts:1317–1358` | **普攻前摇与冷却同时递减导致实际攻速偏快约 15%~25%**：发起普攻时设 `attackWindupRemaining = windup`（约 `0.25 * period`），同时设 `attackCooldown = max(0.15, period - windup)`；但每 tick 开头 `attackCooldown` 在前摇期间**也在递减**，致使前摇结束时冷却仅剩 `period - 2*windup`。 | 修正后全游戏 40 位英雄普攻 DPS 将全局下降约 15%~25%，显著改变物理/法师强度对比与战斗时长，违反「V0.3.1 平衡数值冻结」红线。建议作为 **V0.4 首项引擎修复** 并配套重测平衡。 |
| **ISSUE-D1** | **P2（待确认）** | `configs/season1_rules.json` vs `packages/economy-engine/src/merchant.ts` | **财神宝阁（金帆商会）3~6 档文案与实现不一致**：`season1_rules.json` 文案写为「三费四选一 / 神兵三选一 / 五费三选一 / 天命三选一」，而 `merchant.ts` 实际直接发放固定随机奖励（3 档随机成装、4 档成装+8g、5 档纹章+成装+拆卸器、6 档 2★五费+成装+15g），且 `REDEEM_MERCHANT` 的 `choiceId` 参数当前未被使用。 | 属于规则文案与交互机制设计差异，修改奖励结构会改变财神宝阁平衡。需由产品确认 V0.4 是「改为真三选一弹窗」还是「同步更新配置文案」。 |
| **ISSUE-D2** | **P2（待确认）** | `packages/combat-engine/src/abilities.ts:442` & `engine.ts:1277` | (1) `哮天犬`（`fengxing_intercept`）文案写「1秒击退打断」，代码仅施加 1.0s 眩晕未击退；(2) DoT `pruneExpired()` 位于 0.5s 跳伤判定之前，4.0s DoT 若在非整 0.5s 刻施加会触发 7 次而非 8 次；(3) 开战护盾（`aegis_prism` / `aug_aegis_blessing`）直调 `addShield()` 未吃 `priest` 护盾增幅。 | 均为细微机制边界，直接改写可能微调对应单卡/装备强度，列入 V0.4 设计确认清单。 |
| **ISSUE-F1** | **P2（架构建议）** | `packages/game-core/src/matchEngine.ts:154` | **引擎单一主随机流耦合**：`MatchEngine` 当前共用同一个 `this.rng` 驱动商店、战斗种子、匹配、强化、野怪掉落与拍卖。某玩家多刷新一次商店会推进主 RNG 流，间接改变后续其他玩家的商店与配对种子；另同回合淘汰多人的末级平局按 `a.seatIndex - b.seatIndex` 排序。 | 拆分为 6 条独立子随机流（商店/战斗/配对/强化/掉落/拍卖）会改变所有既有种子的状态哈希，按「涉及规则或接口行为变化先记录建议，未经确认不直接改」原则，已在 `docs/ARENA_FAIRNESS_AUDIT.md` 给出完整 V0.4 实施方案。 |
