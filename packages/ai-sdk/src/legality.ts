import type {
  ActionValidationResult,
  ConstructType,
  PlayerAction,
  PlayerObservation,
  UnitInstance,
} from '@arena/shared';
import {
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  SEASON1_RULES,
  combineComponents,
  isComponent,
  isConsumable,
} from '@arena/content';

export interface StarUpPreview {
  upgrades: boolean;
  targetStar: 2 | 3 | null;
  mergesTo2: boolean;
  mergesTo3: boolean;
  /** Net change to bench occupancy if buying 1 new copy into bench (negative = frees bench space!). */
  benchDelta: number;
  /** Number of 1★ copies currently owned in the eligible merge scope (bench-only during combat, board+bench in planning). */
  owned1StarInScope: number;
  /** Number of 2★ copies currently owned in the eligible merge scope. */
  owned2StarInScope: number;
}

/**
 * Pure observation-only star-up simulator matching MatchEngine + starUpgrade.ts rules 1:1.
 * Uses ZERO hidden information. Identical for built-in and external ArenaBot v1 agents.
 */
export function wouldStarUp(
  obs: PlayerObservation,
  championId: string,
  extra1StarCopies = 1
): StarUpPreview {
  const inCombat = obs.phase === 'combat';
  const scopeUnits: readonly UnitInstance[] = inCombat
    ? obs.self.bench
    : [...obs.self.board, ...obs.self.bench];

  const board1 = inCombat ? 0 : obs.self.board.filter((u) => u.championId === championId && u.star === 1).length;
  const bench1 = obs.self.bench.filter((u) => u.championId === championId && u.star === 1).length;
  const board2 = inCombat ? 0 : obs.self.board.filter((u) => u.championId === championId && u.star === 2).length;
  const bench2 = obs.self.bench.filter((u) => u.championId === championId && u.star === 2).length;

  const owned1 = scopeUnits.filter((u) => u.championId === championId && u.star === 1).length;
  const owned2 = scopeUnits.filter((u) => u.championId === championId && u.star === 2).length;

  let cur1 = owned1 + extra1StarCopies;
  let cur2 = owned2;
  let b1 = bench1 + extra1StarCopies;
  let b2 = bench2;
  let bd1 = board1;
  let bd2 = board2;

  let mergesTo2 = false;
  let mergesTo3 = false;

  while (cur1 >= 3) {
    mergesTo2 = true;
    cur1 -= 3;
    cur2 += 1;
    // Board copy survives if any board 1★ participates; else 1 bench copy survives
    if (bd1 > 0) {
      const consumedBoard = Math.min(bd1, 3);
      const consumedBench = 3 - consumedBoard;
      bd1 -= consumedBoard;
      b1 -= consumedBench;
      bd2 += 1;
    } else {
      b1 -= 3;
      b2 += 1;
    }
  }

  while (cur2 >= 3) {
    mergesTo3 = true;
    cur2 -= 3;
    if (bd2 > 0) {
      const consumedBoard = Math.min(bd2, 3);
      const consumedBench = 3 - consumedBoard;
      bd2 -= consumedBoard;
      b2 -= consumedBench;
    } else {
      b2 -= 3;
      // 3★ survivor stays on bench -> +1 bench unit
      b2 += 1;
    }
  }

  const benchBefore = bench1 + bench2;
  const benchAfter = b1 + b2;
  const upgrades = mergesTo2 || mergesTo3;

  return {
    upgrades,
    targetStar: mergesTo3 ? 3 : mergesTo2 ? 2 : null,
    mergesTo2,
    mergesTo3,
    benchDelta: benchAfter - benchBefore,
    owned1StarInScope: owned1,
    owned2StarInScope: owned2,
  };
}

export function findFreeBenchSlotFromObs(obs: PlayerObservation): number {
  const used = new Set(obs.self.bench.map((u) => u.benchSlot));
  for (let i = 0; i < SEASON1_RULES.board.benchSize; i++) {
    if (!used.has(i)) return i;
  }
  return -1;
}

