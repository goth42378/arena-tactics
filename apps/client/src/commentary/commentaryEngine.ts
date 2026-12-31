import type {
  AuctionResult,
  CombatResult,
  PlayerStateInternal,
  TraitId,
  UnitInstance,
} from '@arena/shared';
import {
  AUGMENT_BY_ID,
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  TRAIT_BY_ID,
  getActiveBreakpoint,
  isComponent,
} from '@arena/content';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import type { CombatPairingRecord, RecordedActionEntry } from '@arena/game-core';

export type CommentaryCategory =
  | 'intent'
  | 'highlight'
  | 'auction'
  | 'combat'
  | 'director'
  | 'summary';

export type CommentaryPriority = 'normal' | 'important' | 'critical';

export type IntentTone = 'gold' | 'cyan' | 'crimson' | 'emerald' | 'violet';

export interface CommentaryPlayerRef {
  playerId: string;
  name: string;
}

export interface CommentaryItem {
  id: string;
  roundIndex: number;
  roundKey: string;
  category: CommentaryCategory;
  priority: CommentaryPriority;
  badge: string;
  headline: string;
  detail?: string;
  players: CommentaryPlayerRef[];
  speechText?: string;
}

export interface NearThreeStarHint {
  championId: string;
  name: string;
  cost: number;
  copies: number;
  missing: number;
}

export interface PlayerRoundActionStats {
  rolls: number;
  xpBuys: number;
  buys: number;
  sells: number;
  equips: number;
  combines: number;
  starUps: Array<{ name: string; star: number }>;
  augmentsPicked: string[];
  merchantRedeems: string[];
  boughtFiveCosts: string[];
  levelUpTo: number | null;
}

export interface PlayerTacticalProfile {
  playerId: string;
  name: string;
  compLabel: string;
  carrySummary: string;
  carryChampionName: string | null;
  intentTag: string;
  intentTone: IntentTone;
  intentOneLiner: string;
  nearThreeStar: NearThreeStarHint[];
  roundStats: PlayerRoundActionStats;
}

export interface CombatSubtitleBeat {
  id: string;
  t: number;
  badge: string;
  text: string;
  speechText?: string;
  tone: IntentTone;
  priority: CommentaryPriority;
}

export interface DirectorSpotlight {
  roundKey: string;
  pairingIndex: number;
  focusPlayerId: string;
  opponentPlayerId: string;
  focusName: string;
  opponentName: string;
  badge: string;
  reason: string;
  score: number;
}

export type PlayerNameResolver = (player: PlayerStateInternal) => string;

const BUILTIN_NAME_BY_ID: Record<string, string> = Object.fromEntries([
  ...EIGHT_ARENA_BOTS.map((b) => [b.meta.id, b.meta.name] as const),
  ['random_legal', '随机棋手'],
  ['human', '封神执棋人'],
]);

const KNOWN_EXTERNAL_DISPLAY_NAMES: Record<string, string> = {
  gpt_tide_v1: '潮汐',
  apex_v31: 'APEX v3.1',
  apex_v2: 'APEX v2.0',
  antigravity_v1: 'Antigravity',
};

const DUPLICATE_SEAT_TAGS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛'];

