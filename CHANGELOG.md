# CHANGELOG.md

## [0.2.0] - 2026-12-22 (`balance/s1-v0.2`, rules `s1-v0.2.0`)
### Balance & Pacing (2-Iteration Data-Driven Tuning)
- **5-Cost & 4-Mage Soup Rebalance**:
  - **冥皇 (`minghuang`)**: Base HP `960 → 920`, AD `64 → 60`, AS `0.80 → 0.78`, ability base damage `380/600/1550 → 315/455/1320`, death-stack bonus `12%/14%/20% (cap 10) → 7%/8%/15% (cap 8)`, mana `35/90 → 25/105`.
  - **星主 (`xingzhu`)**: Base HP `920 → 900`, ability base damage `410/640/1650 → 310/470/1400`, next-cast ally amp `35%/50%/100% (global) → 18%/25%/70% (2-hex radius)`, mana `35/90 → 25/100`.
  - **战王 (`zhanwang`)**: Base AD `92 → 88`, AS `0.90 → 0.88`, ability base damage `360/560/1400 → 310/480/1350`, banner AS buff `30%/45%/90% → 24%/35%/80%`, missing-HP amp per 10% `6% → 5%`, mana `30/85 → 25/95`.
  - **月蚀 (`yueshi`) & 炼金师 (`lianjinshi`)**: Moderate base damage and mana tuning (`startMana 25, maxMana 95`; 月蚀 silence `1.5s → 1.25s`).
  - **5-Cost Supply**: 5-cost shared pool `10 → 9`, shop odds Lv.7/8/9 `2%/8%/20% → 1%/4%/14%`, Stage 4-4 auction champion lot capped at 4-cost (`Stage 5-4+` still includes 5-costs).
- **Combat Pacing & Physical / Vertical Trait / 3★ Buffs**:
  - Capped mana gained per hit from `28` to `16` (`preMit * 0.008 + finalDmg * 0.042`), lifting Stage 5+ PvP duration from ~5–8s to **12.76s avg (11.65s median)**.
  - Buffed 3★ scaling (`STAR_HP_MULT 3.24 → 3.65`, `STAR_AD_MULT 2.40 → 2.75`) and `低费奇迹` (`30% → 38%`).
  - Buffed 4-cost physical carries: **穿云** (`HP 800, AD 90, AS 0.91, Mana 65, skill 345/535/1060 + 1.45 AD, pierce width 1.15`) and **夜枭** (`HP 940, Armor/MR 40, AD 94, AS 0.96, Mana 58, untargetable 0.75s, skill 380/580/1200 + 1.45 AD, execute 23%/27%/36% with 20% maxHP heal + 15 mana refund`), plus 2–3 cost carries (**赤羽/青枝/焚锋/风棘/双牙/夜弩/飞隼**).
  - Weakened splash traits (`2/4法师 25/55 → 18/42`, `2重卫 25 → 20`) while buffing high-tier vertical traits (`6/8赤锋`, `4/6翡翠`, `3/5夜幕`, `2/4苍穹`, `3/5铸械`, `4幽冥`, `4/6星环星落`, `4/6游侠`, `4/6影刃`, `4/6剑士`, `4/6斗士`, `6重卫`), and wired `ranger.extraShotMult` & `nether_court.reviveHpPct` dynamically in `combat-engine`.
- **Client Audio-Visual Overhaul (Pure Presentation — Zero Rule/Balance Impact)**:
  - **Procedural Web Audio Synthesizer (`apps/client/src/audio/soundEngine.ts`)**: 100% offline, zero-external-asset Web Audio synthesizer with dynamics compression, 4x-speed-safe per-event throttling, 25 custom combat/UI/economy sound effects (melee/ranged attacks, crits, physical/magic/dark/support spell casts, unit death, overtime horn, victory/defeat fanfares, shop roll, buy/sell/XP/level-up, 2★/3★ star-up arpeggios, item equip/combine, auction bid & gavel), plus an optional dark-fantasy temple ambient drone.
  - **Global Audio Controls**: Added 1-click `🔊 音效 / 🔇 静音` and `🎵 氛围` HUD toggles across all 5 views (`MainMenu`, `GameView`, `ArenaSpectatorView`, `SandboxView`, `ReplayView`) plus volume sliders & star-up sound preview in `SettingsModal`.
  - **Upgraded Arena Visuals (`apps/client/src/pixi/ArenaCanvas.tsx` & `styles.css`)**: Ancient Relic atmospheric backdrop (radial temple lighting, corner golden frames, rotating midline rune emblem, drifting energy motes, beveled hex stone rims), redesigned metallic-beveled hero medallions (idle breathing, faction floor aura, rotating golden halos for 3★ & 5-costs, 400-HP segmented bars, near-full mana shimmer), combat attack lunge/recoil & hit-flash, micro screen-shake & spark/shatter particle bursts, 8 bespoke signature spell VFX (`冥皇` dark rift, `星主` rotating hexagram star, `战王` crimson war banner, `月蚀` crescent slash, `穿云` piercing beam, `夜枭/双牙` shadow cross-slash, `古树/炼金师` emerald nova, `天工` brass gear shockwave), curved melee slash arcs, comet-tailed projectiles, overtime badge, and Victory/Defeat canvas banner.
  - **Sandbox Showcase Preset**: Added `五费神话巅峰特效对决 (5v5)` preset in `SandboxView.tsx` for 1-click visual & audio showcase.
- **Client Replay UI (Zero Rule Impact)**:
  - Added local `replays/*.json` auto-listing (`/api/replays`, `/replays/*` in `tools/serve-client.mjs`), `导入回放 JSON` button, `0.5x` slow-motion, `↻ 重播`, auto-advance, and live combat clock/matchup banner in `ReplayView.tsx`.
- **Verification**:
  - `typecheck` clean, 22/22 unit tests passing, 400-game built-in league (`100%` pool conservation, `reports/tournament_400_v02.json`), and paired 24-game high-Elo 4-way tournament (`0` rejected actions, `24/24` pool conservation, 24 wins balanced `6/8/3/7` across `0/1/2/3` distinct 5-costs, `4法师` champion share `91.7% → 37.5%`). Full comparison in `docs/BALANCE_REPORT_V02.md`.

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
