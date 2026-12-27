# CHANGELOG.md

## [0.4.0] - 2026-12-27 (`s1-xiyou-v0.4.0`)

- 新增双方久战增伤与棋盘提示。前 12 秒不变，之后逐步提高伤害，30 秒转入加时。
- 修正普攻周期、毒伤及灼烧的结算时机、开场护盾与济世、重复友军光环和击退免控。财神宝阁 3 至 6 档提示对应实际发奖。
- 将随机数按用途、回合及相关席位派生。未锁定商店先统一退牌再发牌。同轮同分淘汰不再按座位编号排序。
- 增加公平竞技入口，休闲交易保留。竞技每轮 48 次备战提交，战斗期全员锁定，随机安排人类和 AI 的顺序。统一神通结束后的备战阶段。
- 更新中期首刷、商店概率、等级经验、三星成长和阶段伤害。内置 AI 根据同行、已有张数和血量选择追三时机并清理失去价值的备战牌。
- 回放格式升级为 1.1。新增混合联赛、实际刷新次数及终局等级分布统计。详见 [V0.4 对照报告](docs/BALANCE_AUDIT_V040.md)。

## [0.3.2] - 2026-12-27 (`main`, rules `s1-xiyou-v0.3.2`)
### Quality, Engine Correctness, Built-In AI Legality, Archetype V2 & Fairness Audit (Balance Strictly Frozen at V0.3.1)
- **Built-In AI Zero-Illegal Overhaul & Public Read-Only Legality SDK (`packages/ai-sdk/src/legality.ts`, `packages/bots/src/{heuristics,randomLegalBot}.ts`)**:
  - Added pure `PlayerObservation`-only legality helpers (`wouldStarUp`, `canBuyShopSlot`, `canRefreshShop`, `canBuyXp`, `canSellUnit`, `canMoveToBoard`, `canMoveToBench`, `canSwapUnits`, `canEquipItem`, `canCombineItems`, `canUseConsumable`, `canSetConstruct`, `canRedeemMerchant`, `isActionLegal`, `getLegalActions`) shared identically by built-in and external ArenaBot v1 agents.
  - Replaced broken `const isInstantUpgrade = c.score >= 45` with real `wouldStarUp()`, rewrote full-bench purchasing/selling and full-board+bench `SWAP_UNITS` logic with per-action observation refresh and `res.ok` checking.
  - Reduced built-in rejected actions on paired 400-game `seed=20261226` from **`303,525` (30.45%) → `0` (0.00%)**; verified **`0` rejected actions across `1,346,209` legal actions** in 1,000-game stability league (`100%` pool & ledger conservation, `0` fallbacks/crashes); 80-game same-engine H2H vs frozen V0.3.1 bots proved avg placement improved **`4.82 → 4.18`** (95% CI non-overlapping, win rate doubled `8.13% → 16.88%`).
- **9 Verified Combat, Item & Summon Bug Fixes (Zero V0.3.1 Balance Tweaks)**:
  - Fixed `serene_cowl` (紫金冠) frontline row-1 mana-on-hit dead zone (`BUG-C1`).
  - Fixed `crimson_empire` (花果齐天) 6/8 `ccResistAtMax` at `maxStacks=18` and wired it into both `applyStun` & `applySilence` (`BUG-C2`).
  - Aligned `zhanwang` (孙悟空) missing-HP AS scaling in `runtimeUnit.ts` from stale `0.06` to spec `0.05` (`BUG-C3`).
  - Cleared residual CC/DoT/debuffs/windup on `nether_court 4` revival via `clearStatusForRevive()` (`BUG-C4`) and cancelled pending attack windup in `applyStun()` (`BUG-C5`).
  - Fixed `burn` DoTs (`八卦炼丹炉`/`三昧真火炉`/`哪吒`) to refresh instead of stacking infinitely while keeping `poison` stackable (`BUG-C6`).
  - Converted takedown/recast self-buffs (`warlord_cleaver`, `azure_chalice`, `shadowblade 6`, `night_pact 5`, `沙僧`/`黑熊精`/`土行孙`/`招财童子`/`托塔李靖`) to non-stacking refresh (`BUG-C7`).
  - Enforced `stackRule === 'unique_per_unit'` for `phantom_gloves` (七十二变宝匣) in both `equipItemToUnit()` and `tryAutoStarUp()` (`BUG-C8`).
  - Excluded summons (`this.isSummon`) from `CombatUnit.hasTrait()` so `幽冥骨墙` and constructs never inherit faction traits (`BUG-C9`).
  - Added exact non-overkill combat telemetry (`effectiveDamageDealt`, `attackDamage`, `abilityDamage`, `effectiveDamageTaken`, `ccDurationSec`, `ownerUid`) to `UnitCombatStats`.
