import { describe, expect, it } from 'vitest';
import { SeededRng, deepClone } from '@arena/shared';
import { MatchEngine } from '@arena/game-core';
import { runAiTurnsForCurrentPhase } from '@arena/ai-sdk';
import { EIGHT_ARENA_BOTS } from '@arena/bots';
import { exportMatchReplay, verifyAndReplayMatch } from '@arena/replay';
import {
  analyzePlayerIntent,
  buildAuctionCommentary,
  buildCombatBeats,
  buildPrepCommentary,
  buildRoundPostCombatCommentary,
  createMatchNameResolver,
  findNearThreeStar,
  formatSpeechText,
  pickDirectorSpotlight,
  resolvePlayerDisplayName,
} from '../apps/client/src/commentary/commentaryEngine';
import {
  exportScriptAsMarkdown,
  extractMatchStoryDossier,
  generateLocalBroadcastScript,
} from '../apps/client/src/commentary/storyScriptEngine';
import {
  buildLlmMessages,
  extractJsonObjectFromText,
  mergeLlmScriptWithBaseline,
  serializeDossierForLlm,
} from '../apps/client/src/commentary/llmScriptGenerator';

function createEightAiMatch(seed: number) {
  const engine = new MatchEngine({
    matchId: `commentary_test_${seed}`,
    seed,
    recordCombatEvents: true,
    players: EIGHT_ARENA_BOTS.map((b, i) => ({
      playerId: `p${i}`,
      name: b.meta.name,
      isHuman: false,
      botId: b.meta.id,
    })),
  });
  const botMap = new Map(EIGHT_ARENA_BOTS.map((b, i) => [`p${i}`, b]));
  const aiRng = new SeededRng(seed ^ 0x51a7b3);
  return { engine, botMap, aiRng };
}

