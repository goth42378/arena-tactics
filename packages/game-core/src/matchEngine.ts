import type {
  ActionValidationResult,
  AuctionBid,
  AuctionLot,
  AuctionResult,
  CombatResult,
  MatchMode,
  MatchPhase,
  PlayerAction,
  PlayerObservation,
  PlayerStateInternal,
  PublicPlayerInfo,
  TargetingMode,
  UnitInstance,
} from '@arena/shared';
import { SeededRng, canonicalHash, deepClone, deriveSeed, MAX_ACTIONS_PER_PLANNING_ROUND, phaseRestriction } from '@arena/shared';
import {
  AUGMENTS,
  AUGMENT_BY_ID,
  BASE_COMPONENTS,
  CHAMPIONS,
  CHAMPION_BY_ID,
  CRAFTED_ITEMS,
  ITEM_BY_ID,
  MECHANICAL_CONSTRUCTS,
  SEASON1_RULES,
  getPveWaveForRound,
  getSellValue,
  getXpToNextLevel,
  isAugmentEligible,
} from '@arena/content';
import { computeBoardTraits, simulateCombat } from '@arena/combat-engine';
import {
  SharedChampionPool,
  accumulateMerchantCargo,
  addXpAndLevelUp,
  combineInventoryItems,
  computeAuctionVouchers,
  computeExpectedInterest,
  equipItemToUnit,
  findFreeBenchSlot,
  generateAuctionLots,
  getMaxInterest,
  getRefreshCost,
  recordGoldDelta,
  redeemMerchantReward,
  resolveSealedBidAuction,
  settleRoundEconomy,
  tryAutoStarUp,
  useConsumableOnUnit,
} from '@arena/economy-engine';

export interface MatchPlayerConfig {
  playerId: string;
  name: string;
  isHuman: boolean;
  botId: string;
}

export interface MatchConfig {
  mode?: MatchMode;
  matchId: string;
  seed: number;
  players: MatchPlayerConfig[];
  targetingMode?: TargetingMode;
  recordCombatEvents?: boolean;
}

export interface RecordedActionEntry {
  seq: number;
  roundIndex: number;
  roundKey: string;
  phase: MatchPhase;
  playerId: string;
  action: PlayerAction;
  /** A rejected competitive planning submission still consumes an attempt. */
  rejected?: true;
  /** Pure UI display summary (excluded from canonical stateHash). */
  summary?: string;
}

export interface CombatPairingRecord {
  roundKey: string;
  team0PlayerId: string;
  team1PlayerId: string; // 'pve' or playerId
  team1Name: string;
  isGhost: boolean;
  isPve: boolean;
  result: CombatResult;
}

export interface RoundCombatSummary {
  roundIndex: number;
  stage: number;
  roundInStage: number;
  roundKey: string;
  roundType: 'pve' | 'pvp';
  pairings: CombatPairingRecord[];
  eliminatedPlayerIds: string[];
  stateHashAfter: string;
  postCombatStarUps?: Record<string, string[]>;
}

interface PendingCombatState {
  roundIndex: number;
  stage: number;
  roundInStage: number;
  roundKey: string;
  roundType: 'pve' | 'pvp';
  aliveBefore: PlayerStateInternal[];
  pairings: CombatPairingRecord[];
  pveLootGrants: Array<{ playerId: string; items: string[]; gold: number; won: boolean; dmgTaken: number }>;
  pvpPairOutcomes: Array<{
    p0Id: string;
    p1Id: string;
    p0Name: string;
    p1Name: string;
    isGhost: boolean;
    result: CombatResult;
  }>;
}

export interface MatchSnapshot {
  mode: MatchMode;
  matchId: string;
  seed: number;
  stage: number;
  roundInStage: number;
  roundIndex: number;
  roundKey: string;
  roundType: 'pve' | 'pvp' | 'auction';
  phase: MatchPhase;
  players: PlayerStateInternal[];
  auctionLots: AuctionLot[] | null;
  auctionVouchers: Record<string, number> | null;
  lastAuctionResult: AuctionResult | null;
  lastCombatPairings: CombatPairingRecord[];
  stateHash: string;
}

/**
 * Authoritative 8-player MatchEngine for 《弈境：诸王纷争》 (Project Arena).
 * Single source of truth used identically by Solo Game, AI Arena, Sandbox, Replay, and Headless Sim.
 */
export class MatchEngine {
  readonly matchId: string;
  readonly seed: number;
  readonly targetingMode: TargetingMode;
  readonly recordCombatEvents: boolean;

  readonly mode: MatchMode;
  private readonly usedActions = new Map<string, number>();
  private readonly roundStreams = new Map<string, SeededRng>();

  // Reset on round advance. Rerolls can still change shared pool contents,
  // but never the random sequence of a different seat, system or round.
  private stream(domain: string, seat?: number): SeededRng {
    const key = seat === undefined ? domain : `${domain}:${seat}`;
    let rng = this.roundStreams.get(key);
    if (!rng) {
      rng = new SeededRng(deriveSeed(this.seed, this.roundIndex, key));
      this.roundStreams.set(key, rng);
    }
    return rng;
  }

  turnOrder(): PlayerStateInternal[] {
    return new SeededRng(deriveSeed(this.seed, 'order', this.roundIndex, this.phase)).shuffle(this.getAlivePlayers());
  }

  planningActionsLeft(playerId: string): number | null {
    return this.mode === 'competitive' ? MAX_ACTIONS_PER_PLANNING_ROUND - (this.usedActions.get(playerId) ?? 0) : null;
  }
  readonly pool: SharedChampionPool;
  readonly players: PlayerStateInternal[];
  private playerById: Map<string, PlayerStateInternal>;

  stage = 1;
  roundInStage = 1;
  roundIndex = 1;
  phase: MatchPhase = 'planning';
  auctionLots: AuctionLot[] | null = null;
  auctionVouchers: Record<string, number> | null = null;
  private pendingAuctionBids = new Map<string, AuctionBid>();
  private pendingCombat: PendingCombatState | null = null;
  lastAuctionResult: AuctionResult | null = null;
  lastCombatPairings: CombatPairingRecord[] = [];
  readonly auctionHistory: AuctionResult[] = [];
  readonly roundHashes: Array<{ roundIndex: number; roundKey: string; stateHash: string }> = [];
  readonly actionLog: RecordedActionEntry[] = [];

  private unitSeq = 1;
  private actionSeq = 1;

  constructor(config: MatchConfig) {
    if (config.players.length !== SEASON1_RULES.playersCount) {
      throw new Error(`Match requires exactly ${SEASON1_RULES.playersCount} players, got ${config.players.length}`);
    }
    this.matchId = config.matchId;
    this.seed = config.seed;
    this.targetingMode = config.targetingMode ?? 'full_smart';
    this.recordCombatEvents = config.recordCombatEvents !== false;
    this.mode = config.mode ?? (config.players.some((p) => p.isHuman) ? 'casual' : 'competitive');
    this.pool = new SharedChampionPool();

    this.players = config.players.map((cfg, seatIndex) => this.createInitialPlayer(cfg, seatIndex));
    this.playerById = new Map(this.players.map((p) => [p.playerId, p]));

    // Initialize 1-1 in randomized seat order for strict 8-seat symmetry
    const oneCosts = CHAMPIONS.filter((c) => c.cost === 1);
    for (const p of this.stream('shopOrder').shuffle(this.players)) {
      const avail = oneCosts.filter((c) => this.pool.remaining(c.id) > 0);
      if (avail.length > 0) {
        const starter = this.stream('starter', p.seatIndex).pick(avail);
        this.pool.take(starter.id, 1);
        const unit = this.makeUnitInstance(starter.id, 'board', 0, 3, -1, 'starter');
        p.board.push(unit);
      }
      p.itemsInventory.push(this.stream('initialItem', p.seatIndex).pick(BASE_COMPONENTS).id);
      p.shop = this.pool.drawShop(p.level, this.stream('shop', p.seatIndex));
      this.recomputePlayerTraits(p);
    }

    this.recordRoundHash();
  }