- **Archetype Classification V2 & Statistical Rigor (`apps/tournament/src/{archetypeV2,balanceAuditTypes,balanceAudit}.ts`)**:
  - Built 4-dimensional Archetype V2 (Economy Macro Route, 4-window Real Carry/Tank/Support/CC Attribution, Strength Archetype with strict 5-cost presence vs carry separation, and Public-State Pivot Telemetry) alongside Legacy baseline.
  - Proved old high-Elo `75% 五费大成` was inflated by splash 5-costs: in EXP-07 (100g 4-way external AI), real winning distribution is **`51%` 4费二星主C**, **`34%` 5费主C** (`41%` 5-cost damage-dominant; `37%` 5-cost splash only), `8%` 多核心, `7%` 高费混搭.
  - Eliminated `Commit unknown` with full reproducibility metadata (`gitCommit`, `rulesConfigSha256`, entrant `entry.mjs` SHA-256, host env), Match-Clustered Bootstrap 95% CI (`B=1000`), intra-match copy correlation, pairwise lead rates, and `--mode mirror` seat fairness mode.
- **Unified Referee Contract & Replay Diagnostics (`competitors/{contract,judge}.mjs`, `packages/ai-sdk/src/runner.ts`, `packages/replay/src/index.ts`)**:
  - Consolidated `ACTION_SCHEMA`, `cleanAction`, `validateAugmentReply`, `validateAuctionBidReply` into `competitors/contract.mjs` shared by `judge.mjs` and `balanceAudit.ts`; aligned per-player-per-phase isolated AI RNG in `runner.ts`; added `versionMismatch` metadata to `verifyAndReplayMatch()`.
- **Verification & 8 Formal Audit Reports**:
  - Added `tests/combat_correctness.test.ts` (EXP-05, 12/12 passing, 40/36/36/16 coverage) and `tests/reproducibility_and_fairness.test.ts` (EXP-08, 5/5 passing); full suite **40/40 tests passing**.
  - Published `docs/BUG_AUDIT_V032.md`, `docs/BUILTIN_AI_FIX_REPORT.md`, `docs/COMBAT_CORRECTNESS_REPORT.md`, `docs/ARCHETYPE_CLASSIFICATION_V2.md`, `docs/ARENA_FAIRNESS_AUDIT.md`, `docs/BALANCE_AUDIT_V032.md`, `docs/REPRODUCIBILITY_REPORT.md`, and updated `KNOWN_ISSUES.md`.

## [0.3.1] - 2026-12-26 (`main`, rules `s1-xiyou-v0.3.1`)
### Bug Fixes & Data-Driven Balance Pass (Verified via 500-Game Paired-Seed SSH Audit)
- **56 Hand-Crafted 16×16 Pixel-Art Item Icons (`apps/client/src/art/itemSprites*.ts`, `apps/client/src/ui/ItemIcon.tsx`)**:
  - Replaced all text-only item chips and solid color dots across the entire client with 56 100% unique 16×16 pixel-art item icons (8 components: 玄铁/仙羽/灵珠/玉露/金甲/仙绫/蟠桃/妖爪; 36 sacred artifacts: 定海神针/风火轮/太极图/打神鞭/三尖两刃刀/混天绫/九齿钉耙/诛仙剑/芭蕉扇/玲珑宝塔/玉净瓶/东皇混沌钟/乾坤圈/杏黄旗/金刚袈裟/开山巨斧/九千年蟠桃/七十二变宝匣等; 10 faction/class emblems; 2 consumables: 解宝符/炼宝炉).
  - Rendered crisp pixel item icons directly on the 8×7 hex Arena canvas beneath every hero (`ArenaCanvas.tsx`), pure icon inventory tray with corner combine-result preview icons & drag ghost (`GameView.tsx`), visual 8×8 icon recipe matrix (`CodexModal.tsx`), item tooltips & unit inspectors with visual 2-component recipe icons (`FloatingTooltip.tsx`, `UnitInspectorCard.tsx`), AI spectator bottom dock (`SpectatorBottomDock.tsx`), auction lot cards (`AuctionModal.tsx`), and 5-column pure-icon sandbox picker (`SandboxView.tsx`).
