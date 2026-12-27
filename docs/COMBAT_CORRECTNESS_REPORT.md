# COMBAT_CORRECTNESS_REPORT.md — V0.3.2 战斗引擎数值正确性与全覆盖审计报告

> 测试入口：`tests/combat_correctness.test.ts`（EXP-05，12 项自动化专项测试）+ `tests/combat.test.ts`（6 项原有核心测试）  
> 测试代码 Commit：`f689131` ｜ 规则版本：`s1-xiyou-v0.3.2` ｜ 执行状态：**18/18 全部通过（0 失败，0 NaN）**

---

## 1. 二十项战斗逻辑系统审计清单

针对需求第四节要求的全部 20 个维度逐条审查源码（`packages/combat-engine/src/{engine,runtimeUnit,abilities,targeting,hexGrid}.ts`）并建立自动化数值校验：

| # | 审计维度 | 审计结论 | 详细实现核实与本轮处理 |
| :-: | :--- | :---: | :--- |
| 1 | 同类 Buff 重复叠加 | **已修复** | V0.3.1 已修 `breaker_flail` / `sanctuary_relic`；V0.3.2 新增修复 `warlord_cleaver`、`azure_chalice`、`shadowblade 6`、`night_pact 5` 击杀增益及 `沙僧/黑熊精/土行孙/招财童子/托塔李靖` 自身状态为 `setOrRefreshTimedBuff()` 刷新不叠加（`BUG-C7`）。注：友军光环类 `zhanwang_banner` / `lianjinshi_elixir` / `tiangong_overclock` 仍可随施法刷新叠加，列为待确认。 |
| 2 | 持续时间状态刷新与到期 | **已修复** | `pruneExpired(nowSec)` 每 tick（0.05s）清理到期护盾/Buff/DoT；灼烧 `burn` 现改为刷新取最大 DPS 与最晚到期时间，不再无限叠层（`BUG-C6`）；毒素 `poison` 保留可叠加。边界说明：DoT 清理在 0.5s 跳伤前执行（见 `ISSUE-D2`）。 |
| 3 | 护盾加成是否重复计算 | **通过** | `shieldUnit()` 仅乘算一次 `(1 + source.healShieldAmp)`。Test 10 实测 `4 济世 (+28%)` 下 2★ 唐僧基础 400 护盾精确输出 **`512`**（非二次乘算的 `655`）。注：开战道具/符文盾直调 `addShield()` 不吃济世增幅（列为待确认）。 |
| 4 | 治疗增幅与重伤顺序 | **通过** | `healUnit()` 顺序：`amount * (1 + healShieldAmp) * overtimeHealMult * (1 - effGrievous)`，其中 `aug_unyielding_will` 将重伤减半，最后 `Math.min(maxHp - hp, eff)` 严格剔除过量治疗。 |
| 5 | 护甲、魔抗、穿透与减抗顺序 | **通过** | `effArmor = max(0, baseArmor * (1 - sunderPct))`，`postMit = preMit * (100 / (100 + effArmor))`，再乘 `(1 - dr)`（减伤上限 0.65）。 |
| 6 | 伤害增幅与减伤叠加规则 | **通过** | 增伤类（道具/羁绊/符文/战意/悟空缺血）加法汇入 `amp`，减伤类由 `getEffectiveDamageReduction()` 汇入并封顶 `0.65`，避免 100% 免疫漏洞。 |
| 7 | 暴击、技能暴击与真实伤害 | **通过** | 普攻默认可暴击，技能仅在 `canAbilityCrit`（如星耀法爆手/特定技能）时暴击；`thorn_bastion` 减少额外暴伤 45%；真实伤害跳过护甲与魔抗减免，但仍受通用 `damageReduction` 与护盾吸收。 |
| 8 | 攻速上限与攻击间隔 | **发现 P1（延后 V0.4）** | 攻速上限硬封顶 **`5.0`**（Test 5 验证 200 层羊刀仍为 `5.0`）；孙悟空缺血攻速已对齐为 `0.05/10%`（`BUG-C3`）。**新发现 `BUG-C10`**：`attackCooldown = max(0.15, period - windup)` 在前摇期间同时递减，实际普攻频率比标称快 15%~25%，因冻结平衡留待 V0.4 统一修复。 |
| 9 | 控制时间、控制抗性与免疫 | **已修复** | `quicksilver_veil` 10s 免控、`windstep_sash` 首次解控 + 4s 免疫；已修复 `crimson_empire` 6/8 满层抗性硬编码错配与沉默漏检（`BUG-C2`，Test 4 实测 1.8s 眩晕减免 40% → `1.1s`）；眩晕现立即打断普攻前摇（`BUG-C5`）。 |
| 10 | 施法期间回蓝与连续施法 | **通过** | 施法后立即 `mana = 0; manaLockUntil = nowSec + 0.65`，锁蓝期内普攻与受击回蓝均被阻断；同时 `azure_chalice (+15)`、`赵公明蓝珠 (+20)`、`大鹏处决 (+15)` 为显式回蓝返还机制，不受锁蓝阻断。 |
| 11 | 范围技能是否重复命中同一目标 | **通过** | 全部 40 技能逐行审查确认：所有 AoE 均遍历唯一敌方集合，`太乙真人` 折射用 `hitSet` 去重，`红孩儿` 溅射排除主目标；无非预期重复命中。 |
| 12 | 目标死亡后技能与弹道处理 | **通过** | `dealDamage()` 首行判定 `if (!target.alive \|\| target.reviving) return 0`；普攻前摇结算前校验 `target.alive && !target.reviving`，不产生死后幽灵伤害或重复死亡触发。 |
| 13 | 复活后 Buff、装备与技能状态 | **已修复** | `nether_court 4` 复生现调用 `clearStatusForRevive()` 清空 CC/DoT/破甲/嘲讽/前摇（`BUG-C4`），并由 `hasRevived` 严格保证每局最多复活一次（Test 6 验证）。 |
| 14 | 召唤物装备与羁绊隔离 | **已修复** | 修复 `CombatUnit.hasTrait()` 对 `this.isSummon` 直接返回 `false`（`BUG-C9`），确保 `幽冥骨墙` 与 `墨家造物` 零装备、零羁绊增益、不计入人口且不计入玩家掉血星级伤（Test 9 验证）。 |
| 15 | 永久成长触发边界 | **通过** | `MatchEngine.applyPermanentGrowthAfterPvp()` 仅在 PvP 回合、仅对上阵非召唤单位结算，且 `六耳猕猴 (+40 AD)`、`龟丞相 (+400 HP)` 有硬上限；Test 11 验证 PvE 1-1 不触发成长。 |
| 16 | 战斗中合星是否影响已开打战斗 | **通过** | `beginCombatPhase()` 在开战瞬间即完成战斗模拟与结果锁定，战斗阶段买牌仅触发 `benchOnly: true` 备战席合星，绝不篡改正在进行的战斗结果（`tests/economy_and_match.test.ts` 验证）。 |
| 17 | 数组遍历顺序与先手优势 | **通过** | 战斗主循环每 0.05s tick 均使用 `tickOrder = rng.shuffle(aliveUnits)` 随机化行动顺序；周期性队伍羁绊仅作用于己方回血不涉敌方交互。 |
| 18 | 加时赛与平局结算 | **通过** | 30s 开启加时（每秒增伤 +15%、治疗 -7%），40s 平局双方均承受 `stageBaseDamage`（Test 11 双高坦对撞验证）。 |
| 19 | 战斗双方交换位置对称性 | **通过** | Test 1 证明 28 个己方格 180° 旋转映射 `(r, c) → (7-r, 6-c)` 距离 100% 精确守恒；Test 2 实测 120 种子完全镜像 4v4 胜率无偏（在 50% 置信区间内），且强弱队互换 team0/team1 后 20/20 胜负与掉血完全对称翻转。 |
| 20 | 寻路、卡位与长时间无法攻击 | **通过** | `tests/combat.test.ts` Test 4（7v7 拥挤近战 A/B/C/D 四模式对比）验证 `full_smart` 预约+防抖策略保持低堵路、低换目标抖动与高 DPS 覆盖率。 |

