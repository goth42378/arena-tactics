import type { ActionValidationResult, MatchMode, MatchPhase, PlayerAction, UnitInstance } from './types';

export const MAX_ACTIONS_PER_PLANNING_ROUND = 48;

/** The client, AI SDK and referee enforce the same phase boundaries.
 * Ready is a protocol acknowledgement, not a gameplay action. */
export function phaseRestriction(
  mode: MatchMode, phase: MatchPhase, left: number | null,
  bench: readonly UnitInstance[], action: PlayerAction
): ActionValidationResult | null {
  if (phase === 'finished') return { ok: false, reason: '对局已结束' };
  if (phase === 'augment_select' && action.type !== 'CHOOSE_AUGMENT') {
    return { ok: false, reason: '神通选择结束后才能备战' };
  }
  if (phase === 'auction' && action.type !== 'SUBMIT_AUCTION_BID' && action.type !== 'SET_READY') {
    return { ok: false, reason: '拍卖阶段冻结一切非竞价的金币与棋盘操作' };
  }
  if (phase === 'planning' && left === 0 && action.type !== 'SET_READY') {
    return { ok: false, reason: '公平竞技 · 本轮备战行动已用尽，请开战' };
  }
  if (phase !== 'combat') return null;
  if (mode === 'competitive') return { ok: false, reason: '公平竞技 · 战斗期间所有席位均锁定操作' };
  const onBench = (id: string) => bench.some((u) => u.instanceId === id);
  if (action.type === 'BUY_SHOP' || action.type === 'REFRESH_SHOP' || action.type === 'BUY_XP' ||
      action.type === 'TOGGLE_LOCK_SHOP' || action.type === 'COMBINE_ITEMS' || action.type === 'SET_READY' ||
      ((action.type === 'SELL_UNIT' || action.type === 'MOVE_TO_BENCH') && onBench(action.instanceId)) ||
      ((action.type === 'EQUIP_ITEM' || action.type === 'USE_CONSUMABLE') && onBench(action.targetInstanceId))) return null;
  return { ok: false, reason: '战斗中暂不可调整场上参战棋子，可继续买牌、卖备战席、刷新与升级' };
}
