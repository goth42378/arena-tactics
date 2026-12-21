# 本机参赛入口

先看 [ArenaBot v1 参赛规范](../docs/AI_SDK_GUIDE.md)，复制 [entry.mjs](entry.mjs) 到库外。选手交付统一默认导出，组织者用 local.mjs 显式传入每个文件路径，不扫描目录。每次只传一个选手也可直接挑战内置七个 AI。

以下是可选的远程模式和底层通信说明，本机参赛不需要配置 SSH。

# 独立 AI 比赛入口

此目录只收录通用裁判、选手适配器和公开测试。不在这里创建各家策略目录。原游戏客户端和普通联赛不变。

## 分开开发

- 每家使用独立账号或虚拟机和独立的私有工作区。不要让开发智能体共享磁盘、聊天记录、GitHub 全库凭据、缓存、日志或远程登录权限。分支和忽略文件都无法隔离读取权限。
- 选手只拿相同版本的规则、公开 SDK 和自己的策略。每家在自己的环境中保留经审查的固定版本游戏副本。私有文件放在该副本之外。不要在持有私有策略的环境自动拉取或执行其他选手提交的更新。
- 裁判由可信人员管理，只持有比赛程序和受限连接。选手之间不互联。裁判也能观察操作，不能避免从公开局面和行为推断打法。分享时仅发布汇总成绩。
- 这是协议工具，不会创建账号、虚拟机或配置 SSH 权限。未隔离的同一账号下启动多个进程仍然可以互相读文件。不要在裁判机直接运行不受信任的选手代码。

## 运行

需要已安装项目依赖的 Node 环境。在各自游戏副本根目录运行。以下示例使用 POSIX shell。Windows PowerShell 可先设置 $env:TSX_TSCONFIG_PATH='./tsconfig.base.json' 再执行 node 命令。

每个选手自行准备一个模块，默认导出符合 packages/ai-sdk/src/types.ts 中 ArenaBot 的对象。也支持将具名导出名称作为第三个命令行参数（紧跟私有模块路径）。私有模块自行解析依赖。不要将本目录加入客户端打包入口。

    TSX_TSCONFIG_PATH=./tsconfig.base.json node --import tsx competitors/worker.mjs /private/entry.mjs

由选手管理员将裁判的专用 SSH 公钥限制为只能运行上述固定启动命令，在固定目录执行，禁用交互式 shell、PTY 和转发。裁判配置以 arena- 开头的主机别名，预先核验主机指纹。每个别名只对应一个独立环境，远程入口接受 arena-worker 请求，输出仅用于协议。不要交给其他开发智能体 SSH 登录凭据。

裁判机启动一场比赛，按顺序指定 1 至 8 个选手。空位由现有七个内置 AI 顺序补齐。每局随机轮换起始席位，输出匿名排名和外部选手被拒操作数。

    TSX_TSCONFIG_PATH=./tsconfig.base.json node --import tsx competitors/judge.mjs arena-a arena-b

本地自检仅使用原有公开基准策略，无需 SSH。覆盖 1、2、8 个外部席位及三种异常退出。

    TSX_TSCONFIG_PATH=./tsconfig.base.json node --import tsx competitors/test.mjs

## 协议 v1

每行一条 UTF-8 JSON，严格一问一答。每个选手每局一个进程。裁判通过游戏的 getObservation 生成公开视野，包含规则允许的对手棋盘、备战席预览和上次拍卖结果。开局种子、其他玩家商店、当前暗标、其他代码及内部调试信息均不作为协议字段发送。

- 每阶段首条消息为 {obs,left,random}。选手随机流与游戏种子分离。
- 强化返回 {augmentId}。拍卖返回 {lotIndex,amount}，弃权为 {lotIndex:null,amount:0}。
- 规划返回 {action}，裁判按白名单重建动作并交由游戏引擎验证，返回 {obs,left,ok}。每轮最多 48 次，结束返回 {done:true}。构造和兑换共用额度。
- 响应上限 8192 字节，每条限时 10 秒。断线、协议错误、非法强化或拍卖会中止该局。该入口不提供联赛判罚、资源沙箱或远程部署。