describe('AI Match Commentary & Smart Director Engine', () => {
  it('detects near-3-star chase, roll-down intent, and formats natural speech text', () => {
    const { engine } = createEightAiMatch(20261231);
    const p = engine.players[0];
    p.hp = 24;
    p.gold = 12;
    p.level = 6;
    p.board = [
      {
        instanceId: 'u_a',
        championId: 'chiyu',
        star: 2,
        items: ['titan_cleaver', 'blood_reaver'],
        location: 'board',
        row: 0,
        col: 2,
        benchSlot: -1,
      },
    ];
    p.bench = [
      {
        instanceId: 'u_b',
        championId: 'chiyu',
        star: 2,
        items: [],
        location: 'bench',
        row: -1,
        col: -1,
        benchSlot: 0,
      },
      {
        instanceId: 'u_c',
        championId: 'chiyu',
        star: 1,
        items: [],
        location: 'bench',
        row: -1,
        col: -1,
        benchSlot: 1,
      },
      {
        instanceId: 'u_d',
        championId: 'chiyu',
        star: 1,
        items: [],
        location: 'bench',
        row: -1,
        col: -1,
        benchSlot: 2,
      },
    ];

    const near = findNearThreeStar(p);
    expect(near.length).toBe(1);
    expect(near[0].copies).toBe(8);
    expect(near[0].missing).toBe(1);

    const actions = Array.from({ length: 5 }, (_, idx) => ({
      seq: idx + 1,
      roundIndex: 12,
      roundKey: '3-3',
      phase: 'planning' as const,
      playerId: p.playerId,
      action: { type: 'REFRESH_SHOP' as const },
      summary: '刷新商店 (-2g)',
    }));
    const profile = analyzePlayerIntent(p, actions, 3);
    expect(profile.intentTag).toBe('残血梭哈');
    expect(profile.intentOneLiner).toContain('连刷 5 次');
    expect(profile.intentOneLiner).toContain('听牌只差 1 张');

    const speech = formatSpeechText('🏆 Lv.8 孙悟空 3★ 剩 18g vs 对手 12 HP');
    expect(speech).toContain('8人口');
    expect(speech).toContain('三星');
    expect(speech).toContain('18金币');
    expect(speech).toContain('对阵');
    expect(speech).toContain('12血量');
    expect(speech).not.toContain('🏆');
  });

  it('produces complete prep, auction, in-combat beats, post-combat and director commentary across a full 8-AI match', () => {
    const { engine, botMap, aiRng } = createEightAiMatch(88421);

    let prepCount = 0;
    let auctionCount = 0;
    let combatBeatsTotal = 0;
    let spotlightCount = 0;
    let eliminationNotes = 0;

    while (!engine.isFinished()) {
      const rIndex = engine.roundIndex;
      const rKey = engine.roundKey;
      const rStage = engine.stage;
      const logStart = engine.actionLog.length;

      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') {
        engine.resolveAugmentPhase();
        runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      }
      const roundActions = engine.actionLog.slice(logStart);

      if (engine.phase === 'auction') {
        const aRes = engine.resolveAuctionPhase();
        const aucItems = buildAuctionCommentary(rIndex, aRes, engine.players);
        expect(aucItems.length).toBe(aRes.lots.length);
        auctionCount += aucItems.length;
      } else {
        const prep = buildPrepCommentary({
          roundIndex: rIndex,
          roundKey: rKey,
          stage: rStage,
          players: engine.players,
          roundActions,
          povPlayerId: 'p0',
        });
        expect(Object.keys(prep.profilesByPlayerId).length).toBe(8);
        expect(prep.items.length).toBeGreaterThan(0);
        prepCount += prep.items.length;

        const playersBefore = deepClone(engine.players);
        const pairings = engine.beginCombatPhase();
        const spot = pickDirectorSpotlight({
          roundKey: rKey,
          pairings,
          playersBefore,
          roundActions,
        });
        expect(spot).not.toBeNull();
        spotlightCount++;

        const focusedPair = pairings[spot!.pairingIndex];
        const beats = buildCombatBeats({
          combatResult: focusedPair.result,
          roundKey: rKey,
          team0Name: spot!.focusName,
          team1Name: spot!.opponentName,
          spotlightBadge: spot!.badge,
          isPve: focusedPair.isPve,
        });
        expect(beats.length).toBeGreaterThanOrEqual(2);
        // Beats must be sorted monotonically in combat timeline order
        for (let i = 1; i < beats.length; i++) {
          expect(beats[i].t).toBeGreaterThanOrEqual(beats[i - 1].t);
        }
        combatBeatsTotal += beats.length;

        const summary = engine.finishCombatPhase();
        const post = buildRoundPostCombatCommentary({
          roundIndex: rIndex,
          roundKey: rKey,
          pairings,
          playersBefore,
          playersAfter: engine.players,
          eliminatedPlayerIds: summary.eliminatedPlayerIds,
          povPlayerId: spot!.focusPlayerId,
        });
        eliminationNotes += post.filter((i) => i.badge === '淘汰出局').length;
      }
    }

    expect(prepCount).toBeGreaterThan(15);
    expect(auctionCount).toBeGreaterThan(0);
    expect(spotlightCount).toBeGreaterThan(10);
    expect(combatBeatsTotal).toBeGreaterThan(30);
    expect(eliminationNotes).toBeGreaterThanOrEqual(6);
  });

  it('prioritizes final 2-player showdown and elimination matches in Smart Director', () => {
    const { engine, botMap, aiRng } = createEightAiMatch(99105);
    // Advance to Stage 2 PvP
    while (engine.stage < 2 || engine.getRoundType() !== 'pvp') {
      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }

    runAiTurnsForCurrentPhase(engine, botMap, aiRng);
    // Set one player to 1 HP to trigger an elimination fight
    engine.players[2].hp = 1;
    const playersBefore = deepClone(engine.players);
    const pairings = engine.beginCombatPhase();
    const spot = pickDirectorSpotlight({
      roundKey: engine.roundKey,
      pairings,
      playersBefore,
    });
    expect(spot).not.toBeNull();
    // If p2 lost the fight, director must classify it as an elimination match
    const p2Pair = pairings.find((p) => p.team0PlayerId === 'p2' || (!p.isGhost && p.team1PlayerId === 'p2'));
    const p2Died =
      p2Pair &&
      ((p2Pair.team0PlayerId === 'p2' && p2Pair.result.playerDamageToTeam0 >= 1) ||
        (!p2Pair.isGhost && p2Pair.team1PlayerId === 'p2' && p2Pair.result.playerDamageToTeam1 >= 1));
    if (p2Died) {
      expect(spot!.badge).toBe('生死淘汰战');
      expect(spot!.score).toBeGreaterThanOrEqual(110);
    }
    engine.finishCombatPhase();
  });

  it('calls every AI by its clean strategy name without numeric code prefixes or suffixes', () => {
    expect(resolvePlayerDisplayName({ name: 'AI-01 守财者', botId: 'econ_keeper' })).toBe('守财者');
    expect(resolvePlayerDisplayName({ name: 'AI-BASE 均衡基准', botId: 'baseline_balanced' })).toBe('均衡基准');
    expect(resolvePlayerDisplayName({ name: 'star_chaser', botId: 'star_chaser' })).toBe('追星者');
    expect(resolvePlayerDisplayName({ name: 'tide_1', botId: 'gpt_tide_v1' })).toBe('潮汐');
    expect(resolvePlayerDisplayName({ name: 'GPT 潮汐 V1 (tide_1)' })).toBe('GPT 潮汐 V1');
    expect(resolvePlayerDisplayName({ name: '青云剑阵#1', botId: 'qingyun' })).toBe('青云剑阵');

    const resolver = createMatchNameResolver([
      { playerId: 'p0', name: 'AI-03 追星者', botId: 'star_chaser' },
      { playerId: 'p1', name: '玄机棋圣', botId: 'xuanji' },
      { playerId: 'p2', name: '玄机棋圣', botId: 'xuanji' },
    ]);
    expect(resolver({ playerId: 'p0', name: 'AI-03 追星者', botId: 'star_chaser' } as any)).toBe('追星者');
    expect(resolver({ playerId: 'p1', name: '玄机棋圣', botId: 'xuanji' } as any)).toBe('玄机棋圣·甲');
    expect(resolver({ playerId: 'p2', name: '玄机棋圣', botId: 'xuanji' } as any)).toBe('玄机棋圣·乙');
  });

  it('extracts full-match story dossier and builds dramatic esports/pingshu post-processed scripts & LLM merges', () => {
    const { engine, botMap, aiRng } = createEightAiMatch(55129);
    while (!engine.isFinished()) {
      runAiTurnsForCurrentPhase(engine, botMap, aiRng);
      if (engine.phase === 'augment_select') engine.resolveAugmentPhase();
      else if (engine.phase === 'auction') engine.resolveAuctionPhase();
      else engine.resolveCombatPhase();
    }
    const replay = exportMatchReplay(engine);
    const verified = verifyAndReplayMatch(replay, false);
    expect(verified.ok).toBe(true);

    const dossier = extractMatchStoryDossier(replay.matchId, verified);
    expect(dossier.totalRounds).toBe(verified.frames.length);
    expect(dossier.standings.length).toBe(8);
    expect(dossier.storyArcs.length).toBeGreaterThan(0);

    // Ensure dossier never leaks AI-01 / guest1 numeric codes
    const serialized = serializeDossierForLlm(dossier);
    expect(serialized).not.toMatch(/AI-0\d|AI-BASE|guest\d/i);
    expect(serialized).toContain(dossier.champion.name);

    const douququScript = generateLocalBroadcastScript(dossier, 'douququ');
    const esportsScript = generateLocalBroadcastScript(dossier, 'esports');
    const pingshuScript = generateLocalBroadcastScript(dossier, 'pingshu');
    expect(douququScript.openingMonologue).toContain('电子斗蛐蛐');
    expect(douququScript.awardsSummary.length).toBeGreaterThan(0);
    expect(esportsScript.matchTitle).not.toBe(pingshuScript.matchTitle);
    expect(pingshuScript.openingMonologue).toContain('列位看官');
    expect(Object.keys(douququScript.rounds).length).toBe(dossier.totalRounds);

    const mdExport = exportScriptAsMarkdown(douququScript, dossier);
    expect(mdExport).toContain('开场口播');
    expect(mdExport).toContain('本局整活颁奖台');

    // Prompt builder & robust JSON extraction (handles <think> + fenced markdown + awards + moodFace)
    const msgs = buildLlmMessages(dossier, 'douququ', '多抓带钱入土的槽点');
    expect(msgs.length).toBe(2);
    expect(msgs[0].content).toContain('电子斗蛐蛐');
    expect(msgs[0].content).toContain('多抓带钱入土的槽点');

    const firstRoundIdx = dossier.rounds[0].roundIndex;
    const fakeLlmReply = `<think>先分析一下整局最抽象的名场面...</think>
\`\`\`json
{
  "matchTitle": "【电子斗蛐蛐】八个AI互坑的爆笑之夜",
  "openingMonologue": "兄弟们，又到了喜闻乐见的电子斗蛐蛐环节！",
  "storyArcsSummary": ["绝境锁血的史诗逆袭", "揣着巨款安详离场"],
  "awardsSummary": [
    { "id": "a1", "icon": "⚰️", "title": "带钱入土奖", "winnerName": "${dossier.champion.name}", "roast": "差点把银行搬进棺材！" }
  ],
  "closingMonologue": "行了兄弟们，下局接着看热闹！",
  "rounds": [
    {
      "roundIndex": ${firstRoundIdx},
      "emotion": "hype",
      "moodFace": "clown",
      "moodLabel": "抽象整活",
      "chapterTitle": "第一幕·好戏开场",
      "openingHook": "开局各家都在憋坏水，火药味已经拉满！",
      "closingVerdict": "热身结束，下面才是真刀真枪的互坑！"
    }
  ]
}
\`\`\``;
    const extracted = extractJsonObjectFromText(fakeLlmReply);
    const merged = mergeLlmScriptWithBaseline(extracted, dossier, 'douququ', 'deepseek-chat');
    expect(merged.source).toBe('llm');
    expect(merged.modelLabel).toBe('deepseek-chat');
    expect(merged.matchTitle).toBe('【电子斗蛐蛐】八个AI互坑的爆笑之夜');
    expect(merged.awardsSummary[0].title).toBe('带钱入土奖');
    expect(merged.rounds[firstRoundIdx].moodFace).toBe('clown');
    expect(merged.rounds[firstRoundIdx].moodLabel).toBe('抽象整活');
    expect(merged.rounds[firstRoundIdx].openingHook).toBe('开局各家都在憋坏水，火药味已经拉满！');
    expect(Object.keys(merged.rounds).length).toBe(dossier.totalRounds);
  });
});
