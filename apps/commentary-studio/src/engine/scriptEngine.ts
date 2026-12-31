import type {
  AiMoodFace,
  CommentaryEmotion,
  CommentaryStyle,
  DialogueLine,
  HostMode,
  MatchIntelligenceDossier,
  RoundCalloutCard,
  RoundIntelligence,
  SpeakerConfig,
  StudioBroadcastScript,
  StudioRoundScript,
  UpstreamBroadcastScript,
} from '../shared/types';

export interface VoicePresetOption {
  id: string;
  label: string;
  persona: string;
  sampleText: string;
}

export const EDGE_VOICE_CATALOG: VoicePresetOption[] = [
  {
    id: 'zh-CN-YunxiNeural',
    label: '云希 · 年轻男解说（网感/吐槽）',
    persona: 'B站斗蛐蛐主解说',
    sampleText: '兄弟们，八个AI关进封神牌桌，这把节目效果直接拉满！',
  },
  {
    id: 'zh-CN-XiaoyiNeural',
    label: '晓伊 · 灵动女搭档（毒舌/捧哏）',
    persona: '双口相声毒舌搭档',
    sampleText: '等会儿，他兜里揣着四十多块钱就这么直接出局了？真行！',
  },
  {
    id: 'zh-CN-YunjianNeural',
    label: '云健 · 热血体育男声（团战/评书）',
    persona: '大赛主解说 / 评书先生',
    sampleText: '双方核心已经拉满蓝条，这波大招谁先放出来，谁就能带走冠军！',
  },
  {
    id: 'zh-CN-XiaoxiaoNeural',
    label: '晓晓 · 沉稳女分析师（战术/播音）',
    persona: '职业赛事战术分析',
    sampleText: '从胜率曲线看，四杠四拍卖行这手二郎神直接改写了整局走势。',
  },
  {
    id: 'zh-CN-YunyangNeural',
    label: '云扬 · 新闻播报男声（专业解构）',
    persona: '专业赛事复盘官',
    sampleText: '我们复盘一下经济效率，前期卖血连败换来的利息红利非常扎实。',
  },
  {
    id: 'zh-CN-liaoning-XiaobeiNeural',
    label: '小贝 · 东北方言（爆笑彩蛋）',
    persona: '东北整活捧哏',
    sampleText: '哎呀妈呀，连刷五次商店一个星没升，发牌员这是专门盯着他坑啊！',
  },
];

export function defaultHostsForStyle(style: CommentaryStyle): StudioBroadcastScript['hosts'] {
  if (style === 'esports') {
    return {
      hostA: {
        role: 'hostA',
        displayName: '云健',
        title: '主解说 · 团战控场',
        avatarGlyph: '健',
        accentColor: '#E5534B',
        ttsProvider: 'edge',
        voiceId: 'zh-CN-YunjianNeural',
        rateDelta: 0,
        pitchDelta: 0,
      },
      hostB: {
        role: 'hostB',
        displayName: '晓晓',
        title: '战术分析 · 经济洞察',
        avatarGlyph: '晓',
        accentColor: '#2DD4BF',
        ttsProvider: 'edge',
        voiceId: 'zh-CN-XiaoxiaoNeural',
        rateDelta: 0,
        pitchDelta: 0,
      },
      announcer: {
        role: 'announcer',
        displayName: '演武司仪',
        title: '赛事播报',
        avatarGlyph: '司',
        accentColor: '#E6B450',
        ttsProvider: 'edge',
        voiceId: 'zh-CN-YunyangNeural',
        rateDelta: 0,
        pitchDelta: -1,
      },
    };
  }
  if (style === 'pingshu') {
    return {
      hostA: {
        role: 'hostA',
        displayName: '云健先生',
        title: '封神评书 · 醒木主讲',
        avatarGlyph: '书',
        accentColor: '#E6B450',
        ttsProvider: 'edge',
        voiceId: 'zh-CN-YunjianNeural',
        rateDelta: -2,
        pitchDelta: -1,
      },
      hostB: {
        role: 'hostB',
        displayName: '小贝',
        title: '捧哏茶客 · 插科打诨',
        avatarGlyph: '茶',
        accentColor: '#2DD4BF',
        ttsProvider: 'edge',
        voiceId: 'zh-CN-liaoning-XiaobeiNeural',
        rateDelta: 2,
        pitchDelta: 1,
      },
      announcer: {
        role: 'announcer',
        displayName: '演武司仪',
        title: '封神榜官',
        avatarGlyph: '榜',
        accentColor: '#E5534B',
        ttsProvider: 'edge',
        voiceId: 'zh-CN-YunyangNeural',
        rateDelta: 0,
        pitchDelta: -1,
      },
    };
  }
  // douququ & short_clip
  return {
    hostA: {
      role: 'hostA',
      displayName: '云希',
      title: style === 'short_clip' ? '高能快嘴主理人' : '电子斗蛐蛐主解说',
      avatarGlyph: '希',
      accentColor: '#E5534B',
      ttsProvider: 'edge',
      voiceId: 'zh-CN-YunxiNeural',
      rateDelta: style === 'short_clip' ? 6 : 2,
      pitchDelta: 0,
    },
    hostB: {
      role: 'hostB',
      displayName: '晓伊',
      title: style === 'short_clip' ? '弹幕嘴替搭档' : '毒舌整活副驾',
      avatarGlyph: '伊',
      accentColor: '#2DD4BF',
      ttsProvider: 'edge',
      voiceId: 'zh-CN-XiaoyiNeural',
      rateDelta: style === 'short_clip' ? 6 : 2,
      pitchDelta: 1,
    },
    announcer: {
      role: 'announcer',
      displayName: '演武司仪',
      title: '颁奖司仪',
      avatarGlyph: '司',
      accentColor: '#E6B450',
      ttsProvider: 'edge',
      voiceId: 'zh-CN-YunyangNeural',
      rateDelta: 0,
      pitchDelta: 0,
    },
  };
}

