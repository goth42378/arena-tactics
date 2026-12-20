import type { HexCoord, TargetingMode } from '@arena/shared';
import { HexGrid, hexDistance } from './hexGrid';
import { CombatUnit } from './runtimeUnit';

export interface TargetDecision {
  target: CombatUnit | null;
  inRange: boolean;
  nextStep: HexCoord | null;
  goalCell: HexCoord | null;
  blocked: boolean;
  switched: boolean;
}

const MIN_SWITCH_INTERVAL_SEC = 0.6;
const PATH_BLOCKED_RETARGET_SEC = 0.45;

/**
 * Unified targeting & anti-thrashing controller supporting all 4 benchmark modes:
 *  - nearest_only: pure geometric hex distance (naive baseline)
 *  - shortest_travel: BFS reachable steps without slot reservations
 *  - with_reservation: BFS reachable steps + attack-slot reservation fan-out
 *  - full_smart: BFS + slot reservation + role weighting + hysteresis + blocked-path re-target
 */
export function selectTargetAndPath(
  unit: CombatUnit,
  allUnits: CombatUnit[],
  grid: HexGrid,
  nowSec: number,
  mode: TargetingMode
): TargetDecision {
  const enemies = allUnits.filter((u) => u.team !== unit.team && u.isTargetable(nowSec));
  if (enemies.length === 0) {
    return { target: null, inRange: false, nextStep: null, goalCell: null, blocked: false, switched: false };
  }

  // Forced taunt overrides normal selection while taunter is alive & targetable
  if (unit.tauntUntil > nowSec && unit.tauntTargetUid) {
    const taunter = enemies.find((e) => e.uid === unit.tauntTargetUid);
    if (taunter) {
      return resolvePathForChosen(unit, taunter, grid, nowSec, mode, false);
    }
  }

  const prevTarget = unit.targetUid ? enemies.find((e) => e.uid === unit.targetUid) ?? null : null;
  const prevDist = prevTarget ? hexDistance(unit.pos, prevTarget.pos) : Infinity;

  // Mode 4 (full_smart) anti-thrashing: if current target is already in attack range, keep locking it!
  if (mode === 'full_smart' && prevTarget && prevDist <= unit.range) {
    unit.pathBlockedStreakSec = 0;
    return { target: prevTarget, inRange: true, nextStep: null, goalCell: unit.pos, blocked: false, switched: false };
  }

  // If unit is ranged and already in range of previous valid target in any mode, hold target (prevents pointless kiting/thrashing)
  if (unit.range >= 2 && prevTarget && prevDist <= unit.range) {
    unit.pathBlockedStreakSec = 0;
    return { target: prevTarget, inRange: true, nextStep: null, goalCell: unit.pos, blocked: false, switched: false };
  }

  const respectReservations = mode === 'with_reservation' || mode === 'full_smart';
  const useHysteresis = mode === 'full_smart';

  // If we recently switched and previous target is still reachable (not blocked), stick to it unless blocked
  if (useHysteresis && prevTarget && nowSec - unit.lastTargetSwitchAt < MIN_SWITCH_INTERVAL_SEC && unit.pathBlockedStreakSec < PATH_BLOCKED_RETARGET_SEC) {
    const p = grid.findPathToAttackRange(unit.uid, unit.pos, prevTarget.pos, unit.range, nowSec, respectReservations);
    if (p.reachable) {
      if (p.goalCell && unit.range === 1 && p.steps > 0) {
        grid.reserveAttackSlot(unit.uid, prevTarget.uid, p.goalCell, nowSec, 1.0);
      }
      return {
        target: prevTarget,
        inRange: p.steps === 0,
        nextStep: p.nextStep,
        goalCell: p.goalCell,
        blocked: false,
        switched: false,
      };
    }
  }

  const allies = allUnits.filter((u) => u.team === unit.team && u.alive && !u.reviving);

  // Single flat-array BFS for all candidate enemies (exact same shortest paths, ~30x faster)
  if (mode !== 'nearest_only') {
    grid.prepareReachabilityFrom(unit.uid, unit.pos);
  }

  // Score every enemy candidate
  let bestEnemy: CombatUnit | null = null;
  let bestScore = Infinity; // Lower score = better
  let bestPath: { reachable: boolean; steps: number; nextStep: HexCoord | null; goalCell: HexCoord | null } = {
    reachable: false,
    steps: Infinity,
    nextStep: null,
    goalCell: null,
  };

  for (const e of enemies) {
    const geomDist = hexDistance(unit.pos, e.pos);

    if (mode === 'nearest_only') {
      // Naive baseline: pick purely by geometric distance (tie-break by row/uid)
      const score = geomDist * 100 + (e.hp / Math.max(1, e.maxHp)) * 2;
      if (score < bestScore) {
        bestScore = score;
        bestEnemy = e;
      }
      continue;
    }

    const path = grid.queryPreparedPathToAttackRange(unit.uid, unit.pos, e.pos, unit.range, nowSec, respectReservations);
    // Fallback check ignoring reservations if all slots reserved (prevents false unreachability)
    const fallbackPath = !path.reachable && respectReservations
      ? grid.queryPreparedPathToAttackRange(unit.uid, unit.pos, e.pos, unit.range, nowSec, false)
      : path;

    const effPath = path.reachable ? path : fallbackPath;
    const travelSec = effPath.reachable ? effPath.steps / unit.getEffectiveMoveSpeed(nowSec) : 30 + geomDist;

    let score = travelSec * 10;

    if (!effPath.reachable) {
      score += 500 + geomDist * 5;
    } else if (!path.reachable && respectReservations) {
      // Reachable only via an already-reserved slot -> penalize so melee fans out to uncrowded enemies!
      score += 18;
    }

    // Check remaining free attack slots around target for melees
    if (unit.range === 1 && respectReservations) {
      const slots = grid.countReservedOrOccupiedAttackHexes(e.pos, unit.uid, nowSec);
      if (slots.free === 0 && geomDist > 1) {
        score += 22;
      } else {
        score -= Math.min(3, slots.free) * 1.2;
      }
    }

    // Role-specific bounded tendencies (Section 16.2)
    if (mode === 'full_smart') {
      if (unit.role === 'tank') {
        // Tanks prefer intercepting frontline enemies closest to center
        const frontRowDist = unit.team === 0 ? Math.abs(e.pos.row - 4) : Math.abs(e.pos.row - 3);
        score += frontRowDist * 1.6;
      } else if (unit.championId === 'fengxing') {
        // Protector unit checks enemies threatening friendly backline
        const threateningBackline = allies.some(
          (a) => (a.role === 'ranged_carry' || a.role === 'caster') && hexDistance(e.pos, a.pos) <= 2
        );
        if (threateningBackline) score -= 8;
      } else if (unit.role === 'melee_fighter') {
        // Melee prefers immediate or 1-step engage & finishing low HP targets within reach
        if (effPath.steps === 0) score -= 12;
        if (e.hp / Math.max(1, e.maxHp) < 0.35 && effPath.steps <= 2) score -= 3.5;
      } else if (unit.role === 'ranged_carry' || unit.role === 'caster') {
        if (geomDist <= unit.range) score -= 14;
      }

      // Hysteresis bonus for keeping current target to prevent ping-ponging
      if (prevTarget && e.uid === prevTarget.uid && effPath.reachable) {
        score -= 5.5;
      }
    }

    if (score < bestScore) {
      bestScore = score;
      bestEnemy = e;
      bestPath = effPath;
    }
  }

  if (!bestEnemy) {
    return { target: null, inRange: false, nextStep: null, goalCell: null, blocked: true, switched: false };
  }

  if (mode === 'nearest_only') {
    bestPath = grid.findPathToAttackRange(unit.uid, unit.pos, bestEnemy.pos, unit.range, nowSec, false);
  }

  const switched = prevTarget !== null && prevTarget.uid !== bestEnemy.uid;
  if (switched) {
    unit.targetSwitchCount++;
    unit.lastTargetSwitchAt = nowSec;
    grid.releaseAttackSlotForUnit(unit.uid);
  }

  if (bestPath.reachable && bestPath.goalCell && unit.range === 1 && bestPath.steps > 0 && respectReservations) {
    grid.reserveAttackSlot(unit.uid, bestEnemy.uid, bestPath.goalCell, nowSec, 1.1);
  }

  return {
    target: bestEnemy,
    inRange: bestPath.reachable && bestPath.steps === 0,
    nextStep: bestPath.nextStep,
    goalCell: bestPath.goalCell,
    blocked: !bestPath.reachable,
    switched,
  };
}

function resolvePathForChosen(
  unit: CombatUnit,
  chosen: CombatUnit,
  grid: HexGrid,
  nowSec: number,
  mode: TargetingMode,
  switched: boolean
): TargetDecision {
  const respectReservations = mode === 'with_reservation' || mode === 'full_smart';
  const path = grid.findPathToAttackRange(unit.uid, unit.pos, chosen.pos, unit.range, nowSec, respectReservations);
  return {
    target: chosen,
    inRange: path.reachable && path.steps === 0,
    nextStep: path.nextStep,
    goalCell: path.goalCell,
    blocked: !path.reachable,
    switched,
  };
}
