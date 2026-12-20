# CHANGELOG.md

## [0.1.0] - 2026-12-21
### Added
- **Milestone 0**: Standalone `arena-tactics` monorepo (TypeScript 5.7 + Vite 6 + React 19 + PixiJS 8 + Vitest + portable Node.js v22.14.0), versioned Season 1 config (`configs/season1_rules.json`), and complete documentation suite.
- **Milestone 1**: Deterministic 8×7 hex combat engine (`@arena/combat-engine`) with 56-cell zero-allocation flat BFS, 4 benchmarkable melee targeting modes (`nearest_only`, `shortest_travel`, `with_reservation`, `full_smart`), all 40 unique champion abilities, all 36 crafted items, all 16 trait mechanics, 3 selectable Mechanical Constructs, Nether Court 4 single revival, and overtime/tie rules.
- **Milestone 2 & 3**: Authoritative 8-player `MatchEngine` (`@arena/game-core`) and `@arena/economy-engine` with finite shared champion pool (`36/30/24/16/10`) conservation checks, exact 8-step round economy ledger, auto star-up with item-overflow safety, single-match permanent growth (`03 赤羽`, `14 苔卫`), Gold Sail Guild 6-tier cargo cashout, and Stage X-4 Sealed-Bid Second-Price Public Auction with phase gold freeze.
- **Milestone 4**: Strict read-only `PlayerObservation` AI SDK (`@arena/ai-sdk`) and 7 distinct non-cheating AI opponents (`AI-01 守财者` ~ `AI-07 战术家`) + `BaselineBalancedBot` + `RandomLegalBot` + `docs/AI_SDK_GUIDE.md`.
- **Milestone 5 & 6**: Full dark-gold & arcane-cyan playable desktop client (`apps/client`) covering Solo 1v7, AI Arena (live spectator + in-browser batch benchmark), 8×7 Combat Sandbox (animated fight + 30-trial Monte Carlo), Deterministic Match Replay with hash verification (`@arena/replay`), Season 1 Codex (incl. 8×8 recipe matrix), and Settings/Hotkeys.
- **Milestone 7 & 8**: Headless simulator (`apps/simulator`), multi-process tournament CLI (`apps/tournament`), Balance Tuning Pass #1 + 1,000-game report (`docs/BALANCE_REPORT_V01.md`), seat-symmetry fix, full browser E2E playtest + visual layout polish, `tools/serve-client.mjs`, and Windows one-click `.bat` launchers (`启动游戏.bat`, `启动AI竞技场.bat`, `启动战斗沙盒.bat`, `运行批量比赛.bat`).

### Fixed
- Fixed `CHOOSE_AUGMENT` action log phase capture (`phaseBefore`) ensuring 100% bit-exact per-round stateHash deterministic replay verification.
- Fixed hidden seat-3 auction jitter bias (`stage * 5 % 5 === 0`) and randomized seat turn/shop order, improving 200-game 8-seat symmetry max deviation from `0.58` down to `0.32`.
- Fixed PixiJS 8 initial canvas auto-resize race condition and non-overlapping Sandbox/Replay/Scout header layouts verified cleanly at `1440×900`.