function checkPhaseLock(obs: PlayerObservation, action: PlayerAction): ActionValidationResult | null {
  if (!obs.self.alive) return { ok: false, reason: '玩家已淘汰' };
  if (obs.phase === 'finished') return { ok: false, reason: '对局已结束' };
  if (obs.phase === 'auction') {
    if (action.type !== 'SUBMIT_AUCTION_BID' && action.type !== 'SET_READY') {
      return { ok: false, reason: '拍卖阶段冻结一切非竞价的金币与棋盘操作' };
    }
  }
  if (obs.phase === 'augment_select' && obs.self.pendingAugmentChoices && action.type !== 'CHOOSE_AUGMENT') {
    return { ok: false, reason: '请先选择强化符文' };
  }
  if (obs.phase === 'combat') {
    const isBench = (uid: string) => obs.self.bench.some((u) => u.instanceId === uid);
    const allowedInCombat =
      action.type === 'BUY_SHOP' ||
      action.type === 'REFRESH_SHOP' ||
      action.type === 'BUY_XP' ||
      action.type === 'TOGGLE_LOCK_SHOP' ||
      action.type === 'COMBINE_ITEMS' ||
      action.type === 'SET_READY' ||
      (action.type === 'SELL_UNIT' && isBench(action.instanceId)) ||
      (action.type === 'MOVE_TO_BENCH' && isBench(action.instanceId)) ||
      ((action.type === 'EQUIP_ITEM' || action.type === 'USE_CONSUMABLE') && isBench(action.targetInstanceId));
    if (!allowedInCombat) {
      return { ok: false, reason: '战斗中暂不可调整场上参战棋子' };
    }
  }
  return null;
}

export function canBuyShopSlot(obs: PlayerObservation, slotIndex: number): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'BUY_SHOP', slotIndex });
  if (lock) return lock;
  const slot = obs.self.shop[slotIndex];
  if (!slot || slot.purchased || !slot.championId) return { ok: false, reason: '商店槽位为空或已购买' };
  if (obs.self.gold < slot.cost) return { ok: false, reason: '金币不足' };
  const freeSlot = findFreeBenchSlotFromObs(obs);
  const starInfo = wouldStarUp(obs, slot.championId, 1);
  if (freeSlot === -1 && !starInfo.upgrades) {
    return { ok: false, reason: obs.phase === 'combat' ? '战斗中备战席已满（需空位或备战席已有2张同卡）' : '备战席已满' };
  }
  return { ok: true };
}

export function canRefreshShop(obs: PlayerObservation): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'REFRESH_SHOP' });
  if (lock) return lock;
  if (obs.self.gold < obs.self.refreshCost) return { ok: false, reason: '金币不足以刷新商店' };
  return { ok: true };
}

export function canBuyXp(obs: PlayerObservation): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'BUY_XP' });
  if (lock) return lock;
  if (obs.self.level >= SEASON1_RULES.playerDefaults.maxLevel) return { ok: false, reason: '已达最高人口等级' };
  if (obs.self.gold < SEASON1_RULES.economy.buyXpCost) return { ok: false, reason: '金币不足以购买经验' };
  return { ok: true };
}

export function canSellUnit(obs: PlayerObservation, instanceId: string): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'SELL_UNIT', instanceId });
  if (lock) return lock;
  const exists =
    obs.self.board.some((u) => u.instanceId === instanceId) ||
    obs.self.bench.some((u) => u.instanceId === instanceId);
  if (!exists) return { ok: false, reason: '未找到要出售的棋子' };
  return { ok: true };
}

