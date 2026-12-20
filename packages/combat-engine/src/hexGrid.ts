import type { HexCoord } from '@arena/shared';

export const ARENA_ROWS = 8;
export const ARENA_COLS = 7;
export const ARENA_CELLS = ARENA_ROWS * ARENA_COLS; // 56

export function cellIndex(row: number, col: number): number {
  return row * ARENA_COLS + col;
}

export function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < ARENA_ROWS && col >= 0 && col < ARENA_COLS;
}

/**
 * Map own-board coord (row 0 = frontline .. row 3 = backline, col 0..6) to full 8x7 arena coord:
 *  - Team 0 (bottom / player): arenaRow = 4 + row (row 4 = frontline, row 7 = backline)
 *  - Team 1 (top / enemy): mirrored 180° -> arenaRow = 3 - row, arenaCol = 6 - col
 */
export function ownToArena(row: number, col: number, team: 0 | 1): HexCoord {
  const r = Math.max(0, Math.min(3, Math.floor(row)));
  const c = Math.max(0, Math.min(6, Math.floor(col)));
  if (team === 0) {
    return { row: 4 + r, col: c };
  }
  return { row: 3 - r, col: 6 - c };
}

/** Odd-r offset hex grid to cube coordinates for exact hex distance. */
export function oddrToCube(row: number, col: number): [number, number, number] {
  const x = col - ((row - (row & 1)) >> 1);
  const z = row;
  const y = -x - z;
  return [x, y, z];
}

const EVEN_ROW_DIRS: ReadonlyArray<[number, number]> = [
  [-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0],
];
const ODD_ROW_DIRS: ReadonlyArray<[number, number]> = [
  [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1],
];

// Precomputed zero-allocation lookup tables for the 8x7 hex grid (56 cells)
const CELL_COORDS: ReadonlyArray<HexCoord> = Array.from({ length: ARENA_CELLS }, (_, idx) => ({
  row: Math.floor(idx / ARENA_COLS),
  col: idx % ARENA_COLS,
}));

const NEIGHBOR_INDICES: ReadonlyArray<ReadonlyArray<number>> = CELL_COORDS.map(({ row, col }) => {
  const dirs = (row & 1) === 1 ? ODD_ROW_DIRS : EVEN_ROW_DIRS;
  const out: number[] = [];
  for (const [dr, dc] of dirs) {
    const nr = row + dr;
    const nc = col + dc;
    if (inBounds(nr, nc)) out.push(cellIndex(nr, nc));
  }
  return out;
});

const NEIGHBOR_COORDS: ReadonlyArray<ReadonlyArray<HexCoord>> = NEIGHBOR_INDICES.map((list) =>
  list.map((i) => CELL_COORDS[i])
);

const HEX_DIST_TABLE = new Uint8Array(ARENA_CELLS * ARENA_CELLS);
for (let i = 0; i < ARENA_CELLS; i++) {
  const a = CELL_COORDS[i];
  const [ax, ay, az] = oddrToCube(a.row, a.col);
  for (let j = 0; j < ARENA_CELLS; j++) {
    const b = CELL_COORDS[j];
    const [bx, by, bz] = oddrToCube(b.row, b.col);
    HEX_DIST_TABLE[i * ARENA_CELLS + j] = Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
  }
}

