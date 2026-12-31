import type { PlayerStateInternal } from '@arena/shared';
import type { ReplayVerificationResult, RoundReplayFrame } from '@arena/replay';
import {
  buildAuctionCommentary,
  buildPrepCommentary,
  createMatchNameResolver,
  identifyCompLabel,
  identifyPrimaryCarry,
  pickDirectorSpotlight,
  type DirectorSpotlight,
  type PlayerTacticalProfile,
} from './commentaryEngine';

export type CommentaryStyle = 'douququ' | 'esports' | 'pingshu';
export type CommentaryEmotion = 'calm' | 'build' | 'hype' | 'climax' | 'tragic' | 'triumph';
export type AiMoodFace = 'smug' | 'sweat' | 'shock' | 'broken' | 'greedy' | 'clown' | 'fire' | 'crown';

export interface StoryArc {
  kind: 'comeback' | 'dominance' | 'fall' | 'three_star' | 'rivalry' | 'auction' | 'showdown' | 'blunder';
  title: string;
  summary: string;
  playerIds: string[];
  pivotRoundIndex?: number;
}

export interface ComedyBlunder {
  roundIndex: number;
  roundKey: string;
  kind:
    | 'died_rich'
    | 'item_hoarder'
    | 'empty_rolldown'
    | 'zero_dps_carry'
    | 'auction_overpay'
    | 'auction_steal'
    | 'one_sided_bully'
    | 'referee_rejected';
  playerId: string;
  playerName: string;
  summary: string;
  severity: number; // higher = funnier / more dramatic
}

export interface FunMatchAward {
  id: string;
  icon: string;
  title: string;
  winnerId: string;
  winnerName: string;
  roast: string;
}

export interface RoundSpotlightDigest {
  focusPlayerId: string;
  focusName: string;
  focusComp: string;
  focusHpBefore: number;
  opponentPlayerId: string;
  opponentName: string;
  opponentComp?: string;
  opponentHpBefore?: number;
  isPve: boolean;
  isGhost: boolean;
  badge: string;
  winnerName: string | null;
  winnerSide: 0 | 1 | 'tie';
  durationSec: number;
  reachedOvertime: boolean;
  survivorsLeft: number;
  damageDealt: number;
  mvpDamage?: { name: string; star: number; damage: number; team: 0 | 1 };
  mvpTank?: { name: string; star: number; taken: number; team: 0 | 1 };
  slackerUnit?: { name: string; star: number; damage: number; ownerName: string };
  priorMeetings?: number;
  priorScoreText?: string;
}

export interface RoundStoryDigest {
  roundIndex: number;
  roundKey: string;
  stage: number;
  roundType: 'pve' | 'pvp' | 'auction';
  aliveCountBefore: number;
  aliveCountAfter: number;
  leader: { playerId: string; name: string; hp: number; level: number; winStreak: number } | null;
  spotlight: DirectorSpotlight | null;
  spotlightDetail: RoundSpotlightDigest | null;
  notableEvents: string[];
  comedyBeats: ComedyBlunder[];
  auctionNotes: string[];
  eliminations: Array<{ playerId: string; name: string; placement: number; comp: string; goldLeft: number; itemsLeft: number }>;
  threeStarEvents: Array<{ playerId: string; name: string; champion: string }>;
  streakSnaps: Array<{ breakerId: string; breakerName: string; victimId: string; victimName: string; streak: number }>;
  profilesByPlayerId: Record<string, PlayerTacticalProfile>;
  keyPlayers: string[];
}

export interface PlayerJourneySummary {
  playerId: string;
  name: string;
  placement: number;
  finalHp: number;
  finalGold: number;
  finalLevel: number;
  finalComp: string;
  finalCarry: string;
  totalWins: number;
  totalLosses: number;
  totalGoldRolled: number;
  totalAuctionSpent: number;
  maxHoardedItems: number;
  maxHoardedItemsRoundKey: string;
  goldAtElimination: number;
  rejectedActionsCount: number;
  minHpSeen: number;
  minHpRoundIndex: number;
  minHpRoundKey: string;
  maxWinStreak: number;
  maxWinStreakRoundKey: string;
  threeStarsHit: Array<{ roundKey: string; champion: string }>;
  eliminatedRoundKey: string | null;
  personaTag: string;
}

export interface MatchStoryDossier {
  matchId: string;
  totalRounds: number;
  finalRoundKey: string;
  champion: PlayerJourneySummary;
  runnerUp: PlayerJourneySummary | null;
  standings: PlayerJourneySummary[];
  storyArcs: StoryArc[];
  topBlunders: ComedyBlunder[];
  awards: FunMatchAward[];
  rounds: RoundStoryDigest[];
  nameByPlayerId: Record<string, string>;
}

export interface RoundScriptEntry {
  roundIndex: number;
  roundKey: string;
  emotion: CommentaryEmotion;
  moodFace: AiMoodFace;
  moodLabel: string;
  chapterTitle?: string;
  focusPlayerId?: string;
  openingHook: string;
  combatCallout?: string;
  closingVerdict: string;
  keyPlayers: string[];
}

export interface MatchBroadcastScript {
  matchId: string;
  style: CommentaryStyle;
  source: 'llm' | 'curated' | 'local_story';
  modelLabel?: string;
  generatedAt: string;
  matchTitle: string;
  openingMonologue: string;
  storyArcsSummary: string[];
  awardsSummary: FunMatchAward[];
  rounds: Record<number, RoundScriptEntry>;
  closingMonologue: string;
}

export const MOOD_FACE_META: Record<AiMoodFace, { emoji: string; defaultLabel: string; color: string }> = {
  smug: { emoji: '😎', defaultLabel: '稳如老狗', color: '#34d399' },
  sweat: { emoji: '😅', defaultLabel: '冷汗直流', color: '#fde047' },
  shock: { emoji: '😱', defaultLabel: '当场看傻', color: '#f97316' },
  broken: { emoji: '💀', defaultLabel: '心态崩了', color: '#fb7185' },
  greedy: { emoji: '🤑', defaultLabel: '死守钱袋', color: '#facc15' },
  clown: { emoji: '🤡', defaultLabel: '抽象整活', color: '#c084fc' },
  fire: { emoji: '🔥', defaultLabel: '战神附体', color: '#ef4444' },
  crown: { emoji: '👑', defaultLabel: '封神登基', color: '#fef08a' },
};

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function pickVariant<T>(seed: number, arr: readonly T[]): T {
  return arr[Math.abs(seed) % arr.length];
}

/**
 * Full-match post-processing analyzer: inspects the entire match from round 1 to finale
 * to extract BOTH dramatic arcs (comebacks, rivalries, 3-stars) AND comedy/blunder material
 * (dying with 100g, hoarding 8 items unequipped, rolling dry, 0-DPS carries, one-sided bullies).
 */