export function canMoveToBoard(
  obs: PlayerObservation,
  instanceId: string,
  row: number,
  col: number
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'MOVE_TO_BOARD', instanceId, row, col });
  if (lock) return lock;
  if (row < 0 || row >= SEASON1_RULES.board.playerRows || col < 0 || col >= SEASON1_RULES.board.cols) {
    return { ok: false, reason: '棋盘坐标越界' };
  }
  const fromBoard = obs.self.board.find((u) => u.instanceId === instanceId);
  const fromBench = obs.self.bench.find((u) => u.instanceId === instanceId);
  if (!fromBoard && !fromBench) return { ok: false, reason: '棋子不存在' };
  if (fromBoard) return { ok: true };
  const occupant = obs.self.board.find((u) => u.row === row && u.col === col);
  if (occupant) return { ok: true }; // bench-to-occupied-hex swaps cleanly without increasing board count
  if (obs.self.board.length >= obs.self.level) {
    return { ok: false, reason: `当前人口上限为 ${obs.self.level}，无法继续上阵` };
  }
  return { ok: true };
}

export function canMoveToBench(
  obs: PlayerObservation,
  instanceId: string,
  benchSlot?: number
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'MOVE_TO_BENCH', instanceId, benchSlot });
  if (lock) return lock;
  const fromBoard = obs.self.board.find((u) => u.instanceId === instanceId);
  const fromBench = obs.self.bench.find((u) => u.instanceId === instanceId);
  if (!fromBoard && !fromBench) return { ok: false, reason: '棋子不存在' };

  const desiredSlot =
    benchSlot !== undefined && benchSlot >= 0 && benchSlot < SEASON1_RULES.board.benchSize
      ? benchSlot
      : findFreeBenchSlotFromObs(obs);

  if (fromBench) {
    return desiredSlot >= 0 ? { ok: true } : { ok: false, reason: '无效备战席槽位' };
  }
  const occ = obs.self.bench.find((u) => u.benchSlot === desiredSlot);
  if (occ) return { ok: true }; // swaps with bench occupant
  if (desiredSlot < 0) return { ok: false, reason: '备战席已满' };
  return { ok: true };
}

export function canSwapUnits(
  obs: PlayerObservation,
  instanceIdA: string,
  instanceIdB: string
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'SWAP_UNITS', instanceIdA, instanceIdB });
  if (lock) return lock;
  if (instanceIdA === instanceIdB) return { ok: false, reason: '无效交换目标' };
  const all = [...obs.self.board, ...obs.self.bench];
  const a = all.find((u) => u.instanceId === instanceIdA);
  const b = all.find((u) => u.instanceId === instanceIdB);
  if (!a || !b) return { ok: false, reason: '无效交换目标' };
  return { ok: true };
}

export function canEquipItem(
  obs: PlayerObservation,
  itemIndex: number,
  targetInstanceId: string
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'EQUIP_ITEM', itemIndex, targetInstanceId });
  if (lock) return lock;
  if (itemIndex < 0 || itemIndex >= obs.self.itemsInventory.length) return { ok: false, reason: '无效装备索引' };
  const itemId = obs.self.itemsInventory[itemIndex];
  const def = ITEM_BY_ID[itemId];
  if (!def) return { ok: false, reason: '未知装备' };
  if (isConsumable(itemId)) return { ok: false, reason: '消耗品请使用 USE_CONSUMABLE' };
  const unit = [...obs.self.board, ...obs.self.bench].find((u) => u.instanceId === targetInstanceId);
  if (!unit) return { ok: false, reason: '目标棋子不存在' };
  const champDef = CHAMPION_BY_ID[unit.championId];
  if (def.grantsTrait) {
    if (champDef && (champDef.faction === def.grantsTrait || champDef.classes.includes(def.grantsTrait as any))) {
      return { ok: false, reason: '该棋子已拥有此羁绊，无法装备同类纹章' };
    }
  }
  if (def.stackRule === 'unique_per_unit' && unit.items.includes(itemId)) {
    return { ok: false, reason: '同一棋子不可重复装备该唯一装备' };
  }
  if (isComponent(itemId)) {
    const compIdx = unit.items.findIndex((id) => isComponent(id));
    if (compIdx >= 0 && combineComponents(unit.items[compIdx], itemId)) {
      return { ok: true };
    }
  }
  if (unit.items.length >= SEASON1_RULES.board.maxItemsPerUnit) {
    return { ok: false, reason: '该棋子已满 3 件装备' };
  }
  return { ok: true };
}