- **Fixed 2 Hidden Combat Engine Exploits Discovered by V0.3.0 Balance Audit**:
  - **`开山巨斧` (`breaker_flail`) infinite stacking bug**: Changed shield-break damage amp from additive `addTimedBuff` (which stacked infinitely on multi-hit / AoE vs shielded targets) to refreshing non-stacking `setOrRefreshTimedBuff('breaker_amp', 0.18, 3, nowSec)`.
  - **`济世` (`priest`) double-dipping shield bug**: Removed duplicate `(1 + this.healShieldAmp)` scaling and duplicate `shieldingDone` accounting inside `CombatUnit.addShield()` so `shieldUnit()` applies `healShieldAmp` strictly once. Also converted `人参灵果` (`sanctuary_relic`) team DR to non-stacking refresh.
- **Targeted Rebalance (V0.3.0 → V0.3.1 Paired `seed=20261226`, 400g Built-in + 100g 4-Way High-Elo on SSH)**:
  - Trimmed universal soup splashes (`2/4 金刚`, `4 仙法`, `2 咒师`, `2 济世`), `土行孙`, early tank shields (`沙僧`, `黑熊精`), 4-cost soup tanks (`东海龙王`, `鲁班`), and top items/augments (`紫金冠`, `金刚袈裟`, `杏黄旗`, `定海神针`, `点将封神`, `七十二变`, `散修大能`).
  - Buffed vertical physical/assassin/economy lines (`武圣`, `魅影`, `神射`, `狮驼魔域`, `天庭神将`, 3★ scaling `3.85x HP / 2.95x AD`) and weak heroes/augments (`蝎子精`, `申公豹`, `唐僧`, `白骨精`, `猪八戒`, `六耳猕猴`, `小龙女`, `托塔李靖`, `太乙真人`, `孟婆`, `哪吒`, `九尾妲己`, `招财童子`, `赵公明`, `瑶池甘露`, `佛光普照`, `凡胎成圣`, `兜率炼宝`, faction emblems).
- **Verified Results (`docs/BALANCE_AUDIT_V03.md` vs `docs/BALANCE_AUDIT_V031.md`)**:
  - 500/500 games completed cleanly (**100% pool conservation**, **0 failures**, **0 rejected external AI actions**).
  - High-Elo faction diversity entropy rose **`0.74 → 0.83`** (built-in **`0.84 → 0.88`**); High-Elo 8-seat max deviation dropped **`0.70 → 0.20`**; Stage 2–3 overtime rate halved (**`19.4% → 9.45%`**).
  - All 7 four-cost heroes compressed into a **0.29-placement band** (`4.30–4.59`) in High-Elo; `财神宝阁(2)` jumped `6.29 → 4.68`, `狮驼魔域(2)` `5.40 → 4.55`, `天庭神将(2)` `5.19 → 4.53`, `土行孙` normalized `3.98 → 4.52`, and `开山巨斧` / `散修大能` / `点将封神` / `佛光普照` / `瑶池甘露` all moved out of anomaly watchlists.