export function extractMatchStoryDossier(
  matchId: string,
  verification: ReplayVerificationResult
): MatchStoryDossier {
  const frames: RoundReplayFrame[] = verification.frames;
  const finalPlayers = verification.finalEngine.players;
  const basePlayers = frames[0]?.snapshotBeforeResolve.players ?? finalPlayers;
  const resolveName = createMatchNameResolver(basePlayers);

  const nameByPlayerId: Record<string, string> = {};
  for (const p of basePlayers) {
    nameByPlayerId[p.playerId] = resolveName(p);
  }

  const journeyTrack = new Map<
    string,
    {
      minHp: number;
      minHpRoundIndex: number;
      minHpRoundKey: string;
      maxWinStreak: number;
      maxWinStreakRoundKey: string;
      maxHoardedItems: number;
      maxHoardedItemsRoundKey: string;
      goldAtElimination: number;
      rejectedActionsCount: number;
      emptyRolldownCount: number;
      threeStarsHit: Array<{ roundKey: string; champion: string }>;
      eliminatedRoundKey: string | null;
    }
  >();

  for (const p of basePlayers) {
    journeyTrack.set(p.playerId, {
      minHp: p.hp,
      minHpRoundIndex: frames[0]?.roundIndex ?? 1,
      minHpRoundKey: frames[0]?.roundKey ?? '1-1',
      maxWinStreak: 0,
      maxWinStreakRoundKey: '1-1',
      maxHoardedItems: 0,
      maxHoardedItemsRoundKey: '1-1',
      goldAtElimination: 0,
      rejectedActionsCount: 0,
      emptyRolldownCount: 0,
      threeStarsHit: [],
      eliminatedRoundKey: null,
    });
  }

  const rivalryCounts = new Map<string, { pA: string; pB: string; meetings: number; winsA: number; winsB: number }>();
  let topAuctionStory: { roundKey: string; text: string; playerId: string; price: number } | null = null;
  let biggestStreakSnap: { roundIndex: number; roundKey: string; breakerId: string; breakerName: string; victimId: string; victimName: string; streak: number } | null = null;
  const allBlunders: ComedyBlunder[] = [];
  const hoarderCalledOut = new Set<string>();

  const roundDigests: RoundStoryDigest[] = [];

  for (let idx = 0; idx < frames.length; idx++) {
    const f = frames[idx];
    const nextFrame = frames[idx + 1];
    const playersBefore = f.snapshotBeforeResolve.players;
    const playersAfter = nextFrame ? nextFrame.snapshotBeforeResolve.players : finalPlayers;
    const beforeById = new Map(playersBefore.map((p) => [p.playerId, p]));
    const afterById = new Map(playersAfter.map((p) => [p.playerId, p]));

    // Track rejected submissions per player (referee didn't let it slide!)
    const rejectedThisRound = new Map<string, number>();
    for (const act of f.roundActions) {
      if (act.rejected) {
        rejectedThisRound.set(act.playerId, (rejectedThisRound.get(act.playerId) ?? 0) + 1);
        const jt = journeyTrack.get(act.playerId);
        if (jt) jt.rejectedActionsCount++;
      }
    }

    for (const p of playersBefore) {
      const jt = journeyTrack.get(p.playerId);
      if (!jt) continue;
      if (p.alive && p.hp < jt.minHp) {
        jt.minHp = p.hp;
        jt.minHpRoundIndex = f.roundIndex;
        jt.minHpRoundKey = f.roundKey;
      }
      if (p.winStreak > jt.maxWinStreak) {
        jt.maxWinStreak = p.winStreak;
        jt.maxWinStreakRoundKey = f.roundKey;
      }
      if (p.alive && p.itemsInventory.length > jt.maxHoardedItems) {
        jt.maxHoardedItems = p.itemsInventory.length;
        jt.maxHoardedItemsRoundKey = f.roundKey;
      }
    }

    const spotlight =
      f.combatPairings.length > 0
        ? pickDirectorSpotlight({
            roundKey: f.roundKey,
            pairings: f.combatPairings,
            playersBefore,
            roundActions: f.roundActions,
            nameResolver: resolveName,
          })
        : null;

    const framePov = spotlight?.focusPlayerId ?? playersBefore.find((p) => p.alive)?.playerId ?? playersBefore[0]?.playerId ?? 'p0';
    const prep = buildPrepCommentary({
      roundIndex: f.roundIndex,
      roundKey: f.roundKey,
      stage: f.snapshotBeforeResolve.stage,
      players: playersBefore,
      roundActions: f.roundActions,
      povPlayerId: framePov,
      nameResolver: resolveName,
    });

    const threeStarEvents: RoundStoryDigest['threeStarEvents'] = [];
    const notableEvents: string[] = [];
    const comedyBeats: ComedyBlunder[] = [];
    const keyPlayerSet = new Set<string>();

    for (const p of playersBefore) {
      if (!p.alive) continue;
      const prof = prep.profilesByPlayerId[p.playerId];
      if (!prof) continue;

      for (const up of prof.roundStats.starUps) {
        if (up.star === 3) {
          threeStarEvents.push({ playerId: p.playerId, name: prof.name, champion: up.name });
          journeyTrack.get(p.playerId)?.threeStarsHit.push({ roundKey: f.roundKey, champion: up.name });
          notableEvents.push(`${prof.name} 追出三星 ${up.name}`);
          keyPlayerSet.add(p.playerId);
        }
      }
      if (prof.roundStats.levelUpTo !== null && prof.roundStats.levelUpTo >= 8) {
        notableEvents.push(`${prof.name} 率先拉到 ${prof.roundStats.levelUpTo} 人口`);
        keyPlayerSet.add(p.playerId);
      }
      if (prof.roundStats.merchantRedeems.length > 0) {
        notableEvents.push(`${prof.name} 财神宝阁兑奖收菜`);
        keyPlayerSet.add(p.playerId);
      }
      if (prof.roundStats.rolls >= 5 && p.hp <= 30) {
        notableEvents.push(`${prof.name} 仅剩 ${p.hp} 血猛刷 ${prof.roundStats.rolls} 次商店梭哈锁血`);
        keyPlayerSet.add(p.playerId);
      }

      // Comedy Blunder 1: Heavy roll-down with ZERO star-ups and ZERO 5-costs bought!
      if (
        prof.roundStats.rolls >= 5 &&
        prof.roundStats.starUps.length === 0 &&
        prof.roundStats.boughtFiveCosts.length === 0
      ) {
        const jt = journeyTrack.get(p.playerId);
        if (jt) jt.emptyRolldownCount++;
        const b: ComedyBlunder = {
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          kind: 'empty_rolldown',
          playerId: p.playerId,
          playerName: prof.name,
          summary: `${prof.name} 一口气连刷 ${prof.roundStats.rolls} 次商店（剩 ${p.gold} 金币），结果一颗星没升、一张五费没见着，纯纯给商店老板送业绩！`,
          severity: 62 + prof.roundStats.rolls * 3,
        };
        comedyBeats.push(b);
        allBlunders.push(b);
        keyPlayerSet.add(p.playerId);
      }

      // Comedy Blunder 2: Hoarding >= 6 unequipped items in late/mid game!
      if (f.snapshotBeforeResolve.stage >= 3 && p.itemsInventory.length >= 6 && !hoarderCalledOut.has(p.playerId)) {
        hoarderCalledOut.add(p.playerId);
        const b: ComedyBlunder = {
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          kind: 'item_hoarder',
          playerId: p.playerId,
          playerName: prof.name,
          summary: `${prof.name} 背包里居然囤了整整 ${p.itemsInventory.length} 件装备死活不给大哥穿，这是准备在封神台开法宝博物馆？`,
          severity: 58 + p.itemsInventory.length * 4,
        };
        comedyBeats.push(b);
        allBlunders.push(b);
      }

      // Comedy Blunder 3: Referee rejected illegal submissions
      const rej = rejectedThisRound.get(p.playerId) ?? 0;
      if (rej >= 2) {
        const b: ComedyBlunder = {
          roundIndex: f.roundIndex,
          roundKey: f.roundKey,
          kind: 'referee_rejected',
          playerId: p.playerId,
          playerName: prof.name,
          summary: `${prof.name} 本轮连续 ${rej} 次违规操作被裁判无情打回，裁判可一点面子都不给！`,
          severity: 55 + rej * 5,
        };
        comedyBeats.push(b);
        allBlunders.push(b);
      }
    }

    const auctionNotes: string[] = [];
    if (f.auctionResult) {
      const aucItems = buildAuctionCommentary(f.roundIndex, f.auctionResult, playersBefore, resolveName);
      for (const item of aucItems) {
        auctionNotes.push(`${item.badge}：${item.headline}${item.detail ? `（${item.detail}）` : ''}`);
        for (const pr of item.players) keyPlayerSet.add(pr.playerId);
      }
      for (const lotRes of f.auctionResult.lots) {
        if (!lotRes.unsold && lotRes.winnerId) {
          const wName = nameByPlayerId[lotRes.winnerId] ?? lotRes.winnerName ?? '选手';
          const saved = Math.max(0, lotRes.winningBid - lotRes.paidPrice);
          if (!topAuctionStory || lotRes.paidPrice > topAuctionStory.price) {
            topAuctionStory = {
              roundKey: f.roundKey,
              playerId: lotRes.winnerId,
              price: lotRes.paidPrice,
              text: `${f.roundKey} 拍卖行上，${wName} 花了 ${lotRes.paidPrice} 金币拿走【${lotRes.lot.name}】${saved >= 3 ? `（靠次价规则白省 ${saved} 金币）` : ''}`,
            };
          }
          if (lotRes.paidPrice >= 18) {
            const b: ComedyBlunder = {
              roundIndex: f.roundIndex,
              roundKey: f.roundKey,
              kind: 'auction_overpay',
              playerId: lotRes.winnerId,
              playerName: wName,
              summary: `${wName} 拍红了眼，砸出 ${lotRes.paidPrice} 金币的天价强抢【${lotRes.lot.name}】，主打一个不差钱！`,
              severity: 60 + lotRes.paidPrice,
            };
            comedyBeats.push(b);
            allBlunders.push(b);
          } else if (lotRes.bids.length >= 2 && lotRes.winningBid - lotRes.secondHighestBid <= 1) {
            const b: ComedyBlunder = {
              roundIndex: f.roundIndex,
              roundKey: f.roundKey,
              kind: 'auction_steal',
              playerId: lotRes.winnerId,
              playerName: wName,
              summary: `${wName} 仅比第二名多出 ${lotRes.winningBid - lotRes.secondHighestBid} 金币极限截胡【${lotRes.lot.name}】，第二名怕是当场血压拉满！`,
              severity: 66,
            };
            comedyBeats.push(b);
            allBlunders.push(b);
          }
        }
      }
    }

    // Track PvP rivalries, streak snaps & slacker carries
    const streakSnaps: RoundStoryDigest['streakSnaps'] = [];
    let spotlightDetail: RoundSpotlightDigest | null = null;

    for (let pi = 0; pi < f.combatPairings.length; pi++) {
      const pair = f.combatPairings[pi];
      const p0 = beforeById.get(pair.team0PlayerId);
      const p1 = beforeById.get(pair.team1PlayerId);
      let priorMeetings = 0;
      let priorScoreText: string | undefined;

      if (!pair.isPve && !pair.isGhost && p0 && p1) {
        const key = pairKey(p0.playerId, p1.playerId);
        const rec = rivalryCounts.get(key) ?? {
          pA: p0.playerId < p1.playerId ? p0.playerId : p1.playerId,
          pB: p0.playerId < p1.playerId ? p1.playerId : p0.playerId,
          meetings: 0,
          winsA: 0,
          winsB: 0,
        };
        priorMeetings = rec.meetings;
        if (priorMeetings >= 2) {
          const nA = nameByPlayerId[rec.pA] ?? rec.pA;
          const nB = nameByPlayerId[rec.pB] ?? rec.pB;
          priorScoreText = `${nA} ${rec.winsA}-${rec.winsB} ${nB}`;
        }
        rec.meetings++;
        if (pair.result.winner === 0) {
          if (p0.playerId === rec.pA) rec.winsA++;
          else rec.winsB++;
        } else if (pair.result.winner === 1) {
          if (p1.playerId === rec.pA) rec.winsA++;
          else rec.winsB++;
        }
        rivalryCounts.set(key, rec);

        if (pair.result.winner === 1 && p0.winStreak >= 4) {
          const snap = {
            breakerId: p1.playerId,
            breakerName: resolveName(p1),
            victimId: p0.playerId,
            victimName: resolveName(p0),
            streak: p0.winStreak,
          };
          streakSnaps.push(snap);
          notableEvents.push(`${snap.breakerName} 终结了 ${snap.victimName} 的 ${snap.streak} 连胜`);
          if (!biggestStreakSnap || snap.streak > biggestStreakSnap.streak) {
            biggestStreakSnap = { roundIndex: f.roundIndex, roundKey: f.roundKey, ...snap };
          }
          keyPlayerSet.add(p0.playerId);
          keyPlayerSet.add(p1.playerId);
        } else if (pair.result.winner === 0 && p1.winStreak >= 4) {
          const snap = {
            breakerId: p0.playerId,
            breakerName: resolveName(p0),
            victimId: p1.playerId,
            victimName: resolveName(p1),
            streak: p1.winStreak,
          };
          streakSnaps.push(snap);
          notableEvents.push(`${snap.breakerName} 终结了 ${snap.victimName} 的 ${snap.streak} 连胜`);
          if (!biggestStreakSnap || snap.streak > biggestStreakSnap.streak) {
            biggestStreakSnap = { roundIndex: f.roundIndex, roundKey: f.roundKey, ...snap };
          }
          keyPlayerSet.add(p0.playerId);
          keyPlayerSet.add(p1.playerId);
        }
      }

      if (spotlight && pi === spotlight.pairingIndex && p0) {
        const focusIsTeam1 = !pair.isPve && !pair.isGhost && p1 && spotlight.focusPlayerId === p1.playerId;
        const fPlayer = focusIsTeam1 ? p1! : p0;
        const oPlayer = focusIsTeam1 ? p0 : p1;
        const fName = resolveName(fPlayer);
        const oName = pair.isPve ? pair.team1Name : oPlayer ? (pair.isGhost ? `${resolveName(oPlayer)}(镜像)` : resolveName(oPlayer)) : pair.team1Name;

        const realStats = pair.result.unitStats.filter((s) => !s.isSummon);
        const mvpDmgRaw = [...realStats].sort((a, b) => b.damageDealt - a.damageDealt)[0];
        const mvpTankRaw = [...realStats].sort((a, b) => b.damageTaken - a.damageTaken)[0];

        // Comedy Blunder 4: Equipped / high-star carry who did embarrassing damage (< 220 dmg) in mid/late PvP!
        let slackerUnit: RoundSpotlightDigest['slackerUnit'];
        if (!pair.isPve && f.snapshotBeforeResolve.stage >= 3) {
          const slacker = realStats
            .filter((s) => (s.items.length >= 2 || s.star >= 2) && s.role !== 'tank' && s.role !== 'support' && s.damageDealt <= 260)
            .sort((a, b) => a.damageDealt - b.damageDealt)[0];
          if (slacker) {
            const ownerSide = focusIsTeam1 ? (slacker.team === 0 ? 1 : 0) : slacker.team;
            const ownerName = ownerSide === 0 ? fName : oName;
            slackerUnit = {
              name: slacker.name,
              star: slacker.star,
              damage: Math.round(slacker.damageDealt),
              ownerName,
            };
            const b: ComedyBlunder = {
              roundIndex: f.roundIndex,
              roundKey: f.roundKey,
              kind: 'zero_dps_carry',
              playerId: ownerSide === 0 ? fPlayer.playerId : (oPlayer?.playerId ?? fPlayer.playerId),
              playerName: ownerName,
              summary: `${ownerName} 重金养出来的 ${slacker.star}★ ${slacker.name} 整场团战只打了 ${Math.round(slacker.damageDealt)} 点伤害就光速蒸发，纯纯上来充数的逛街选手！`,
              severity: 64,
            };
            comedyBeats.push(b);
            allBlunders.push(b);
          }
        }

        const winnerSide: 0 | 1 | 'tie' =
          pair.result.winner === 'tie'
            ? 'tie'
            : focusIsTeam1
              ? pair.result.winner === 1
                ? 0
                : 1
              : pair.result.winner;
        const winnerName = winnerSide === 0 ? fName : winnerSide === 1 ? oName : null;
        const survivorsLeft =
          pair.result.winner === 0
            ? pair.result.survivingTeam0
            : pair.result.winner === 1
              ? pair.result.survivingTeam1
              : 0;
        const dmgDealt =
          pair.result.winner === 0
            ? pair.result.playerDamageToTeam1
            : pair.result.winner === 1
              ? pair.result.playerDamageToTeam0
              : Math.max(pair.result.playerDamageToTeam0, pair.result.playerDamageToTeam1);

        spotlightDetail = {
          focusPlayerId: fPlayer.playerId,
          focusName: fName,
          focusComp: identifyCompLabel(fPlayer),
          focusHpBefore: fPlayer.hp,
          opponentPlayerId: pair.isPve ? 'pve' : (oPlayer?.playerId ?? pair.team1PlayerId),
          opponentName: oName,
          opponentComp: !pair.isPve && oPlayer ? identifyCompLabel(oPlayer) : undefined,
          opponentHpBefore: !pair.isPve && oPlayer ? oPlayer.hp : undefined,
          isPve: pair.isPve,
          isGhost: pair.isGhost,
          badge: spotlight.badge,
          winnerName,
          winnerSide,
          durationSec: pair.result.durationSec,
          reachedOvertime: pair.result.reachedOvertime,
          survivorsLeft,
          damageDealt: dmgDealt,
          mvpDamage:
            mvpDmgRaw && mvpDmgRaw.damageDealt > 0
              ? {
                  name: mvpDmgRaw.name,
                  star: mvpDmgRaw.star,
                  damage: Math.round(mvpDmgRaw.damageDealt),
                  team: focusIsTeam1 ? (mvpDmgRaw.team === 0 ? 1 : 0) : mvpDmgRaw.team,
                }
              : undefined,
          mvpTank:
            mvpTankRaw && mvpTankRaw.damageTaken > 0
              ? {
                  name: mvpTankRaw.name,
                  star: mvpTankRaw.star,
                  taken: Math.round(mvpTankRaw.damageTaken),
                  team: focusIsTeam1 ? (mvpTankRaw.team === 0 ? 1 : 0) : mvpTankRaw.team,
                }
              : undefined,
          slackerUnit,
          priorMeetings,
          priorScoreText,
        };
        keyPlayerSet.add(fPlayer.playerId);
        if (!pair.isPve && oPlayer) keyPlayerSet.add(oPlayer.playerId);
      }
    }

    // Track eliminations & "died rich!" blunders
    const eliminations: RoundStoryDigest['eliminations'] = [];
    for (const pBefore of playersBefore) {
      const pAfter = afterById.get(pBefore.playerId);
      if (pBefore.alive && pAfter && !pAfter.alive) {
        const eName = resolveName(pAfter);
        eliminations.push({
          playerId: pAfter.playerId,
          name: eName,
          placement: pAfter.placement,
          comp: identifyCompLabel(pAfter),
          goldLeft: pBefore.gold,
          itemsLeft: pBefore.itemsInventory.length,
        });
        const jt = journeyTrack.get(pAfter.playerId);
        if (jt && !jt.eliminatedRoundKey) {
          jt.eliminatedRoundKey = f.roundKey;
          jt.goldAtElimination = pBefore.gold;
        }
        // Comedy Blunder 5: Eliminated while holding >= 35 gold! ("带钱入土")
        if (pBefore.gold >= 35) {
          const b: ComedyBlunder = {
            roundIndex: f.roundIndex,
            roundKey: f.roundKey,
            kind: 'died_rich',
            playerId: pAfter.playerId,
            playerName: eName,
            summary: `${eName} 带着兜里整整 ${pBefore.gold} 金币安详离场（第${pAfter.placement}名），好家伙，这钱是打算带进棺材下辈子继续吃利息吗？！`,
            severity: 75 + Math.min(40, Math.floor(pBefore.gold / 3)),
          };
          comedyBeats.push(b);
          allBlunders.push(b);
        }
        keyPlayerSet.add(pAfter.playerId);
      }
      if (pAfter && pAfter.alive) {
        const jt = journeyTrack.get(pAfter.playerId);
        if (jt && pAfter.hp < jt.minHp) {
          jt.minHp = pAfter.hp;
          jt.minHpRoundIndex = f.roundIndex;
          jt.minHpRoundKey = f.roundKey;
        }
        if (jt && pAfter.winStreak > jt.maxWinStreak) {
          jt.maxWinStreak = pAfter.winStreak;
          jt.maxWinStreakRoundKey = f.roundKey;
        }
      }
    }

    const aliveBeforeList = playersBefore.filter((p) => p.alive).sort((a, b) => b.hp - a.hp || b.winStreak - a.winStreak);
    const leaderP = aliveBeforeList[0];

    roundDigests.push({
      roundIndex: f.roundIndex,
      roundKey: f.roundKey,
      stage: f.snapshotBeforeResolve.stage,
      roundType: f.roundType,
      aliveCountBefore: aliveBeforeList.length,
      aliveCountAfter: playersAfter.filter((p) => p.alive).length,
      leader: leaderP
        ? {
            playerId: leaderP.playerId,
            name: resolveName(leaderP),
            hp: leaderP.hp,
            level: leaderP.level,
            winStreak: leaderP.winStreak,
          }
        : null,
      spotlight,
      spotlightDetail,
      notableEvents,
      comedyBeats,
      auctionNotes,
      eliminations,
      threeStarEvents,
      streakSnaps,
      profilesByPlayerId: prep.profilesByPlayerId,
      keyPlayers: [...keyPlayerSet].slice(0, 4),
    });
  }

  // Final standings journey summaries with vivid nicknames/persona tags
  const standings: PlayerJourneySummary[] = [...finalPlayers]
    .sort((a, b) => a.placement - b.placement)
    .map((p) => {
      const jt = journeyTrack.get(p.playerId);
      const carry = identifyPrimaryCarry(p);
      const goldAtElim = jt?.goldAtElimination ?? 0;
      const maxHoard = jt?.maxHoardedItems ?? 0;
      let personaTag = '稳健老实人';
      if (p.placement === 1 && (jt?.minHp ?? 100) <= 15) personaTag = '绝境锁血怪';
      else if (p.placement === 1) personaTag = '封神大魔王';
      else if (goldAtElim >= 50) personaTag = '铁公鸡守财奴';
      else if (maxHoard >= 7) personaTag = '法宝仓管员';
      else if ((jt?.threeStarsHit.length ?? 0) > 0) personaTag = '三星狂热赌狗';
      else if (p.totalGoldRolled >= 65) personaTag = '上头D牌狂魔';
      else if ((jt?.maxWinStreak ?? 0) >= 6) personaTag = '前期连胜战神';
      else if (p.totalAuctionSpent >= 25) personaTag = '拍卖行土豪';

      return {
        playerId: p.playerId,
        name: resolveName(p),
        placement: p.placement,
        finalHp: Math.max(0, p.hp),
        finalGold: p.gold,
        finalLevel: p.level,
        finalComp: identifyCompLabel(p),
        finalCarry: carry?.summary ?? '群雄联手',
        totalWins: p.totalWins,
        totalLosses: p.totalLosses,
        totalGoldRolled: p.totalGoldRolled,
        totalAuctionSpent: p.totalAuctionSpent,
        maxHoardedItems: maxHoard,
        maxHoardedItemsRoundKey: jt?.maxHoardedItemsRoundKey ?? '1-1',
        goldAtElimination: goldAtElim,
        rejectedActionsCount: jt?.rejectedActionsCount ?? 0,
        minHpSeen: jt?.minHp ?? Math.max(0, p.hp),
        minHpRoundIndex: jt?.minHpRoundIndex ?? 1,
        minHpRoundKey: jt?.minHpRoundKey ?? '1-1',
        maxWinStreak: jt?.maxWinStreak ?? p.winStreak,
        maxWinStreakRoundKey: jt?.maxWinStreakRoundKey ?? '1-1',
        threeStarsHit: jt?.threeStarsHit ?? [],
        eliminatedRoundKey: jt?.eliminatedRoundKey ?? null,
        personaTag,
      };
    });

  const champion = standings[0];
  const runnerUp = standings[1] ?? null;

  // One-sided rivalry blunder detection (e.g. 0-4 / 0-5!)
  const oneSidedRivalry = [...rivalryCounts.values()]
    .filter((r) => r.meetings >= 3 && (r.winsA === 0 || r.winsB === 0))
    .sort((a, b) => b.meetings - a.meetings)[0];
  if (oneSidedRivalry) {
    const bullyId = oneSidedRivalry.winsA > 0 ? oneSidedRivalry.pA : oneSidedRivalry.pB;
    const victimId = oneSidedRivalry.winsA > 0 ? oneSidedRivalry.pB : oneSidedRivalry.pA;
    const bullyName = nameByPlayerId[bullyId] ?? bullyId;
    const victimName = nameByPlayerId[victimId] ?? victimId;
    allBlunders.push({
      roundIndex: frames[frames.length - 1]?.roundIndex ?? 1,
      roundKey: frames[frames.length - 1]?.roundKey ?? '1-1',
      kind: 'one_sided_bully',
      playerId: victimId,
      playerName: victimName,
      summary: `${victimName} 全场跟 ${bullyName} 撞了整整 ${oneSidedRivalry.meetings} 回，结果一局没赢（0-${oneSidedRivalry.meetings}），堪称全场最惨专属提款机！`,
      severity: 74 + oneSidedRivalry.meetings * 4,
    });
  }

  const topBlunders = [...allBlunders].sort((a, b) => b.severity - a.severity).slice(0, 6);

  // Synthesize fun "electronic cricket fighting" post-match awards!
  const awards: FunMatchAward[] = [];
  if (champion) {
    awards.push({
      id: 'award-champ',
      icon: '👑',
      title: champion.minHpSeen <= 15 ? '绝境封神王' : '今日蛐蛐王',
      winnerId: champion.playerId,
      winnerName: champion.name,
      roast:
        champion.minHpSeen <= 15
          ? `一度跌到 ${champion.minHpSeen} 血照样翻盘吃鸡，心脏比钛合金还硬！`
          : `祭出 ${champion.finalComp} 豪取 ${champion.totalWins} 胜，打得全桌毫无脾气。`,
    });
  }

  const richestCorpse = [...standings]
    .filter((s) => s.placement > 1 && s.goldAtElimination >= 35)
    .sort((a, b) => b.goldAtElimination - a.goldAtElimination)[0];
  if (richestCorpse) {
    awards.push({
      id: 'award-rich-dead',
      icon: '⚰️',
      title: '带钱入土奖',
      winnerId: richestCorpse.playerId,
      winnerName: richestCorpse.name,
      roast: `淘汰时兜里还揣着 ${richestCorpse.goldAtElimination} 金币死活不花，真打算留着下辈子买房？`,
    });
  }

  const topHoarder = [...standings]
    .filter((s) => s.maxHoardedItems >= 6)
    .sort((a, b) => b.maxHoardedItems - a.maxHoardedItems)[0];
  if (topHoarder) {
    awards.push({
      id: 'award-hoarder',
      icon: '🏛️',
      title: '装备博物馆长',
      winnerId: topHoarder.playerId,
      winnerName: topHoarder.name,
      roast: `${topHoarder.maxHoardedItemsRoundKey} 背包硬生生囤了 ${topHoarder.maxHoardedItems} 件神兵不穿，怕给大哥累着？`,
    });
  }

  const topRoller = [...standings]
    .filter((s) => s.totalGoldRolled >= 40)
    .sort((a, b) => b.totalGoldRolled - a.totalGoldRolled)[0];
  if (topRoller) {
    awards.push({
      id: 'award-roller',
      icon: '🎰',
      title: topRoller.threeStarsHit.length > 0 ? '天选三星赌神' : '商店慈善家',
      winnerId: topRoller.playerId,
      winnerName: topRoller.name,
      roast:
        topRoller.threeStarsHit.length > 0
          ? `狂砸 ${topRoller.totalGoldRolled} 金币 D 牌，硬生生追出三星 ${topRoller.threeStarsHit[0].champion}！`
          : `狂砸 ${topRoller.totalGoldRolled} 金币刷商店却一个三星没摸着，商店老板直呼衣食父母！`,
    });
  }

  if (oneSidedRivalry) {
    const bullyName = nameByPlayerId[oneSidedRivalry.winsA > 0 ? oneSidedRivalry.pA : oneSidedRivalry.pB];
    const victimId = oneSidedRivalry.winsA > 0 ? oneSidedRivalry.pB : oneSidedRivalry.pA;
    const victimName = nameByPlayerId[victimId];
    awards.push({
      id: 'award-victim',
      icon: '🥊',
      title: '专属提款机',
      winnerId: victimId,
      winnerName: victimName,
      roast: `跟 ${bullyName} 撞了 ${oneSidedRivalry.meetings} 次全败（0-${oneSidedRivalry.meetings}），主打一个见一次送一次！`,
    });
  }

  if (biggestStreakSnap && awards.length < 5) {
    awards.push({
      id: 'award-snap',
      icon: '🔪',
      title: '连胜终结者',
      winnerId: biggestStreakSnap.breakerId,
      winnerName: biggestStreakSnap.breakerName,
      roast: `${biggestStreakSnap.roundKey} 一巴掌拍碎 ${biggestStreakSnap.victimName} 的 ${biggestStreakSnap.streak} 连胜，专治各种不服！`,
    });
  }

  // Synthesize story arcs
  const storyArcs: StoryArc[] = [];
  if (champion && champion.minHpSeen <= 18) {
    storyArcs.push({
      kind: 'comeback',
      title: champion.minHpSeen <= 5 ? '绝境丝血翻盘' : '残血逆风锁血',
      summary: `${champion.name} 一度在 ${champion.minHpRoundKey} 掉到 ${champion.minHpSeen} 血命悬一线，结果硬凭 ${champion.finalComp} 逆转吃鸡！`,
      playerIds: [champion.playerId],
      pivotRoundIndex: champion.minHpRoundIndex,
    });
  } else if (champion) {
    storyArcs.push({
      kind: 'dominance',
      title: '大魔王平推全场',
      summary: `${champion.name} 祭出 ${champion.finalComp}（主C ${champion.finalCarry}），全场狂砍 ${champion.totalWins} 胜登顶！`,
      playerIds: [champion.playerId],
    });
  }

  const starMaker = standings.find((s) => s.threeStarsHit.length > 0);
  if (starMaker) {
    const first = starMaker.threeStarsHit[0];
    storyArcs.push({
      kind: 'three_star',
      title: '三星核弹落地',
      summary: `${starMaker.name} 在 ${first.roundKey} 追出三星 ${first.champion}${starMaker.threeStarsHit.length > 1 ? ` 等 ${starMaker.threeStarsHit.length} 员三星猛将` : ''}，直接给全桌上了强度！`,
      playerIds: [starMaker.playerId],
    });
  }

  if (biggestStreakSnap) {
    storyArcs.push({
      kind: 'fall',
      title: '霸主连胜遭斩',
      summary: `${biggestStreakSnap.victimName} 原本 ${biggestStreakSnap.streak} 连胜横着走，却在 ${biggestStreakSnap.roundKey} 被 ${biggestStreakSnap.breakerName} 正面掀翻！`,
      playerIds: [biggestStreakSnap.breakerId, biggestStreakSnap.victimId],
      pivotRoundIndex: biggestStreakSnap.roundIndex,
    });
  }

  if (topBlunders.length > 0) {
    storyArcs.push({
      kind: 'blunder',
      title: '全场最抽象名场面',
      summary: topBlunders[0].summary,
      playerIds: [topBlunders[0].playerId],
      pivotRoundIndex: topBlunders[0].roundIndex,
    });
  } else if (topAuctionStory) {
    storyArcs.push({
      kind: 'auction',
      title: '暗标风云豪赌',
      summary: `${topAuctionStory.text}。`,
      playerIds: [topAuctionStory.playerId],
    });
  }

  return {
    matchId,
    totalRounds: frames.length,
    finalRoundKey: frames[frames.length - 1]?.roundKey ?? '1-1',
    champion,
    runnerUp,
    standings,
    storyArcs: storyArcs.slice(0, 4),
    topBlunders,
    awards: awards.slice(0, 5),
    rounds: roundDigests,
    nameByPlayerId,
  };
}