  private createInitialPlayer(cfg: MatchPlayerConfig, seatIndex: number): PlayerStateInternal {
    return {
      playerId: cfg.playerId,
      seatIndex,
      name: cfg.name,
      isHuman: cfg.isHuman,
      botId: cfg.botId,
      hp: SEASON1_RULES.playerDefaults.startingHp,
      maxHpSeen: SEASON1_RULES.playerDefaults.startingHp,
      alive: true,
      eliminatedRound: null,
      placement: 1,
      gold: SEASON1_RULES.playerDefaults.startingGold,
      level: SEASON1_RULES.playerDefaults.startingLevel,
      xp: SEASON1_RULES.playerDefaults.startingXp,
      winStreak: 0,
      lossStreak: 0,
      totalWins: 0,
      totalLosses: 0,
      board: [],
      bench: [],
      itemsInventory: [],
      shop: [],
      shopLocked: false,
      augments: [],
      pendingAugmentChoices: null,
      constructChoice: { type: 'heavy_bastion', row: 0, col: 3 },
      merchantCargo: 0,
      pendingMerchantPick: null,
      activeTraits: {},
      recentOpponents: [],
      ledger: [],
      history: [],
      roundsWithoutRoll: 0,
      rollsThisRound: 0,
      totalGoldRolled: 0,
      totalGoldLeveled: 0,
      totalAuctionSpent: 0,
      auctionWins: 0,
      riskCapitalPenaltyRoundsLeft: 0,
      ready: false,
    };
  }

  private createUnitId = (): string => `u_${this.unitSeq++}`;

  private makeUnitInstance(
    championId: string,
    location: 'board' | 'bench',
    row: number,
    col: number,
    benchSlot: number,
    sourceLog = 'shop'
  ): UnitInstance {
    const def = CHAMPION_BY_ID[championId];
    return {
      instanceId: this.createUnitId(),
      championId,
      star: 1,
      items: [],
      location,
      row,
      col,
      benchSlot,
      growth: def?.permanentGrowth
        ? {
            kind: def.permanentGrowth.kind,
            progress: 0,
            bonusValue: 0,
            maxBonus: def.permanentGrowth.maxBonus,
            sourceLog,
          }
        : undefined,
    };
  }

  get roundKey(): string {
    return `${this.stage}-${this.roundInStage}`;
  }

  getRoundType(stage = this.stage, roundInStage = this.roundInStage): 'pve' | 'pvp' | 'auction' {
    if (stage === 1) return 'pve';
    if (stage >= SEASON1_RULES.pacing.finalShowdownStartStage) return 'pvp';
    if (roundInStage === SEASON1_RULES.pacing.auctionRoundInStage) return 'auction';
    if (roundInStage === SEASON1_RULES.pacing.pveRoundInStage) return 'pve';
    return 'pvp';
  }

  getPlayer(playerId: string): PlayerStateInternal | undefined {
    return this.playerById.get(playerId);
  }

  getAlivePlayers(): PlayerStateInternal[] {
    return this.players.filter((p) => p.alive);
  }

  isFinished(): boolean {
    return this.phase === 'finished';
  }

  private recomputePlayerTraits(player: PlayerStateInternal): void {
    player.activeTraits = computeBoardTraits(player.board);
  }

  /**
   * Build strict read-only sanitized PlayerObservation for AI SDK & client views.
   * ZERO access to opponent hidden shops, private RNG, or future pairings.
   */
  getObservation(playerId: string): PlayerObservation {
    const p = this.playerById.get(playerId);
    if (!p) throw new Error(`Unknown playerId: ${playerId}`);

    // Compute visible remaining pool using ONLY public boards + self bench + self unpurchased shop
    const visiblePoolCounts: Record<string, number> = {};
    for (const c of CHAMPIONS) {
      visiblePoolCounts[c.id] = this.pool.initialSize(c.id);
    }
    for (const pl of this.players) {
      if (!pl.alive) continue;
      for (const u of pl.board) {
        visiblePoolCounts[u.championId] = Math.max(
          0,
          (visiblePoolCounts[u.championId] ?? 0) - SharedChampionPool.copiesForStar(u.star)
        );
      }
      if (pl.playerId === playerId) {
        for (const u of pl.bench) {
          visiblePoolCounts[u.championId] = Math.max(
            0,
            (visiblePoolCounts[u.championId] ?? 0) - SharedChampionPool.copiesForStar(u.star)
          );
        }
        for (const s of pl.shop) {
          if (!s.purchased && s.championId) {
            visiblePoolCounts[s.championId] = Math.max(0, (visiblePoolCounts[s.championId] ?? 0) - 1);
          }
        }
      }
    }

    const opponents: PublicPlayerInfo[] = this.players
      .filter((o) => o.playerId !== playerId)
      .map((o) => ({
        playerId: o.playerId,
        seatIndex: o.seatIndex,
        name: o.name,
        isHuman: o.isHuman,
        botId: o.botId,
        hp: o.hp,
        alive: o.alive,
        placement: o.placement,
        gold: o.gold,
        level: o.level,
        winStreak: o.winStreak,
        lossStreak: o.lossStreak,
        board: deepClone(o.board),
        benchCount: o.bench.length,
        benchPreview: o.bench.map((u) => ({ championId: u.championId, star: u.star })),
        augments: [...o.augments],
        activeTraits: { ...o.activeTraits },
        constructChoice: { ...o.constructChoice },
        merchantCargo: o.merchantCargo,
        recentResults: o.history.slice(-5).map((h) => h.result),
      }));

    return {
      gameVersion: SEASON1_RULES.gameVersion,
      mode: this.mode,
      planningActionsLeft: this.planningActionsLeft(playerId),
      rulesVersion: SEASON1_RULES.rulesVersion,
      matchId: this.matchId,
      stage: this.stage,
      roundInStage: this.roundInStage,
      roundKey: this.roundKey,
      roundIndex: this.roundIndex,
      phase: this.phase,
      roundType: this.getRoundType(),
      self: {
        playerId: p.playerId,
        seatIndex: p.seatIndex,
        name: p.name,
        hp: p.hp,
        alive: p.alive,
        gold: p.gold,
        level: p.level,
        xp: p.xp,
        xpToNext: getXpToNextLevel(p.level),
        winStreak: p.winStreak,
        lossStreak: p.lossStreak,
        board: deepClone(p.board),
        bench: deepClone(p.bench),
        itemsInventory: [...p.itemsInventory],
        shop: deepClone(p.shop),
        shopLocked: p.shopLocked,
        augments: [...p.augments],
        pendingAugmentChoices: p.pendingAugmentChoices ? [...p.pendingAugmentChoices] : null,
        constructChoice: { ...p.constructChoice },
        merchantCargo: p.merchantCargo,
        pendingMerchantPick: p.pendingMerchantPick ? deepClone(p.pendingMerchantPick) : null,
        activeTraits: { ...p.activeTraits },
        expectedInterest: computeExpectedInterest(p),
        maxInterest: getMaxInterest(p),
        refreshCost: getRefreshCost(p),
        roundsWithoutRoll: p.roundsWithoutRoll,
      },
      opponents,
      auctionLots: this.auctionLots ? deepClone(this.auctionLots) : null,
      auctionVouchers: this.auctionVouchers ? { ...this.auctionVouchers } : null,
      lastAuctionResult: this.lastAuctionResult ? deepClone(this.lastAuctionResult) : null,
      visiblePoolCounts,
    };
  }