export function canCombineItems(
  obs: PlayerObservation,
  itemIndexA: number,
  itemIndexB: number
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'COMBINE_ITEMS', itemIndexA, itemIndexB });
  if (lock) return lock;
  if (
    itemIndexA === itemIndexB ||
    itemIndexA < 0 ||
    itemIndexB < 0 ||
    itemIndexA >= obs.self.itemsInventory.length ||
    itemIndexB >= obs.self.itemsInventory.length
  ) {
    return { ok: false, reason: '无效装备合成索引' };
  }
  const idA = obs.self.itemsInventory[itemIndexA];
  const idB = obs.self.itemsInventory[itemIndexB];
  if (!isComponent(idA) || !isComponent(idB)) return { ok: false, reason: '只有两件基础散件才能合成成装' };
  if (!combineComponents(idA, idB)) return { ok: false, reason: '未找到对应合成配方' };
  return { ok: true };
}

export function canUseConsumable(
  obs: PlayerObservation,
  itemIndex: number,
  targetInstanceId: string
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'USE_CONSUMABLE', itemIndex, targetInstanceId });
  if (lock) return lock;
  if (itemIndex < 0 || itemIndex >= obs.self.itemsInventory.length) return { ok: false, reason: '无效消耗品索引' };
  const itemId = obs.self.itemsInventory[itemIndex];
  if (!isConsumable(itemId)) return { ok: false, reason: '该物品不是消耗品' };
  const unit = [...obs.self.board, ...obs.self.bench].find((u) => u.instanceId === targetInstanceId);
  if (!unit) return { ok: false, reason: '目标棋子不存在' };
  if (unit.items.length === 0) return { ok: false, reason: '目标棋子没有装备' };
  return { ok: true };
}

export function canSetConstruct(
  obs: PlayerObservation,
  constructType: ConstructType,
  row: number,
  col: number
): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'SET_CONSTRUCT', constructType, row, col });
  if (lock) return lock;
  if (!['heavy_bastion', 'auto_turret', 'energy_nexus'].includes(constructType)) {
    return { ok: false, reason: '无效造物类型' };
  }
  return { ok: true };
}

export function canRedeemMerchant(obs: PlayerObservation, tier: number): ActionValidationResult {
  const lock = checkPhaseLock(obs, { type: 'REDEEM_MERCHANT', tier });
  if (lock) return lock;
  const cfg = SEASON1_RULES.merchantRewards.find((r) => r.tier === tier);
  if (!cfg) return { ok: false, reason: `无效商会兑换档位 ${tier}` };
  if (obs.self.merchantCargo < cfg.costCargo) {
    return { ok: false, reason: `货物不足（需要 ${cfg.costCargo}，当前 ${obs.self.merchantCargo}）` };
  }
  return { ok: true };
}

