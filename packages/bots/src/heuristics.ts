import type { ConstructType, PlayerObservation, TraitId, UnitInstance } from '@arena/shared';
import {
  AUGMENT_BY_ID,
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  SEASON1_RULES,
  combineComponents,
  getActiveBreakpoint,
  isComponent,
  isConsumable,
} from '@arena/content';
import { computeBoardTraits, simulateCombat } from '@arena/combat-engine';
import type { BotActionRunner } from '@arena/ai-sdk';

export interface BotStyleProfile {
  /** Target gold floor before rolling/leveling aggressively (typically 30..60). */
  interestFloor: number;
  /** Desired level by stage (index = stage 1..7). */
  levelTargets: Record<number, number>;
  /** Rolling aggression weight (0..1). */
  rollAggression: number;
  /** Preference for chasing 3-star 1-2 cost units (0..1). */
  lowCostThreeStarBias: number;
  /** Preference for 4-5 cost high-tier units (0..1). */
  highCostBias: number;
  /** Synergy / trait web weight multiplier. */
  traitWeight: number;
  /** Auction bidding aggressiveness (0..1.5). */
  auctionAggression: number;
  /** Save gold ahead of X-4 auction rounds. */
  saveForAuction: boolean;
  /** Early item slam urgency (0..1). */
  itemSlamUrgency: number;
  /** Whether to scout opponents & run micro-rollouts for final positioning/board swaps. */
  useCombatRolloutScouting: boolean;
  /** Preferred augment categories. */
  augmentBias: { economy: number; combat: number; trait_build: number };
  /** Merchant cargo cashout target (4..36). */
  merchantTargetCargo: number;
}

export function scoreBoard(
  board: readonly UnitInstance[],
  augments: readonly string[],
  profile: BotStyleProfile
): number {
  if (board.length === 0) return 0;
  let score = 0;

  let tankCount = 0;
  let carryCount = 0;

  for (const u of board) {
    const def = CHAMPION_BY_ID[u.championId];
    if (!def) continue;
    const starMult = u.star === 1 ? 1.0 : u.star === 2 ? 2.15 : 4.2;
    const costPower = (0.85 + def.cost * 0.42) * (def.cost >= 4 ? 1 + profile.highCostBias * 0.25 : 1);
    let unitScore = 10 * starMult * costPower;

    // Permanent growth value
    if (u.growth && u.growth.bonusValue > 0) {
      unitScore += u.growth.kind === 'chiyu_takedown_ad' ? u.growth.bonusValue * 0.8 : u.growth.bonusValue * 0.09;
    }

    // Items value (synergizing crafted items with role)
    for (const iid of u.items) {
      const it = ITEM_BY_ID[iid];
      if (!it) continue;
      unitScore += it.kind === 'crafted' ? 8.5 : it.kind === 'emblem' ? 7.0 : 3.2;
    }

    if (def.role === 'tank' || def.role === 'melee_fighter') tankCount++;
    if (def.role === 'ranged_carry' || def.role === 'caster' || def.role === 'assassin' || def.role === 'melee_fighter') {
      carryCount++;
    }

    if (augments.includes('aug_low_cost_miracle') && def.cost <= 2 && u.star === 3) {
      unitScore *= 1.35;
    }
    score += unitScore;
  }

  // Frontline / backline composition balance bonus
  if (tankCount >= 1 && carryCount >= 1) score += 8;
  if (tankCount >= 2 && board.length >= 5) score += 6;

  // Trait breakpoint scoring
  const traits = computeBoardTraits(board);
  let activeCount = 0;
  for (const [tid, count] of Object.entries(traits)) {
    const bp = getActiveBreakpoint(tid as TraitId, count);
    if (bp) {
      activeCount++;
      const tierPower = bp.count * bp.count * 1.45;
      score += tierPower * profile.traitWeight;
    } else if (count >= 1) {
      score += 0.6 * profile.traitWeight;
    }
  }
  if (augments.includes('aug_united_banners')) {
    score += activeCount * 7.5;
  }

  return score;
}