  getSnapshot(): MatchSnapshot {
    return {
      mode: this.mode,
      matchId: this.matchId,
      seed: this.seed,
      stage: this.stage,
      roundInStage: this.roundInStage,
      roundIndex: this.roundIndex,
      roundKey: this.roundKey,
      roundType: this.getRoundType(),
      phase: this.phase,
      players: deepClone(this.players),
      auctionLots: this.auctionLots ? deepClone(this.auctionLots) : null,
      auctionVouchers: this.auctionVouchers ? { ...this.auctionVouchers } : null,
      lastAuctionResult: this.lastAuctionResult ? deepClone(this.lastAuctionResult) : null,
      lastCombatPairings: this.lastCombatPairings,
      stateHash: this.computeStateHash(),
    };
  }

  computeStateHash(): string {
    const payload = {
      mode: this.mode,
      seed: this.seed,
      rules: SEASON1_RULES.rulesVersion,
      targeting: this.targetingMode,
      lots: this.auctionLots,
      vouchers: this.auctionVouchers,
      bids: [...this.pendingAuctionBids.values()],
      unitSeq: this.unitSeq,
      stage: this.stage,
      roundInStage: this.roundInStage,
      roundIndex: this.roundIndex,
      phase: this.phase,
      pool: this.pool.snapshot(),
      players: this.players.map((p) => ({
        id: p.playerId,
        actionsLeft: this.planningActionsLeft(p.playerId),
        shop: p.shop.map((s) => [s.championId, s.purchased]),
        locked: p.shopLocked,
        choices: p.pendingAugmentChoices,
        construct: p.constructChoice,
        recent: p.recentOpponents,
        totalWins: p.totalWins,
        rolls: [p.rollsThisRound, p.roundsWithoutRoll],
        penalty: p.riskCapitalPenaltyRoundsLeft,
        hp: p.hp,
        alive: p.alive,
        placement: p.placement,
        gold: p.gold,
        level: p.level,
        xp: p.xp,
        ws: p.winStreak,
        ls: p.lossStreak,
        aug: p.augments,
        cargo: p.merchantCargo,
        items: p.itemsInventory,
        board: p.board.map((u) => [u.instanceId, u.championId, u.star, u.row, u.col, u.items, u.growth?.progress, u.growth?.bonusValue]),
        bench: p.bench.map((u) => [u.instanceId, u.championId, u.star, u.benchSlot, u.items, u.growth?.progress, u.growth?.bonusValue]),
      })),
    };
    return canonicalHash(payload);
  }

  private recordRoundHash(): void {
    this.roundHashes.push({
      roundIndex: this.roundIndex,
      roundKey: this.roundKey,
      stateHash: this.computeStateHash(),
    });
  }

  // ==================== Authoritative Action Validation & Execution ====================

  applyAction(playerId: string, action: PlayerAction): ActionValidationResult {
    const p = this.playerById.get(playerId);
    if (!p) return { ok: false, reason: '玩家不存在' };
    if (!p.alive) return { ok: false, reason: '玩家已淘汰' };
    const restriction = phaseRestriction(this.mode, this.phase, this.planningActionsLeft(playerId), p.bench, action);
    if (restriction) return restriction;

    const phaseBefore = this.phase;
    const preContext = this.captureActionSummaryContext(p, action);
    const res = this.executeValidatedAction(p, action);
    const submitted = this.mode === 'competitive' && phaseBefore === 'planning' && action.type !== 'SET_READY';
    if (submitted) this.usedActions.set(playerId, (this.usedActions.get(playerId) ?? 0) + 1);
    if (res.ok) this.recomputePlayerTraits(p);
    if (res.ok || submitted) {
      const summary = res.ok ? this.formatActionSummary(p, action, preContext, res.events) : `拒绝 · ${res.reason}`;
      this.actionLog.push({
        seq: this.actionSeq++,
        roundIndex: this.roundIndex,
        roundKey: this.roundKey,
        phase: phaseBefore,
        playerId,
        action: deepClone(action),
        ...(!res.ok ? { rejected: true as const } : {}),
        summary,
      });
    }
    return res;
  }

  private captureActionSummaryContext(p: PlayerStateInternal, action: PlayerAction): Record<string, string | number> {
    if (action.type === 'BUY_SHOP') {
      const slot = p.shop[action.slotIndex];
      const name = slot?.championId ? (CHAMPION_BY_ID[slot.championId]?.name ?? slot.championId) : '';
      return { name, cost: slot?.cost ?? 0 };
    }
    if (action.type === 'REFRESH_SHOP') {
      return { cost: getRefreshCost(p) };
    }
    if (action.type === 'SELL_UNIT') {
      const u = [...p.board, ...p.bench].find((x) => x.instanceId === action.instanceId);
      const def = u ? CHAMPION_BY_ID[u.championId] : undefined;
      return {
        name: def?.name ?? u?.championId ?? '',
        star: u?.star ?? 1,
        refund: u ? getSellValue(def?.cost ?? 1, u.star) : 0,
      };
    }
    if (action.type === 'EQUIP_ITEM' || action.type === 'USE_CONSUMABLE') {
      const iid = p.itemsInventory[action.itemIndex];
      const u = [...p.board, ...p.bench].find((x) => x.instanceId === action.targetInstanceId);
      return {
        itemName: iid ? (ITEM_BY_ID[iid]?.name ?? iid) : '',
        unitName: u ? (CHAMPION_BY_ID[u.championId]?.name ?? u.championId) : '',
      };
    }
    if (action.type === 'COMBINE_ITEMS') {
      const idA = p.itemsInventory[action.itemIndexA];
      const idB = p.itemsInventory[action.itemIndexB];
      return {
        itemA: idA ? (ITEM_BY_ID[idA]?.name ?? idA) : '',
        itemB: idB ? (ITEM_BY_ID[idB]?.name ?? idB) : '',
      };
    }
    if (action.type === 'MOVE_TO_BOARD' || action.type === 'MOVE_TO_BENCH') {
      const u = [...p.board, ...p.bench].find((x) => x.instanceId === action.instanceId);
      return {
        unitName: u ? (CHAMPION_BY_ID[u.championId]?.name ?? u.championId) : '',
        fromLoc: u?.location ?? '',
      };
    }
    if (action.type === 'SWAP_UNITS') {
      const all = [...p.board, ...p.bench];
      const a = all.find((x) => x.instanceId === action.instanceIdA);
      const b = all.find((x) => x.instanceId === action.instanceIdB);
      return {
        nameA: a ? (CHAMPION_BY_ID[a.championId]?.name ?? a.championId) : '',
        nameB: b ? (CHAMPION_BY_ID[b.championId]?.name ?? b.championId) : '',
      };
    }
    if (action.type === 'BUY_XP') {
      return { levelBefore: p.level };
    }
    return {};
  }

