# 《弈境：封神西游》 / Project Arena (`arena-tactics`)

> **版本**：`V0.3.2` · **规则版本**：`s1-xiyou-v0.3.2` · **当前赛季**：东方神话赛季《封神西游》  
> **性质**：100% 原创单机八人自动战斗策略游戏与公平 AI 竞技研究平台（不依赖任何外部游戏客户端、账号、网络或闭源引擎）

---

## 核心特性

1. **四大完整模式**：
   - **单机游戏**：1 名真人玩家 vs 7 名风格迥异且严守公平规则的 AI 对手，完整从 `1-1` 打至唯一胜者（含战斗期人类买牌/刷店/升人口体验、悬停/右键查看详情、纯图标拖拽合成）。
   - **AI 竞技场**：8 名 AI 自动完赛，支持带「采购展示 → 战斗对抗」两拍节奏的实时观战、本地多进程批量联赛与独立外部参赛 AI（ArenaBot v1）接入。
   - **战斗沙盒**：自由配置 8×7 六边形双方棋盘、星级、法宝与羁绊，支持单场动画与 30 场胜率测试。
   - **比赛回放**：固定随机种子 + 操作日志确定性重放（支持暂停、0.5x–4x 倍速、单步、跳回合、视角切换、版本差异提示与实时悬浮查看属性/装备）。
2. **完整东方神话赛季内容（100% 公版神话原创实现）**：
   - **8 大阵营羁绊**（花果齐天 / 昆仑仙庭 / 四海灵林 / 狮驼魔域 / 墨家天工 / 天庭神将 / 幽冥地府 / 财神宝阁）+ **8 大职业羁绊**（金刚 / 力士 / 武圣 / 神射 / 仙法 / 咒师 / 魅影 / 济世）；
   - **40 位神话英雄**（含五费三巨头孙悟空/姜子牙/阎罗王，45 张 16×16 原创像素角色立绘与 16 类差异化技能特效）；
   - **8 种基础灵材 → 36 件神兵法宝 + 10 枚阵营法印 + 2 种消耗品**（56 枚 16×16 独立像素装备图标 + 人类向职业推荐标签）+ **36 种天命神通（强化符文）**；
   - **核心特色玩法**：Stage X-4 **暗标二价公共拍卖**（含逆风抵扣券与低血平票优先）、**单局永久成长单位**（六耳猕猴 / 龟丞相）、**墨家天工 3 种机关造物**、**财神宝阁 6 档货物兑换**、**无解锁门槛的共享有限卡池**（`36/30/24/16/9`）。
3. **V0.3.2 质量与公平性基础设施**：
   - **统一只读合法动作辅助库**（`packages/ai-sdk/src/legality.ts`）：基于纯 `PlayerObservation`，内置与外部 AI 同等调用，实现千局内置联赛 **0 非法操作**（1,346,209 次合法执行，100% 卡池与账本守恒）。
   - **统一权威裁判边界**（`competitors/contract.mjs`）：`judge.mjs` 与 `balanceAudit.ts` 共享唯一 `viewV1` / `cleanAction` 校验器。
   - **Archetype V2 与统计可靠性引擎**（`apps/tournament/src/archetypeV2.ts`）：按真实 PvP 有效输出/承伤/治疗护盾/控制归因，分离「板上有五费」与「靠五费主 C」，输出按完整对局分组 Bootstrap 95% 置信区间与完整可复现哈希元数据。

---

## Windows 一键启动（零手动装依赖）

项目内置独立便携 Node.js 运行时与预编译客户端，直接双击根目录脚本即可运行：

- `启动游戏.bat` — 启动单机游戏主菜单（自动打开浏览器进入游戏）
- `启动AI竞技场.bat` — 直接进入 8 AI 竞技场观战与比赛界面
- `启动战斗沙盒.bat` — 直接进入 8×7 自由布阵战斗沙盒
- `运行批量比赛.bat` — 启动无界面多核 AI 批量联赛并输出统计报告

---

## 开发者常用命令

```powershell
# 运行全部 7 个自动化测试套件（40 项测试，含 EXP-05 战斗正确性与 EXP-08 确定性/公平性）
npm test

# TypeScript 严格类型检查 & 生产构建
npm run typecheck
npm run build

# ArenaBot v1 公共裁判接口自检
$env:TSX_TSCONFIG_PATH="./tsconfig.base.json"
node --import tsx competitors/test.mjs

# 运行平衡性与 Archetype V2 体检（builtin / mirror / external）
npm run audit:balance -- --mode builtin --games 400 --seed 20261226
npm run audit:balance -- --mode mirror --games 400 --seed 20261228
```

---

## 核心文档导航

- **设计、架构与进度**：[GAME_DESIGN.md](GAME_DESIGN.md) ｜ [ARCHITECTURE.md](ARCHITECTURE.md) ｜ [CURRENT_STATE.md](CURRENT_STATE.md) ｜ [ROADMAP.md](ROADMAP.md) ｜ [CHANGELOG.md](CHANGELOG.md) ｜ [KNOWN_ISSUES.md](KNOWN_ISSUES.md)
- **AI 参赛协议与公共 SDK**：[docs/AI_SDK_GUIDE.md](docs/AI_SDK_GUIDE.md)
- **V0.3.2 专项审计报告套件**：
  - [docs/BUG_AUDIT_V032.md](docs/BUG_AUDIT_V032.md)（17 项缺陷审计与修复状态）
  - [docs/BUILTIN_AI_FIX_REPORT.md](docs/BUILTIN_AI_FIX_REPORT.md)（内置 AI 非法操作 `303,525 → 0` 与 80 局对抗棋力验证）
  - [docs/COMBAT_CORRECTNESS_REPORT.md](docs/COMBAT_CORRECTNESS_REPORT.md)（20 项战斗机制审计与 40/36/36/16 全覆盖）
  - [docs/ARCHETYPE_CLASSIFICATION_V2.md](docs/ARCHETYPE_CLASSIFICATION_V2.md)（新版四维流派分类与 EXP-06 新旧对照）
  - [docs/ARENA_FAIRNESS_AUDIT.md](docs/ARENA_FAIRNESS_AUDIT.md)（11 项公平性核查、1,900 局座位检验与多随机流建议）
  - [docs/BALANCE_AUDIT_V032.md](docs/BALANCE_AUDIT_V032.md)（V0.3.2 平衡性重评与 V0.4 候选清单）
  - [docs/REPRODUCIBILITY_REPORT.md](docs/REPRODUCIBILITY_REPORT.md)（跨入口/跨进程确定性与历史回放兼容报告）
