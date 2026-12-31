# 弈境解说工坊 (`@arena/commentary-studio`)

独立运行于 `apps/commentary-studio/` 的赛事解说演播室与一键出片流水线，直接复用本仓库权威 V0.4.0 战斗/回放引擎与像素立绘资源（对核心游戏规则、平衡性与原有客户端零侵入）。

## 核心能力

- **深度战局情报引擎 (`src/engine/intelligence.ts`)**：逐回合 8 席战力指数、Softmax 动态夺冠胜率曲线、利息效率、1vN 丝血残局奇迹（Clutch）、加时血战、宿敌恩怨矩阵、牌桌名场面槽点与 0–100 戏剧热度评分。
- **双人搭档 / 四风格剧本引擎 (`src/engine/scriptEngine.ts`)**：支持双人搭档（Host A + Host B）与单人口播，内置 `douququ`（电子斗蛐蛐）/ `esports`（职业电竞）/ `pingshu`（封神评书）/ `short_clip`（短视频快剪）四种风格，并支持导出 100% 兼容客户端回放的 `*.script.json`。
- **可插拔事实锚定 LLM 编剧 (`src/engine/llmPolisher.ts`)**：内置 DeepSeek、通义千问 DashScope、OpenAI/中转、智谱 GLM、SiliconFlow、本地 Ollama 与自定义兼容接口，分批润色 + 单回合导演重写 + 零失败离线兜底。
- **多轨神经配音与母带混音 (`scripts/dub-tts.py`, `src/engine/audioPipeline.ts`)**：并发 Microsoft Edge Neural TTS（带内容哈希缓存）+ 开源语音克隆 HTTP 适配器（GPT-SoVITS / Fish Speech / CosyVoice / OpenAI TTS）+ FFmpeg 响度标准化（`-16 LUFS`）、原创古风演武 BGM 自动闪避混音与精准时间轴 SRT / 分色 ASS 字幕。
- **实时观战解说台与智能导播 (`src/web/`)**：复用 `apps/client/src/art/` 45 英雄与 56 法宝像素立绘，提供 8×7 实时像素战斗回放、暗标拍卖厅、8 席血量胜率榜手动/自动切镜、双人动态音浪演播席、滚动弹幕、29 回合戏剧热度条与一键现场开打新 8-AI 比赛。
- **一键 MP4 出片流水线 (`scripts/render-video.py`, `src/engine/videoPipeline.ts`)**：Playwright 无头帧精准驱动演播舞台直通 FFmpeg 封装 `H.264 + AAC` MP4（支持 16:9 横屏 / 9:16 竖屏、720p / 1080p、高能集锦快剪 / 全场完整版），同步硬压分色 ASS 字幕并自动生成封面 PNG。

## 快速使用

```powershell
# 构建并启动独立解说演播室（或直接双击根目录 启动解说工坊.bat）
npm run studio:build
npm run studio -- --open

# 命令行分析回放 / 生成上游兼容脚本
npm run studio:cli -- analyze --style douququ --host duo --out-upstream replays/studio_export.script.json

# 命令行一键多轨配音 + BGM 闪避混音 + SRT/ASS 字幕
npm run studio:cli -- dub --style short_clip --cut highlights --bgm procedural

# 命令行一键导出 MP4 成片 + 封面 PNG（需 Python edge-tts / aiohttp / numpy / playwright 与 FFmpeg）
npm run studio:cli -- export --style short_clip --cut highlights --aspect 16:9 --res 720p --fps 24
```