  private formatActionSummary(
    p: PlayerStateInternal,
    action: PlayerAction,
    ctx: Record<string, string | number>,
    events?: string[]
  ): string {
    switch (action.type) {
      case 'BUY_SHOP': {
        const up = events && events.length > 0 ? ` · ${events.join(' ')}` : '';
        return `买牌：${ctx.name} (${ctx.cost}g)${up}`;
      }
      case 'REFRESH_SHOP':
        return `刷新商店 (-${ctx.cost}g)`;
      case 'TOGGLE_LOCK_SHOP':
        return p.shopLocked ? '锁定商店' : '解锁商店';
      case 'BUY_XP':
        return p.level > Number(ctx.levelBefore ?? p.level)
          ? `买经验 (-4g → 升至 Lv.${p.level}!)`
          : `买经验 (-4g · Lv.${p.level})`;
      case 'SELL_UNIT':
        return `出售：${ctx.name} ${ctx.star}★ (+${ctx.refund}g)`;
      case 'MOVE_TO_BOARD':
        return ctx.fromLoc === 'bench' ? `上阵：${ctx.unitName}` : `调位：${ctx.unitName}`;
      case 'MOVE_TO_BENCH':
        return ctx.fromLoc === 'board' ? `下阵：${ctx.unitName}` : `整理备战席：${ctx.unitName}`;
      case 'SWAP_UNITS':
        return `互换：${ctx.nameA} ⇄ ${ctx.nameB}`;
      case 'EQUIP_ITEM':
        return `穿戴：${ctx.itemName} → ${ctx.unitName}`;
      case 'COMBINE_ITEMS':
        return events && events.length > 0 ? events[0] : `合成：${ctx.itemA} + ${ctx.itemB}`;
      case 'USE_CONSUMABLE':
        return `使用：${ctx.itemName} → ${ctx.unitName}`;
      case 'CHOOSE_AUGMENT':
        return `选择符文：${AUGMENT_BY_ID[action.augmentId]?.name ?? action.augmentId}`;
      case 'SUBMIT_AUCTION_BID':
        return action.lotIndex === null || action.amount <= 0
          ? '拍卖：放弃竞价'
          : `拍卖：拍品#${action.lotIndex + 1} 出价 ${action.amount}g`;
      case 'SET_CONSTRUCT':
        return `切换造物：${MECHANICAL_CONSTRUCTS[action.constructType]?.name ?? action.constructType}`;
      case 'REDEEM_MERCHANT':
        return events && events.length > 0 ? `商会兑奖：${events[0]}` : `商会兑奖 T${action.tier}`;
      case 'SET_READY':
        return '准备就绪';
    }
  }

