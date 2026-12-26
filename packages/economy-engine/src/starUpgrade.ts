import type { PermanentGrowthState, PlayerStateInternal, UnitInstance } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import {
  BASE_COMPONENTS,
  CHAMPION_BY_ID,
  CRAFTED_ITEMS,
  EMBLEM_ITEMS,
  ITEM_BY_ID,
  SEASON1_RULES,
  combineComponents,
  isComponent,
  isConsumable,
} from '@arena/content';

export interface StarUpgradeEvent {
  championId: string;
  newStar: 2 | 3;
  survivorId: string;
  overflowItems: string[];
}

function mergeGrowthMax(units: UnitInstance[]): PermanentGrowthState | undefined {
  let best: PermanentGrowthState | undefined;
  for (const u of units) {
    if (!u.growth) continue;
    if (!best || u.growth.bonusValue > best.bonusValue || (u.growth.bonusValue === best.bonusValue && u.growth.progress > best.progress)) {
      best = { ...u.growth };
    }
  }
  return best;
}

/**
 * Automatically merge any 3 copies of the same champion & star (< 3) into a higher star.
 * Cascading (3x 1★ -> 2★ -> 3★). Guarantees:
 *  - Board copy takes priority as survivor over bench copy.
 *  - Equipment combines automatically when two components meet, overflow returns to itemsInventory (zero loss).
 *  - Permanent growth inherits MAX across merged copies (never summed -> prevents duping exploits).
 */
export function tryAutoStarUp(
  player: PlayerStateInternal,
  opts?: { benchOnly?: boolean }
): StarUpgradeEvent[] {
  const upgrades: StarUpgradeEvent[] = [];
  const maxItems = SEASON1_RULES.board.maxItemsPerUnit;
  const benchOnly = Boolean(opts?.benchOnly);

  let mergedAny = true;
  while (mergedAny) {
    mergedAny = false;
    const allUnits = benchOnly ? [...player.bench] : [...player.board, ...player.bench];
    const groups = new Map<string, UnitInstance[]>();
    for (const u of allUnits) {
      if (u.star >= 3) continue;
      const key = `${u.championId}:${u.star}`;
      const list = groups.get(key) ?? [];
      list.push(u);
      groups.set(key, list);
    }

    for (const group of groups.values()) {
      if (group.length < 3) continue;

      // Sort priority: board first, then more items, then higher permanent growth, then lowest row/benchSlot
      group.sort((a, b) => {
        if (a.location !== b.location) return a.location === 'board' ? -1 : 1;
        if (a.items.length !== b.items.length) return b.items.length - a.items.length;
        const ga = a.growth?.bonusValue ?? 0;
        const gb = b.growth?.bonusValue ?? 0;
        if (ga !== gb) return gb - ga;
        return a.location === 'board' ? a.row - b.row || a.col - b.col : a.benchSlot - b.benchSlot;
      });

      const chosen = group.slice(0, 3);
      const survivor = chosen[0];
      const consumedIds = new Set([chosen[1].instanceId, chosen[2].instanceId]);

      // Remove consumed units from board & bench
      player.board = player.board.filter((u) => !consumedIds.has(u.instanceId));
      player.bench = player.bench.filter((u) => !consumedIds.has(u.instanceId));

      // Combine & assign items cleanly: crafted/emblems first, then components (auto-crafting pairs!)
      const pooledItems: string[] = [...chosen[0].items, ...chosen[1].items, ...chosen[2].items];
      const nextItems: string[] = [];
      const overflow: string[] = [];

      // Prioritize crafted & emblems first, then components
      pooledItems.sort((a, b) => {
        const ka = ITEM_BY_ID[a]?.kind === 'component' ? 1 : 0;
        const kb = ITEM_BY_ID[b]?.kind === 'component' ? 1 : 0;
        return ka - kb;
      });

      const champDef = CHAMPION_BY_ID[survivor.championId];
      for (const iid of pooledItems) {
        const res = tryInsertItemIntoList(nextItems, iid, champDef?.faction, champDef?.classes ?? [], maxItems);
        if (!res) {
          overflow.push(iid);
        }
      }

      survivor.star = (survivor.star + 1) as 2 | 3;
      survivor.items = nextItems;
      survivor.growth = mergeGrowthMax(chosen);
      for (const ov of overflow) {
        player.itemsInventory.push(ov);
      }

      upgrades.push({
        championId: survivor.championId,
        newStar: survivor.star,
        survivorId: survivor.instanceId,
        overflowItems: overflow,
      });
      mergedAny = true;
      break; // Restart scan for cascading 2★ -> 3★
    }
  }

  return upgrades;
}

function tryInsertItemIntoList(
  items: string[],
  itemId: string,
  unitFaction: string | undefined,
  unitClasses: string[],
  maxItems: number
): boolean {
  const def = ITEM_BY_ID[itemId];
  if (!def || def.kind === 'consumable') return false;

  // Reject duplicate unique_per_unit items (emblems & phantom_gloves) or redundant emblem for a native trait
  if (def.grantsTrait) {
    if (unitFaction === def.grantsTrait || unitClasses.includes(def.grantsTrait)) return false;
  }
  if (def.stackRule === 'unique_per_unit' && items.includes(itemId)) return false;

  // If inserting a component and unit already holds a component, auto-combine them!
  if (isComponent(itemId)) {
    const existingCompIdx = items.findIndex((id) => isComponent(id));
    if (existingCompIdx >= 0) {
      const crafted = combineComponents(items[existingCompIdx], itemId);
      if (crafted) {
        items[existingCompIdx] = crafted.id;
        return true;
      }
    }
  }

  if (items.length >= maxItems) return false;
  items.push(itemId);
  return true;
}