export function isActionLegal(obs: PlayerObservation, action: PlayerAction): ActionValidationResult {
  switch (action.type) {
    case 'BUY_SHOP':
      return canBuyShopSlot(obs, action.slotIndex);
    case 'REFRESH_SHOP':
      return canRefreshShop(obs);
    case 'TOGGLE_LOCK_SHOP':
      return checkPhaseLock(obs, action) ?? { ok: true };
    case 'BUY_XP':
      return canBuyXp(obs);
    case 'SELL_UNIT':
      return canSellUnit(obs, action.instanceId);
    case 'MOVE_TO_BOARD':
      return canMoveToBoard(obs, action.instanceId, action.row, action.col);
    case 'MOVE_TO_BENCH':
      return canMoveToBench(obs, action.instanceId, action.benchSlot);
    case 'SWAP_UNITS':
      return canSwapUnits(obs, action.instanceIdA, action.instanceIdB);
    case 'EQUIP_ITEM':
      return canEquipItem(obs, action.itemIndex, action.targetInstanceId);
    case 'COMBINE_ITEMS':
      return canCombineItems(obs, action.itemIndexA, action.itemIndexB);
    case 'USE_CONSUMABLE':
      return canUseConsumable(obs, action.itemIndex, action.targetInstanceId);
    case 'SET_CONSTRUCT':
      return canSetConstruct(obs, action.constructType, action.row, action.col);
    case 'REDEEM_MERCHANT':
      return canRedeemMerchant(obs, action.tier);
    case 'CHOOSE_AUGMENT': {
      const lock = checkPhaseLock(obs, action);
      if (lock) return lock;
      if (!obs.self.pendingAugmentChoices?.includes(action.augmentId)) {
        return { ok: false, reason: '强化符文不在候选中' };
      }
      return { ok: true };
    }
    case 'SUBMIT_AUCTION_BID': {
      if (obs.phase !== 'auction' || !obs.auctionLots) return { ok: false, reason: '当前不在公共拍卖阶段' };
      if (action.lotIndex !== null) {
        if (action.lotIndex < 0 || action.lotIndex >= obs.auctionLots.length) return { ok: false, reason: '无效拍品编号' };
        const voucher = obs.auctionVouchers?.[obs.self.playerId] ?? 0;
        const maxBudget = obs.self.gold + voucher;
        const amt = Math.floor(action.amount);
        if (amt < 0 || amt > maxBudget) return { ok: false, reason: `出价超出可用预算 (0..${maxBudget}g)` };
      }
      return { ok: true };
    }
    case 'SET_READY':
      return checkPhaseLock(obs, action) ?? { ok: true };
  }
}

export interface LegalActionsSummary {
  buyableShopSlots: number[];
  starUpShopSlots: number[];
  canRefresh: boolean;
  canBuyXp: boolean;
  freeBenchSlot: number;
  boardFreeCapacity: number;
  sellableUnitIds: string[];
  deployableBenchUnitIds: string[];
  benchableBoardUnitIds: string[];
  redeemableMerchantTiers: number[];
}

export function getLegalActions(obs: PlayerObservation): LegalActionsSummary {
  const buyableShopSlots: number[] = [];
  const starUpShopSlots: number[] = [];
  for (const s of obs.self.shop) {
    if (canBuyShopSlot(obs, s.slotIndex).ok) {
      buyableShopSlots.push(s.slotIndex);
      if (s.championId && wouldStarUp(obs, s.championId, 1).upgrades) {
        starUpShopSlots.push(s.slotIndex);
      }
    }
  }
  const freeBenchSlot = findFreeBenchSlotFromObs(obs);
  const boardFreeCapacity = Math.max(0, obs.self.level - obs.self.board.length);
  const allUnits = [...obs.self.board, ...obs.self.bench];
  const sellableUnitIds = allUnits.filter((u) => canSellUnit(obs, u.instanceId).ok).map((u) => u.instanceId);
  const deployableBenchUnitIds =
    obs.phase === 'planning' && boardFreeCapacity > 0 ? obs.self.bench.map((u) => u.instanceId) : [];
  const benchableBoardUnitIds =
    obs.phase === 'planning' && freeBenchSlot >= 0 ? obs.self.board.map((u) => u.instanceId) : [];
  const redeemableMerchantTiers = SEASON1_RULES.merchantRewards
    .filter((r) => canRedeemMerchant(obs, r.tier).ok)
    .map((r) => r.tier);

  return {
    buyableShopSlots,
    starUpShopSlots,
    canRefresh: canRefreshShop(obs).ok,
    canBuyXp: canBuyXp(obs).ok,
    freeBenchSlot,
    boardFreeCapacity,
    sellableUnitIds,
    deployableBenchUnitIds,
    benchableBoardUnitIds,
    redeemableMerchantTiers,
  };
}