  private executeValidatedAction(p: PlayerStateInternal, action: PlayerAction): ActionValidationResult {
    switch (action.type) {
      case 'BUY_SHOP': {
        const slot = p.shop[action.slotIndex];
        if (!slot || slot.purchased || !slot.championId) return { ok: false, reason: '商店槽位为空或已购买' };
        if (p.gold < slot.cost) return { ok: false, reason: '金币不足' };
        const inCombat = this.phase === 'combat';
        const freeSlot = findFreeBenchSlot(p);
        const existing1Star = (inCombat ? p.bench : [...p.board, ...p.bench]).filter(
          (u) => u.championId === slot.championId && u.star === 1
        ).length;
        // Allow purchase on full bench ONLY if it completes an immediate 3-of-a-kind star-up!
        if (freeSlot === -1 && existing1Star < 2) {
          return { ok: false, reason: inCombat ? '战斗中备战席已满（需空位或备战席已有2张同卡）' : '备战席已满' };
        }
        recordGoldDelta(p, this.roundKey, -slot.cost, 'buy_champion', slot.championId);
        slot.purchased = true;
        const unit = this.makeUnitInstance(
          slot.championId,
          'bench',
          -1,
          -1,
          freeSlot >= 0 ? freeSlot : SEASON1_RULES.board.benchSize,
          'shop'
        );
        p.bench.push(unit);
        const upgrades = tryAutoStarUp(p, { benchOnly: inCombat });
        p.bench = p.bench.filter((u) => u.benchSlot < SEASON1_RULES.board.benchSize);
        const champName = CHAMPION_BY_ID[slot.championId]?.name ?? slot.championId;
        return {
          ok: true,
          events: upgrades.map((u) => `升星:${champName}->${u.newStar}★`),
        };
      }

      case 'REFRESH_SHOP': {
        const cost = getRefreshCost(p);
        if (p.gold < cost) return { ok: false, reason: '金币不足以刷新商店' };
        if (cost > 0) recordGoldDelta(p, this.roundKey, -cost, 'refresh_shop');
        p.rollsThisRound += 1;
        p.totalGoldRolled += cost;
        p.shopLocked = false;
        this.pool.releaseShop(p.shop);
        p.shop = this.pool.drawShop(p.level, this.stream('shop', p.seatIndex));
        return { ok: true };
      }

      case 'TOGGLE_LOCK_SHOP': {
        p.shopLocked = !p.shopLocked;
        return { ok: true };
      }

      case 'BUY_XP': {
        const maxLevel = SEASON1_RULES.playerDefaults.maxLevel;
        if (p.level >= maxLevel) return { ok: false, reason: '已达最高人口等级' };
        const cost = SEASON1_RULES.economy.buyXpCost;
        if (p.gold < cost) return { ok: false, reason: '金币不足以购买经验' };
        recordGoldDelta(p, this.roundKey, -cost, 'buy_xp');
        p.totalGoldLeveled += cost;
        addXpAndLevelUp(p, SEASON1_RULES.economy.buyXpAmount);
        return { ok: true };
      }

      case 'SELL_UNIT': {
        const bIdx = p.board.findIndex((u) => u.instanceId === action.instanceId);
        const benchIdx = p.bench.findIndex((u) => u.instanceId === action.instanceId);
        if (bIdx === -1 && benchIdx === -1) return { ok: false, reason: '未找到要出售的棋子' };

        const unit = bIdx >= 0 ? p.board.splice(bIdx, 1)[0] : p.bench.splice(benchIdx, 1)[0];
        const def = CHAMPION_BY_ID[unit.championId];
        const refund = getSellValue(def?.cost ?? 1, unit.star);
        recordGoldDelta(p, this.roundKey, refund, 'sell_unit', `${unit.championId}_${unit.star}star`);
        // Return copies to shared pool & return all equipped items safely to inventory!
        this.pool.returnCopies(unit.championId, SharedChampionPool.copiesForStar(unit.star));
        for (const itemId of unit.items) {
          p.itemsInventory.push(itemId);
        }
        return { ok: true };
      }

      case 'MOVE_TO_BOARD': {
        const { row, col } = action;
        if (row < 0 || row >= SEASON1_RULES.board.playerRows || col < 0 || col >= SEASON1_RULES.board.cols) {
          return { ok: false, reason: '棋盘坐标越界' };
        }
        const fromBoard = p.board.find((u) => u.instanceId === action.instanceId);
        const fromBenchIdx = p.bench.findIndex((u) => u.instanceId === action.instanceId);
        if (!fromBoard && fromBenchIdx === -1) return { ok: false, reason: '棋子不存在' };

        const occupant = p.board.find((u) => u.row === row && u.col === col);
        if (fromBoard) {
          if (occupant && occupant.instanceId !== fromBoard.instanceId) {
            // Swap positions on board
            const oldR = fromBoard.row;
            const oldC = fromBoard.col;
            fromBoard.row = row;
            fromBoard.col = col;
            occupant.row = oldR;
            occupant.col = oldC;
          } else {
            fromBoard.row = row;
            fromBoard.col = col;
          }
          return { ok: true };
        }

        // Moving from bench to board
        const benchUnit = p.bench[fromBenchIdx];
        if (occupant) {
          // Swap bench unit with board occupant (population unchanged!)
          const oldSlot = benchUnit.benchSlot;
          p.bench.splice(fromBenchIdx, 1);
          p.board = p.board.filter((u) => u.instanceId !== occupant.instanceId);

          benchUnit.location = 'board';
          benchUnit.row = row;
          benchUnit.col = col;
          benchUnit.benchSlot = -1;
          p.board.push(benchUnit);

          occupant.location = 'bench';
          occupant.row = -1;
          occupant.col = -1;
          occupant.benchSlot = oldSlot;
          p.bench.push(occupant);
          return { ok: true };
        }

        if (p.board.length >= p.level) {
          return { ok: false, reason: `当前人口上限为 ${p.level}，无法继续上阵` };
        }
        p.bench.splice(fromBenchIdx, 1);
        benchUnit.location = 'board';
        benchUnit.row = row;
        benchUnit.col = col;
        benchUnit.benchSlot = -1;
        p.board.push(benchUnit);
        return { ok: true };
      }

      case 'MOVE_TO_BENCH': {
        const fromBoardIdx = p.board.findIndex((u) => u.instanceId === action.instanceId);
        const fromBench = p.bench.find((u) => u.instanceId === action.instanceId);
        if (fromBoardIdx === -1 && !fromBench) return { ok: false, reason: '棋子不存在' };

        const desiredSlot =
          action.benchSlot !== undefined &&
          action.benchSlot >= 0 &&
          action.benchSlot < SEASON1_RULES.board.benchSize
            ? action.benchSlot
            : findFreeBenchSlot(p);

        if (fromBench) {
          if (desiredSlot < 0) return { ok: false, reason: '无效备战席槽位' };
          const occ = p.bench.find((u) => u.benchSlot === desiredSlot);
          if (occ && occ.instanceId !== fromBench.instanceId) {
            occ.benchSlot = fromBench.benchSlot;
          }
          fromBench.benchSlot = desiredSlot;
          return { ok: true };
        }

        const boardUnit = p.board[fromBoardIdx];
        const occ = p.bench.find((u) => u.benchSlot === desiredSlot);
        if (occ) {
          // Swap board unit with bench occupant
          const r = boardUnit.row;
          const c = boardUnit.col;
          const s = occ.benchSlot;
          p.board.splice(fromBoardIdx, 1);
          p.bench = p.bench.filter((u) => u.instanceId !== occ.instanceId);
          occ.location = 'board';
          occ.row = r;
          occ.col = c;
          occ.benchSlot = -1;
          p.board.push(occ);
          boardUnit.location = 'bench';
          boardUnit.row = -1;
          boardUnit.col = -1;
          boardUnit.benchSlot = s;
          p.bench.push(boardUnit);
          return { ok: true };
        }

        if (desiredSlot < 0) return { ok: false, reason: '备战席已满' };
        p.board.splice(fromBoardIdx, 1);
        boardUnit.location = 'bench';
        boardUnit.row = -1;
        boardUnit.col = -1;
        boardUnit.benchSlot = desiredSlot;
        p.bench.push(boardUnit);
        return { ok: true };
      }

      case 'SWAP_UNITS': {
        const all = [...p.board, ...p.bench];
        const a = all.find((u) => u.instanceId === action.instanceIdA);
        const b = all.find((u) => u.instanceId === action.instanceIdB);
        if (!a || !b || a.instanceId === b.instanceId) return { ok: false, reason: '无效交换目标' };

        const aLoc = a.location;
        const aR = a.row;
        const aC = a.col;
        const aS = a.benchSlot;

        if (a.location !== b.location) {
          if (a.location === 'board') {
            p.board = p.board.filter((u) => u.instanceId !== a.instanceId);
            p.bench = p.bench.filter((u) => u.instanceId !== b.instanceId);
            p.board.push(b);
            p.bench.push(a);
          } else {
            p.bench = p.bench.filter((u) => u.instanceId !== a.instanceId);
            p.board = p.board.filter((u) => u.instanceId !== b.instanceId);
            p.board.push(a);
            p.bench.push(b);
          }
        }
        a.location = b.location;
        a.row = b.row;
        a.col = b.col;
        a.benchSlot = b.benchSlot;
        b.location = aLoc;
        b.row = aR;
        b.col = aC;
        b.benchSlot = aS;
        return { ok: true };
      }

      case 'EQUIP_ITEM': {
        return equipItemToUnit(p, action.itemIndex, action.targetInstanceId);
      }

      case 'COMBINE_ITEMS': {
        const res = combineInventoryItems(p, action.itemIndexA, action.itemIndexB);
        return {
          ok: res.ok,
          reason: res.reason,
          events: res.craftedName ? [`合成成装：${res.craftedName}`] : undefined,
        };
      }

      case 'USE_CONSUMABLE': {
        return useConsumableOnUnit(p, action.itemIndex, action.targetInstanceId, this.stream('consumable', p.seatIndex));
      }

      case 'CHOOSE_AUGMENT': {
        if (!p.pendingAugmentChoices || !p.pendingAugmentChoices.includes(action.augmentId)) {
          return { ok: false, reason: '强化符文不在候选中' };
        }
        this.grantAugmentToPlayer(p, action.augmentId);
        p.pendingAugmentChoices = null;
        // Only resolveAugmentPhase advances. Auto-advancing on the final pick
        // made headless callers skip planning on every augment round.
        return { ok: true };
      }

      case 'SUBMIT_AUCTION_BID': {
        if (this.phase !== 'auction' || !this.auctionLots) {
          return { ok: false, reason: '当前不在公共拍卖阶段' };
        }
        if (action.lotIndex !== null) {
          if (action.lotIndex < 0 || action.lotIndex >= this.auctionLots.length) {
            return { ok: false, reason: '无效拍品编号' };
          }
          const amt = Math.floor(action.amount);
          const voucher = this.auctionVouchers?.[p.playerId] ?? 0;
          const maxBudget = p.gold + voucher;
          if (amt < 0 || amt > maxBudget) {
            return { ok: false, reason: `出价超出可用预算 (0..${maxBudget}g，含抵扣券 ${voucher}g)` };
          }
          this.pendingAuctionBids.set(p.playerId, { playerId: p.playerId, lotIndex: amt > 0 ? action.lotIndex : null, amount: amt });
        } else {
          this.pendingAuctionBids.set(p.playerId, { playerId: p.playerId, lotIndex: null, amount: 0 });
        }
        return { ok: true };
      }

      case 'SET_CONSTRUCT': {
        const r = Math.max(0, Math.min(SEASON1_RULES.board.playerRows - 1, Math.floor(action.row)));
        const c = Math.max(0, Math.min(SEASON1_RULES.board.cols - 1, Math.floor(action.col)));
        p.constructChoice = { type: action.constructType, row: r, col: c };
        return { ok: true };
      }

      case 'REDEEM_MERCHANT': {
        const r = redeemMerchantReward(p, action.tier, this.pool, this.stream('merchant', p.seatIndex), this.roundKey, this.createUnitId);
        return { ok: r.ok, reason: r.reason, events: r.summary ? [r.summary] : undefined };
      }

      case 'SET_READY': {
        p.ready = action.ready;
        return { ok: true };
      }
    }
  }

  private grantAugmentToPlayer(p: PlayerStateInternal, augmentId: string): void {
    const aug = AUGMENT_BY_ID[augmentId];
    if (!aug) return;
    p.augments.push(aug.id);

    if (aug.params.immediateGold) {
      recordGoldDelta(p, this.roundKey, aug.params.immediateGold, 'augment_grant', aug.name);
    }
    if (aug.params.immediateXp) {
      addXpAndLevelUp(p, aug.params.immediateXp);
    }
    if (aug.params.penaltyRounds) {
      p.riskCapitalPenaltyRoundsLeft += aug.params.penaltyRounds;
    }
    if (aug.params.randomComponents) {
      for (let i = 0; i < aug.params.randomComponents; i++) {
        p.itemsInventory.push(this.stream('augmentReward', p.seatIndex).pick(BASE_COMPONENTS).id);
      }
    }
    if (aug.params.randomCrafted) {
      for (let i = 0; i < aug.params.randomCrafted; i++) {
        p.itemsInventory.push(this.stream('augmentReward', p.seatIndex).pick(CRAFTED_ITEMS).id);
      }
    }
    if (aug.params.grantsReforger) {
      p.itemsInventory.push('item_reforger');
    }
    if (aug.params.grantsRemover) {
      p.itemsInventory.push('item_remover');
    }
    if (aug.grantsTraitEmblem) {
      p.itemsInventory.push(`emblem_${aug.grantsTraitEmblem}`);
    }
    if (aug.params.immediateCargo) {
      p.merchantCargo += aug.params.immediateCargo;
    }
  }