/**
 * Equip an item from `player.itemsInventory[itemIndex]` onto a friendly unit (board or bench).
 * Auto-combines components into crafted items when pairing with an existing component on the unit.
 */
export function equipItemToUnit(
  player: PlayerStateInternal,
  itemIndex: number,
  targetInstanceId: string
): { ok: boolean; reason?: string; craftedId?: string } {
  if (itemIndex < 0 || itemIndex >= player.itemsInventory.length) {
    return { ok: false, reason: '无效装备索引' };
  }
  const itemId = player.itemsInventory[itemIndex];
  const def = ITEM_BY_ID[itemId];
  if (!def) return { ok: false, reason: '未知装备' };
  if (isConsumable(itemId)) return { ok: false, reason: '消耗品请使用 USE_CONSUMABLE' };

  const unit = [...player.board, ...player.bench].find((u) => u.instanceId === targetInstanceId);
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

  // Auto-combine with existing component on unit (even if unit already has 3 items!)
  if (isComponent(itemId)) {
    const compIdx = unit.items.findIndex((id) => isComponent(id));
    if (compIdx >= 0) {
      const crafted = combineComponents(unit.items[compIdx], itemId);
      if (crafted) {
        unit.items[compIdx] = crafted.id;
        player.itemsInventory.splice(itemIndex, 1);
        return { ok: true, craftedId: crafted.id };
      }
    }
  }

  if (unit.items.length >= SEASON1_RULES.board.maxItemsPerUnit) {
    return { ok: false, reason: '该棋子已满 3 件装备' };
  }

  unit.items.push(itemId);
  player.itemsInventory.splice(itemIndex, 1);
  return { ok: true };
}

/**
 * Combine two base components directly inside `player.itemsInventory` into their crafted item.
 */
export function combineInventoryItems(
  player: PlayerStateInternal,
  itemIndexA: number,
  itemIndexB: number
): { ok: boolean; reason?: string; craftedId?: string; craftedName?: string } {
  if (
    itemIndexA === itemIndexB ||
    itemIndexA < 0 ||
    itemIndexB < 0 ||
    itemIndexA >= player.itemsInventory.length ||
    itemIndexB >= player.itemsInventory.length
  ) {
    return { ok: false, reason: '无效装备合成索引' };
  }
  const idA = player.itemsInventory[itemIndexA];
  const idB = player.itemsInventory[itemIndexB];
  if (!isComponent(idA) || !isComponent(idB)) {
    return { ok: false, reason: '只有两件基础散件才能合成成装' };
  }
  const crafted = combineComponents(idA, idB);
  if (!crafted) return { ok: false, reason: '未找到对应合成配方' };

  const hi = Math.max(itemIndexA, itemIndexB);
  const lo = Math.min(itemIndexA, itemIndexB);
  player.itemsInventory.splice(hi, 1);
  player.itemsInventory.splice(lo, 1);
  player.itemsInventory.splice(lo, 0, crafted.id);
  return { ok: true, craftedId: crafted.id, craftedName: crafted.name };
}

/**
 * Use `item_remover` (return all equipped items to inventory) or `item_reforger` (unequip + reroll each item of same kind).
 */
export function useConsumableOnUnit(
  player: PlayerStateInternal,
  itemIndex: number,
  targetInstanceId: string,
  rng: SeededRng
): { ok: boolean; reason?: string } {
  if (itemIndex < 0 || itemIndex >= player.itemsInventory.length) {
    return { ok: false, reason: '无效消耗品索引' };
  }
  const itemId = player.itemsInventory[itemIndex];
  if (!isConsumable(itemId)) return { ok: false, reason: '该物品不是消耗品' };

  const unit = [...player.board, ...player.bench].find((u) => u.instanceId === targetInstanceId);
  if (!unit) return { ok: false, reason: '目标棋子不存在' };
  if (unit.items.length === 0) return { ok: false, reason: '目标棋子没有装备' };

  const removed = unit.items.splice(0, unit.items.length);
  player.itemsInventory.splice(itemIndex, 1);

  if (itemId === 'item_remover') {
    for (const r of removed) player.itemsInventory.push(r);
    return { ok: true };
  }

  if (itemId === 'item_reforger') {
    for (const r of removed) {
      const def = ITEM_BY_ID[r];
      if (!def) continue;
      if (def.kind === 'component') {
        const alts = BASE_COMPONENTS.filter((c) => c.id !== r);
        player.itemsInventory.push(rng.pick(alts).id);
      } else if (def.kind === 'crafted') {
        const alts = CRAFTED_ITEMS.filter((c) => c.id !== r);
        player.itemsInventory.push(rng.pick(alts).id);
      } else if (def.kind === 'emblem') {
        const alts = EMBLEM_ITEMS.filter((c) => c.id !== r);
        player.itemsInventory.push(rng.pick(alts).id);
      } else {
        player.itemsInventory.push(r);
      }
    }
    return { ok: true };
  }

  return { ok: false, reason: '未知消耗品' };
}