/**
 * Offline post-processed script generator supporting 3 distinct styles:
 * - 'douququ' (DEFAULT): Bilibili "AI Algorithm Arena / 电子斗蛐蛐" witty roast & vivid storytelling
 * - 'esports': High-energy official TFT/esports broadcast style
 * - 'pingshu': Classical Chinese Fengshen storytelling style
 */
export function generateLocalBroadcastScript(
  dossier: MatchStoryDossier,
  style: CommentaryStyle
): MatchBroadcastScript {
  const isDouququ = style === 'douququ';
  const isPingshu = style === 'pingshu';
  const champ = dossier.champion;
  const runner = dossier.runnerUp;
  const hasMiracle = champ.minHpSeen <= 18;
  const starCount = dossier.standings.reduce((acc, s) => acc + s.threeStarsHit.length, 0);
  const richestDead = dossier.standings.find((s) => s.placement > 1 && s.goldAtElimination >= 40);
  const topHoarder = dossier.standings.find((s) => s.maxHoardedItems >= 6);

  const matchTitle = isDouququ
    ? richestDead
      ? `当我把8个AI塞进封神自走棋：有人揣${richestDead.goldAtElimination}金币带进棺材，${champ.name}笑到最后！`
      : hasMiracle
        ? `【电子斗蛐蛐】跌到${champ.minHpSeen}血硬是不死！${champ.name}上演离谱锁血大翻盘`
        : `把8个AI关进同一张牌桌鏖战${dossier.totalRounds}回合，${champ.name}凭什么把全桌打服？`
    : isPingshu
      ? hasMiracle
        ? `《封神演义·${champ.minHpSeen <= 5 ? '一血翻盘' : '绝境逆袭'}》${champ.name}力挽狂澜登封神榜！`
        : `《封神演义·群雄逐鹿》${champ.name}祭出${champ.finalComp}问鼎八方！`
      : hasMiracle
        ? `【史诗逆转】跌至${champ.minHpSeen}血绝境锁血！${champ.name}凭${champ.finalComp}奇迹封神`
        : `【巅峰对决】${dossier.totalRounds}回合鏖战！${champ.name}力压${runner?.name ?? '群雄'}强势吃鸡`;

  // Opening monologue: vivid, engaging, NEVER spoils the winner!
  const openingMonologue = isDouququ
    ? `兄弟们，又到了喜闻乐见的「电子斗蛐蛐」环节！今天咱们直接把八位 AI 选手全关进同一张封神自走棋牌桌，裁判引擎谁的面子也不给。提前剧透一下本局有多抽象——足足打了 ${dossier.totalRounds} 个回合，${richestDead ? '有人愣是揣着几十上百块钱死活不花带进了棺材，' : ''}${topHoarder ? '有人背包塞满神兵硬是要开法宝博物馆，' : ''}${starCount > 0 ? '还有赌狗真把三星核弹给 D 出来了！' : '也有人在悬崖边反复仰卧起坐！'}废话不多说，咱们马上发车，看今天谁是真大神、谁又是卧龙凤雏！`
    : isPingshu
      ? `啪！惊堂木一拍！列位看官，欢迎来到今日《弈境：封神西游》八强演武台。台上八路豪杰摩拳擦掌，有人善理财蓄势，有人喜狂赌追星，更有暗标台上的明争暗斗。这一局足足鏖战 ${dossier.totalRounds} 个回合，${starCount > 0 ? '更有三星绝世神将破空出世，' : ''}不到最后一刻谁也不知鹿死谁手，且听贫道为您从头道来！`
      : `欢迎来到《弈境：封神西游》赛事演播室！八位棋手已经落座，本局将是一场长达 ${dossier.totalRounds} 回合的策略拉锯战——${hasMiracle ? '有人将在悬崖边上演心跳骤停的极限锁血，' : '前期连胜节奏与后期九五上限将正面硬碰硬，'}${starCount > 0 ? '全桌还将见证三星核心惊艳出山！' : '每一次暗标与站位都将改写结局！'}镜头切入战局，好戏开场！`;

  const rounds: Record<number, RoundScriptEntry> = {};

  for (let i = 0; i < dossier.rounds.length; i++) {
    const r = dossier.rounds[i];
    const isFinalRound = i === dossier.rounds.length - 1;
    const sp = r.spotlightDetail;
    const seed = r.roundIndex * 37 + i * 13;
    const topBlunder = [...r.comedyBeats].sort((a, b) => b.severity - a.severity)[0];

    // Emotion & AI reaction face
    let emotion: CommentaryEmotion = 'calm';
    let moodFace: AiMoodFace = 'smug';
    let moodLabel = '稳步发育';

    if (isFinalRound) {
      emotion = 'triumph';
      moodFace = 'crown';
      moodLabel = '封神登基';
    } else if (r.threeStarEvents.length > 0) {
      emotion = 'climax';
      moodFace = 'fire';
      moodLabel = '三星核爆';
    } else if (r.eliminations.some((e) => e.goldLeft >= 35)) {
      emotion = 'tragic';
      moodFace = 'greedy';
      moodLabel = '带钱入土';
    } else if (r.eliminations.length > 0) {
      emotion = r.aliveCountAfter <= 3 ? 'climax' : 'tragic';
      moodFace = 'broken';
      moodLabel = '含泪出局';
    } else if (topBlunder?.kind === 'empty_rolldown' || topBlunder?.kind === 'item_hoarder' || topBlunder?.kind === 'zero_dps_carry') {
      emotion = 'hype';
      moodFace = 'clown';
      moodLabel = '抽象整活';
    } else if (r.streakSnaps.length > 0) {
      emotion = 'hype';
      moodFace = 'shock';
      moodLabel = '连胜断档';
    } else if (sp?.badge === '生死淘汰战' || sp?.badge === '背水一战') {
      emotion = 'hype';
      moodFace = 'sweat';
      moodLabel = '命悬一线';
    } else if (sp?.reachedOvertime || sp?.badge === '榜首大战' || sp?.badge === '冠亚决战') {
      emotion = 'hype';
      moodFace = 'fire';
      moodLabel = '神仙打架';
    } else if (r.roundType === 'auction') {
      emotion = 'build';
      moodFace = 'greedy';
      moodLabel = '暗标心机';
    } else if (r.stage >= 3 || r.notableEvents.length > 0) {
      emotion = 'build';
      moodFace = 'smug';
      moodLabel = '暗流涌动';
    }

    let chapterTitle: string | undefined;
    if (i === 0) {
      chapterTitle = isDouququ ? '开局发车 · 八路AI齐聚牌桌' : isPingshu ? '第一回 · 初入弈境试锋芒' : '第一幕 · 开局探路';
    } else if (r.roundKey === '2-1') {
      chapterTitle = isDouququ ? '神通定调 · 塑料牌局正式开打' : isPingshu ? '第二回 · 天命初定起风雷' : '第二幕 · 神通定调，战火点燃';
    } else if (r.roundType === 'auction') {
      chapterTitle = isDouququ ? `暗标斗法 · ${r.roundKey} 谁是大冤种？` : isPingshu ? `暗标风云 · ${r.roundKey} 宝阁竞珍` : `暗标时刻 · ${r.roundKey} 心理博弈`;
    } else if (r.threeStarEvents.length > 0) {
      chapterTitle = isDouququ ? `核弹落地 · 三星${r.threeStarEvents[0].champion}出山！` : isPingshu ? `神将出世 · 三星${r.threeStarEvents[0].champion}` : `高能爆发 · 三星 ${r.threeStarEvents[0].champion}`;
    } else if (r.eliminations.some((e) => e.goldLeft >= 35)) {
      chapterTitle = isDouququ ? '名场面 · 揣着巨款安详离场！' : '惨烈出局 · 遗憾止步';
    } else if (r.aliveCountBefore <= 2 && dossier.rounds[i - 1]?.aliveCountBefore > 2) {
      chapterTitle = isDouququ ? '最终决战 · 仅剩两家真神对轰！' : isPingshu ? '终回 · 双雄决战封神台' : '终局之战 · 冠亚巅峰决战';
    }

    const isChampLowMoment =
      hasMiracle && !isFinalRound && r.roundIndex === champ.minHpRoundIndex && champ.minHpSeen <= 18;

    let openingHook = '';
    let combatCallout: string | undefined;
    let closingVerdict = '';

    if (isDouququ) {
      // ==================== 🎪 斗蛐蛐整活风（喵了个咪式高能吐槽） ====================
      if (r.roundType === 'auction') {
        const topAuc = r.auctionNotes[0] ?? '三件宝贝刚摆上台，八个AI就开始各怀鬼胎。';
        openingHook = pickVariant(seed, [
          `来到 ${r.roundKey} 暗标拍卖！平时打架靠数值，这回合纯比谁更精明、谁是大冤种——三件拍品全靠盲猜心理价位！`,
          `${r.roundKey} 停战拍宝环节！兄弟们注意看，每个 AI 都在偷偷算别人的钱包，待会儿准有人拍红了眼当冤大头！`,
        ]);
        closingVerdict = topBlunder
          ? `好家伙！${topBlunder.summary}`
          : `落槌！${topAuc} 拿到货的嘴都笑歪了，陪跑的只能干瞪眼！`;
      } else if (r.roundType === 'pve' && sp) {
        openingHook =
          r.stage === 1
            ? pickVariant(seed, [
                `${r.roundKey} 还在打野怪摸底牌，${sp.focusName} 已经先把 ${sp.focusComp} 支棱起来了——看看各家开局谁是老实人、谁在憋坏水。`,
                `${r.roundKey} 热身打小怪，${sp.focusName} 摆出 ${sp.focusComp} 轻松清场，顺手摸点散件给后面的大乱斗攒家底。`,
              ])
            : `${r.roundKey} 发装备的野怪福利局！${r.leader ? `${r.leader.name} 还在上面稳坐钓鱼台，` : ''}底下残血的几位可都在祈祷野怪多掉两件救命神兵呢。`;
        closingVerdict = topBlunder
          ? topBlunder.summary
          : r.threeStarEvents.length > 0
            ? `等一下！别人在打野怪，${r.threeStarEvents[0].name} 偷偷把三星 ${r.threeStarEvents[0].champion} 捏出来了，这还让不让人玩了？！`
            : pickVariant(seed, [
                `装备到手，热身结束！接下来裁判可就不讲武德了，直接真刀真枪开干。`,
                `福利局收工，各家账本和装备都亮底了，真正的斗蛐蛐马上升温！`,
              ]);
      } else if (sp) {
        const grudgeTag =
          (sp.priorMeetings ?? 0) >= 2
            ? `笑死，${sp.focusName} 和 ${sp.opponentName} 这都第 ${(sp.priorMeetings ?? 0) + 1} 次撞上了（之前 ${sp.priorScoreText ?? '恩怨已久'}），系统匹配是专挑他俩贴贴吗？`
            : '';

        if (isFinalRound) {
          openingHook = `兄弟们全体起立！${r.roundKey} 最终大结局——${sp.focusName}（${sp.focusComp}，${sp.focusHpBefore}血）和 ${sp.opponentName}（${sp.opponentComp ?? '决赛劲旅'}）熬死了另外六家，谁能捧走今天这只“蛐蛐王”奖杯，就看这最后一波团战！`;
        } else if (r.threeStarEvents.length > 0) {
          const star = r.threeStarEvents[0];
          openingHook = `卧槽！！${star.name} 真把三星 ${star.champion} 给 D 出来了！！这波直接掏出核武器，镜头火速切过去看 ${sp.opponentName} 怎么扛这一下！`;
        } else if (isChampLowMoment) {
          openingHook = `兄弟们快看 ${champ.name}！血量直接跌到 ${champ.minHpSeen} 血，一只脚都快踏进棺材板了——换一般人早点投降了，但别急着滑走，这把最离谱的伏笔马上就要开始发酵！`;
        } else if (topBlunder && (topBlunder.kind === 'empty_rolldown' || topBlunder.kind === 'item_hoarder')) {
          openingHook = `先暂停夸操作，大伙来看个乐子：${topBlunder.summary} 镜头切回战场，${sp.focusName} 正面撞上 ${sp.opponentName}！`;
        } else if (sp.badge === '生死淘汰战' || sp.badge === '背水一战') {
          openingHook = `${r.roundKey} 有人要扛不住了！${grudgeTag}${sp.focusName} 只剩 ${sp.focusHpBefore} 血退无可退，拿一套 ${sp.focusComp} 硬刚 ${sp.opponentName}，输了直接打包回家！`;
        } else if (sp.badge === '榜首大战') {
          openingHook = `${r.roundKey} 全桌最肥的两家撞一块了！${grudgeTag}${sp.focusName}（${sp.focusComp}）对轰 ${sp.opponentName}（${sp.opponentComp ?? '顶配阵容'}），这才是观众想看的神仙打架！`;
        } else if (r.notableEvents.length > 0) {
          openingHook = `${r.roundKey} 牌桌节奏突然提速！${r.notableEvents[0]}——再看焦点战，${sp.focusName} 的 ${sp.focusComp} 正面迎战 ${sp.opponentName}！`;
        } else {
          openingHook = grudgeTag
            ? `${grudgeTag} ${sp.focusName} 摆出 ${sp.focusComp}，看看这回能不能找回场子！`
            : pickVariant(seed, [
                `${r.roundKey} 继续斗蛐蛐，${sp.focusName} 的 ${sp.focusComp} 撞上 ${sp.opponentName}，两家谁先露破绽谁就得掉层皮。`,
                `来到 ${r.roundKey}，场上还剩 ${r.aliveCountBefore} 位活人。${sp.focusName} 端着 ${sp.focusComp} 叫板 ${sp.opponentName}，咱们看热闹不嫌事大！`,
                `${r.roundKey} 狭路相逢！${sp.focusName} 靠 ${sp.focusComp} 迎战 ${sp.opponentName}，这波质量差距马上见分晓。`,
              ]);
        }

        // Mid-combat punchy callout (prioritize funny slacker / overtime / massive carry!)
        if (sp.slackerUnit) {
          combatCallout = `绷不住了！${sp.slackerUnit.ownerName} 重金养的 ${sp.slackerUnit.star}★ ${sp.slackerUnit.name} 全场就刮了 ${sp.slackerUnit.damage} 点痧，大哥你是上来买票观战的吧？！`;
        } else if (sp.reachedOvertime) {
          combatCallout = `打进 30 秒加时了！！俩人谁都不肯先躺，全场伤害疯狂加倍，现在就是纯粹的拼刺刀，看谁先一刀送对面走！`;
        } else if (sp.mvpDamage && sp.mvpDamage.damage >= 3600) {
          const mvpSide = sp.mvpDamage.team === 0 ? sp.focusName : sp.opponentName;
          combatCallout = `好家伙！${mvpSide} 的 ${sp.mvpDamage.star}★ ${sp.mvpDamage.name} 直接化身数值怪，一人狂砍 ${sp.mvpDamage.damage} 伤害，把对面后排当瓜切！`;
        } else if (sp.survivorsLeft === 1 && sp.winnerSide !== 'tie') {
          combatCallout = `太窒息了！两边拼到最后全桌只剩一根独苗还在互掏，差一丝血结局就彻底反过来了！`;
        }

        // Closing roast / punchline
        const richElim = r.eliminations.find((e) => e.goldLeft >= 35);
        if (isFinalRound) {
          closingVerdict = `全剧终！！恭喜 ${champ.name} 成功干翻全桌拿下今日“蛐蛐王”！！${sp.mvpDamage ? `决胜功臣 ${sp.mvpDamage.name} 一人轰出 ${sp.mvpDamage.damage} 伤害直接清屏，` : ''}${hasMiracle ? `想想他中间一度掉到 ${champ.minHpSeen} 血居然硬生生翻盘，这剧本谁敢信啊！` : '主打一个用绝对实力把全桌按在地上摩擦！'}`;
        } else if (richElim) {
          closingVerdict = `笑不活了！${richElim.name} 正式第 ${richElim.placement} 名出局，走的时候兜里居然还揣着 ${richElim.goldLeft} 金币一分舍不得花——真·带钱入土第一人！`;
        } else if (r.eliminations.length > 0) {
          const names = r.eliminations.map((e) => `${e.name}(#${e.placement})`).join('、');
          closingVerdict = `礼炮响起！${names} 正式光荣下班，牌桌只剩最后 ${r.aliveCountAfter} 位选手，决赛圈味道越来越浓了！`;
        } else if (r.streakSnaps.length > 0) {
          const snap = r.streakSnaps[0];
          closingVerdict = `舒服了！${snap.breakerName} 一巴掌把 ${snap.victimName} 的 ${snap.streak} 连胜直接拍碎！刚才还不可一世，现在老实了吧？`;
        } else if (sp.winnerSide === 'tie') {
          closingVerdict = `居然打平了！两个 AI 互相折磨了 40 秒谁也没把谁打死，最后双双被裁判各扣一口血，主打一个两败俱伤。`;
        } else if (sp.survivorsLeft === 1) {
          closingVerdict = `险到离谱！${sp.winnerName} 靠最后 1 个残血独苗惊险偷走胜利，对面估计恨不得砸键盘！`;
        } else {
          closingVerdict = pickVariant(seed, [
            `${sp.winnerName} 剩 ${sp.survivorsLeft} 人轻松拿下，顺手踹掉对手 ${sp.damageDealt} 血${sp.mvpDamage ? `，${sp.mvpDamage.name} 砍下 ${sp.mvpDamage.damage} 伤害当场封 MVP` : ''}！`,
            `这波 ${sp.winnerName} 明显棋高一着，净赚 ${sp.damageDealt} 血差${sp.mvpDamage ? `，全靠 ${sp.mvpDamage.name}(${sp.mvpDamage.damage}输出) 兜底` : ''}！`,
          ]);
        }
      } else {
        openingHook = `${r.roundKey} 各家埋头攒钱调站位，表面风平浪静，背地里全在互相卡牌。`;
        closingVerdict = `本轮收尾，还有 ${r.aliveCountAfter} 位选手在牌桌上死磕。`;
      }
    } else if (isPingshu) {
      // ==================== 📜 封神评书风 ====================
      if (r.roundType === 'auction') {
        const topNote = r.auctionNotes[0] ?? '三件稀世珍宝摆上案台，八家暗自盘算手中筹码。';
        openingHook = `且说来到 ${r.roundKey} 公共拍卖行！三件奇珍异宝现世，诸位棋手闭口不言、暗下筹码，正是拼胆识也拼心机的时候！`;
        closingVerdict = `落槌定音！${topNote} 这一锤下去，场上的强弱天平怕是又要倾斜几分！`;
      } else if (r.roundType === 'pve' && sp) {
        openingHook = `${r.roundKey} 妖邪来袭，权当练兵取宝。镜头先看 ${sp.focusName}，此刻排出 ${sp.focusComp} 迎战 ${sp.opponentName}。`;
        closingVerdict = `野怪既除，灵材入手，${sp.focusName} 兵马渐丰，真正的龙争虎斗就在眼前！`;
      } else if (sp) {
        const grudge = (sp.priorMeetings ?? 0) >= 2 ? `真是冤家路窄！${sp.focusName} 与 ${sp.opponentName} 这已是第 ${(sp.priorMeetings ?? 0) + 1} 回交锋，` : '';
        openingHook = isFinalRound
          ? `列位看官屏住呼吸！${r.roundKey} 一战定乾坤！${sp.focusName} 携 ${sp.focusComp}（${sp.focusHpBefore}血）决战 ${sp.opponentName} 的 ${sp.opponentComp ?? '强阵'}，谁能笑傲封神榜，就在此一举！`
          : r.threeStarEvents.length > 0
            ? `惊雷炸响！${r.threeStarEvents[0].name} 竟然在 ${r.roundKey} 硬生生追出三星 ${r.threeStarEvents[0].champion}！看这员无双猛将如何横扫 ${sp.opponentName}！`
            : isChampLowMoment
              ? `${r.roundKey} 风声鹤唳！镜头给到此刻仅剩 ${champ.minHpSeen} 血的 ${champ.name}，看似危如累卵，可越是绝境，往往越藏着翻天的伏笔……`
              : `${r.roundKey} 战鼓再响！${grudge}${sp.focusName} 亮出 ${sp.focusComp}，正面叫阵 ${sp.opponentName}！`;
        if (sp.reachedOvertime) {
          combatCallout = `哎呀！双方斗了整整三十息仍难分高下，战局拖入加时决死，电光火石！`;
        } else if (sp.mvpDamage && sp.mvpDamage.damage >= 3500) {
          const mvpSide = sp.mvpDamage.team === 0 ? sp.focusName : sp.opponentName;
          combatCallout = `只见 ${mvpSide} 麾下 ${sp.mvpDamage.star}★ ${sp.mvpDamage.name} 神威大发，独揽 ${sp.mvpDamage.damage} 点伤害，打得对手阵脚大乱！`;
        }
        const richElim = r.eliminations.find((e) => e.goldLeft >= 35);
        closingVerdict = isFinalRound
          ? `尘埃落定！${champ.name} 力克强敌加冕封神！${sp.mvpDamage ? `决胜功臣 ${sp.mvpDamage.name} 狂斩 ${sp.mvpDamage.damage} 输出，` : ''}真乃一代棋圣！`
          : richElim
            ? `叹一声守财误身！${richElim.name} 怀揣 ${richElim.goldLeft} 两黄金却未及施展，第 ${richElim.placement} 名抱憾离席！`
            : r.eliminations.length > 0
              ? `英雄惜败！${r.eliminations.map((e) => `${e.name}（第${e.placement}名）`).join('、')} 血尽离场，台上仅余 ${r.aliveCountAfter} 路豪杰！`
              : r.streakSnaps.length > 0
                ? `好一记下马威！${r.streakSnaps[0].breakerName} 硬生生斩断 ${r.streakSnaps[0].victimName} 的 ${r.streakSnaps[0].streak} 连胜，满堂喝彩！`
                : `这一合由 ${sp.winnerName ?? '双方平分秋色'} 技高一筹${sp.mvpDamage ? `，${sp.mvpDamage.name} 砍下 ${sp.mvpDamage.damage} 输出荣膺头功` : ''}！`;
      } else {
        openingHook = `${r.roundKey} 诸路豪强整军备战，蓄力待发。`;
        closingVerdict = `回合暂歇，台上尚余 ${r.aliveCountAfter} 人角逐封神榜。`;
      }
    } else {
      // ==================== 🔥 激情电竞风 ====================
      if (r.roundType === 'auction') {
        const topNote = r.auctionNotes[0] ?? '三件拍品登场，暗标心理博弈全面打响！';
        openingHook = `进入 ${r.roundKey} 暗标拍卖！钱袋子里的心理战比团战更刺激，谁会一锤定音抢下核心拼图？`;
        closingVerdict = `锤落成交！${topNote}`;
      } else if (r.roundType === 'pve' && sp) {
        openingHook = `${r.roundKey} 野怪资源回合，${sp.focusName} 已经架起 ${sp.focusComp} 雏形，看看能爆出什么关键神兵！`;
        closingVerdict = `稳稳收下战利品，下一回合立刻切入真刀真枪的 PvP 正面交锋！`;
      } else if (sp) {
        const grudge = (sp.priorMeetings ?? 0) >= 2 ? `冤家路窄！这已经是 ${sp.focusName} 和 ${sp.opponentName} 第 ${(sp.priorMeetings ?? 0) + 1} 次撞车，` : '';
        openingHook = isFinalRound
          ? `决胜时刻到了！${r.roundKey} 终极一战——${sp.focusName}（${sp.focusComp}，${sp.focusHpBefore}血）正面硬刚 ${sp.opponentName}（${sp.opponentComp ?? '决赛劲旅'}），全场的悬念都将在这几十秒彻底揭晓！`
          : r.threeStarEvents.length > 0
            ? `天哪！${r.threeStarEvents[0].name} 追出三星 ${r.threeStarEvents[0].champion} 了！！全场瞬间沸腾，镜头立刻锁定三星首秀！`
            : isChampLowMoment
              ? `注意看！${champ.name} 血线拉响警报跌到 ${champ.minHpSeen} 血！所有人都觉得他要交代了，但翻盘的火种或许正从此刻点燃！`
              : `${r.roundKey} 焦点交锋！${grudge}${sp.focusName}（${sp.focusComp}）正面迎战 ${sp.opponentName}！`;
        if (sp.reachedOvertime) {
          combatCallout = `打进 30 秒加时赛了！！双方伤害疯狂飙升，现在拼的就是最后一口大招！`;
        } else if (sp.mvpDamage && sp.mvpDamage.damage >= 3500) {
          const mvpSide = sp.mvpDamage.team === 0 ? sp.focusName : sp.opponentName;
          combatCallout = `看 ${mvpSide} 的 ${sp.mvpDamage.star}★ ${sp.mvpDamage.name}！！这波直接接管比赛，狂轰 ${sp.mvpDamage.damage} 点输出！`;
        }
        closingVerdict = isFinalRound
          ? `比赛结束了！！恭喜 ${champ.name} 笑到最后成功吃鸡！！${sp.mvpDamage ? `${sp.mvpDamage.name} 决胜团战狂轰 ${sp.mvpDamage.damage} 伤害一锤定音！` : ''}`
          : r.eliminations.length > 0
            ? `残酷的淘汰时刻！${r.eliminations.map((e) => `${e.name}（第${e.placement}名）`).join('、')} 告别舞台，全场只剩最后 ${r.aliveCountAfter} 人！`
            : r.streakSnaps.length > 0
              ? `大冷门！！${r.streakSnaps[0].breakerName} 直接斩断 ${r.streakSnaps[0].victimName} 的 ${r.streakSnaps[0].streak} 连胜，格局瞬间洗牌！`
              : `${sp.winnerName ?? '双方握手言和'} 拿下关键一分${sp.mvpDamage ? `，${sp.mvpDamage.name}(${sp.mvpDamage.damage}) 荣膺本场 MVP` : ''}！`;
      } else {
        openingHook = `${r.roundKey} 各家完成备战调整，准备迎战。`;
        closingVerdict = `回合结束，场上仍有 ${r.aliveCountAfter} 名选手角逐。`;
      }
    }

    rounds[r.roundIndex] = {
      roundIndex: r.roundIndex,
      roundKey: r.roundKey,
      emotion,
      moodFace,
      moodLabel,
      chapterTitle,
      focusPlayerId: sp?.focusPlayerId ?? r.leader?.playerId,
      openingHook,
      combatCallout,
      closingVerdict,
      keyPlayers: r.keyPlayers,
    };
  }

  const closingMonologue = isDouququ
    ? `行了兄弟们，这场长达 ${dossier.totalRounds} 回合的封神斗蛐蛐彻底收官！最终 ${champ.name} 靠着一套【${champ.finalComp}】（核心 ${champ.finalCarry}）以 ${champ.totalWins} 胜 ${champ.totalLosses} 负强势夺冠${hasMiracle ? `——中间掉到 ${champ.minHpSeen} 血愣是没死，这韧性谁看了不迷糊` : ''}${richestDead ? `；至于带着 ${richestDead.goldAtElimination} 金币光荣离场的 ${richestDead.name}，咱只能说下次记得花钱` : ''}！你觉得今天哪位 AI 最抽象？下局咱们接着看热闹！`
    : isPingshu
      ? `正所谓：封神台上风云变，一着妙手定乾坤！历经 ${dossier.totalRounds} 回合血战，${champ.name} 凭【${champ.finalComp}】与核心 ${champ.finalCarry} 傲视群雄，以 ${champ.totalWins} 胜 ${champ.totalLosses} 负荣登榜首${runner ? `，${runner.name} 屈居亚军亦虽败犹荣` : ''}。列位看官，咱们下局封神台再会！`
      : `这就是本场 ${dossier.totalRounds} 回合跌宕起伏的完整战局！${champ.name} 最终凭借【${champ.finalComp}】（核心 ${champ.finalCarry}）以 ${champ.totalWins} 胜 ${champ.totalLosses} 负捧起冠军奖杯${hasMiracle ? `——从 ${champ.minHpSeen} 血绝地反击登顶堪称史诗` : ''}${runner ? `，也把掌声送给拼到最后一刻的亚军 ${runner.name}` : ''}！下局演播室再见！`;

  return {
    matchId: dossier.matchId,
    style,
    source: 'local_story',
    generatedAt: new Date().toISOString(),
    matchTitle,
    openingMonologue,
    storyArcsSummary: dossier.storyArcs.map((a) => `${a.title}：${a.summary}`),
    awardsSummary: dossier.awards,
    rounds,
    closingMonologue,
  };
}