export function cleanSpeechText(raw: string): string {
  if (!raw) return '';
  let s = raw;
  s = s.replace(/3★/g, '三星').replace(/2★/g, '二星').replace(/1★/g, '一星');
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '');
  s = s.replace(/Lv\.(\d+)/gi, '$1人口');
  s = s.replace(/(\d+)\s*g\b/gi, '$1金币');
  s = s.replace(/(\d+)\s*HP\b/gi, '$1血量');
  s = s.replace(/\bvs\b/gi, '对阵');
  s = s.replace(/[【】[\]「」]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pick<T>(seed: number, items: readonly T[]): T {
  return items[Math.abs(seed) % items.length];
}

function buildMatchTitle(dossier: MatchIntelligenceDossier, style: CommentaryStyle): {
  matchTitle: string;
  subtitle: string;
  coverHeadline: string;
  coverTagline: string;
} {
  const champ = dossier.champion;
  const ru = dossier.runnerUp;
  const tragic3 = dossier.standings.find((p) => p.threeStarsHit.length >= 2 && p.placement >= 5);
  const comeback = champ.minHpSeen <= 22;

  if (style === 'esports') {
    return {
      matchTitle: `《弈境：封神西游》八强巅峰赛：${champ.name}【${champ.finalComp}】${
        comeback ? `${champ.minHpSeen}血极限逆转` : '强势运营'
      }登顶`,
      subtitle: `${dossier.totalRounds}回合全复盘 · 决赛 ${champ.name} vs ${ru?.name ?? '群雄'}`,
      coverHeadline: comeback ? `${champ.minHpSeen}血逆天改命！` : `${champ.name}封神登基`,
      coverTagline: `${champ.finalComp} · 决赛复盘`,
    };
  }
  if (style === 'pingshu') {
    return {
      matchTitle: `封神演武评书：八路奇谋争霸，${champ.name}祭出${champ.finalComp}力压群雄！`,
      subtitle: `全本 ${dossier.totalRounds} 回合 · 醒木惊堂`,
      coverHeadline: `封神牌桌演义`,
      coverTagline: `${champ.name}一战封神`,
    };
  }
  if (style === 'short_clip') {
    const hook = tragic3
      ? `追出${tragic3.threeStarsHit.length}个三星拿第${tragic3.placement}？！`
      : comeback
      ? `${champ.minHpSeen}血绝境反杀夺冠！`
      : `8个AI封神死斗名场面！`;
    return {
      matchTitle: `${hook}${champ.name}靠【${champ.finalComp}】杀穿决赛圈！`,
      subtitle: `高能浓缩 ${dossier.highlightRoundIndices.length} 个核爆回合`,
      coverHeadline: hook,
      coverTagline: `${champ.name} vs ${ru?.name ?? '七强'}`,
    };
  }

  // douququ
  const title = tragic3
    ? `把8个AI关进封神牌桌：${tragic3.name}追出${tragic3.threeStarsHit.length}个三星拿第${tragic3.placement}，${champ.name}${
        comeback ? `${champ.minHpSeen}血锁血` : '强势运营'
      }逆转夺冠！`
    : comeback && ru
    ? `电子斗蛐蛐名场面！${champ.name}${champ.minHpSeen}血绝境北伐，决赛硬刚${ru.name}封神登基！`
    : `把8个AI关进封神演武台：${dossier.totalRounds}回合修罗场，${champ.name}携【${champ.finalComp}】笑傲全场！`;

  return {
    matchTitle: title,
    subtitle: `${dossier.totalRounds} 回合 · 胜率与暗标全透视 · 双人斗蛐蛐演播室`,
    coverHeadline: tragic3
      ? `${tragic3.threeStarsHit.length}个三星拿第${tragic3.placement}？！`
      : comeback
      ? `${champ.minHpSeen}血锁血翻盘！`
      : `8路AI封神死斗！`,
    coverTagline: `${champ.name}【${champ.finalComp}】夺冠`,
  };
}

function classifyRoundEmotion(r: RoundIntelligence, isFinal: boolean): {
  emotion: CommentaryEmotion;
  moodFace: AiMoodFace;
  moodLabel: string;
} {
  if (isFinal) return { emotion: 'triumph', moodFace: 'crown', moodLabel: '封神登基' };
  if (r.aliveCountBefore === 2) return { emotion: 'climax', moodFace: 'fire', moodLabel: '巅峰决战' };
  if (r.spotlight?.clutch) return { emotion: 'climax', moodFace: 'shock', moodLabel: '残局奇迹' };
  if (r.threeStars.length > 0) return { emotion: 'hype', moodFace: 'fire', moodLabel: '三星出山' };
  if (r.eliminations.length > 0) return { emotion: 'tragic', moodFace: 'broken', moodLabel: '含恨离场' };
  if (r.roundType === 'auction') return { emotion: 'hype', moodFace: 'greedy', moodLabel: '暗标修罗场' };
  if (r.blunders.length > 0) return { emotion: 'banter', moodFace: 'clown', moodLabel: '抽象整活' };
  if (r.spotlight?.reachedOvertime) return { emotion: 'hype', moodFace: 'sweat', moodLabel: '加时血战' };
  if (r.roundType === 'pve') return { emotion: 'calm', moodFace: 'smug', moodLabel: '开荒打野' };
  return { emotion: 'build', moodFace: 'smug', moodLabel: '运营博弈' };
}

function buildRoundCallout(r: RoundIntelligence, isFinal: boolean): RoundCalloutCard | undefined {
  if (isFinal) {
    return {
      icon: '👑',
      title: '冠军诞生',
      subtitle: r.spotlight?.winnerName ? `${r.spotlight.winnerName} 登顶封神` : '终局决战落幕',
      tone: 'gold',
    };
  }
  if (r.threeStars.length > 0) {
    const t = r.threeStars[0];
    return {
      icon: '⭐',
      title: `三星${t.champion}降临`,
      subtitle: `${t.name} 追出 ${t.cost}费三星核心`,
      tone: 'gold',
    };
  }
  if (r.spotlight?.clutch) {
    return {
      icon: '⚡',
      title: '丝血残局奇迹',
      subtitle: `${r.spotlight.clutch.ownerName} ${r.spotlight.clutch.unitName} 独守收割`,
      tone: 'cinnabar',
    };
  }
  if (r.roundType === 'auction' && r.auctionDrama?.mostContestedLot) {
    const m = r.auctionDrama.mostContestedLot;
    return {
      icon: '🔨',
      title: `${m.bidderCount}家疯抢暗标`,
      subtitle: `${m.winnerName} ${m.paidPrice}g 拿下【${m.lotName}】`,
      tone: 'violet',
    };
  }
  if (r.eliminations.length > 0) {
    const e = r.eliminations[0];
    return {
      icon: '💀',
      title: `${e.name} 淘汰出局`,
      subtitle: `锁定第 ${e.placement} 名 · 遗留 ${e.goldLeft}g`,
      tone: 'cinnabar',
    };
  }
  if (r.blunders.length > 0) {
    return {
      icon: '🤡',
      title: '牌桌整活名场面',
      subtitle: `${r.blunders[0].playerName} 触发高能槽点`,
      tone: 'violet',
    };
  }
  if (r.biggestWinProbSwing && Math.abs(r.biggestWinProbSwing.delta) >= 14) {
    const sw = r.biggestWinProbSwing;
    return {
      icon: '📈',
      title: '夺冠胜率大反转',
      subtitle: `${sw.playerName} 胜率 ${sw.delta > 0 ? '+' : ''}${sw.delta}%`,
      tone: 'jade',
    };
  }
  return undefined;
}

function buildRoundDanmaku(r: RoundIntelligence, isFinal: boolean): string[] {
  const dm: string[] = [];
  if (isFinal) {
    dm.push('恭迎新王登基！！！', '太精彩了这一把', 'GGWP 封神之战！', '年度最佳电子斗蛐蛐');
  }
  for (const t of r.threeStars) {
    dm.push(`卧槽 三星${t.champion}！！`, `${t.name}这把胡麻了`, '前排瑟瑟发抖');
  }
  if (r.spotlight?.clutch) {
    dm.push('1vN 锁血奇迹！！', `${r.spotlight.clutch.unitName}太离谱了`, '血条消失术失败哈哈');
  }
  if (r.spotlight?.reachedOvertime) {
    dm.push('30秒加时开启！', '两边都是铁龟壳啊', '加时战神上线');
  }
  for (const e of r.eliminations) {
    dm.push(
      e.goldLeft >= 30 ? `${e.name}带${e.goldLeft}块钱走咯哈哈` : `致敬${e.name}，第${e.placement}名下班`
    );
  }
  for (const b of r.blunders) {
    if (b.kind === 'empty_rolldown') dm.push(`${b.playerName}纯纯给发牌员送钱`, '空D现场笑死');
    else if (b.kind === 'item_hoarder') dm.push('装备栏快溢出了喂！', '留着过年呢？');
    else if (b.kind === 'auction_steal') dm.push('血赚白嫖！！', '全场没人抬价笑死');
  }
  if (r.roundType === 'auction' && r.auctionDrama?.mostContestedLot) {
    dm.push(
      `${r.auctionDrama.mostContestedLot.bidderCount}个人抢一个，太卷了！`,
      '暗标次价心理博弈拉满'
    );
  }
  if (r.streakSnaps.length > 0) {
    dm.push(`连胜断了！！${r.streakSnaps[0].breakerName}立大功`);
  }
  if (dm.length === 0) {
    dm.push(
      r.roundType === 'pve' ? '前期打野先看装备掉落' : `${r.roundKey} 节奏提速了`,
      r.spotlight ? `看好${r.spotlight.focusName}这手阵容` : '八仙过海各显神通'
    );
  }
  return [...new Set(dm)].slice(0, 6);
}

function makeLine(
  id: string,
  speaker: 'hostA' | 'hostB' | 'announcer',
  hosts: StudioBroadcastScript['hosts'],
  text: string,
  emotion: CommentaryEmotion,
  beat: DialogueLine['beat'],
  extra: Partial<DialogueLine> = {}
): DialogueLine {
  return {
    id,
    speaker,
    speakerName: hosts[speaker].displayName,
    text,
    speechText: cleanSpeechText(text),
    emotion,
    beat,
    pauseAfterMs: speaker === 'hostA' ? 240 : 320,
    ...extra,
  };
}

/**
 * Deterministic, fact-grounded dual-host & single-host script generator.
 * Supports 4 styles (douququ / esports / pingshu / short_clip) and both duo & solo host modes.
 */
export function generateStudioScript(
  dossier: MatchIntelligenceDossier,
  options: {
    style?: CommentaryStyle;
    hostMode?: HostMode;
    hostsOverride?: Partial<StudioBroadcastScript['hosts']>;
  } = {}
): StudioBroadcastScript {
  const style: CommentaryStyle = options.style ?? 'douququ';
  const hostMode: HostMode = options.hostMode ?? 'duo';
  const baseHosts = defaultHostsForStyle(style);
  const hosts: StudioBroadcastScript['hosts'] = {
    hostA: { ...baseHosts.hostA, ...(options.hostsOverride?.hostA ?? {}) },
    hostB: { ...baseHosts.hostB, ...(options.hostsOverride?.hostB ?? {}) },
    announcer: { ...baseHosts.announcer, ...(options.hostsOverride?.announcer ?? {}) },
  };

  const titles = buildMatchTitle(dossier, style);
  const champ = dossier.champion;
  const ru = dossier.runnerUp;
  const highlightSet = new Set(dossier.highlightRoundIndices);
  const topArc = dossier.storyArcs[0];
  const secondArc = dossier.storyArcs[1];

  // 1. Opening Lines
  const openingLines: DialogueLine[] = [];
  if (style === 'esports') {
    openingLines.push(
      makeLine(
        'open-1',
        'hostA',
        hosts,
        `欢迎来到《弈境：封神西游》八强演武台！本局共鏖战 ${dossier.totalRounds} 个回合，八位风格迥异的 AI 棋手将在共享卡池与暗标次价拍卖的规则下展开正面博弈。`,
        'hype',
        'opening_monologue',
        { danmakuBurst: ['演播室上线！', '前排围观八强AI对决', '来看看胜率曲线'] }
      )
    );
    if (hostMode === 'duo') {
      openingLines.push(
        makeLine(
          'open-2',
          'hostB',
          hosts,
          `没错，赛前我扫了一眼全场数据曲线，这局可绝非一边倒——前期连胜压制、中期暗标卡位、后期高费成型一应俱全，而且有一位棋手在血线见底后打出了极其惊艳的运营转折。我们马上进入正片！`,
          'build',
          'opening_monologue'
        )
      );
    }
  } else if (style === 'pingshu') {
    openingLines.push(
      makeLine(
        'open-1',
        'hostA',
        hosts,
        `醒木一拍，诸位看官请坐稳！今日咱们讲一回《弈境：封神西游》八王争霸。牌桌之上八路人马各显神通，整整 ${dossier.totalRounds} 个回合杀得是天昏地暗、悬念迭起！`,
        'hype',
        'opening_monologue',
        { danmakuBurst: ['啪！醒木拍响了', '茶馆前排就座', '听先生说封神'] }
      )
    );
    if (hostMode === 'duo') {
      openingLines.push(
        makeLine(
          'open-2',
          'hostB',
          hosts,
          `哎哟先生您快别卖关子了！听说这桌不光有绝境封神的大英雄，还有追出三星却早早回老家的倒霉蛋，咱们这就掀开大幕瞧个明白！`,
          'banter',
          'opening_monologue'
        )
      );
    }
  } else if (style === 'short_clip') {
    openingLines.push(
      makeLine(
        'open-1',
        'hostA',
        hosts,
        `${titles.coverHeadline}今天把八个AI关进封神自走棋牌桌，${
          secondArc ? secondArc.title.replace(/[【】]/g, '') + '，' : ''
        }整整 ${dossier.totalRounds} 回合我们直接精选最爆的 ${dossier.highlightRoundIndices.length} 个核能回合，带你一口气看爽！`,
        'hype',
        'opening_monologue',
        { danmakuBurst: ['黄金三秒锁住了', '高能集锦走起！', '这局剧本谁写的'] }
      )
    );
    if (hostMode === 'duo') {
      openingLines.push(
        makeLine(
          'open-2',
          'hostB',
          hosts,
          `话不多说直接发车，先看牌桌第一波交火，谁在偷笑谁在坐牢马上见分晓！`,
          'hype',
          'opening_monologue'
        )
      );
    }
  } else {
    // douququ
    openingLines.push(
      makeLine(
        'open-1',
        'hostA',
        hosts,
        `兄弟们，又到了喜闻乐见的电子斗蛐蛐时间！今天把八位性格截然不同的 AI 塞进《弈境：封神西游》同一张牌桌，裁判铁面无私谁也不惯着。提前剧透一嘴——这 ${dossier.totalRounds} 个回合节目效果直接炸穿天花板！`,
        'hype',
        'opening_monologue',
        { danmakuBurst: ['电子斗蛐蛐开赛！', '兄弟们买定离手', '坐等抽象名场面'] }
      )
    );
    if (hostMode === 'duo') {
      openingLines.push(
        makeLine(
          'open-2',
          'hostB',
          hosts,
          `哈哈确实离谱，${
            secondArc ? secondArc.title.replace(/[【】]/g, '') : '有人前期嚣张后期翻车'
          }，还有人在决赛圈硬生生把胜率曲线掰成了过山车。镜头切进牌桌，看看今天谁是真战神、谁是顶级小丑！`,
          'banter',
          'opening_monologue'
        )
      );
    }
  }

  // 2. Round-by-Round Scripts
  const roundsMap: Record<number, StudioRoundScript> = {};

  for (let i = 0; i < dossier.rounds.length; i++) {
    const r = dossier.rounds[i];
    const isFinal = i === dossier.rounds.length - 1;
    const isHighlight = highlightSet.has(r.roundIndex);
    const seed = hashSeed(`${dossier.matchId}:${r.roundIndex}:${style}`);
    const { emotion, moodFace, moodLabel } = classifyRoundEmotion(r, isFinal);
    const calloutCard = buildRoundCallout(r, isFinal);
    const danmaku = buildRoundDanmaku(r, isFinal);
    const lines: DialogueLine[] = [];

    // Chapter title on key act transitions
    let chapterTitle: string | undefined;
    if (i === 0) chapterTitle = '第一幕 · 八强落座，各怀鬼胎';
    else if (r.roundType === 'auction') chapterTitle = `${r.roundKey} 暗标修罗场 · 心理博弈`;
    else if (r.threeStars.length > 0) chapterTitle = `三星降临 · ${r.threeStars[0].name}祭出三星${r.threeStars[0].champion}`;
    else if (r.aliveCountBefore === 2 && (i === 0 || dossier.rounds[i - 1].aliveCountBefore > 2)) {
      chapterTitle = '终章 · 封神双雄终极决战';
    } else if (r.roundKey === '2-1') chapterTitle = '第二幕 · 拔刀相见，硝烟初起';
    else if (r.roundKey === '4-1') chapterTitle = '第三幕 · 速八抢核，淘汰潮来袭';

    const sp = r.spotlight;
    const focusId = sp?.focusPlayerId ?? r.standings[0]?.playerId;

    if (r.roundType === 'auction') {
      const ad = r.auctionDrama;
      const mc = ad?.mostContestedLot;
      const st = ad?.biggestSteal;

      const openText = mc
        ? style === 'esports'
          ? `来到 ${r.roundKey} 暗标次价拍卖阶段！全桌共有 ${mc.bidderCount} 名选手同时竞价【${mc.lotName}】，竞争非常激烈，最终由${mc.winnerName}以 ${mc.paidPrice}g${
              mc.voucherUsed > 0 ? `（含${mc.voucherUsed}g逆风抵扣券）` : ''
            }成功拍得。`
          : style === 'pingshu'
          ? `单表这 ${r.roundKey} 暗标拍卖行开锣！一见【${mc.lotName}】亮出来，好家伙，${mc.bidderCount}路诸侯同时暗中递价，最终${mc.winnerName}掏出 ${mc.paidPrice} 两纹银将其收入囊中！`
          : `来到 ${r.roundKey} 暗标修罗场！一看见【${mc.lotName}】，全桌居然有 ${mc.bidderCount} 个AI同时红了眼疯狂递价，最后${mc.winnerName}靠 ${mc.paidPrice}g${
              mc.voucherUsed > 0 ? `加上${mc.voucherUsed}g逆风抵扣券` : ''
            }硬生生把货抢走了！`
        : `${r.roundKey} 暗标拍卖开启，各家暗自揣摩对手预算，在次价博弈里暗藏杀机。`;

      lines.push(
        makeLine(`r${r.roundIndex}-open`, 'hostA', hosts, openText, 'hype', 'round_open', {
          roundIndex: r.roundIndex,
          roundKey: r.roundKey,
          cameraFocusPlayerId: focusId,
          danmakuBurst: danmaku.slice(0, 3),
        })
      );

      const closeText = st
        ? hostMode === 'duo'
          ? `更逗的是另一件【${st.lotName}】，${st.winnerName}本来咬着牙标了 ${st.winningBid}g，结果全场居然没人跟他抬价，按 ${st.paidPrice}g 白白血省 ${st.saved}g，嘴都笑歪了！`
          : `反观【${st.lotName}】，${st.winnerName}狠心标出 ${st.winningBid}g，却因无人竞争只花 ${st.paidPrice}g 血省 ${st.saved}g，血赚一波！`
        : `${r.roundKey} 拍卖落槌，拿到关键拼图的席位马上就要在接下来的 PvP 里发力了！`;

      lines.push(
        makeLine(
          `r${r.roundIndex}-close`,
          hostMode === 'duo' ? 'hostB' : 'hostA',
          hosts,
          closeText,
          st ? 'banter' : 'build',
          'round_close',
          {
            roundIndex: r.roundIndex,
            roundKey: r.roundKey,
            cameraFocusPlayerId: focusId,
          }
        )
      );
    } else if (r.roundType === 'pve') {
      const top = r.standings[0];
      const openText =
        style === 'pingshu'
          ? `${r.roundKey} 尚在开荒探路，${top?.name ?? '榜首'}率先摆出【${top?.compLabel ?? '散搭阵型'}】轻取野怪，各家暗中积攒灵材法宝。`
          : `${r.roundKey} 野怪热身回合！导播先看${sp?.focusName ?? top?.name ?? '榜首'}，这套【${
              sp?.focusComp ?? top?.compLabel ?? '打工阵容'
            }】清野毫无压力，大家都在抓紧收散件、攒利息。`;
      lines.push(
        makeLine(`r${r.roundIndex}-open`, 'hostA', hosts, openText, 'calm', 'round_open', {
          roundIndex: r.roundIndex,
          roundKey: r.roundKey,
          cameraFocusPlayerId: focusId,
          danmakuBurst: danmaku.slice(0, 2),
        })
      );

      if (hostMode === 'duo' && (i === 0 || i === 2)) {
        const banterText =
          i === 0
            ? `现在牌桌上看着一团和气，等会儿进了二阶段真刀真枪干起来，看谁还笑得出来。`
            : `最后一波野怪清完，第一轮天命神通马上亮相，八个AI正式拔刀相见！`;
        lines.push(
          makeLine(`r${r.roundIndex}-close`, 'hostB', hosts, banterText, 'calm', 'round_close', {
            roundIndex: r.roundIndex,
            roundKey: r.roundKey,
            cameraFocusPlayerId: focusId,
          })
        );
      }
    } else if (sp) {
      // PvP Round
      const priorHint =
        sp.priorMeetings >= 2 && sp.priorScoreText
          ? `（此前双方交手 ${sp.priorMeetings} 次，战绩 ${sp.priorScoreText}）`
          : '';
      const probHint =
        style === 'esports'
          ? `赛前胜率模型给出 ${sp.focusName} ${sp.focusWinProbBefore}% 对 ${sp.opponentName} ${sp.opponentWinProbBefore}%。`
          : '';

      // 1) Opening hook
      let openText: string;
      if (isFinal) {
        openText =
          style === 'pingshu'
            ? `来到这最终决战 ${r.roundKey}！${sp.focusName}（${sp.focusHpBefore}血·${sp.focusComp}）与${sp.opponentName}（${sp.opponentHpBefore}血·${sp.opponentComp}）狭路相逢，胜者封神登基，败者饮恨退场！`
            : `${r.roundKey} 冠军终极决战打响！${sp.focusName}（${sp.focusHpBefore}血 · ${sp.focusComp}）正面硬刚 ${sp.opponentName}（${sp.opponentHpBefore}血 · ${sp.opponentComp}）${priorHint}！${probHint}`;
      } else if (r.threeStars.length > 0) {
        const t = r.threeStars[0];
        openText = `${r.roundKey} 核弹警报！${t.name}居然在准备阶段直接合出了三星${t.champion}！镜头立马锁定 ${sp.focusName}（${sp.focusComp}）对阵 ${sp.opponentName}（${sp.opponentComp}），看看这尊三星神兽到底有多能打！`;
      } else if (r.aliveCountBefore === 2) {
        openText = `${r.roundKey} 决赛圈生死拉锯继续！${sp.focusName}（${sp.focusHpBefore}血）再战 ${sp.opponentName}（${sp.opponentHpBefore}血）${priorHint}，每一滴血都值千金！`;
      } else {
        const openerTemplates = [
          `${r.roundKey}【${sp.badge}】镜头切向 ${sp.focusName}（${sp.focusHpBefore}血 · ${sp.focusComp}）迎战 ${sp.opponentName}（${sp.opponentHpBefore}血 · ${sp.opponentComp}）${priorHint}！${probHint}`,
          `进入 ${r.roundKey}，导播捕捉到关键对局：${sp.focusName}掏出【${sp.focusComp}】撞上 ${sp.opponentName}的【${sp.opponentComp}】${priorHint}！${probHint}`,
          `${r.roundKey} 牌桌升温！${sp.focusName}（${sp.focusHpBefore}血）和 ${sp.opponentName}（${sp.opponentHpBefore}血）正面碰头，双方阵型各有所长！${probHint}`,
        ];
        openText = pick(seed, openerTemplates);
      }

      lines.push(
        makeLine(`r${r.roundIndex}-open`, 'hostA', hosts, openText, isFinal ? 'climax' : emotion, 'round_open', {
          roundIndex: r.roundIndex,
          roundKey: r.roundKey,
          cameraFocusPlayerId: focusId,
          triggerAtCombatSec: 0,
          danmakuBurst: danmaku.slice(0, 3),
        })
      );

      // 2) Mid-combat callout (clutch / overtime / big MVP / blunder)
      let calloutText: string | null = null;
      let calloutEmotion: CommentaryEmotion = 'hype';
      if (sp.clutch) {
        calloutText =
          style === 'esports'
            ? `不可思议的残局处理！${sp.clutch.ownerName}的${sp.clutch.star}★${sp.clutch.unitName}在队友倒下后独挑大梁，狂斩 ${sp.clutch.kills} 个击杀并轰出 ${sp.clutch.damage} 点有效伤害，残血完成收割！`
            : `卧槽这也能赢？！${sp.clutch.ownerName}的${sp.clutch.star}★${sp.clutch.unitName}一个人扛着残血完成反杀，硬生生砍下 ${sp.clutch.kills} 杀、轰出 ${sp.clutch.damage} 伤害，把对面人头全收光了！`;
        calloutEmotion = 'climax';
      } else if (sp.reachedOvertime) {
        calloutText = `双方硬生生肉搏了 ${sp.durationSec} 秒杀进加时！${
          sp.mvpDamage
            ? `${sp.mvpDamage.star}★${sp.mvpDamage.name}拉满输出轰出 ${sp.mvpDamage.damage} 伤害，`
            : ''
        }加时增伤一开，棋盘瞬间进入秒杀模式！`;
        calloutEmotion = 'climax';
      } else if (sp.mvpDamage && sp.mvpDamage.damage >= 2600) {
        const mvpOwner = sp.mvpDamage.team === 0 ? sp.focusName : sp.opponentName;
        const tankNote = sp.mvpTank
          ? sp.mvpTank.name === sp.mvpDamage.name
            ? `，同时硬生生扛下 ${sp.mvpTank.taken} 伤害，真正攻防一体`
            : `，前排${sp.mvpTank.name}也稳稳扛下 ${sp.mvpTank.taken} 伤害`
          : '';
        calloutText = `${mvpOwner}的${sp.mvpDamage.star}★${sp.mvpDamage.name}彻底杀疯了，单场轰出 ${sp.mvpDamage.damage} 点爆炸伤害${tankNote}！`;
        calloutEmotion = 'hype';
      } else if (sp.slackerUnit) {
        calloutText = `哈哈你看 ${sp.slackerUnit.ownerName}的${sp.slackerUnit.star}★${sp.slackerUnit.name}，身上背着一身神装结果整场只打了 ${sp.slackerUnit.damage} 伤害，纯纯领低保划水！`;
        calloutEmotion = 'banter';
      }

      if (calloutText) {
        lines.push(
          makeLine(
            `r${r.roundIndex}-callout`,
            hostMode === 'duo' ? 'hostB' : 'hostA',
            hosts,
            calloutText,
            calloutEmotion,
            'combat_callout',
            {
              roundIndex: r.roundIndex,
              roundKey: r.roundKey,
              cameraFocusPlayerId: focusId,
              triggerAtCombatSec: Math.max(1.5, Math.round(sp.durationSec * 0.45 * 10) / 10),
              danmakuBurst: danmaku.slice(2, 5),
            }
          )
        );
      }

      // 3) Closing verdict (result + eliminations + blunders + winProb swing)
      const parts: string[] = [];
      if (isFinal && sp.winnerName) {
        parts.push(
          `尘埃落定！${sp.winnerName}以 ${sp.survivorsLeft} 个存活单位打出 ${sp.damageDealt} 点致命血伤，一锤定音拿下本局总冠军！`
        );
      } else if (sp.winnerName) {
        parts.push(
          `${sp.winnerName}以 ${sp.survivorsLeft} 人存活拿下本回合，扣掉对手 ${sp.damageDealt} 点血量。`
        );
      } else {
        parts.push(`双方斗得难解难分竟然战成平手，双双各吃一口阶段伤害！`);
      }

      if (r.eliminations.length > 0) {
        const e = r.eliminations[0];
        parts.push(
          e.goldLeft >= 30
            ? `坏消息——${e.name}直接出局锁定第 ${e.placement} 名，兜里竟然还剩 ${e.goldLeft} 金币没花完，血亏到家！`
            : `${e.name}遗憾止步第 ${e.placement} 名，全桌仅剩 ${r.aliveCountAfter} 位存活选手！`
        );
      } else if (r.streakSnaps.length > 0) {
        const sn = r.streakSnaps[0];
        parts.push(`与此同时 ${sn.breakerName}一刀终结了 ${sn.victimName}的 ${sn.streak} 连胜，全场格局瞬间洗牌！`);
      } else if (r.blunders.length > 0) {
        parts.push(`顺便插播一条乐子：${r.blunders[0].summary}`);
      } else if (r.biggestWinProbSwing && Math.abs(r.biggestWinProbSwing.delta) >= 14) {
        const sw = r.biggestWinProbSwing;
        parts.push(
          `胜率模型剧烈波动：${sw.playerName}夺冠概率单回合${sw.delta > 0 ? '飙升' : '暴跌'} ${Math.abs(
            sw.delta
          )}%！`
        );
      }

      const closeSpeaker: 'hostA' | 'hostB' =
        hostMode === 'duo' ? (calloutText ? 'hostA' : 'hostB') : 'hostA';

      lines.push(
        makeLine(
          `r${r.roundIndex}-close`,
          closeSpeaker,
          hosts,
          parts.join(''),
          isFinal ? 'triumph' : r.eliminations.length > 0 ? 'tragic' : 'build',
          'round_close',
          {
            roundIndex: r.roundIndex,
            roundKey: r.roundKey,
            cameraFocusPlayerId: focusId,
            triggerAtCombatSec: sp.durationSec,
          }
        )
      );
    }

    roundsMap[r.roundIndex] = {
      roundIndex: r.roundIndex,
      roundKey: r.roundKey,
      dramaScore: r.dramaScore,
      includedInHighlight: isHighlight,
      emotion,
      moodFace,
      moodLabel,
      chapterTitle,
      focusPlayerId: focusId,
      calloutCard,
      lines,
      danmaku,
    };
  }

  // 3. Awards Ceremony Lines
  const awardsLines: DialogueLine[] = [];
  if (dossier.awards.length > 0) {
    awardsLines.push(
      makeLine(
        'awards-intro',
        'announcer',
        hosts,
        `本局封神大典全部结束，下面颁发赛后趣味荣誉榜单！`,
        'triumph',
        'awards',
        { danmakuBurst: ['颁奖典礼开始了！', '哈哈年度整活奖项', '实至名归！'] }
      )
    );
    dossier.awards.slice(0, 3).forEach((aw, idx) => {
      const spk: 'hostA' | 'hostB' = hostMode === 'duo' && idx % 2 === 1 ? 'hostB' : 'hostA';
      awardsLines.push(
        makeLine(
          `award-${idx + 1}`,
          spk,
          hosts,
          `【${aw.title}】颁给 ${aw.winnerName}！${aw.roast}`,
          idx === 0 ? 'triumph' : 'banter',
          'awards'
        )
      );
    });
  }

  // 4. Closing Monologue Lines
  const closingLines: DialogueLine[] = [];
  closingLines.push(
    makeLine(
      'close-1',
      'hostA',
      hosts,
      style === 'esports'
        ? `回顾整整 ${dossier.totalRounds} 回合，${champ.name}以【${champ.finalComp}】核心 ${champ.finalCarry} 拿下 ${champ.totalWins} 胜 ${champ.totalLosses} 负强势封王，亚军 ${
            ru?.name ?? '对手'
          } 同样打出了极高竞技水准。感谢收看本期《弈境：封神西游》赛事演播！`
        : style === 'pingshu'
        ? `正是：八王逐鹿封神台，暗标奇谋决雌雄！${champ.name}终凭【${champ.finalComp}】荣登榜首。诸位看官，咱们下回书接着聊！`
        : `兄弟们，这 ${dossier.totalRounds} 个回合看得过瘾不过瘾？！恭喜 ${champ.name}靠【${champ.finalComp}】笑到最后${
            topArc ? `，${topArc.title.replace(/[【】]/g, '')}` : ''
          }！你们觉得今天哪一幕最让你绷不住？评论区打出来，下局咱们继续斗蛐蛐！`,
      'triumph',
      'closing_monologue',
      { danmakuBurst: ['下期见！', '三连已投！', '太上头了再来一局'] }
    )
  );
  if (hostMode === 'duo') {
    closingLines.push(
      makeLine(
        'close-2',
        'hostB',
        hosts,
        `记得点个关注不迷路，我们下局封神牌桌不见不散，拜拜！`,
        'triumph',
        'closing_monologue'
      )
    );
  }

  return {
    schemaVersion: '2.0',
    matchId: dossier.matchId,
    style,
    hostMode,
    source: 'local_intelligence',
    modelLabel: '弈境本地深度情报引擎 v2.0',
    generatedAt: new Date().toISOString(),
    matchTitle: titles.matchTitle,
    subtitle: titles.subtitle,
    coverHeadline: titles.coverHeadline,
    coverTagline: titles.coverTagline,
    hosts,
    storyArcsSummary: dossier.storyArcs.map((a) => `${a.title}：${a.summary}`),
    awardsSummary: dossier.awards,
    openingLines,
    rounds: roundsMap,
    awardsLines,
    closingLines,
  };
}

/** Flatten all DialogueLines in playback order for full or highlights cut mode. */
export function flattenScriptLines(
  script: StudioBroadcastScript,
  cutMode: 'full' | 'highlights' = 'full'
): DialogueLine[] {
  const out: DialogueLine[] = [...script.openingLines];
  const roundEntries = Object.values(script.rounds).sort((a, b) => a.roundIndex - b.roundIndex);
  for (const r of roundEntries) {
    if (cutMode === 'highlights' && !r.includedInHighlight) continue;
    out.push(...r.lines);
  }
  out.push(...script.awardsLines, ...script.closingLines);
  return out;
}

/** Export StudioBroadcastScript (v2) back to 100% upstream-compatible arena-tactics *.script.json */
export function toUpstreamScriptJson(script: StudioBroadcastScript): UpstreamBroadcastScript {
  const mappedStyle: 'douququ' | 'esports' | 'pingshu' =
    script.style === 'esports' ? 'esports' : script.style === 'pingshu' ? 'pingshu' : 'douququ';

  const rounds = Object.values(script.rounds)
    .sort((a, b) => a.roundIndex - b.roundIndex)
    .map((r) => {
      const openLines = r.lines.filter((l) => l.beat === 'round_open');
      const calloutLines = r.lines.filter((l) => l.beat === 'combat_callout');
      const closeLines = r.lines.filter((l) => l.beat === 'round_close');
      const joinText = (arr: DialogueLine[]) =>
        arr.map((l) => (script.hostMode === 'duo' ? `${l.speakerName}：${l.text}` : l.text)).join(' ');
      const upstreamEmotion = r.emotion === 'banter' ? 'build' : r.emotion;
      return {
        roundIndex: r.roundIndex,
        roundKey: r.roundKey,
        emotion: upstreamEmotion,
        moodFace: r.moodFace,
        moodLabel: r.moodLabel,
        ...(r.chapterTitle ? { chapterTitle: r.chapterTitle } : {}),
        ...(r.focusPlayerId ? { focusPlayerId: r.focusPlayerId } : {}),
        openingHook: joinText(openLines) || r.lines[0]?.text || '',
        ...(calloutLines.length > 0 ? { combatCallout: joinText(calloutLines) } : {}),
        closingVerdict: joinText(closeLines) || r.lines[r.lines.length - 1]?.text || '',
        keyPlayers: r.focusPlayerId ? [r.focusPlayerId] : [],
      };
    });

  return {
    matchId: script.matchId,
    style: mappedStyle,
    source: script.source === 'llm_polished' ? 'llm' : 'local_story',
    modelLabel: script.modelLabel ?? 'ArenaTacticsCommentary v1.0',
    generatedAt: script.generatedAt,
    matchTitle: script.matchTitle,
    openingMonologue: script.openingLines.map((l) => l.text).join(' '),
    storyArcsSummary: script.storyArcsSummary,
    awardsSummary: script.awardsSummary,
    rounds,
    closingMonologue: script.closingLines.map((l) => l.text).join(' '),
  };
}