  // ==================== Phase Transitions ====================

  /** Auto-resolve any remaining pending augment selections and enter planning. */
  resolveAugmentPhase(): void {
    if (this.phase !== 'augment_select') return;
    for (const p of this.getAlivePlayers()) {
      if (p.pendingAugmentChoices && p.pendingAugmentChoices.length > 0) {
        this.applyAction(p.playerId, { type: 'CHOOSE_AUGMENT', augmentId: p.pendingAugmentChoices[0] });
      }
    }
    if (this.phase === 'augment_select') {
      this.phase = 'planning';
    }
  }

  /** Resolve Stage X-4 Sealed-Bid Second-Price Auction and advance to Stage X-5. */
  resolveAuctionPhase(): AuctionResult {
    if (this.phase !== 'auction' || !this.auctionLots) {
      throw new Error(`resolveAuctionPhase called when phase=${this.phase}`);
    }
    const bids = [...this.pendingAuctionBids.values()];
    const result = resolveSealedBidAuction({
      stage: this.stage,
      roundKey: this.roundKey,
      lots: this.auctionLots,
      players: this.players,
      bids,
      vouchersByPlayer: this.auctionVouchers ?? undefined,
      pool: this.pool,
      rng: this.stream('auctionSettlement'),
      createUnitId: this.createUnitId,
    });

    this.lastAuctionResult = result;
    this.auctionHistory.push(result);
    this.auctionLots = null;
    this.auctionVouchers = null;
    this.pendingAuctionBids.clear();

    for (const p of this.getAlivePlayers()) {
      this.recomputePlayerTraits(p);
      settleRoundEconomy(p, {
        stage: this.stage,
        roundInStage: this.roundInStage,
        roundKey: this.roundKey,
        roundType: 'auction',
        combatOutcome: 'auction',
      });
      p.history.push({
        stage: this.stage,
        roundInStage: this.roundInStage,
        roundKey: this.roundKey,
        roundType: 'auction',
        opponentId: null,
        opponentName: '公共拍卖行',
        isGhost: false,
        result: 'auction',
        damageTaken: 0,
        damageDealt: 0,
        hpAfter: p.hp,
        goldAfter: p.gold,
        levelAfter: p.level,
      });
    }

    this.advanceToNextRound();
    return result;
  }

  /**
   * Phase 1 of Combat Resolution: lock boards, run deterministic combat simulations,
   * enter `phase = 'combat'` WITHOUT refreshing shops, settling gold/HP, or advancing rounds yet.
   * Human players can keep shopping, rolling, buying XP, and selling bench units during playback!
   */
  beginCombatPhase(): CombatPairingRecord[] {
    if (this.phase === 'augment_select') {
      this.resolveAugmentPhase();
    }
    if (this.phase === 'auction') {
      throw new Error('Cannot run beginCombatPhase during auction phase; call resolveAuctionPhase() first');
    }
    if (this.phase === 'finished') {
      return [];
    }
    if (this.phase === 'combat' && this.pendingCombat) {
      return this.pendingCombat.pairings;
    }

    this.phase = 'combat';
    const roundType = this.getRoundType() === 'pve' ? 'pve' : 'pvp';
    const aliveBefore = this.getAlivePlayers();

    // Auto-deploy safeguard: fill empty board slots from bench up to player.level
    for (const p of aliveBefore) {
      this.autoFillBoardIfNeeded(p);
      this.recomputePlayerTraits(p);
    }

    const pairings: CombatPairingRecord[] = [];
    const pveLootGrants: PendingCombatState['pveLootGrants'] = [];
    const pvpPairOutcomes: PendingCombatState['pvpPairOutcomes'] = [];

    if (roundType === 'pve') {
      const wave = getPveWaveForRound(this.stage, this.roundInStage);
      for (const p of aliveBefore) {
        const combatSeed = deriveSeed(this.seed, 'combat', this.roundIndex, p.seatIndex, 'pve');
        const result = simulateCombat(
          {
            playerId: p.playerId,
            playerHp: p.hp,
            units: p.board,
            augments: p.augments,
            constructChoice: p.constructChoice,
          },
          {
            playerId: 'pve',
            playerHp: 100,
            units: [],
            augments: [],
            pveCreeps: wave,
          },
          {
            seed: combatSeed,
            stage: this.stage,
            targetingMode: this.targetingMode,
            recordEvents: this.recordCombatEvents,
          }
        );

        const won = result.winner === 0;
        const dmgTaken = won ? 0 : Math.min(8, Math.max(2, result.survivingTeam1 * 2));
        const rolledLoot = this.rollPveLoot(won, this.stream('loot', p.seatIndex));
        pveLootGrants.push({
          playerId: p.playerId,
          items: rolledLoot.items,
          gold: rolledLoot.gold,
          won,
          dmgTaken,
        });

        pairings.push({
          roundKey: this.roundKey,
          team0PlayerId: p.playerId,
          team1PlayerId: 'pve',
          team1Name: `妖邪来袭 ${this.roundKey}`,
          isGhost: false,
          isPve: true,
          result,
        });
      }
    } else {
      // PvP matchmaking (avoid recent opponents when possible; ghost board on odd alive count)
      const pairs = this.buildPvpPairings(aliveBefore);
      for (const pair of pairs) {
        const p0 = pair.p0;
        const p1 = pair.p1;
        const combatSeed = deriveSeed(this.seed, 'combat', this.roundIndex, p0.seatIndex, p1.seatIndex, Number(pair.isGhost));
        const result = simulateCombat(
          {
            playerId: p0.playerId,
            playerHp: p0.hp,
            units: p0.board,
            augments: p0.augments,
            constructChoice: p0.constructChoice,
          },
          {
            playerId: pair.isGhost ? `${p1.playerId}_ghost` : p1.playerId,
            playerHp: p1.hp,
            units: p1.board,
            augments: p1.augments,
            constructChoice: p1.constructChoice,
          },
          {
            seed: combatSeed,
            stage: this.stage,
            targetingMode: this.targetingMode,
            recordEvents: this.recordCombatEvents,
          }
        );

        pairings.push({
          roundKey: this.roundKey,
          team0PlayerId: p0.playerId,
          team1PlayerId: p1.playerId,
          team1Name: pair.isGhost ? `${p1.name} (镜像)` : p1.name,
          isGhost: pair.isGhost,
          isPve: false,
          result,
        });

        pvpPairOutcomes.push({
          p0Id: p0.playerId,
          p1Id: p1.playerId,
          p0Name: p0.name,
          p1Name: pair.isGhost ? `${p1.name} (镜像)` : p1.name,
          isGhost: pair.isGhost,
          result,
        });
      }
    }

    this.lastCombatPairings = pairings;
    this.pendingCombat = {
      roundIndex: this.roundIndex,
      stage: this.stage,
      roundInStage: this.roundInStage,
      roundKey: this.roundKey,
      roundType,
      aliveBefore,
      pairings,
      pveLootGrants,
      pvpPairOutcomes,
    };

    return pairings;
  }