export function hexDistance(a: HexCoord, b: HexCoord): number {
  if (inBounds(a.row, a.col) && inBounds(b.row, b.col)) {
    return HEX_DIST_TABLE[cellIndex(a.row, a.col) * ARENA_CELLS + cellIndex(b.row, b.col)];
  }
  const [ax, ay, az] = oddrToCube(a.row, a.col);
  const [bx, by, bz] = oddrToCube(b.row, b.col);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export function hexNeighbors(coord: HexCoord): HexCoord[] {
  if (inBounds(coord.row, coord.col)) {
    return NEIGHBOR_COORDS[cellIndex(coord.row, coord.col)].slice();
  }
  const dirs = (coord.row & 1) === 1 ? ODD_ROW_DIRS : EVEN_ROW_DIRS;
  const out: HexCoord[] = [];
  for (const [dr, dc] of dirs) {
    const nr = coord.row + dr;
    const nc = coord.col + dc;
    if (inBounds(nr, nc)) out.push({ row: nr, col: nc });
  }
  return out;
}

export interface ReservationEntry {
  uid: string;
  targetUid: string;
  expiresAt: number;
}

/**
 * High-speed 56-cell array-backed 8x7 HexGrid managing occupancy & attack-slot reservations.
 * Guarantees zero overlap and fair fan-out among multiple melee fighters with minimal GC overhead.
 */
export class HexGrid {
  private occupied: Array<string | null> = new Array(ARENA_CELLS).fill(null);
  private attackRes: Array<ReservationEntry | null> = new Array(ARENA_CELLS).fill(null);
  private resIndexByUid = new Map<string, number>();

  // Reusable flat BFS scratchpads (zero heap allocations per search)
  private bfsDist = new Int8Array(ARENA_CELLS);
  private bfsFirstStep = new Int8Array(ARENA_CELLS);
  private bfsQueue = new Int8Array(ARENA_CELLS);

  clear(): void {
    this.occupied.fill(null);
    this.attackRes.fill(null);
    this.resIndexByUid.clear();
  }

  place(uid: string, pos: HexCoord): boolean {
    if (!inBounds(pos.row, pos.col)) return false;
    const idx = cellIndex(pos.row, pos.col);
    if (this.occupied[idx] !== null) return false;
    this.occupied[idx] = uid;
    return true;
  }

  remove(uid: string, pos: HexCoord): void {
    if (inBounds(pos.row, pos.col)) {
      const idx = cellIndex(pos.row, pos.col);
      if (this.occupied[idx] === uid) this.occupied[idx] = null;
    }
    this.releaseAllForUnit(uid);
  }

  move(uid: string, from: HexCoord, to: HexCoord): boolean {
    if (!inBounds(to.row, to.col)) return false;
    const tidx = cellIndex(to.row, to.col);
    const occ = this.occupied[tidx];
    if (occ !== null && occ !== uid) return false;
    if (inBounds(from.row, from.col)) {
      const fidx = cellIndex(from.row, from.col);
      if (this.occupied[fidx] === uid) this.occupied[fidx] = null;
    }
    this.occupied[tidx] = uid;
    return true;
  }

  occupantAt(pos: HexCoord): string | undefined {
    if (!inBounds(pos.row, pos.col)) return undefined;
    return this.occupied[cellIndex(pos.row, pos.col)] ?? undefined;
  }

  isFree(pos: HexCoord, ignoreUid?: string): boolean {
    if (!inBounds(pos.row, pos.col)) return false;
    const occ = this.occupied[cellIndex(pos.row, pos.col)];
    return occ === null || occ === ignoreUid;
  }

  purgeExpiredReservations(nowSec: number): void {
    for (let i = 0; i < ARENA_CELLS; i++) {
      const r = this.attackRes[i];
      if (r && r.expiresAt <= nowSec) {
        this.attackRes[i] = null;
        if (this.resIndexByUid.get(r.uid) === i) this.resIndexByUid.delete(r.uid);
      }
    }
  }

  reserveAttackSlot(uid: string, targetUid: string, slot: HexCoord, nowSec: number, ttlSec = 1.2): void {
    this.releaseAttackSlotForUnit(uid);
    if (!inBounds(slot.row, slot.col)) return;
    const idx = cellIndex(slot.row, slot.col);
    this.attackRes[idx] = { uid, targetUid, expiresAt: nowSec + ttlSec };
    this.resIndexByUid.set(uid, idx);
  }

  isAttackSlotReservedByOtherIndex(idx: number, uid: string, nowSec: number): boolean {
    const r = this.attackRes[idx];
    if (!r) return false;
    if (r.expiresAt <= nowSec) {
      this.attackRes[idx] = null;
      if (this.resIndexByUid.get(r.uid) === idx) this.resIndexByUid.delete(r.uid);
      return false;
    }
    return r.uid !== uid;
  }

  isAttackSlotReservedByOther(slot: HexCoord, uid: string, nowSec: number): boolean {
    if (!inBounds(slot.row, slot.col)) return false;
    return this.isAttackSlotReservedByOtherIndex(cellIndex(slot.row, slot.col), uid, nowSec);
  }

  countReservedOrOccupiedAttackHexes(targetPos: HexCoord, selfUid: string, nowSec: number): { free: number; total: number } {
    if (!inBounds(targetPos.row, targetPos.col)) return { free: 0, total: 0 };
    const nbrs = NEIGHBOR_INDICES[cellIndex(targetPos.row, targetPos.col)];
    let free = 0;
    for (let i = 0; i < nbrs.length; i++) {
      const ni = nbrs[i];
      const occ = this.occupied[ni];
      if ((occ === null || occ === selfUid) && !this.isAttackSlotReservedByOtherIndex(ni, selfUid, nowSec)) {
        free++;
      }
    }
    return { free, total: nbrs.length };
  }

  releaseAttackSlotForUnit(uid: string): void {
    const prevIdx = this.resIndexByUid.get(uid);
    if (prevIdx !== undefined) {
      const r = this.attackRes[prevIdx];
      if (r && r.uid === uid) this.attackRes[prevIdx] = null;
      this.resIndexByUid.delete(uid);
    }
  }

  releaseReservationsForTarget(targetUid: string): void {
    for (let i = 0; i < ARENA_CELLS; i++) {
      const r = this.attackRes[i];
      if (r && r.targetUid === targetUid) {
        this.attackRes[i] = null;
        if (this.resIndexByUid.get(r.uid) === i) this.resIndexByUid.delete(r.uid);
      }
    }
  }

  releaseAllForUnit(uid: string): void {
    this.releaseAttackSlotForUnit(uid);
  }

  /**
   * Run a single flat-array BFS from `start` over all reachable free hexes.
   * Populates internal `bfsDist` and `bfsFirstStep` so multiple enemy queries cost O(1) each.
   */
  prepareReachabilityFrom(selfUid: string, start: HexCoord): void {
    this.bfsDist.fill(-1);
    this.bfsFirstStep.fill(-1);
    if (!inBounds(start.row, start.col)) return;
    const startIdx = cellIndex(start.row, start.col);
    this.bfsDist[startIdx] = 0;
    this.bfsFirstStep[startIdx] = startIdx;
    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = startIdx;

    while (head < tail) {
      const cur = this.bfsQueue[head++];
      const curDist = this.bfsDist[cur];
      const curFirst = this.bfsFirstStep[cur];
      const nbrs = NEIGHBOR_INDICES[cur];
      for (let i = 0; i < nbrs.length; i++) {
        const nxt = nbrs[i];
        if (this.bfsDist[nxt] !== -1) continue;
        const occ = this.occupied[nxt];
        if (occ !== null && occ !== selfUid) continue;
        this.bfsDist[nxt] = curDist + 1;
        this.bfsFirstStep[nxt] = curDist === 0 ? nxt : curFirst;
        this.bfsQueue[tail++] = nxt;
      }
    }
  }

  /** Query the precomputed reachability field for the best attack cell in `attackRange` of `targetPos`. */
  queryPreparedPathToAttackRange(
    selfUid: string,
    start: HexCoord,
    targetPos: HexCoord,
    attackRange: number,
    nowSec: number,
    respectReservations: boolean
  ): { reachable: boolean; steps: number; nextStep: HexCoord | null; goalCell: HexCoord | null } {
    const startIdx = cellIndex(start.row, start.col);
    const targetIdx = cellIndex(targetPos.row, targetPos.col);
    const distRow = targetIdx * ARENA_CELLS;

    if (HEX_DIST_TABLE[distRow + startIdx] <= attackRange) {
      return { reachable: true, steps: 0, nextStep: null, goalCell: start };
    }

    let bestIdx = -1;
    let bestDist = 127;

    if (attackRange === 1) {
      // Fast path: only the <=6 adjacent cells around target can be attack goals
      const nbrs = NEIGHBOR_INDICES[targetIdx];
      for (let i = 0; i < nbrs.length; i++) {
        const ni = nbrs[i];
        const d = this.bfsDist[ni];
        if (d <= 0 || d >= bestDist) continue;
        if (respectReservations && this.isAttackSlotReservedByOtherIndex(ni, selfUid, nowSec)) continue;
        bestDist = d;
        bestIdx = ni;
      }
    } else {
      for (let idx = 0; idx < ARENA_CELLS; idx++) {
        const d = this.bfsDist[idx];
        if (d <= 0 || d >= bestDist) continue;
        if (HEX_DIST_TABLE[distRow + idx] > attackRange) continue;
        if (respectReservations && this.isAttackSlotReservedByOtherIndex(idx, selfUid, nowSec)) continue;
        bestDist = d;
        bestIdx = idx;
      }
    }

    if (bestIdx === -1) {
      return { reachable: false, steps: Infinity, nextStep: null, goalCell: null };
    }
    return {
      reachable: true,
      steps: bestDist,
      nextStep: CELL_COORDS[this.bfsFirstStep[bestIdx]],
      goalCell: CELL_COORDS[bestIdx],
    };
  }

  /** Standalone BFS helper preserving exact original signature. */
  findPathToAttackRange(
    selfUid: string,
    start: HexCoord,
    targetPos: HexCoord,
    attackRange: number,
    nowSec: number,
    respectReservations: boolean
  ): { reachable: boolean; steps: number; nextStep: HexCoord | null; goalCell: HexCoord | null } {
    if (hexDistance(start, targetPos) <= attackRange) {
      return { reachable: true, steps: 0, nextStep: null, goalCell: start };
    }
    this.prepareReachabilityFrom(selfUid, start);
    return this.queryPreparedPathToAttackRange(selfUid, start, targetPos, attackRange, nowSec, respectReservations);
  }

  /** Nearest free hex to `origin` (for summons, jumps, dashes, knockback). */
  findNearestFreeHex(origin: HexCoord, maxRadius = 4, ignoreUid?: string): HexCoord | null {
    if (this.isFree(origin, ignoreUid)) return origin;
    if (!inBounds(origin.row, origin.col)) return null;
    const startIdx = cellIndex(origin.row, origin.col);
    this.bfsDist.fill(-1);
    this.bfsDist[startIdx] = 0;
    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = startIdx;
    while (head < tail) {
      const cur = this.bfsQueue[head++];
      const d = this.bfsDist[cur];
      if (d >= maxRadius) continue;
      const nbrs = NEIGHBOR_INDICES[cur];
      for (let i = 0; i < nbrs.length; i++) {
        const nxt = nbrs[i];
        if (this.bfsDist[nxt] !== -1) continue;
        this.bfsDist[nxt] = d + 1;
        const occ = this.occupied[nxt];
        if (occ === null || occ === ignoreUid) return CELL_COORDS[nxt];
        this.bfsQueue[tail++] = nxt;
      }
    }
    return null;
  }

  /** Find a free neighbor cell moving 1 hex away from `fromPos` relative to `targetPos` (knockback). */
  findKnockbackHex(fromPos: HexCoord, targetPos: HexCoord): HexCoord | null {
    const curD = hexDistance(fromPos, targetPos);
    let best: HexCoord | null = null;
    let bestD = curD;
    for (const n of hexNeighbors(targetPos)) {
      if (!this.isFree(n)) continue;
      const d = hexDistance(fromPos, n);
      if (d > bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }
}
