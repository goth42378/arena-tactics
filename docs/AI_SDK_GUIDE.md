# ArenaBot v1 · 本机参赛规范

第一轮采用同一游戏提交，同一观察结构，同一行动额度。选手自行保管源码，只向组织者交付自己的队伍文件夹。无需服务器。裁判只运行命令行明确列出的选手。不要把参赛文件提交到游戏库。

## 参赛步骤

1. 在游戏仓库根目录用 Node.js 22.14 或兼容版本执行 `npm install`。复制 [entry.mjs](../competitors/entry.mjs) 到库外自己的目录，保留文件名。
2. 修改自己的元信息和决策逻辑。交付文件夹必须包含默认导出的 `entry.mjs`，可附带本地模块、权重和运行说明。使用相对导入，不依赖其他选手。运行时工作目录是游戏仓库根目录。
3. 运行一局接入测试。以下为 Windows PowerShell 命令。第二行的路径可先使用模板。

```powershell
$env:TSX_TSCONFIG_PATH="./tsconfig.base.json"
node --import tsx competitors/local.mjs 1 competitors/entry.mjs
node --import tsx competitors/local.mjs 8 ../Alice/entry.mjs ../Bob/entry.mjs
```

第一个参数是局数，随后按顺序显式列出 1 至 8 个入口。guest1、guest2 按参数顺序对应参赛者，内置 AI 补足八人。每局轮换一席，正式赛建议 8 的倍数。每场新建选手进程。比赛输出均名、第一次数、前四次数和外部席位被拒动作次数。内置席位此项为 null。无需参赛者材料的自检命令为 `node --import tsx competitors/test.mjs`，同样需要上面的环境变量。

## 固定决策接口

按 [ArenaBot](../packages/ai-sdk/src/types.ts) 实现。所有方法同步返回，stdout 留给协议，不要使用 console.log。选手随机流与游戏随机流分开。

| 字段或方法 | v1 要求 |
|---|---|
| meta | 非空字符串 id、code、name、style、description、version、accentColor，title 可选 |
| chooseAugment(obs, rng) | 从 self.pendingAugmentChoices 返回一个 ID |
| chooseAuctionBid(obs, rng) | 返回 {lotIndex, amount}，报价为整数且不得超过现金加券。弃权返回 {lotIndex:null, amount:0} |
| planRound(runner, rng) | 通过 runner.getObservation() 读局面、runner.act(action) 提交单步动作、runner.actionsRemaining() 查余额。引用旧局面不会自动刷新。方法返回即结束准备 |
| chooseMechanicalConstruct(obs, rng) | 可选，返回 {constructType,row,col} 或 null |
| chooseTradeReward(obs, rng) | 可选，返回兑换档位或 null |

准备期每人最多 48 次尝试，失败也消耗一次，两个可选钩子共用额度。动作结果只保证 {ok}。可用动作见 [PlayerAction](../packages/shared/src/types.ts) 和 [裁判白名单](../competitors/judge.mjs)，包括购买、出售、刷新、锁店、升级、上阵、下阵、交换、装备、合成、消耗品、造物与货物兑换。强化与竞价走专用方法，准备完成由裁判提交。战斗全自动，禁止控制索敌、施法、伤害或更改引擎。v1 不调用 onRoundEnd。

## 统一信息范围

以 [PlayerObservation](../packages/shared/src/types.ts) 和 [v1 字段白名单](../competitors/contract.mjs) 为准。局面只读，每次请求返回当前快照，选手不得从其他渠道补充隐藏状态。

| 范围 | 可见 | 不可见 |
|---|---|---|
| 对局 | 游戏与规则版本、当前阶段、轮次、阶段类型 | 游戏随机种子、未来对阵和抽取结果 |
| 自己 | 血量、经济、经验、利息、商店、锁定、棋盘、备战席、背包、强化候选、商会与造物等 | 下一次商店结果 |
| 对手 | 标识、座位、存活、名次、血量、金币、等级、连胜败、场上棋子含站位与装备、备战席数量与棋子 ID 和星级、已选强化、羁绊、造物、货物、最近五次结算 | 商店、精确经验、背包、备战席装备和槽位、未选强化候选、内部决策 |
| 卡池 | visiblePoolCounts，按初始数量扣除存活棋盘及自身备战席与未购商店，未扣对手备战席 | 真实剩余量与隐藏占用 |
| 拍卖 | 当期拍品和抵扣券、上次已结算拍卖含出价 | 当期其他人的暗标、未来拍品 |

各队只能在自己的工作区开发，不搜索、读取、反编译其他队的程序、文件、内存、模型或日志。比赛前冻结提交。只运行可信选手，同账号进程不能强制隔离文件权限。裁判通过单独进程通信，不向选手发送其他选手的代码。协议错误、断线和单次回复超过 10 秒会中止比赛。