export function scoreShopCandidate(
  championId: string,
  obs: PlayerObservation,
  profile: BotStyleProfile
): number {
  const def = CHAMPION_BY_ID[championId];
  if (!def) return -999;

  const owned = [...obs.self.board, ...obs.self.bench];
  const copies1 = owned.filter((u) => u.championId === championId && u.star === 1).length;
  const copies2 = owned.filter((u) => u.championId === championId && u.star === 2).length;
  const has3 = owned.some((u) => u.championId === championId && u.star === 3);
  if (has3) return -100; // Already 3-star!

  let score = def.cost * 3.5;

  // Massive priority for completing a 2★ or 3★ upgrade!
  if (copies1 === 2 && copies2 === 2) score += 110; // Instant 3★!!
  else if (copies1 === 2) score += 52 + def.cost * 5; // Instant 2★!
  else if (copies1 === 1) score += 16 + (def.cost <= 2 ? profile.lowCostThreeStarBias * 22 : 5);
  else if (copies2 >= 1 && def.cost <= 2) score += 14 + profile.lowCostThreeStarBias * 34;
  else if (copies2 >= 1 && def.cost >= 3) score += 10 + profile.highCostBias * 14;

  // Trait synergy with current board
  const traits = obs.self.activeTraits;
  const facCnt = traits[def.faction] ?? 0;
  if (facCnt > 0) {
    const curBp = getActiveBreakpoint(def.faction, facCnt);
    const nxtBp = getActiveBreakpoint(def.faction, facCnt + 1);
    score += nxtBp && nxtBp.count > (curBp?.count ?? 0) ? 24 * profile.traitWeight : 8 * profile.traitWeight;
  }
  for (const cls of def.classes) {
    const cCnt = traits[cls] ?? 0;
    if (cCnt > 0) {
      const curBp = getActiveBreakpoint(cls, cCnt);
      const nxtBp = getActiveBreakpoint(cls, cCnt + 1);
      score += nxtBp && nxtBp.count > (curBp?.count ?? 0) ? 18 * profile.traitWeight : 6 * profile.traitWeight;
    }
  }

  // Stage-based cost curve affinity
  if (obs.stage <= 2 && def.cost <= 2) score += 8;
  if (obs.stage >= 4 && def.cost >= 4) score += 14 + profile.highCostBias * 18;
  if (obs.stage >= 4 && def.cost === 1 && copies1 === 0 && copies2 === 0) score -= 14;
  // Rerollers stay laser-focused on 1-2 cost pairs during Stage 2-4 instead of cluttering bench with 1-copy 3-4 costs
  if (profile.lowCostThreeStarBias >= 0.75 && obs.stage <= 4 && def.cost >= 3 && copies1 === 0 && copies2 === 0) {
    score -= 10;
  }

  // Permanent growth units love being picked early (especially by Star Chaser)
  if (def.permanentGrowth && obs.stage <= 3) {
    score += 10 + profile.lowCostThreeStarBias * 14;
  }

  return score;
}