/** Strip numeric/seat code prefixes & suffixes so commentary always calls AI strategies by name. */
export function cleanBotDisplayName(rawName: string): string {
  let s = rawName.trim();
  // Remove leading prefixes like "AI-01 ", "AI-BASE ", "Seat0 ", "[AI-03] "
  s = s.replace(/^\[?(?:AI-\d+|AI-BASE|Seat\s*\d+|BOT[-_]?\d+)\]?\s+/i, '');
  // Remove trailing internal code in parentheses like "(tide_1)", "(apex31_1)", "(p0)", "(guest1)"
  s = s.replace(/\s*[（(](?:[a-z0-9_-]*\d+|p\d+|guest\d+|seat\d+)[）)]\s*$/i, '');
  // Remove trailing copy markers like "#1", "_1", " #2"
  s = s.replace(/\s*(?:#\d+|_\d+)$/, '');
  return s.trim();
}

/** Resolve any player/bot record into a clean, number-free display name for commentary & spectator UI. */
export function resolvePlayerDisplayName(player: {
  name?: string;
  botId?: string;
  playerId?: string;
  isHuman?: boolean;
}): string {
  if (player.isHuman) {
    const cleanedHuman = cleanBotDisplayName(player.name ?? '');
    return cleanedHuman || '封神执棋人';
  }
  const botId = player.botId?.trim();
  if (botId && BUILTIN_NAME_BY_ID[botId]) {
    return BUILTIN_NAME_BY_ID[botId];
  }
  if (botId && KNOWN_EXTERNAL_DISPLAY_NAMES[botId]) {
    return KNOWN_EXTERNAL_DISPLAY_NAMES[botId];
  }
  const rawName = player.name?.trim() ?? '';
  if (rawName && BUILTIN_NAME_BY_ID[rawName]) {
    return BUILTIN_NAME_BY_ID[rawName];
  }
  const cleaned = cleanBotDisplayName(rawName);
  if (cleaned && !/^(?:ai|bot|guest|player|seat|p|agent)?[-_\s#]*\d+$/i.test(cleaned)) {
    return cleaned;
  }
  if (botId) {
    const cleanedId = cleanBotDisplayName(botId);
    if (cleanedId) return cleanedId;
  }
  return cleaned || rawName || '无名棋手';
}

/**
 * Create a per-match name resolver that calls every AI by its clean strategy name,
 * only appending Chinese labels (甲/乙/...) when multiple seats share the exact same strategy name.
 */
export function createMatchNameResolver(
  players: Array<{ playerId: string; name?: string; botId?: string; isHuman?: boolean }>
): PlayerNameResolver {
  const baseById = new Map<string, string>();
  const freq = new Map<string, number>();
  for (const p of players) {
    const base = resolvePlayerDisplayName(p);
    baseById.set(p.playerId, base);
    freq.set(base, (freq.get(base) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const finalById = new Map<string, string>();
  for (const p of players) {
    const base = baseById.get(p.playerId) ?? resolvePlayerDisplayName(p);
    if ((freq.get(base) ?? 0) > 1) {
      const idx = seen.get(base) ?? 0;
      seen.set(base, idx + 1);
      finalById.set(p.playerId, `${base}·${DUPLICATE_SEAT_TAGS[idx] ?? String(idx + 1)}`);
    } else {
      finalById.set(p.playerId, base);
    }
  }
  return (p: PlayerStateInternal) => finalById.get(p.playerId) ?? resolvePlayerDisplayName(p);
}

const defaultNameResolver: PlayerNameResolver = (p) => resolvePlayerDisplayName(p);

function copiesOfStar(star: 1 | 2 | 3): number {
  return star === 3 ? 9 : star === 2 ? 3 : 1;
}

function isCraftedOrEmblem(itemId: string): boolean {
  const def = ITEM_BY_ID[itemId];
  return Boolean(def && (def.kind === 'crafted' || def.kind === 'emblem'));
}

function parseStarUpsFromSummary(summary?: string): Array<{ name: string; star: number }> {
  if (!summary) return [];
  const results: Array<{ name: string; star: number }> = [];
  const regex = /升星:([^->\s]+)->([23])★/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(summary)) !== null) {
    results.push({ name: m[1], star: Number(m[2]) });
  }
  return results;
}

function summarizePlayerRoundActions(
  player: PlayerStateInternal,
  roundActions: RecordedActionEntry[]
): PlayerRoundActionStats {
  const stats: PlayerRoundActionStats = {
    rolls: 0,
    xpBuys: 0,
    buys: 0,
    sells: 0,
    equips: 0,
    combines: 0,
    starUps: [],
    augmentsPicked: [],
    merchantRedeems: [],
    boughtFiveCosts: [],
    levelUpTo: null,
  };

  for (const entry of roundActions) {
    if (entry.playerId !== player.playerId || entry.rejected) continue;
    const a = entry.action;
    if (a.type === 'REFRESH_SHOP') stats.rolls++;
    else if (a.type === 'BUY_XP') {
      stats.xpBuys++;
      const lvMatch = entry.summary?.match(/升至 Lv\.(\d+)/);
      if (lvMatch) stats.levelUpTo = Number(lvMatch[1]);
    } else if (a.type === 'BUY_SHOP') {
      stats.buys++;
      const ups = parseStarUpsFromSummary(entry.summary);
      stats.starUps.push(...ups);
      const fiveMatch = entry.summary?.match(/^买牌：([^\s(]+)\s*\(5g\)/);
      if (fiveMatch && !stats.boughtFiveCosts.includes(fiveMatch[1])) {
        stats.boughtFiveCosts.push(fiveMatch[1]);
      }
    } else if (a.type === 'SELL_UNIT') stats.sells++;
    else if (a.type === 'EQUIP_ITEM') stats.equips++;
    else if (a.type === 'COMBINE_ITEMS') stats.combines++;
    else if (a.type === 'CHOOSE_AUGMENT') {
      const augName = AUGMENT_BY_ID[a.augmentId]?.name ?? a.augmentId;
      stats.augmentsPicked.push(augName);
    } else if (a.type === 'REDEEM_MERCHANT') {
      stats.merchantRedeems.push(entry.summary ?? `财神宝阁${a.tier}档`);
    }
  }

  return stats;
}

/** Identify active top traits to form a concise, human-readable comp label. */
export function identifyCompLabel(player: PlayerStateInternal): string {
  const active = Object.entries(player.activeTraits)
    .map(([tid, count]) => {
      const def = TRAIT_BY_ID[tid as TraitId];
      const bp = getActiveBreakpoint(tid as TraitId, count);
      if (!def || !bp) return null;
      const tierIdx = def.breakpoints.findIndex((b) => b.count === bp.count) + 1;
      const isMax = tierIdx === def.breakpoints.length && def.breakpoints.length >= 2;
      const score = bp.count * 10 + tierIdx * 8 + (def.kind === 'faction' ? 5 : 0) + (isMax ? 12 : 0);
      return { id: tid, name: def.name, count: bp.count, kind: def.kind, score };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score);

  const fiveCostCount = player.board.filter((u) => (CHAMPION_BY_ID[u.championId]?.cost ?? 1) === 5).length;
  if (fiveCostCount >= 3 && player.level >= 8) {
    return active.length > 0 ? `九五多核（${active[0].count}${active[0].name}）` : '九五至尊多核';
  }
  if (active.length === 0) {
    return player.board.length <= 2 ? '前期打工过渡' : '散搭打工阵容';
  }
  if (active.length === 1) {
    return `${active[0].count}${active[0].name}`;
  }
  return `${active[0].count}${active[0].name} · ${active[1].count}${active[1].name}`;
}

/** Pick the primary carry candidate on board based on star, cost, crafted items, and permanent growth. */
export function identifyPrimaryCarry(player: PlayerStateInternal): { unit: UnitInstance; summary: string; name: string } | null {
  if (player.board.length === 0) return null;
  let best: { unit: UnitInstance; score: number } | null = null;
  for (const u of player.board) {
    const def = CHAMPION_BY_ID[u.championId];
    if (!def) continue;
    const crafted = u.items.filter(isCraftedOrEmblem).length;
    const comps = u.items.filter(isComponent).length;
    const roleBonus =
      def.role === 'ranged_carry' || def.role === 'caster' || def.role === 'assassin' || def.role === 'melee_fighter'
        ? 8
        : 0;
    const growthBonus = u.growth && u.growth.bonusValue > 0 ? 10 : 0;
    const score =
      u.star * 24 +
      def.cost * 12 +
      crafted * 18 +
      comps * 4 +
      roleBonus +
      growthBonus +
      (u.star === 3 ? 35 : 0);
    if (!best || score > best.score) {
      best = { unit: u, score };
    }
  }
  if (!best) return null;
  const def = CHAMPION_BY_ID[best.unit.championId];
  const name = def?.name ?? best.unit.championId;
  const crafted = best.unit.items.filter(isCraftedOrEmblem).length;
  const itemTag = crafted > 0 ? `（${crafted}神兵）` : best.unit.items.length > 0 ? `（${best.unit.items.length}装）` : '';
  return {
    unit: best.unit,
    name,
    summary: `${name} ${best.unit.star}★${itemTag}`,
  };
}

/** Detect champions close to 3-star (6..8 copies owned across board & bench). */
export function findNearThreeStar(player: PlayerStateInternal): NearThreeStarHint[] {
  const counts = new Map<string, number>();
  const hasThree = new Set<string>();
  for (const u of [...player.board, ...player.bench]) {
    if (u.star === 3) {
      hasThree.add(u.championId);
      continue;
    }
    counts.set(u.championId, (counts.get(u.championId) ?? 0) + copiesOfStar(u.star));
  }
  const hints: NearThreeStarHint[] = [];
  for (const [cid, copies] of counts.entries()) {
    if (hasThree.has(cid) || copies < 6 || copies >= 9) continue;
    const def = CHAMPION_BY_ID[cid];
    if (!def) continue;
    hints.push({
      championId: cid,
      name: def.name,
      cost: def.cost,
      copies,
      missing: 9 - copies,
    });
  }
  return hints.sort((a, b) => a.missing - b.missing || b.cost - a.cost);
}

/** Analyze a single AI player's tactical intent and current state in plain Chinese. */
export function analyzePlayerIntent(
  player: PlayerStateInternal,
  roundActions: RecordedActionEntry[],
  stage: number,
  nameResolver: PlayerNameResolver = defaultNameResolver
): PlayerTacticalProfile {
  const name = nameResolver(player);
  const compLabel = identifyCompLabel(player);
  const carry = identifyPrimaryCarry(player);
  const nearThreeStar = findNearThreeStar(player);
  const roundStats = summarizePlayerRoundActions(player, roundActions);

  const threeStarUp = roundStats.starUps.find((s) => s.star === 3);
  const twoStarUps = roundStats.starUps.filter((s) => s.star === 2);
  const hasMerchant = (player.activeTraits.gold_sail_guild ?? 0) >= 2;
  const maxInterestGold = player.gold >= 50;

  let intentTag = '稳步发育';
  let intentTone: IntentTone = 'cyan';
  let intentOneLiner = '';

  if (!player.alive) {
    intentTag = `第 ${player.placement} 名出局`;
    intentTone = 'crimson';
    intentOneLiner = `${name} 已止步第 ${player.placement} 名，终局阵容为 ${compLabel}。`;
  } else if (threeStarUp) {
    intentTag = '三星降临';
    intentTone = 'gold';
    intentOneLiner = `${name} 本轮追出 3★ ${threeStarUp.name}！阵容 ${compLabel} 战力质变，当前剩余 ${player.gold}g。`;
  } else if (roundStats.merchantRedeems.length > 0) {
    intentTag = '宝阁收菜';
    intentTone = 'gold';
    intentOneLiner = `${name} 启动财神宝阁兑奖（${roundStats.merchantRedeems[0].replace(/^商会兑奖：/, '')}），准备反攻！`;
  } else if (roundStats.rolls >= 4 && player.gold <= 22) {
    const lowHp = player.hp <= 35;
    intentTag = lowHp ? '残血梭哈' : '大D提质量';
    intentTone = lowHp ? 'crimson' : 'gold';
    const gainText =
      twoStarUps.length > 0
        ? `成功合出 2★ ${twoStarUps.map((u) => u.name).slice(0, 2).join('、')}`
        : roundStats.boughtFiveCosts.length > 0
          ? `搜到五费 ${roundStats.boughtFiveCosts[0]}`
          : nearThreeStar.length > 0
            ? `${nearThreeStar[0].name} 听牌只差 ${nearThreeStar[0].missing} 张`
            : '全力提升场上战力';
    intentOneLiner = `${name} 连刷 ${roundStats.rolls} 次商店花到剩 ${player.gold}g，${lowHp ? '残血梭哈锁血' : '大举搜牌'}，${gainText}。`;
  } else if (roundStats.levelUpTo !== null && roundStats.levelUpTo >= 7) {
    intentTag = roundStats.levelUpTo >= 8 ? '冲高人口' : '抢拉人口';
    intentTone = 'cyan';
    intentOneLiner = `${name} 投入 ${roundStats.xpBuys * 4}g 拉升至 ${roundStats.levelUpTo} 人口，围绕 ${compLabel} 抢占高费卡节奏。`;
  } else if (roundStats.xpBuys >= 2) {
    intentTag = '提速升本';
    intentTone = 'cyan';
    intentOneLiner = `${name} 连续购买 ${roundStats.xpBuys} 次经验提速拉人口（Lv.${player.level}，余 ${player.gold}g），意图抢先成型 ${compLabel}。`;
  } else if (nearThreeStar.length > 0 && roundStats.rolls >= 1 && player.level <= 7) {
    intentTag = '慢D追三';
    intentTone = 'violet';
    const top = nearThreeStar[0];
    intentOneLiner = `${name} 停在 ${player.level} 人口搜牌（刷 ${roundStats.rolls} 次，余 ${player.gold}g），重点追 3★ ${top.name}（已有 ${top.copies}/9 张）。`;
  } else if (roundStats.rolls === 0 && roundStats.xpBuys === 0 && player.gold >= 30) {
    if (player.lossStreak >= 3) {
      intentTag = hasMerchant ? '连败蓄财气' : '连败吃息';
      intentTone = 'violet';
      intentOneLiner = `${name} 保持 ${player.lossStreak} 连败一分不刷，存到 ${player.gold}g 吃高额利息${hasMerchant ? `并积攒财神宝阁（${player.merchantCargo}财气）` : ''}。`;
    } else if (player.winStreak >= 3) {
      intentTag = '连胜滚雪球';
      intentTone = 'emerald';
      intentOneLiner = `${name} 携 ${player.winStreak} 连胜稳坐钓鱼台，零耗费攒到 ${player.gold}g，经济与血量双领跑。`;
    } else {
      intentTag = maxInterestGold ? '吃满息观望' : '存钱运营';
      intentTone = 'emerald';
      intentOneLiner = `${name} 本轮按兵不动存钱至 ${player.gold}g${maxInterestGold ? '吃满利息' : ''}，等待关键回合发力。`;
    }
  } else if (twoStarUps.length > 0 || roundStats.combines > 0 || roundStats.equips > 0) {
    intentTag = '补强成型';
    intentTone = 'emerald';
    const bits: string[] = [];
    if (twoStarUps.length > 0) bits.push(`合出 2★ ${twoStarUps.map((u) => u.name).slice(0, 2).join('、')}`);
    if (roundStats.combines > 0) bits.push(`合成 ${roundStats.combines} 件神兵`);
    else if (roundStats.equips > 0) bits.push(`武装了 ${roundStats.equips} 件装备`);
    if (roundStats.rolls > 0) bits.push(`小刷 ${roundStats.rolls} 次`);
    intentOneLiner = `${name} ${bits.join('、')}，${carry ? `围绕核心 ${carry.summary}` : `稳固 ${compLabel}`}，余 ${player.gold}g。`;
  } else if (stage === 1) {
    intentTag = '前期开荒';
    intentTone = 'cyan';
    intentOneLiner = `${name} 在野怪阶段凑齐 ${compLabel}，场上 ${player.board.length}/${player.level} 人口，为阶段 2 打底。`;
  } else if (player.winStreak >= 3) {
    intentTag = '连胜压制';
    intentTone = 'emerald';
    intentOneLiner = `${name} 保持 ${player.winStreak} 连胜，以 ${compLabel} 持续给全场施压（Lv.${player.level} · ${player.gold}g）。`;
  } else if (player.lossStreak >= 3) {
    intentTag = '连败求变';
    intentTone = 'crimson';
    intentOneLiner = `${name} 已遭遇 ${player.lossStreak} 连败（HP ${player.hp}），当前 ${compLabel} 急需质量突破。`;
  } else {
    intentTag = '过渡发育';
    intentTone = 'cyan';
    intentOneLiner = `${name} 以 ${compLabel} 平稳过渡，Lv.${player.level} 余 ${player.gold}g${carry ? `，主 C 为 ${carry.summary}` : ''}。`;
  }

  return {
    playerId: player.playerId,
    name,
    compLabel,
    carrySummary: carry?.summary ?? '待定核心',
    carryChampionName: carry?.name ?? null,
    intentTag,
    intentTone,
    intentOneLiner,
    nearThreeStar,
    roundStats,
  };
}

/** Generate global + POV prep-phase commentary items for a round. */
export function buildPrepCommentary(params: {
  roundIndex: number;
  roundKey: string;
  stage: number;
  players: PlayerStateInternal[];
  roundActions: RecordedActionEntry[];
  povPlayerId: string;
  nameResolver?: PlayerNameResolver;
}): {
  profilesByPlayerId: Record<string, PlayerTacticalProfile>;
  items: CommentaryItem[];
} {
  const { roundIndex, roundKey, stage, players, roundActions, povPlayerId } = params;
  const resolveName = params.nameResolver ?? createMatchNameResolver(players);

  const profilesByPlayerId: Record<string, PlayerTacticalProfile> = {};
  for (const p of players) {
    profilesByPlayerId[p.playerId] = analyzePlayerIntent(p, roundActions, stage, resolveName);
  }

  const items: CommentaryItem[] = [];
  const alive = players.filter((p) => p.alive);

  // 1. Global major highlights across all 8 players
  for (const p of alive) {
    const prof = profilesByPlayerId[p.playerId];
    const ref = { playerId: p.playerId, name: prof.name };

    // 3-star completion!
    const threeUps = prof.roundStats.starUps.filter((s) => s.star === 3);
    if (threeUps.length > 0) {
      const names = threeUps.map((u) => u.name).join('、');
      items.push({
        id: `prep-${roundIndex}-3star-${p.playerId}`,
        roundIndex,
        roundKey,
        category: 'highlight',
        priority: 'critical',
        badge: '三星降临',
        headline: `${prof.name} 追出三星 ${names}！`,
        detail: `阵容 ${prof.compLabel}，Lv.${p.level} · HP ${p.hp} · 余 ${p.gold}g`,
        players: [ref],
        speechText: `爆点消息！${prof.name} 在 ${roundKey} 回合追出三星 ${names}！`,
      });
    }

    // High-level rush (Lv.8 / Lv.9 milestone)
    if (prof.roundStats.levelUpTo !== null && prof.roundStats.levelUpTo >= 8) {
      items.push({
        id: `prep-${roundIndex}-lvl-${p.playerId}`,
        roundIndex,
        roundKey,
        category: 'highlight',
        priority: 'important',
        badge: `升${prof.roundStats.levelUpTo}人口`,
        headline: `${prof.name} 拉升至 ${prof.roundStats.levelUpTo} 人口！`,
        detail: `阵容 ${prof.compLabel}，剩余 ${p.gold}g，正式开启高费核心搜牌节奏。`,
        players: [ref],
        speechText: `${prof.name} 升到 ${prof.roundStats.levelUpTo} 人口，开始发力找高费卡。`,
      });
    }

    // Merchant cash-out
    if (prof.roundStats.merchantRedeems.length > 0) {
      items.push({
        id: `prep-${roundIndex}-merch-${p.playerId}`,
        roundIndex,
        roundKey,
        category: 'highlight',
        priority: 'important',
        badge: '宝阁收菜',
        headline: `${prof.name} 财神宝阁兑奖收菜！`,
        detail: prof.roundStats.merchantRedeems.join('；'),
        players: [ref],
        speechText: `${prof.name} 开启财神宝阁兑奖收菜。`,
      });
    }

    // Heavy roll-down (all-in)
    if (prof.roundStats.rolls >= 5 && threeUps.length === 0) {
      items.push({
        id: `prep-${roundIndex}-rolldown-${p.playerId}`,
        roundIndex,
        roundKey,
        category: 'highlight',
        priority: p.hp <= 30 ? 'important' : 'normal',
        badge: p.hp <= 30 ? '残血梭哈' : '大D搜牌',
        headline: `${prof.name} 单轮猛刷 ${prof.roundStats.rolls} 次商店（余 ${p.gold}g）`,
        detail: prof.intentOneLiner,
        players: [ref],
      });
    }

    // Max-tier vertical trait activation (6/8 faction)
    for (const [tid, cnt] of Object.entries(p.activeTraits)) {
      const def = TRAIT_BY_ID[tid as TraitId];
      if (!def || def.kind !== 'faction' || def.breakpoints.length < 3) continue;
      const maxBp = def.breakpoints[def.breakpoints.length - 1];
      if (cnt >= maxBp.count && roundIndex >= 8 && p.playerId === povPlayerId) {
        items.push({
          id: `prep-${roundIndex}-maxtrait-${p.playerId}-${tid}`,
          roundIndex,
          roundKey,
          category: 'highlight',
          priority: 'important',
          badge: '终极羁绊',
          headline: `${prof.name} 激活终极羁绊【${maxBp.count} ${def.name}】！`,
          detail: maxBp.summary,
          players: [ref],
        });
        break;
      }
    }
  }

  // 2. Augment round summary (Stage 2-1 / 3-1 / 4-1)
  const augPickers = alive
    .map((p) => ({ p, prof: profilesByPlayerId[p.playerId] }))
    .filter(({ prof }) => prof.roundStats.augmentsPicked.length > 0);
  if (augPickers.length > 0) {
    const povAug = augPickers.find(({ p }) => p.playerId === povPlayerId) ?? augPickers[0];
    const others = augPickers
      .filter(({ p }) => p.playerId !== povAug.p.playerId)
      .slice(0, 3)
      .map(({ prof }) => `${prof.name}→${prof.roundStats.augmentsPicked[0]}`)
      .join('；');
    items.push({
      id: `prep-${roundIndex}-augments`,
      roundIndex,
      roundKey,
      category: 'intent',
      priority: 'important',
      badge: '天命神通',
      headline: `${povAug.prof.name} 选下【${povAug.prof.roundStats.augmentsPicked[0]}】`,
      detail: others ? `同轮其他选手：${others}` : undefined,
      players: augPickers.slice(0, 4).map(({ p, prof }) => ({ playerId: p.playerId, name: prof.name })),
      speechText: `天命神通回合，${povAug.prof.name} 选下了 ${povAug.prof.roundStats.augmentsPicked[0]}。`,
    });
  }

  // 3. Always include a concise POV tactical intent card so the viewer understands the current camera subject
  const povProf = profilesByPlayerId[povPlayerId];
  if (povProf) {
    const extraNear =
      povProf.nearThreeStar.length > 0
        ? `听牌预警：${povProf.nearThreeStar
            .slice(0, 2)
            .map((h) => `${h.name}(${h.copies}/9)`)
            .join('、')}`
        : undefined;
    items.push({
      id: `prep-${roundIndex}-pov-${povPlayerId}`,
      roundIndex,
      roundKey,
      category: 'intent',
      priority: 'normal',
      badge: povProf.intentTag,
      headline: povProf.intentOneLiner,
      detail: extraNear ?? `当前阵容：${povProf.compLabel} · 核心 ${povProf.carrySummary}`,
      players: [{ playerId: povProf.playerId, name: povProf.name }],
    });
  }

  return { profilesByPlayerId, items };
}

/** Generate lively, readable commentary for Stage X-4 Sealed-Bid Second-Price Auction. */
export function buildAuctionCommentary(
  roundIndex: number,
  result: AuctionResult,
  players: PlayerStateInternal[],
  nameResolver?: PlayerNameResolver
): CommentaryItem[] {
  const resolveName = nameResolver ?? createMatchNameResolver(players);
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const items: CommentaryItem[] = [];

  for (const lotRes of result.lots) {
    const lotName = lotRes.lot.name;
    if (lotRes.unsold || !lotRes.winnerId) {
      items.push({
        id: `auc-${roundIndex}-lot-${lotRes.lotIndex}`,
        roundIndex,
        roundKey: result.roundKey,
        category: 'auction',
        priority: 'normal',
        badge: '拍卖流拍',
        headline: `【${lotName}】起拍 ${lotRes.lot.reservePrice}g 无人问津，遗憾流拍。`,
        players: [],
      });
      continue;
    }

    const winnerP = byId.get(lotRes.winnerId);
    const winnerName = winnerP ? resolveName(winnerP) : resolvePlayerDisplayName({ name: lotRes.winnerName ?? lotRes.winnerId });
    const saved = Math.max(0, lotRes.winningBid - lotRes.paidPrice);
    const bidders = lotRes.bids.length;
    const isCloseSteal = bidders >= 2 && lotRes.winningBid - lotRes.secondHighestBid <= 1;
    const badge = isCloseSteal
      ? '极限截胡'
      : saved >= 4
        ? '次价血赚'
        : lotRes.voucherUsed > 0
          ? '逆风抄底'
          : '落槌成交';

    const voucherText = lotRes.voucherUsed > 0 ? `（含抵扣券 ${lotRes.voucherUsed}g，现金仅出 ${lotRes.cashPaid}g）` : '';
    const detailParts: string[] = [
      `共 ${bidders} 人暗标竞价，最高标 ${lotRes.winningBid}g${bidders >= 2 ? `，次高 ${lotRes.secondHighestBid}g` : ''}`,
    ];
    if (saved > 0) detailParts.push(`次价机制省下 ${saved}g`);
    if (lotRes.tiedWinnerCount > 1) {
      detailParts.push(
        lotRes.tieBreakReason === 'lower_hp' ? '平票低血量优先胜出' : '同价抽签胜出'
      );
    }

    items.push({
      id: `auc-${roundIndex}-lot-${lotRes.lotIndex}`,
      roundIndex,
      roundKey: result.roundKey,
      category: 'auction',
      priority: isCloseSteal || lotRes.lot.rarity === 'legendary' || lotRes.lot.rarity === 'epic' ? 'important' : 'normal',
      badge,
      headline: `${winnerName} 以 ${lotRes.paidPrice}g 拍下【${lotName}】${voucherText}`,
      detail: detailParts.join(' · '),
      players: [{ playerId: lotRes.winnerId, name: winnerName }],
      speechText: `拍卖落槌！${winnerName} 花费 ${lotRes.paidPrice} 金币拍下 ${lotName}。`,
    });
  }

  return items;
}

/**
 * Extract synced, non-spammy in-combat subtitle beats from CombatResult.
 * Expects team0Name to match combatResult team 0 (bottom) and team1Name to match team 1 (top).
 */
export function buildCombatBeats(params: {
  combatResult: CombatResult;
  roundKey: string;
  team0Name: string;
  team1Name: string;
  team0Comp?: string;
  team1Comp?: string;
  spotlightBadge?: string;
  isPve?: boolean;
}): CombatSubtitleBeat[] {
  const { combatResult, roundKey, team0Name, team1Name, team0Comp, team1Comp, spotlightBadge, isPve } = params;
  const beats: CombatSubtitleBeat[] = [];
  const unitByUid = new Map(combatResult.initialUnits.map((u) => [u.uid, u]));
  const statByUid = new Map(combatResult.unitStats.map((s) => [s.uid, s]));

  // Identify top carry per team from combat stats so we know whose cast/death really matters
  const topCarryUid = (team: 0 | 1): string | null => {
    const sorted = combatResult.unitStats
      .filter((s) => s.team === team && !s.isSummon)
      .sort((a, b) => b.damageDealt - a.damageDealt);
    return sorted[0]?.uid ?? null;
  };
  const carry0 = topCarryUid(0);
  const carry1 = topCarryUid(1);

  const sideName = (team: 0 | 1) => (team === 0 ? team0Name : team1Name);

  // Beat 0: Opening intro
  const openTag = spotlightBadge ?? (isPve ? '妖邪试炼' : '开战交锋');
  const openText = isPve
    ? `${roundKey} 野怪回合：${team0Name}${team0Comp ? `（${team0Comp}）` : ''}迎战 ${team1Name}。`
    : `${roundKey} ${team0Name}${team0Comp ? `【${team0Comp}】` : ''} 对阵 ${team1Name}${team1Comp ? `【${team1Comp}】` : ''}！`;
  beats.push({
    id: `cbeat-${roundKey}-start`,
    t: 0,
    badge: openTag,
    text: openText,
    speechText: isPve ? `${team0Name} 迎来野怪试炼。` : `${openTag}！${team0Name} 对阵 ${team1Name}。`,
    tone: spotlightBadge && spotlightBadge !== '常规对局' ? 'gold' : 'cyan',
    priority: spotlightBadge && spotlightBadge !== '常规对局' ? 'important' : 'normal',
  });

  // Scan combat replay events for dramatic turning points (rate-limited so subtitles stay readable)
  let lastBeatTime = 0;
  let firstBloodEmitted = false;
  let castHighlights = 0;
  let traitHighlights = 0;
  const revivedSeen = new Set<string>();
  const carryDeathSeen = new Set<string>();

  for (let i = 0; i < combatResult.events.length; i++) {
    const ev = combatResult.events[i];
    const actor = ev.actorUid ? unitByUid.get(ev.actorUid) : undefined;

    if (ev.kind === 'overtime') {
      beats.push({
        id: `cbeat-${roundKey}-ot-${i}`,
        t: ev.t,
        badge: '加时决死',
        text: '30 秒加时开启！全场伤害飙升、治疗锐减，胜负一触即发！',
        speechText: '进入加时赛！双方伤害飙升，胜负一触即发！',
        tone: 'crimson',
        priority: 'critical',
      });
      lastBeatTime = ev.t;
      continue;
    }

    if (ev.kind === 'trait_proc' && traitHighlights < 2 && ev.t - lastBeatTime >= 2.2) {
      const label = ev.label ?? '羁绊触发';
      const who = actor ? `${sideName(actor.team)} ` : '';
      beats.push({
        id: `cbeat-${roundKey}-trait-${i}`,
        t: ev.t,
        badge: '羁绊爆发',
        text: `${who}触发【${label}】${actor ? `（${actor.name}）` : ''}！`,
        speechText: `${who}触发 ${label}`,
        tone: 'violet',
        priority: 'important',
      });
      traitHighlights++;
      lastBeatTime = ev.t;
      continue;
    }

    if (ev.kind === 'revive_complete' && actor && !revivedSeen.has(actor.uid) && revivedSeen.size < 2) {
      revivedSeen.add(actor.uid);
      beats.push({
        id: `cbeat-${roundKey}-revive-${i}`,
        t: ev.t,
        badge: '幽冥还魂',
        text: `${sideName(actor.team)} 的 ${actor.name} 借幽冥地府之力还魂再战！`,
        speechText: `${sideName(actor.team)} 的 ${actor.name} 还魂复生！`,
        tone: 'violet',
        priority: 'important',
      });
      lastBeatTime = ev.t;
      continue;
    }

    if (ev.kind === 'cast' && actor && !actor.isSummon && castHighlights < 2 && ev.t - lastBeatTime >= 2.6) {
      const isStarCore = actor.star === 3 || actor.cost >= 4 || actor.uid === carry0 || actor.uid === carry1;
      if (isStarCore && ev.label) {
        beats.push({
          id: `cbeat-${roundKey}-cast-${i}`,
          t: ev.t,
          badge: '关键施法',
          text: `${sideName(actor.team)} ${actor.star}★ ${actor.name} 释放【${ev.label}】！`,
          tone: actor.team === 0 ? 'cyan' : 'crimson',
          priority: 'normal',
        });
        castHighlights++;
        lastBeatTime = ev.t;
        continue;
      }
    }

    if (ev.kind === 'death' && actor && !actor.isSummon) {
      const killer = ev.targetUid ? unitByUid.get(ev.targetUid) : undefined;
      const isCarry = actor.uid === carry0 || actor.uid === carry1;
      if (isCarry && !carryDeathSeen.has(actor.uid) && ev.t < combatResult.durationSec - 1.2) {
        carryDeathSeen.add(actor.uid);
        beats.push({
          id: `cbeat-${roundKey}-carrydead-${i}`,
          t: ev.t,
          badge: '核心倒地',
          text: `${sideName(actor.team)} 主C ${actor.star}★ ${actor.name} 阵亡${killer ? `（被 ${killer.name} 击杀）` : ''}，局势瞬间倾斜！`,
          speechText: `${sideName(actor.team)} 的核心 ${actor.name} 倒地了！`,
          tone: 'crimson',
          priority: 'important',
        });
        lastBeatTime = ev.t;
      } else if (!firstBloodEmitted && ev.t >= 2.0 && ev.t - lastBeatTime >= 2.2) {
        firstBloodEmitted = true;
        const killerStat = killer ? statByUid.get(killer.uid) : undefined;
        beats.push({
          id: `cbeat-${roundKey}-fb-${i}`,
          t: ev.t,
          badge: '率先减员',
          text: `${sideName(actor.team)} 的 ${actor.name} 率先倒下${killer ? `，${sideName(killer.team)} ${killer.name} 打开缺口${killerStat && killerStat.kills >= 2 ? '并连斩建功' : ''}` : ''}。`,
          tone: 'gold',
          priority: 'normal',
        });
        lastBeatTime = ev.t;
      }
    }
  }

  // Final beat: Post-fight verdict just before combat finishes
  const winnerStats =
    combatResult.winner === 'tie'
      ? combatResult.unitStats
      : combatResult.unitStats.filter((s) => s.team === combatResult.winner);
  const mvp = [...winnerStats].filter((s) => !s.isSummon).sort((a, b) => b.damageDealt - a.damageDealt)[0];
  const mvpText = mvp && mvp.damageDealt > 0 ? `，MVP ${mvp.star}★ ${mvp.name} 打出 ${Math.round(mvp.damageDealt)} 伤害` : '';

  let verdictText = '';
  let verdictSpeech = '';
  let verdictTone: IntentTone = 'gold';
  if (combatResult.winner === 'tie') {
    verdictText = `激战 ${combatResult.durationSec.toFixed(1)} 秒握手言和！双方各受基础伤害。`;
    verdictSpeech = `激战平局，双方握手言和。`;
    verdictTone = 'violet';
  } else {
    const winName = combatResult.winner === 0 ? team0Name : team1Name;
    const loseName = combatResult.winner === 0 ? team1Name : team0Name;
    const survivors = combatResult.winner === 0 ? combatResult.survivingTeam0 : combatResult.survivingTeam1;
    const dmg = combatResult.winner === 0 ? combatResult.playerDamageToTeam1 : combatResult.playerDamageToTeam0;
    const closeTag = survivors === 1 ? '仅剩独苗险胜' : `剩余 ${survivors} 人生还`;
    verdictText = `${winName} ${closeTag}击败 ${loseName}${!isPve && dmg > 0 ? `（扣 ${dmg} 血）` : ''}${mvpText}！`;
    verdictSpeech = `${winName} ${survivors === 1 ? '险胜' : '击败'} ${loseName}${mvp ? `，${mvp.name} 全场最佳` : ''}。`;
    verdictTone = combatResult.winner === 0 ? 'emerald' : 'crimson';
  }

  beats.push({
    id: `cbeat-${roundKey}-end`,
    t: Math.max(0.5, combatResult.durationSec - 0.8),
    badge: '战局定音',
    text: verdictText,
    speechText: verdictSpeech,
    tone: verdictTone,
    priority: 'important',
  });

  return beats.sort((a, b) => a.t - b.t);
}

/** Generate post-round combat & elimination commentary items across ALL pairings in the round. */
export function buildRoundPostCombatCommentary(params: {
  roundIndex: number;
  roundKey: string;
  pairings: CombatPairingRecord[];
  playersBefore: PlayerStateInternal[];
  playersAfter?: PlayerStateInternal[];
  eliminatedPlayerIds?: string[];
  povPlayerId: string;
  nameResolver?: PlayerNameResolver;
}): CommentaryItem[] {
  const { roundIndex, roundKey, pairings, playersBefore, playersAfter, eliminatedPlayerIds, povPlayerId } = params;
  const resolveName = params.nameResolver ?? createMatchNameResolver(playersBefore);
  const beforeById = new Map(playersBefore.map((p) => [p.playerId, p]));
  const afterById = new Map((playersAfter ?? playersBefore).map((p) => [p.playerId, p]));
  const items: CommentaryItem[] = [];

  // 1. Eliminations (highest priority!)
  const elimIds =
    eliminatedPlayerIds ??
    pairings.flatMap((pair) => {
      if (pair.isPve) return [];
      const out: string[] = [];
      const p0 = beforeById.get(pair.team0PlayerId);
      const p1 = beforeById.get(pair.team1PlayerId);
      if (p0 && p0.hp - pair.result.playerDamageToTeam0 <= 0) out.push(p0.playerId);
      if (!pair.isGhost && p1 && p1.hp - pair.result.playerDamageToTeam1 <= 0) out.push(p1.playerId);
      return out;
    });

  for (const eid of elimIds) {
    const p = afterById.get(eid) ?? beforeById.get(eid);
    if (!p) continue;
    const name = resolveName(p);
    const rankStr = p.placement > 1 ? `第 ${p.placement} 名` : '';
    items.push({
      id: `post-${roundIndex}-elim-${eid}`,
      roundIndex,
      roundKey,
      category: 'summary',
      priority: 'critical',
      badge: '淘汰出局',
      headline: `${name} 血量归零淘汰出局${rankStr ? `（${rankStr}）` : ''}！`,
      detail: `终局阵容：${identifyCompLabel(p)} · Lv.${p.level}`,
      players: [{ playerId: p.playerId, name }],
      speechText: `${name} 遗憾淘汰出局${rankStr ? `，获得${rankStr}` : ''}！`,
    });
  }

  // 2. Win-streak snaps & overtime thrillers across all PvP pairings
  for (const pair of pairings) {
    if (pair.isPve) continue;
    const p0 = beforeById.get(pair.team0PlayerId);
    const p1 = beforeById.get(pair.team1PlayerId);
    if (!p0 || !p1) continue;
    const n0 = resolveName(p0);
    const n1 = pair.isGhost ? `${resolveName(p1)}(镜像)` : resolveName(p1);
    const { result } = pair;

    // Streak breaker (>= 4 win streak broken)
    if (result.winner === 1 && p0.winStreak >= 4) {
      items.push({
        id: `post-${roundIndex}-snap-${p0.playerId}`,
        roundIndex,
        roundKey,
        category: 'highlight',
        priority: 'important',
        badge: '连胜终结',
        headline: `${n1} 终结了 ${n0} 的 ${p0.winStreak} 连胜！`,
        detail: `${n0} 扣血 ${result.playerDamageToTeam0}，回合激战 ${result.durationSec.toFixed(1)}s。`,
        players: [
          { playerId: p1.playerId, name: resolveName(p1) },
          { playerId: p0.playerId, name: n0 },
        ],
        speechText: `冷门时刻！${n1} 终结了 ${n0} 的 ${p0.winStreak} 连胜！`,
      });
    } else if (!pair.isGhost && result.winner === 0 && p1.winStreak >= 4) {
      items.push({
        id: `post-${roundIndex}-snap-${p1.playerId}`,
        roundIndex,
        roundKey,
        category: 'highlight',
        priority: 'important',
        badge: '连胜终结',
        headline: `${n0} 终结了 ${n1} 的 ${p1.winStreak} 连胜！`,
        detail: `${n1} 扣血 ${result.playerDamageToTeam1}，回合激战 ${result.durationSec.toFixed(1)}s。`,
        players: [
          { playerId: p0.playerId, name: n0 },
          { playerId: p1.playerId, name: resolveName(p1) },
        ],
        speechText: `冷门时刻！${n0} 终结了 ${n1} 的 ${p1.winStreak} 连胜！`,
      });
    }

    // POV battle recap
    const involvesPov = pair.team0PlayerId === povPlayerId || (!pair.isGhost && pair.team1PlayerId === povPlayerId);
    if (involvesPov) {
      const mvp = [...result.unitStats].filter((s) => !s.isSummon).sort((a, b) => b.damageDealt - a.damageDealt)[0];
      const tank = [...result.unitStats].filter((s) => !s.isSummon).sort((a, b) => b.damageTaken - a.damageTaken)[0];
      const winLabel =
        result.winner === 0 ? `${n0} 胜出` : result.winner === 1 ? `${n1} 胜出` : '双方打平';
      const detailBits: string[] = [];
      if (mvp && mvp.damageDealt > 0) detailBits.push(`输出王 ${mvp.name}(${Math.round(mvp.damageDealt)})`);
      if (tank && tank.damageTaken > 0) detailBits.push(`承伤王 ${tank.name}(${Math.round(tank.damageTaken)})`);
      if (result.reachedOvertime) detailBits.push('打入加时决战');

      items.push({
        id: `post-${roundIndex}-povcombat-${pair.team0PlayerId}-${pair.team1PlayerId}`,
        roundIndex,
        roundKey,
        category: 'combat',
        priority: result.reachedOvertime ? 'important' : 'normal',
        badge: result.reachedOvertime ? '加时复盘' : '战后复盘',
        headline: `${n0} vs ${n1}：${winLabel}（耗时 ${result.durationSec.toFixed(1)}s）`,
        detail: detailBits.join(' · '),
        players: [
          { playerId: p0.playerId, name: n0 },
          { playerId: p1.playerId, name: resolveName(p1) },
        ],
      });
    }
  }

  return items;
}

/**
 * Smart Director: score every combat pairing in the round and pick the most dramatic match to broadcast.
 */
export function pickDirectorSpotlight(params: {
  roundKey: string;
  pairings: CombatPairingRecord[];
  playersBefore: PlayerStateInternal[];
  roundActions?: RecordedActionEntry[];
  nameResolver?: PlayerNameResolver;
}): DirectorSpotlight | null {
  const { roundKey, pairings, playersBefore, roundActions = [] } = params;
  if (pairings.length === 0) return null;
  const resolveName = params.nameResolver ?? createMatchNameResolver(playersBefore);

  const aliveSorted = [...playersBefore]
    .filter((p) => p.alive)
    .sort((a, b) => b.hp - a.hp || b.level - a.level);
  const rankById = new Map(aliveSorted.map((p, idx) => [p.playerId, idx + 1]));
  const byId = new Map(playersBefore.map((p) => [p.playerId, p]));

  // Find who just starred up a 3-star unit this round
  const freshThreeStars = new Set<string>();
  for (const act of roundActions) {
    if (act.rejected) continue;
    if (parseStarUpsFromSummary(act.summary).some((u) => u.star === 3)) {
      freshThreeStars.add(act.playerId);
    }
  }

  let best: DirectorSpotlight | null = null;

  for (let i = 0; i < pairings.length; i++) {
    const pair = pairings[i];
    const p0 = byId.get(pair.team0PlayerId);
    if (!p0) continue;
    const n0 = resolveName(p0);

    if (pair.isPve) {
      let score = 10 + (rankById.get(p0.playerId) === 1 ? 15 : 0);
      let badge = '野怪试炼';
      let reason = `领跑者 ${n0} 挑战 ${pair.team1Name}`;
      if (freshThreeStars.has(p0.playerId)) {
        score += 75;
        badge = '三星首秀';
        reason = `${n0} 刚合出三星棋子，检验新战力`;
      }
      if (!best || score > best.score) {
        best = {
          roundKey,
          pairingIndex: i,
          focusPlayerId: p0.playerId,
          opponentPlayerId: 'pve',
          focusName: n0,
          opponentName: pair.team1Name,
          badge,
          reason,
          score,
        };
      }
      continue;
    }

    const p1 = byId.get(pair.team1PlayerId);
    const n1 = p1 ? (pair.isGhost ? `${resolveName(p1)}(镜像)` : resolveName(p1)) : pair.team1Name;
    const r0 = rankById.get(p0.playerId) ?? 8;
    const r1 = p1 ? (rankById.get(p1.playerId) ?? 8) : 8;

    let score = 20;
    let badge = '焦点对决';
    let reason = `${n0} 对阵 ${n1}`;
    let focusPlayer = p0;
    let oppName = n1;
    let oppId = p1?.playerId ?? pair.team1PlayerId;

    const p0Dies = p0.hp - pair.result.playerDamageToTeam0 <= 0;
    const p1Dies = Boolean(p1 && !pair.isGhost && p1.hp - pair.result.playerDamageToTeam1 <= 0);
    const streakSnapped =
      (pair.result.winner === 1 && p0.winStreak >= 4) ||
      (Boolean(p1 && !pair.isGhost) && pair.result.winner === 0 && (p1?.winStreak ?? 0) >= 4);

    if (aliveSorted.length <= 2) {
      score += 130;
      badge = '冠亚决战';
      reason = `最后两人巅峰对决：${n0}（${p0.hp}HP）vs ${n1}（${p1?.hp ?? 0}HP）`;
    } else if (p0Dies || p1Dies) {
      score += 98;
      badge = '生死淘汰战';
      if (p1Dies && p1 && !p0Dies) {
        focusPlayer = p1;
        oppName = n0;
        oppId = p0.playerId;
      }
      reason = `${resolveName(focusPlayer)} 陷入淘汰边缘，本战决定生死！`;
    } else if (freshThreeStars.has(p0.playerId) || (p1 && freshThreeStars.has(p1.playerId))) {
      score += 88;
      badge = '三星首秀';
      if (p1 && !pair.isGhost && freshThreeStars.has(p1.playerId) && !freshThreeStars.has(p0.playerId)) {
        focusPlayer = p1;
        oppName = n0;
        oppId = p0.playerId;
      }
      reason = `${resolveName(focusPlayer)} 刚追出三星棋子，迎来高光首秀！`;
    } else if (!pair.isGhost && r0 <= 2 && r1 <= 2) {
      score += 76;
      badge = '榜首大战';
      reason = `积分榜前二正面碰撞：${n0} vs ${n1}`;
    } else if (streakSnapped) {
      score += 72;
      badge = '连胜终结战';
      reason = `${n0} 与 ${n1} 上演高连胜终结焦点局`;
    } else if (p0.hp <= 22 || (p1 && !pair.isGhost && p1.hp <= 22)) {
      score += 58;
      badge = '背水一战';
      if (p1 && !pair.isGhost && p1.hp < p0.hp) {
        focusPlayer = p1;
        oppName = n0;
        oppId = p0.playerId;
      }
      reason = `${resolveName(focusPlayer)} 仅剩 ${focusPlayer.hp} HP 背水一战`;
    } else if (pair.result.reachedOvertime || pair.result.survivingTeam0 + pair.result.survivingTeam1 === 1) {
      score += 52;
      badge = '惊险拉锯';
      reason = `${n0} 与 ${n1} 打至残局险分胜负`;
    }

    // Small tie-breakers for rich late-game boards & non-ghost matchups
    if (!pair.isGhost) score += 6;
    if (pair.result.reachedOvertime) score += 12;
    score += Math.min(10, p0.level + (p1?.level ?? 0) - 6);

    if (!best || score > best.score) {
      best = {
        roundKey,
        pairingIndex: i,
        focusPlayerId: focusPlayer.playerId,
        opponentPlayerId: oppId,
        focusName: resolveName(focusPlayer),
        opponentName: oppName,
        badge,
        reason,
        score,
      };
    }
  }

  return best;
}

/** Normalize commentary text for natural Chinese speech synthesis pronunciation. */
export function formatSpeechText(raw: string): string {
  return raw
    .replace(/3★/g, '三星')
    .replace(/2★/g, '二星')
    .replace(/1★/g, '一星')
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '')
    .replace(/Lv\.(\d+)/gi, '$1人口')
    .replace(/(\d+)\s*g\b/gi, '$1金币')
    .replace(/(\d+)\s*HP\b/gi, '$1血量')
    .replace(/\bvs\b/gi, '对阵')
    .replace(/【|】|\[|\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
