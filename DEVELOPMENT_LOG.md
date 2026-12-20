# DEVELOPMENT_LOG.md — 开发日志

## 2026-12-21 · Milestone 0（项目初始化、架构确立与核心文档）
- 新建独立工作区 `C:\Users\bai59\Documents\arena-tactics`，初始化 Git 仓库（`main` 分支，绑定远端 `https://github.com/goth42378/arena-tactics.git`），严格与原 `chan` 仓库物理隔离。
- 复用独立便携版官方 Node.js `v22.14.0`（放置于 `.gitignore` 忽略目录 `tools/node/`）实现零系统污染、Windows 开箱即用。
- 确立 TypeScript + Vite + React 19 + PixiJS 8 + Vitest + Node.js 单仓库多包架构，建立版本化规则配置 [configs/season1_rules.json](configs/season1_rules.json) 与 9 份核心项目文档。