/** Export the entire post-processed script as a clean Markdown voiceover script (ready for Bilibili / video recording!). */
export function exportScriptAsMarkdown(script: MatchBroadcastScript, dossier: MatchStoryDossier): string {
  const styleName =
    script.style === 'douququ' ? '电子斗蛐蛐整活风' : script.style === 'pingshu' ? '封神评书风' : '激情电竞风';
  const lines: string[] = [];
  lines.push(`# ${script.matchTitle}`);
  lines.push('');
  lines.push(`> 剧本风格：${styleName} ｜ 来源：${script.source === 'curated' ? `亲笔精修 (${script.modelLabel ?? 'Antigravity'})` : script.source === 'llm' ? `大模型 (${script.modelLabel})` : '本地剧情引擎'} ｜ 总回合：${dossier.totalRounds}`);
  lines.push('');
  lines.push(`## 🎬 开场口播`);
  lines.push(script.openingMonologue);
  lines.push('');
  if (script.awardsSummary.length > 0) {
    lines.push(`## 🏅 本局整活颁奖台`);
    for (const a of script.awardsSummary) {
      lines.push(`- **${a.icon} ${a.title} — ${a.winnerName}**：${a.roast}`);
    }
    lines.push('');
  }
  lines.push(`## 📽 逐回合分镜解说脚本`);
  for (const r of dossier.rounds) {
    const entry = script.rounds[r.roundIndex];
    if (!entry) continue;
    const mood = MOOD_FACE_META[entry.moodFace];
    lines.push(`### ${r.roundKey}${entry.chapterTitle ? ` · ${entry.chapterTitle}` : ''} [${mood.emoji} ${entry.moodLabel}]`);
    lines.push(`- **开场**：${entry.openingHook}`);
    if (entry.combatCallout) lines.push(`- **高能**：${entry.combatCallout}`);
    lines.push(`- **落幕**：${entry.closingVerdict}`);
    lines.push('');
  }
  lines.push(`## 🏆 终局收官口播`);
  lines.push(script.closingMonologue);
  return lines.join('\n');
}