## [0.3.0] - 2026-12-26 (`theme/xiyou-fengshen`, rules `s1-xiyou-v0.3.0`)
### Theme & Roster Overhaul — 《弈境：封神西游》东方神话赛季
- **100% Public-Domain Chinese Mythology Roster (40 Heroes + 3 Mohist Constructs + PvE Waves)**:
  - Completely redesigned all 8 factions (`花果齐天`, `昆仑仙庭`, `四海灵林`, `狮驼魔域`, `墨家天工`, `天庭神将`, `幽冥地府`, `财神宝阁`), 8 classes (`金刚`, `力士`, `武圣`, `神射`, `仙法`, `咒师`, `魅影`, `济世`), and 40 heroes around iconic *Journey to the West* (`西游记`) and *Investiture of the Gods* (`封神演义`) legends — including 5-costs **孙悟空** (`大闹天宫`), **姜子牙** (`封神敕令`), and **阎罗王** (`生死簿`), plus **哪吒**, **二郎神**, **嫦娥**, **牛魔王**, **唐僧**, **猪八戒**, **沙僧**, **托塔李靖**, **太乙真人**, **东海龙王**, **九尾妲己**, **金翅大鹏**, **鲁班**, **雷震子**, **黑白无常**, **孟婆**, **赵公明**, **太上老君**, and more.
  - Renamed all 3 selectable constructs (`机关玄武`, `连弩朱雀`, `八卦灵枢`), summon (`幽冥骨墙`), and PvE encounters (`巡山小妖`, `南天门天兵`, `石矶石像`, `混世魔王`).
- **56 Mythological Treasures & 36 Heavenly Talents**:
  - Replaced all 8 base components (`玄铁`, `仙羽`, `灵珠`, `玉露`, `金甲`, `仙绫`, `蟠桃`, `妖爪`), 36 crafted artifacts (`定海神针`, `风火轮`, `打神鞭`, `三尖两刃刀`, `混天绫`, `九齿钉耙`, `诛仙剑`, `穿云弓`, `太极图`, `封神残卷`, `玲珑宝塔`, `番天印`, `玉净瓶`, `东皇混沌钟`, `乾坤圈`, `九千年蟠桃`, `七十二变宝匣`, etc.), 10 faction emblems, 2 consumables (`解宝符`, `炼宝炉`), all 56 human role-recommendation guides (`apps/client/src/ui/itemTags.ts`), and all 36 augments (`天命神通`).
- **45 Brand-New Hand-Crafted 16×16 Pixel-Art Sprites (`apps/client/src/art/`)**:
  - Re-authored all 40 hero sprites + 5 construct/summon/PvE sprites with instantly recognizable mythological silhouettes (孙悟空 凤翅紫金冠+金箍棒, 哪吒 双丸子头+混天绫+风火轮, 猪八戒 猪鼻+九齿钉耙, 唐僧 毗卢帽+锦襕袈裟+九环锡杖, 托塔李靖 黄金玲珑宝塔, 姜子牙 封神榜+打神鞭, 二郎神 额间发光天眼+三尖两刃刀, 东海龙王 金龙角+定海龙珠, 九尾妲己 飘逸狐尾, 黑白无常 高耸尖帽+招魂灯, 阎罗王 判官帽+生死簿, etc.).
  - Updated all floating combat ability/trait labels (`packages/combat-engine`) and semantic VFX matchers (`ArenaCanvas.tsx`), client UI copy, bot personalities, and 5v5 mythological sandbox showcase preset (`神话巅峰：悟空·姜子牙·二郎神 vs 阎罗王·嫦娥·大鹏`).
- **100% Protocol & Balance Compatibility Preserved**:
  - Kept all internal IDs (`zhanwang`, `xingzhu`, `minghuang`, `crimson_empire`, etc.) and V0.2 tuned combat/economy balance intact so all 7 built-in AI opponents, external ArenaBot v1 competitors, and all 23 automated tests remain 100% compatible without breaking any contract.