---

## 2. 全量内容执行与机制覆盖率矩阵（40 / 36 / 36 / 16）

通过 `tests/combat_correctness.test.ts` Test 12 实测全部第一赛季战斗内容：

| 内容类别 | 总数 | 实测执行通过数 | 验证标准（非仅「无报错」） | 覆盖率 |
| :--- | :---: | :---: | :--- | :---: |
| **神话英雄技能** | 40 | **40 / 40** | 全部 40 名英雄在真实战斗中至少成功施法 `>= 1` 次，且产生严格大于 0 的有效伤害 / 治疗 / 护盾 / 控制数值，无 NaN / Infinity | **100%** |
| **神兵法宝（成装）** | 36 | **36 / 36** | 全部 36 件成装在近战 + 法系双角色上实战运行，所有伤害/承伤/护盾统计有限且有效，重点机制装（`紫金冠`、`开山巨斧`、`八卦炼丹炉`、`七十二变宝匣`、`霸王重剑`等）含独立数值回归断言 | **100%** |
| **天命神通（强化符文）** | 36 | **36 / 36** | 全部 36 个强化（12 经济 + 12 战斗 + 12 构筑）均通过合法性配置校验与实战挂钩运行无异常 | **100%** |
| **羁绊机制（8 阵营 + 8 职业）** | 16 | **16 / 16** | 全部 16 羁绊按真实激活档位组阵验证 `computeBoardTraits >= breakpoint` 并完整执行战斗，重点羁绊（`济世 4`、`花果齐天 8`、`幽冥地府 4`、`墨家天工 2`）含精确数值断言 | **100%** |

---

## 3. EXP-05 自动化验证实测结果摘要

运行命令：`npm run test`（Vitest v2.1.9，含 `tests/combat_correctness.test.ts` 与 `tests/combat.test.ts`）

- **总计**：`combat_correctness.test.ts` **12/12 通过**（1.62s），`combat.test.ts` **6/6 通过**（1.49s）。
- **有效伤害新增精确埋点**：`UnitCombatStats` 新增 `effectiveDamageDealt`（剔除过量伤害，精确计入 `shieldAbsorbed + hpLoss`）、`attackDamage`、`abilityDamage`、`effectiveDamageTaken`、`ccDurationSec`、`ownerUid`，为 Archetype V2 提供精确战斗数据底座，且不破坏旧版 `damageDealt` 字段向后兼容。