  /**
   * Phase 2 of Combat Resolution (called at COMBAT END):
   * applies HP damage, PvE loot, permanent growth, eliminations, round economy settlement,
   * merges any pending board+bench star-ups, and refreshes shops for the next round!
   */
  finishCombatPhase(): RoundCombatSummary {
    if (this.phase === 'finished') {
      return {
        roundIndex: this.roundIndex,
        stage: this.stage,
        roundInStage: this.roundInStage,
        roundKey: this.roundKey,
        roundType: 'pvp',
        pairings: [],
        eliminatedPlayerIds: [],
        stateHashAfter: this.computeStateHash(),
      };
    }
    if (!this.pendingCombat) {
      this.beginCombatPhase();
    }
    const pending = this.pendingCombat!;
    this.pendingCombat = null;

    const { roundType, aliveBefore, pairings, pveLootGrants, pvpPairOutcomes } = pending;
    const roundOutcomes = new Map<
      string,
      {
        outcome: 'win' | 'loss' | 'tie';
        damageTaken: number;
        damageDealt: number;
        opponentId: string | null;
        opponentName: string | null;
        isGhost: boolean;
      }
    >();

    if (roundType === 'pve') {
      for (const grant of pveLootGrants) {
        const p = this.playerById.get(grant.playerId);
        if (!p) continue;
        p.hp -= grant.dmgTaken;
        for (const itemId of grant.items) p.itemsInventory.push(itemId);
        if (grant.gold > 0) recordGoldDelta(p, this.roundKey, grant.gold, 'pve_loot_gold');
        roundOutcomes.set(p.playerId, {
          outcome: grant.won ? 'win' : 'loss',
          damageTaken: grant.dmgTaken,
          damageDealt: 0,
          opponentId: 'pve',
          opponentName: `野怪 ${this.roundKey}`,
          isGhost: false,
        });
      }
    } else {
      for (const po of pvpPairOutcomes) {
        const p0 = this.playerById.get(po.p0Id)!;
        const p1 = this.playerById.get(po.p1Id)!;
        const { result, isGhost } = po;

        const p0Outcome: 'win' | 'loss' | 'tie' = result.winner === 0 ? 'win' : result.winner === 1 ? 'loss' : 'tie';
        p0.hp -= result.playerDamageToTeam0;
        this.applyPermanentGrowthAfterPvp(p0, result, 0);
        accumulateMerchantCargo(p0, p0Outcome);
        p0.recentOpponents.push(p1.playerId);
        if (p0.recentOpponents.length > 4) p0.recentOpponents.shift();
        roundOutcomes.set(p0.playerId, {
          outcome: p0Outcome,
          damageTaken: result.playerDamageToTeam0,
          damageDealt: result.playerDamageToTeam1,
          opponentId: p1.playerId,
          opponentName: po.p1Name,
          isGhost,
        });

        if (!isGhost) {
          const p1Outcome: 'win' | 'loss' | 'tie' = result.winner === 1 ? 'win' : result.winner === 0 ? 'loss' : 'tie';
          p1.hp -= result.playerDamageToTeam1;
          this.applyPermanentGrowthAfterPvp(p1, result, 1);
          accumulateMerchantCargo(p1, p1Outcome);
          p1.recentOpponents.push(p0.playerId);
          if (p1.recentOpponents.length > 4) p1.recentOpponents.shift();
          roundOutcomes.set(p1.playerId, {
            outcome: p1Outcome,
            damageTaken: result.playerDamageToTeam1,
            damageDealt: result.playerDamageToTeam0,
            opponentId: p0.playerId,
            opponentName: po.p0Name,
            isGhost: false,
          });
        }
      }
    }

    // Handle eliminations & assign placements deterministically
    const tieOrder = this.stream('placement').shuffle(this.players);
    const rank = (a: PlayerStateInternal, b: PlayerStateInternal) =>
      b.hp - a.hp || b.gold - a.gold || b.totalWins - a.totalWins || tieOrder.indexOf(a) - tieOrder.indexOf(b);
    const newlyEliminated = aliveBefore.filter((p) => p.hp <= 0);
    const aliveRemainingCount = aliveBefore.length - newlyEliminated.length;
    if (newlyEliminated.length > 0) {
      newlyEliminated.sort(rank);
      for (let i = 0; i < newlyEliminated.length; i++) {
        const elim = newlyEliminated[i];
        elim.alive = false;
        elim.eliminatedRound = this.roundIndex;
        elim.placement = aliveRemainingCount + 1 + i;
        this.pool.returnPlayerAssets(elim);
      }
    }

    // Complete any pending board+bench star-ups bought during combat, then settle economy & history
    const postCombatStarUps: Record<string, string[]> = {};
    for (const p of aliveBefore) {
      const rec = roundOutcomes.get(p.playerId);
      if (p.alive) {
        const ups = tryAutoStarUp(p);
        if (ups.length > 0) {
          postCombatStarUps[p.playerId] = ups.map((u) => {
            const name = CHAMPION_BY_ID[u.championId]?.name ?? u.championId;
            return `升星:${name}->${u.newStar}★`;
          });
          this.recomputePlayerTraits(p);
        }
      }
      if (p.alive && rec) {
        settleRoundEconomy(p, {
          stage: this.stage,
          roundInStage: this.roundInStage,
          roundKey: this.roundKey,
          roundType,
          combatOutcome: rec.outcome,
        });
      }
      if (rec) {
        p.history.push({
          stage: this.stage,
          roundInStage: this.roundInStage,
          roundKey: this.roundKey,
          roundType,
          opponentId: rec.opponentId,
          opponentName: rec.opponentName,
          isGhost: rec.isGhost,
          result: rec.outcome,
          damageTaken: rec.damageTaken,
          damageDealt: rec.damageDealt,
          hpAfter: p.hp,
          goldAfter: p.gold,
          levelAfter: p.level,
        });
      }
    }

    // Check victory condition (<= 1 alive player OR hard stage cap)
    const survivors = this.getAlivePlayers();
    if (survivors.length <= 1 || this.stage >= SEASON1_RULES.combat.maxStagesHardCap) {
      if (survivors.length === 1) {
        survivors[0].placement = 1;
      } else if (survivors.length > 1) {
        survivors.sort(rank);
        for (let i = 0; i < survivors.length; i++) {
          survivors[i].placement = i + 1;
        }
      }
      this.phase = 'finished';
      this.recordRoundHash();
      return {
        roundIndex: this.roundIndex,
        stage: this.stage,
        roundInStage: this.roundInStage,
        roundKey: this.roundKey,
        roundType,
        pairings,
        eliminatedPlayerIds: newlyEliminated.map((e) => e.playerId),
        stateHashAfter: this.computeStateHash(),
        postCombatStarUps,
      };
    }

    const finishedRoundIndex = this.roundIndex;
    const finishedStage = this.stage;
    const finishedRoundInStage = this.roundInStage;
    const finishedRoundKey = this.roundKey;

    this.advanceToNextRound();

    return {
      roundIndex: finishedRoundIndex,
      stage: finishedStage,
      roundInStage: finishedRoundInStage,
      roundKey: finishedRoundKey,
      roundType,
      pairings,
      eliminatedPlayerIds: newlyEliminated.map((e) => e.playerId),
      stateHashAfter: this.computeStateHash(),
      postCombatStarUps,
    };
  }

  /**
   * Convenience atomic combat resolution (used by headless simulator, tournaments & AI Arena).
   * Executes beginCombatPhase() + finishCombatPhase() back-to-back with 100% bit-exact RNG parity.
   */
  resolveCombatPhase(): RoundCombatSummary {
    this.beginCombatPhase();
    return this.finishCombatPhase();
  }