- **Verification**:
  - Automated 45-sprite 16×16 uniqueness/palette validator + 56-item-guide check passed 100%; `typecheck` clean; `vitest` **23/23 tests passing**; `vite build` clean; live built-in browser verification at `1440×900` across Main Menu, Codex 40-hero gallery, 8×8 Artifact Matrix, and Sandbox 5v5 live combat with hover inspection passed with **0 console/page errors**.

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
  - **45 Unique 16×16 Hand-Crafted Pixel-Art Character Sprites (`apps/client/src/art/`)**: Replaced the 11 shared generic weapon silhouettes with **40 100% unique, hand-crafted 16×16 pixel-art hero sprites** (every champion has distinct headgear/hair/crown/mask/antlers/hood, outfit, expression, and held weapon) plus 5 bespoke sprites for the 3 Mechanical Constructs (`重装壁垒`, `自动炮台`, `能量中枢`), `骨墙`, and PvE Relic Guardians. Rendered crisply with `imageSmoothingEnabled = false` + cached offscreen canvases & white pixel-silhouette hit-flash directly as standing characters on hex pedestals in `ArenaCanvas.tsx`, and shared with `ChampionArt.tsx` across Shop, Bench, Inspector, Codex (`56px`), and Sandbox (`32px`).
  - **Human Player UX Polish (Zero Rule/Balance/AI Impact)**:
    - **Replay / Spectator / Sandbox / Live-Combat Unit Inspection**: Upgraded `ArenaCanvas.tsx` combat hit-testing (centered on standing pixel sprites, reporting live HP/Shield/Mana) and wired `FloatingTooltip` + right-click `UnitInspectorCard` identically across `ReplayView`, `ArenaSpectatorView`, `SandboxView`, and `GameView` so hovering or right-clicking any unit during replay or live combat shows full attributes, ability, and equipped items.
    - **Human-Only Item Role Recommendations (`apps/client/src/ui/itemTags.ts`)**: Added color-coded role tags (`射手`/`战士`/`法师`/`坦克`/`刺客`/`辅助`) and concise tips across all 56 items (8 components, 36 crafted, 10 emblems, 2 consumables), displayed in the `8×8 装备合成矩阵` (with interactive role-highlight filter & hover tooltip), `装备详情`, `FloatingTooltip`, `UnitInspectorCard`, and `SandboxView` item picker. Never exposed to AI bots or core rules.
    - **Combat-End Shop Refresh & Mid-Combat Human Operations (`packages/game-core`, `packages/economy-engine`, `packages/replay`, `GameView.tsx`)**: Split `MatchEngine.resolveCombatPhase()` into `beginCombatPhase()` + `finishCombatPhase()` (100% bit-exact RNG/hash compatible with existing AI Arena, tournaments & saved replays). Shops, gold, and HP stay untouched during live combat playback so human players can finish buying from the current round's shop, roll (`D`), buy XP (`F`), lock shop, or sell bench units (`E`), with round income, pending board+bench star-ups, and next-round shop refresh firing strictly at **combat end**. Added `tests/economy_and_match.test.ts` coverage including deterministic replay verification for mid-combat actions (23/23 tests passing).
    - **Live AI Shopping & Spectator Bottom Dock (`SpectatorBottomDock.tsx`, `ArenaSpectatorView.tsx`, `ReplayView.tsx`)**: Added a dedicated 2-beat round flow in AI Arena (`备战采购展示 → 战斗对抗`) and a unified spectator bottom dock for both AI Arena and Replay showing the spectated AI's per-round action log (`买牌 / 刷店 / 买经验 / 出售 / 穿戴 / 升星 / 站位`), 5-card shop with green `✓ 已购买` badges, 10-slot bench, and item inventory with full hover/right-click inspection.
    - **Semantically Differentiated Ability VFX (`ArenaCanvas.tsx`)**: Mapped all 40 champions + 3 constructs + heal/shield events across 16 unmistakable visual archetypes: hexagonal energy shield domes (`vfx_shield_dome`), emerald/gold rising `+` healing crosses & life-link (`vfx_heal_aura`), spinning 270° melee whirlwinds (`vfx_whirlwind`), seismic ground-shatter slams (`vfx_slam`), fiery starburst blasts (`vfx_blast`), bubbling neon poison clouds (`vfx_poison_cloud`), multi-bolt ranged volleys (`vfx_volley`), spinning 3-color Fate Cards (`vfx_cards`), contracting gravity/curse prison rings (`vfx_cc_bind`), plus bespoke 5-cost/epic ultimates.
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