export function selectOptimalBoardAndPositions(
  runner: BotActionRunner,
  profile: BotStyleProfile
): void {
  const obs = runner.getObservation();
  const level = obs.self.level;
  const allUnits = [...obs.self.board, ...obs.self.bench];
  if (allUnits.length === 0) return;

  // Greedy + 1-swap optimization to pick the strongest `min(level, allUnits.length)` board
  const targetSize = Math.min(level, allUnits.length);

  // Start with current board (trimmed if somehow > targetSize) or highest individual scorers
  const byIndividual = [...allUnits].sort((a, b) => {
    const da = CHAMPION_BY_ID[a.championId];
    const db = CHAMPION_BY_ID[b.championId];
    const sa = a.star * 10 + (da?.cost ?? 1) * 3 + a.items.length * 4;
    const sb = b.star * 10 + (db?.cost ?? 1) * 3 + b.items.length * 4;
    return sb - sa;
  });

  let bestTeam = byIndividual.slice(0, targetSize);
  let bestScore = scoreBoard(bestTeam, obs.self.augments, profile);

  // Also test starting from current board filled with best bench units
  if (obs.self.board.length > 0 && obs.self.board.length <= targetSize) {
    const curIds = new Set(obs.self.board.map((u) => u.instanceId));
    const fill = byIndividual.filter((u) => !curIds.has(u.instanceId)).slice(0, targetSize - obs.self.board.length);
    const curCandidate = [...obs.self.board, ...fill];
    const curScore = scoreBoard(curCandidate, obs.self.augments, profile);
    if (curScore > bestScore) {
      bestTeam = curCandidate;
      bestScore = curScore;
    }
  }

  // Local 1-swap improvement between chosen board & bench
  const chosenIds = new Set(bestTeam.map((u) => u.instanceId));
  let improved = true;
  let iter = 0;
  while (improved && iter < 6) {
    improved = false;
    iter++;
    const benched = allUnits.filter((u) => !chosenIds.has(u.instanceId));
    for (let bi = 0; bi < bestTeam.length; bi++) {
      for (const cand of benched) {
        const trial = bestTeam.slice();
        trial[bi] = cand;
        const sc = scoreBoard(trial, obs.self.augments, profile);
        if (sc > bestScore + 0.5) {
          chosenIds.delete(bestTeam[bi].instanceId);
          chosenIds.add(cand.instanceId);
          bestTeam = trial;
          bestScore = sc;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  // Optional Tactician micro-rollout against strongest alive opponent's public board when comparing top swap!
  if (profile.useCombatRolloutScouting && obs.stage >= 3 && obs.self.bench.length > 0) {
    const strongOpp = obs.opponents
      .filter((o) => o.alive && o.board.length > 0)
      .sort((a, b) => b.hp - a.hp)[0];
    if (strongOpp) {
      const benched = allUnits
        .filter((u) => !chosenIds.has(u.instanceId))
        .sort((a, b) => b.star - a.star || (CHAMPION_BY_ID[b.championId]?.cost ?? 1) - (CHAMPION_BY_ID[a.championId]?.cost ?? 1))
        .slice(0, 2);
      if (benched.length > 0 && bestTeam.length > 0) {
        const weakestIdx = bestTeam.reduce(
          (minI, u, i, arr) =>
            u.star * 10 + (CHAMPION_BY_ID[u.championId]?.cost ?? 1) <
            arr[minI].star * 10 + (CHAMPION_BY_ID[arr[minI].championId]?.cost ?? 1)
              ? i
              : minI,
          0
        );
        const evalTeam = (team: UnitInstance[]) => {
          const positioned = assignRolesToHexes(team, obs);
          const r = simulateCombat(
            { playerId: obs.self.playerId, playerHp: obs.self.hp, units: positioned, augments: obs.self.augments, constructChoice: obs.self.constructChoice },
            { playerId: strongOpp.playerId, playerHp: strongOpp.hp, units: strongOpp.board, augments: strongOpp.augments, constructChoice: strongOpp.constructChoice },
            { seed: obs.roundIndex * 131 + obs.self.seatIndex * 17, stage: obs.stage, recordEvents: false }
          );
          return (r.winner === 0 ? 100 : 0) + r.survivingTeam0 * 15 - r.survivingTeam1 * 15;
        };
        const baseVal = evalTeam(bestTeam);
        for (const cand of benched) {
          const trial = bestTeam.slice();
          trial[weakestIdx] = cand;
          if (evalTeam(trial) > baseVal + 10) {
            bestTeam = trial;
            break;
          }
        }
      }
    }
  }

  // Compute desired coordinates for `bestTeam`
  const desiredCoords = assignRolesToHexes(bestTeam, obs);
  const wantOnBoard = new Set(desiredCoords.map((u) => u.instanceId));

  // Step 1: Move unwanted board units to bench first (freeing board slots)
  let curObs = runner.getObservation();
  for (const bu of curObs.self.board) {
    if (!wantOnBoard.has(bu.instanceId) && runner.actionsRemaining() > 2) {
      runner.act({ type: 'MOVE_TO_BENCH', instanceId: bu.instanceId });
    }
  }

  // Step 2: Place / reposition desired units on board
  for (const target of desiredCoords) {
    if (runner.actionsRemaining() <= 1) break;
    curObs = runner.getObservation();
    const existing = curObs.self.board.find((u) => u.instanceId === target.instanceId);
    if (existing && existing.row === target.row && existing.col === target.col) continue;
    runner.act({
      type: 'MOVE_TO_BOARD',
      instanceId: target.instanceId,
      row: target.row,
      col: target.col,
    });
  }
}

export function assignRolesToHexes(team: readonly UnitInstance[], obs: PlayerObservation): UnitInstance[] {
  const occupied = new Set<string>();
  const pickSlot = (rows: number[], cols: number[]): { row: number; col: number } => {
    for (const r of rows) {
      for (const c of cols) {
        const k = `${r},${c}`;
        if (!occupied.has(k)) {
          occupied.add(k);
          return { row: r, col: c };
        }
      }
    }
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 7; c++) {
        const k = `${r},${c}`;
        if (!occupied.has(k)) {
          occupied.add(k);
          return { row: r, col: c };
        }
      }
    }
    return { row: 0, col: 0 };
  };

  // Scout whether enemies run Shadowblade assassins -> protect main carry with corner bait!
  const enemyHasAssassins = obs.opponents.some(
    (o) => o.alive && (o.activeTraits.shadowblade ?? 0) >= 2
  );

  // Order units: tanks -> melee_fighters -> assassins -> ranged_carry/caster -> support
  const roleOrder: Record<string, number> = {
    tank: 0,
    melee_fighter: 1,
    assassin: 2,
    ranged_carry: 3,
    caster: 4,
    support: 5,
  };
  const sorted = [...team].sort((a, b) => {
    const da = CHAMPION_BY_ID[a.championId];
    const db = CHAMPION_BY_ID[b.championId];
    const ra = roleOrder[da?.role ?? 'melee_fighter'] ?? 2;
    const rb = roleOrder[db?.role ?? 'melee_fighter'] ?? 2;
    if (ra !== rb) return ra - rb;
    return b.star - a.star || (db?.cost ?? 1) - (da?.cost ?? 1);
  });

  const carrySideCols = obs.roundIndex % 2 === 0 ? [0, 6, 1, 5, 2, 4, 3] : [6, 0, 5, 1, 4, 2, 3];
  const centerCols = [3, 2, 4, 1, 5, 0, 6];

  return sorted.map((u) => {
    const def = CHAMPION_BY_ID[u.championId];
    const role = def?.role ?? 'melee_fighter';
    let pos: { row: number; col: number };
    if (role === 'tank') {
      pos = pickSlot([0, 1, 2, 3], centerCols);
    } else if (role === 'melee_fighter') {
      pos = pickSlot([0, 1, 2, 3], [2, 4, 1, 5, 3, 0, 6]);
    } else if (role === 'assassin') {
      pos = pickSlot([3, 2, 1, 0], [0, 6, 1, 5, 3, 2, 4]);
    } else if (role === 'support') {
      pos = pickSlot(enemyHasAssassins ? [3, 2, 1, 0] : [2, 3, 1, 0], enemyHasAssassins ? [6, 0, 5, 1, 3, 2, 4] : centerCols);
    } else {
      // Carry / caster: hide slightly inside if assassins present, else backline corners
      pos = pickSlot([3, 2, 1, 0], enemyHasAssassins ? [1, 5, 2, 4, 3, 0, 6] : carrySideCols);
    }
    return { ...u, location: 'board', row: pos.row, col: pos.col, benchSlot: -1 };
  });
}

function itemRoleFitScore(itemId: string, unit: UnitInstance): number {
  const it = ITEM_BY_ID[itemId];
  const champ = CHAMPION_BY_ID[unit.championId];
  if (!it || !champ) return 0;

  let score = unit.star * 4 + champ.cost * 2.2;
  if (it.grantsTrait) {
    if (champ.faction === it.grantsTrait || champ.classes.includes(it.grantsTrait as any)) return -1000;
    if (unit.items.includes(itemId)) return -1000;
    return score + 18;
  }

  const isTank = champ.role === 'tank';
  const isMelee = champ.role === 'melee_fighter' || champ.role === 'assassin';
  const isCaster = champ.role === 'caster' || champ.role === 'support';
  const isAdCarry = champ.role === 'ranged_carry' || champ.role === 'assassin' || champ.role === 'melee_fighter';

  if (it.meleeFocused && (isMelee || isTank)) score += 16;
  if ((it.stats.armor || it.stats.mr || (it.stats.hp && it.stats.hp >= 240)) && isTank) score += 15;
  if ((it.stats.ap || it.stats.startMana) && isCaster) score += 14;
  if ((it.stats.ad || it.stats.as || it.stats.critChance) && isAdCarry) score += 14;
  if (it.stats.omnivamp && isMelee) score += 10;

  // Prefer stacking up to 3 items on main carry/tank rather than spreading thinly
  if (unit.items.length === 1 || unit.items.length === 2) score += 5;
  return score;
}

export function equipItemsSmart(runner: BotActionRunner, profile: BotStyleProfile): void {
  let obs = runner.getObservation();
  if (obs.self.board.length === 0 || obs.self.itemsInventory.length === 0) return;

  // Use item_remover if a weak 1★ low-cost holds >=2 crafted items while a 2★+ 4-5 cost carry has <2 items
  const removerIdx = obs.self.itemsInventory.indexOf('item_remover');
  if (removerIdx >= 0 && obs.stage >= 4) {
    const weakHolder = obs.self.board.find(
      (u) => u.star === 1 && (CHAMPION_BY_ID[u.championId]?.cost ?? 1) <= 2 && u.items.filter((id) => ITEM_BY_ID[id]?.kind === 'crafted').length >= 2
    );
    const strongEmpty = obs.self.board.find(
      (u) => u.star >= 2 && (CHAMPION_BY_ID[u.championId]?.cost ?? 1) >= 4 && u.items.length <= 1
    );
    if (weakHolder && strongEmpty && runner.actionsRemaining() > 3) {
      runner.act({ type: 'USE_CONSUMABLE', itemIndex: removerIdx, targetInstanceId: weakHolder.instanceId });
      obs = runner.getObservation();
    }
  }

  // Pass 1: Equip completed crafted items & emblems immediately
  for (let guard = 0; guard < 8 && runner.actionsRemaining() > 2; guard++) {
    obs = runner.getObservation();
    const idx = obs.self.itemsInventory.findIndex((id) => {
      const k = ITEM_BY_ID[id]?.kind;
      return k === 'crafted' || k === 'emblem';
    });
    if (idx === -1) break;
    const itemId = obs.self.itemsInventory[idx];
    const eligible = obs.self.board.filter((u) => u.items.length < 3);
    if (eligible.length === 0) break;
    eligible.sort((a, b) => itemRoleFitScore(itemId, b) - itemRoleFitScore(itemId, a));
    if (itemRoleFitScore(itemId, eligible[0]) < -500) break;
    const r = runner.act({ type: 'EQUIP_ITEM', itemIndex: idx, targetInstanceId: eligible[0].instanceId });
    if (!r.ok) break;
  }

  // Pass 2: Combine component pairs into high-fit crafted items!
  for (let guard = 0; guard < 6 && runner.actionsRemaining() > 3; guard++) {
    obs = runner.getObservation();
    const compIndices: number[] = [];
    obs.self.itemsInventory.forEach((id, i) => {
      if (isComponent(id)) compIndices.push(i);
    });

    // Check if any board unit already holds a component that combines with an inventory component
    let paired = false;
    for (const ci of compIndices) {
      const cid = obs.self.itemsInventory[ci];
      let bestU: UnitInstance | null = null;
      let bestSc = -Infinity;
      for (const u of obs.self.board) {
        const existingComp = u.items.find((id) => isComponent(id));
        if (!existingComp) continue;
        const crafted = combineComponents(existingComp, cid);
        if (!crafted) continue;
        const sc = itemRoleFitScore(crafted.id, u);
        if (sc > bestSc) {
          bestSc = sc;
          bestU = u;
        }
      }
      if (bestU) {
        const r = runner.act({ type: 'EQUIP_ITEM', itemIndex: ci, targetInstanceId: bestU.instanceId });
        if (r.ok) {
          paired = true;
          break;
        }
      }
    }
    if (paired) continue;

    // Otherwise if we have >=2 components in inventory, slam the best pair!
    if (compIndices.length < 2) break;
    let bestPair: { i1: number; i2: number; unit: UnitInstance; score: number } | null = null;
    for (let a = 0; a < compIndices.length; a++) {
      for (let b = a + 1; b < compIndices.length; b++) {
        const i1 = compIndices[a];
        const i2 = compIndices[b];
        const crafted = combineComponents(obs.self.itemsInventory[i1], obs.self.itemsInventory[i2]);
        if (!crafted) continue;
        for (const u of obs.self.board) {
          if (u.items.length >= 3) continue;
          const sc = itemRoleFitScore(crafted.id, u);
          if (!bestPair || sc > bestPair.score) {
            bestPair = { i1, i2, unit: u, score: sc };
          }
        }
      }
    }
    if (!bestPair) break;
    // Only hold components slightly if low urgency and early stage with <3 components
    if (profile.itemSlamUrgency < 0.35 && obs.stage <= 2 && compIndices.length <= 2) break;

    const r1 = runner.act({ type: 'EQUIP_ITEM', itemIndex: bestPair.i1, targetInstanceId: bestPair.unit.instanceId });
    if (!r1.ok) break;
    const adjustedI2 = bestPair.i2 > bestPair.i1 ? bestPair.i2 - 1 : bestPair.i2;
    runner.act({ type: 'EQUIP_ITEM', itemIndex: adjustedI2, targetInstanceId: bestPair.unit.instanceId });
  }

  // Pass 3: In late game (Stage 4+) or high urgency, slam leftover single component onto main unit
  obs = runner.getObservation();
  if ((obs.stage >= 4 || profile.itemSlamUrgency >= 0.75) && runner.actionsRemaining() > 2) {
    const idx = obs.self.itemsInventory.findIndex((id) => isComponent(id) && !isConsumable(id));
    if (idx >= 0) {
      const eligible = obs.self.board.filter((u) => u.items.length < 3);
      if (eligible.length > 0) {
        eligible.sort((a, b) => itemRoleFitScore(obs.self.itemsInventory[idx], b) - itemRoleFitScore(obs.self.itemsInventory[idx], a));
        runner.act({ type: 'EQUIP_ITEM', itemIndex: idx, targetInstanceId: eligible[0].instanceId });
      }
    }
  }
}

export function pickConstructForBoard(obs: PlayerObservation): { constructType: ConstructType; row: number; col: number } {
  const tanks = obs.self.board.filter((u) => CHAMPION_BY_ID[u.championId]?.role === 'tank').length;
  const casters = obs.self.board.filter((u) => CHAMPION_BY_ID[u.championId]?.role === 'caster').length;
  if (tanks <= 1) return { constructType: 'heavy_bastion', row: 0, col: 3 };
  if (casters >= 2) return { constructType: 'energy_nexus', row: 2, col: 3 };
  return { constructType: 'auto_turret', row: 3, col: 3 };
}

export function pickAugmentByProfile(obs: PlayerObservation, profile: BotStyleProfile): string {
  const choices = obs.self.pendingAugmentChoices ?? [];
  if (choices.length === 0) return '';

  let bestId = choices[0];
  let bestScore = -Infinity;
  for (const id of choices) {
    const aug = AUGMENT_BY_ID[id];
    if (!aug) continue;
    let sc = aug.tier * 6 + profile.augmentBias[aug.category] * 14;
    if (aug.grantsTraitEmblem) {
      const cur = obs.self.activeTraits[aug.grantsTraitEmblem] ?? 0;
      sc += cur >= 2 ? 22 * profile.traitWeight : 4;
    }
    if (aug.id === 'aug_auction_patron' && profile.auctionAggression >= 1.1) sc += 25;
    if (aug.id === 'aug_low_cost_miracle' && profile.lowCostThreeStarBias >= 0.7) sc += 26;
    if ((aug.id === 'aug_compound_interest' || aug.id === 'aug_golden_ledger') && profile.interestFloor >= 50) sc += 20;
    if ((aug.id === 'aug_expedition_supply' || aug.id === 'aug_rapid_mobilize') && profile.highCostBias >= 0.7) sc += 18;
    if (aug.id === 'aug_last_stand' && obs.self.hp <= 60) sc += 16;
    if (sc > bestScore) {
      bestScore = sc;
      bestId = id;
    }
  }
  return bestId;
}

export function computeAuctionBidByProfile(
  obs: PlayerObservation,
  profile: BotStyleProfile,
  rng?: { next: () => number }
): { lotIndex: number | null; amount: number } {
  const lots = obs.auctionLots;
  const voucher = obs.auctionVouchers?.[obs.self.playerId] ?? 0;
  const totalBudget = obs.self.gold + voucher;
  if (!lots || lots.length === 0 || totalBudget <= 0) return { lotIndex: null, amount: 0 };

  let bestLotIndex: number | null = null;
  let bestValue = 0;

  for (const lot of lots) {
    if (totalBudget < lot.reservePrice) continue;
    let value = lot.reservePrice;
    if (lot.kind === 'component') {
      value = 5.2 + (obs.self.itemsInventory.some((id) => isComponent(id)) ? 3.5 : 1.8) + profile.lowCostThreeStarBias * 2.5;
    } else if (lot.kind === 'crafted_item') {
      value = 8.8 + obs.stage * 1.15;
    } else if (lot.kind === 'emblem') {
      const it = ITEM_BY_ID[lot.refId];
      const matchCnt = it?.grantsTrait ? (obs.self.activeTraits[it.grantsTrait] ?? 0) : 0;
      value = (matchCnt >= 2 ? 12 + matchCnt * 2.2 : 7.5) * Math.max(0.9, profile.traitWeight);
    } else if (lot.kind === 'champion') {
      const champ = CHAMPION_BY_ID[lot.refId];
      const ownedCnt = [...obs.self.board, ...obs.self.bench].filter((u) => u.championId === lot.refId).length;
      value = (champ?.cost ?? 3) * 2.1 + (ownedCnt >= 2 ? 11 : ownedCnt === 1 ? 5.5 : 2.2) + profile.highCostBias * 3.5;
    } else if (lot.kind === 'xp') {
      value = lot.amount * 1.0 + profile.highCostBias * 4.5;
    } else {
      value = 5.5;
    }

    // Seat-symmetric randomized diversification across the 3 lots (zero seatIndex bias!)
    const spreadJitter = rng ? rng.next() * 3.2 : 0;
    value += spreadJitter;

    if (value > bestValue) {
      bestValue = value;
      bestLotIndex = lot.lotIndex;
    }
  }

  if (bestLotIndex === null) return { lotIndex: null, amount: 0 };
  const chosenLot = lots[bestLotIndex];

  // Respect interest threshold for conservative bots, or use rival budget estimation for Auction Master!
  // Comeback voucher directly adds free bidding power (use-it-or-lose-it!).
  let rawBid = Math.round(bestValue * profile.auctionAggression) + voucher;

  if (profile.saveForAuction) {
    // Public opponent gold + voucher inspection (strictly public info!)
    const rivalBudgets = obs.opponents
      .filter((o) => o.alive)
      .map((o) => o.gold + (obs.auctionVouchers?.[o.playerId] ?? 0));
    const maxRivalBudget = rivalBudgets.length > 0 ? Math.max(...rivalBudgets) : 10;
    const competitiveTarget = Math.min(rawBid + 2, Math.max(chosenLot.reservePrice + 1, Math.floor(maxRivalBudget * 0.28) + voucher));
    rawBid = Math.max(rawBid, competitiveTarget);
  } else if (profile.interestFloor >= 50 && obs.self.hp > 50) {
    // Econ Keeper guards core interest cash while still spending full comeback voucher!
    const surplus = Math.max(0, obs.self.gold - 40) + voucher;
    rawBid = Math.min(rawBid, Math.max(chosenLot.reservePrice + 1, surplus));
  }

  if (obs.self.augments.includes('aug_auction_patron')) {
    rawBid += 2; // Rebate makes bidding 2g cheaper!
  }

  const finalBid = Math.min(totalBudget, Math.max(chosenLot.reservePrice, rawBid));
  if (finalBid < chosenLot.reservePrice) return { lotIndex: null, amount: 0 };
  return { lotIndex: bestLotIndex, amount: finalBid };
}

/**
 * Standard strategic planning loop parameterized cleanly by `BotStyleProfile`.
 */
export function runProfiledBotPlanning(runner: BotActionRunner, profile: BotStyleProfile): void {
  let obs = runner.getObservation();
  const hpEmergency = obs.self.hp <= 38 || (obs.stage >= 5 && obs.self.hp <= 52);
  const upcomingAuction = obs.stage >= 2 && obs.stage <= 6 && obs.roundInStage === 3;

  // Dynamic gold floor: drop floor in HP emergency, soften in Stage 5+ so Econ Keeper spends its banked fortune!
  const lateSoftCap = obs.stage >= 5 ? Math.min(profile.interestFloor, 20) : obs.stage === 4 && obs.self.hp <= 60 ? Math.min(profile.interestFloor, 30) : profile.interestFloor;
  const effectiveFloor = hpEmergency
    ? 0
    : upcomingAuction && profile.saveForAuction
      ? Math.max(lateSoftCap, 22)
      : Math.min(lateSoftCap, obs.self.maxInterest * 10);

  // 1. Buy high-value upgrades & natural shop cards
  const buyFromCurrentShop = (minScore: number) => {
    obs = runner.getObservation();
    const candidates = obs.self.shop
      .filter((s) => !s.purchased && s.championId && s.cost <= obs.self.gold)
      .map((s) => ({ slot: s, score: scoreShopCandidate(s.championId, obs, profile) }))
      .sort((a, b) => b.score - a.score);

    for (const c of candidates) {
      if (runner.actionsRemaining() <= 6) break;
      obs = runner.getObservation();
      if (obs.self.gold < c.slot.cost) continue;
      const isInstantUpgrade = c.score >= 45;
      if (c.score < minScore && !isInstantUpgrade) continue;

      // Don't break interest floor for weak speculative buys
      if (!isInstantUpgrade && !hpEmergency && obs.self.gold - c.slot.cost < effectiveFloor && obs.self.board.length >= obs.self.level) {
        continue;
      }

      // Free a bench slot by selling weakest 1★ bench fodder if bench is full
      if (obs.self.bench.length >= SEASON1_RULES.board.benchSize && !isInstantUpgrade) {
        const fodder = findWeakestBenchFodder(obs, c.slot.championId);
        if (fodder) {
          runner.act({ type: 'SELL_UNIT', instanceId: fodder.instanceId });
        } else {
          continue;
        }
      }
      runner.act({ type: 'BUY_SHOP', slotIndex: c.slot.slotIndex });
    }
  };

  buyFromCurrentShop(obs.stage <= 2 ? 10 : 18);

  // 2. Leveling curve decision
  obs = runner.getObservation();
  const targetLevel = profile.levelTargets[Math.min(7, obs.stage)] ?? 8;
  let xpLoops = 0;
  while (
    obs.self.level < targetLevel &&
    obs.self.level < 9 &&
    obs.self.gold >= 4 &&
    xpLoops < 8 &&
    runner.actionsRemaining() > 8
  ) {
    const canSpend =
      hpEmergency ||
      obs.self.gold - 4 >= effectiveFloor ||
      (obs.self.xpToNext > 0 && obs.self.xpToNext - obs.self.xp <= 4 && obs.self.gold >= 4 && profile.rollAggression < 0.8);
    if (!canSpend) break;
    const res = runner.act({ type: 'BUY_XP' });
    if (!res.ok) break;
    xpLoops++;
    obs = runner.getObservation();
  }

  // 3. Rolling decision (respects slow-roll / fast-8 / HP desperation!)
  obs = runner.getObservation();
  const shouldRollNow =
    hpEmergency ||
    (obs.self.gold > effectiveFloor + 2 &&
      (obs.self.level >= targetLevel || (profile.lowCostThreeStarBias >= 0.7 && obs.self.level >= 5 && obs.self.level <= 6)));

  const maxRolls = hpEmergency ? 8 : Math.max(1, Math.round(6 * profile.rollAggression));
  let rolls = 0;
  while (shouldRollNow && rolls < maxRolls && runner.actionsRemaining() > 8) {
    obs = runner.getObservation();
    const cost = obs.self.refreshCost;
    if (obs.self.gold < cost) break;
    if (!hpEmergency && obs.self.gold - cost < effectiveFloor) break;
    if (upcomingAuction && profile.saveForAuction && obs.self.gold - cost < 20) break;

    const r = runner.act({ type: 'REFRESH_SHOP' });
    if (!r.ok) break;
    rolls++;
    buyFromCurrentShop(hpEmergency ? 14 : 22);
  }

  // 4. Trim excess low-value bench clutter to earn next interest threshold!
  obs = runner.getObservation();
  if (obs.self.gold < obs.self.maxInterest * 10 && obs.self.gold % 10 >= 8 && obs.self.bench.length > 0 && runner.actionsRemaining() > 5) {
    const fodder = findWeakestBenchFodder(obs, '');
    if (fodder) {
      runner.act({ type: 'SELL_UNIT', instanceId: fodder.instanceId });
    }
  }

  // 5. Optimize board lineup & tactical hex positioning
  selectOptimalBoardAndPositions(runner, profile);

  // 6. Equip / combine items intelligently
  equipItemsSmart(runner, profile);
}

function findWeakestBenchFodder(obs: PlayerObservation, excludeChampId: string): UnitInstance | null {
  const candidates = obs.self.bench
    .filter((u) => u.star === 1 && u.championId !== excludeChampId && u.items.length === 0)
    .filter((u) => {
      // Don't sell pairs
      const copies = [...obs.self.board, ...obs.self.bench].filter((x) => x.championId === u.championId).length;
      return copies <= 1;
    })
    .sort((a, b) => (CHAMPION_BY_ID[a.championId]?.cost ?? 1) - (CHAMPION_BY_ID[b.championId]?.cost ?? 1));
  return candidates[0] ?? null;
}