  private advanceToNextRound(): void {
    this.usedActions.clear();
    this.roundStreams.clear();
    this.roundIndex += 1;
    if (this.stage === 1) {
      if (this.roundInStage < SEASON1_RULES.pacing.stage1Rounds) {
        this.roundInStage += 1;
      } else {
        this.stage = 2;
        this.roundInStage = 1;
      }
    } else if (this.stage < SEASON1_RULES.pacing.finalShowdownStartStage) {
      if (this.roundInStage < SEASON1_RULES.pacing.roundsPerStage) {
        this.roundInStage += 1;
      } else {
        this.stage += 1;
        this.roundInStage = 1;
      }
    } else {
      // Final Showdown (Stage 7+): 5 PvP rounds per stage with escalating stage damage
      if (this.roundInStage < 5) {
        this.roundInStage += 1;
      } else {
        this.stage += 1;
        this.roundInStage = 1;
      }
    }

    const nextType = this.getRoundType();

    // Refresh unlocked shops in randomized order for strict seat fairness
    const shopOrder = this.stream('shopOrder').shuffle(this.getAlivePlayers());
    // Return all expiring offers before dealing. Only locked offers reserve copies.
    if (nextType !== 'auction') {
      for (const p of shopOrder) if (!p.shopLocked) this.pool.releaseShop(p.shop);
    }
    for (const p of shopOrder) {
      p.ready = false;
      if (nextType !== 'auction') {
        if (!p.shopLocked) {
          p.shop = this.pool.drawShop(p.level, this.stream('shop', p.seatIndex));
        } else {
          p.shopLocked = false;
        }
      }
    }

    if (nextType === 'auction') {
      this.auctionLots = generateAuctionLots(this.stage, this.pool, this.stream('auctionLots'));
      this.auctionVouchers = computeAuctionVouchers(this.players, this.stream('auctionVouchers'));
      this.pendingAuctionBids.clear();
      this.phase = 'auction';
    } else if (
      this.roundInStage === 1 &&
      SEASON1_RULES.pacing.augmentStages.includes(this.stage)
    ) {
      // Offer 3 distinct eligible augments to every alive player
      for (const p of this.getAlivePlayers()) {
        const eligible = AUGMENTS.filter((a) => isAugmentEligible(a, p, this.stage));
        const poolAugs = eligible.length >= 3 ? eligible : AUGMENTS.filter((a) => !p.augments.includes(a.id));
        const picked = this.stream('augmentChoices', p.seatIndex).shuffle(poolAugs).slice(0, 3).map((a) => a.id);
        p.pendingAugmentChoices = picked;
      }
      this.phase = 'augment_select';
    } else {
      this.phase = 'planning';
    }

    this.recordRoundHash();
  }

  private autoFillBoardIfNeeded(p: PlayerStateInternal): void {
    while (p.board.length < p.level && p.bench.length > 0) {
      // Prefer highest star, then highest cost
      p.bench.sort((a, b) => {
        if (b.star !== a.star) return b.star - a.star;
        const ca = CHAMPION_BY_ID[a.championId]?.cost ?? 1;
        const cb = CHAMPION_BY_ID[b.championId]?.cost ?? 1;
        return cb - ca;
      });
      const u = p.bench.shift()!;
      const def = CHAMPION_BY_ID[u.championId];
      const preferredRows = def && def.stats.range <= 1 ? [0, 1, 2, 3] : [3, 2, 1, 0];
      const colOrder = [3, 2, 4, 1, 5, 0, 6];
      let placed = false;
      for (const r of preferredRows) {
        for (const c of colOrder) {
          if (!p.board.some((b) => b.row === r && b.col === c)) {
            u.location = 'board';
            u.row = r;
            u.col = c;
            u.benchSlot = -1;
            p.board.push(u);
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed) {
        p.bench.unshift(u);
        break;
      }
    }
  }

  private rollPveLoot(won: boolean, rng: SeededRng): { items: string[]; gold: number } {
    const items: string[] = [];
    let gold = 0;
    if (this.stage === 1) {
      items.push(rng.pick(BASE_COMPONENTS).id);
      if (won) {
        gold = this.roundInStage === 3 ? 3 : 2;
      }
      return { items, gold };
    }
    // Stage 2-7 .. 6-7 PvE treasure wave
    items.push(rng.pick(BASE_COMPONENTS).id);
    if (won) {
      if (this.stage >= 4) {
        items.push(rng.pick(CRAFTED_ITEMS).id);
      } else {
        items.push(rng.pick(BASE_COMPONENTS).id);
      }
      if (this.stage === 3 || this.stage === 5) {
        items.push('item_remover');
      }
      gold = 3;
    }
    return { items, gold };
  }

  private buildPvpPairings(
    alive: PlayerStateInternal[]
  ): Array<{ p0: PlayerStateInternal; p1: PlayerStateInternal; isGhost: boolean }> {
    const shuffled = this.stream('pairing').shuffle(alive);
    const used = new Set<string>();
    const pairs: Array<{ p0: PlayerStateInternal; p1: PlayerStateInternal; isGhost: boolean }> = [];

    for (let i = 0; i < shuffled.length; i++) {
      const a = shuffled[i];
      if (used.has(a.playerId)) continue;
      const candidates = shuffled.filter((b) => b.playerId !== a.playerId && !used.has(b.playerId));
      if (candidates.length === 0) break;

      // Prefer opponents not faced recently
      candidates.sort((x, y) => {
        const ix = a.recentOpponents.lastIndexOf(x.playerId);
        const iy = a.recentOpponents.lastIndexOf(y.playerId);
        return ix - iy;
      });
      const b = candidates[0];
      used.add(a.playerId);
      used.add(b.playerId);
      pairs.push({ p0: a, p1: b, isGhost: false });
    }

    // Odd player count -> remaining player fights a Ghost board of a random alive opponent
    const leftover = shuffled.find((p) => !used.has(p.playerId));
    if (leftover && alive.length >= 2) {
      const others = alive.filter((p) => p.playerId !== leftover.playerId);
      const ghostOwner = this.stream('ghost').pick(others);
      pairs.push({ p0: leftover, p1: ghostOwner, isGhost: true });
    }

    return pairs;
  }

  /**
   * Apply Single-Match Permanent Growth STRICTLY for on-board non-summon units in PvP rounds:
   *  - 03 赤羽 (chiyu): +2 AD per 3 non-summon takedowns (max +40)
   *  - 14 苔卫 (taiwei): +20 MaxHP per survived PvP round (max +400)
   */
  private applyPermanentGrowthAfterPvp(player: PlayerStateInternal, result: CombatResult, team: 0 | 1): void {
    const cfg = SEASON1_RULES.permanentGrowth;
    for (const unit of player.board) {
      if (!unit.growth) continue;
      const stat = result.unitStats.find((s) => s.team === team && !s.isSummon && s.instanceId === unit.instanceId);
      if (!stat) continue;

      if (unit.growth.kind === 'chiyu_takedown_ad') {
        unit.growth.progress += stat.takedowns;
        const stacks = Math.floor(unit.growth.progress / cfg.chiyu.takedownsPerStack);
        unit.growth.bonusValue = Math.min(cfg.chiyu.maxBonusAd, stacks * cfg.chiyu.adPerStack);
      } else if (unit.growth.kind === 'taiwei_pvp_survive_hp') {
        if (stat.survived) {
          unit.growth.progress += 1;
          unit.growth.bonusValue = Math.min(cfg.taiwei.maxBonusHp, unit.growth.progress * cfg.taiwei.hpPerSurvivedPvp);
        }
      }
    }
  }
}
