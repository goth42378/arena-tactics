import type { LlmCommentaryConfig } from '../state/settings';
import {
  generateLocalBroadcastScript,
  type AiMoodFace,
  type CommentaryEmotion,
  type CommentaryStyle,
  type FunMatchAward,
  type MatchBroadcastScript,
  type MatchStoryDossier,
  type RoundScriptEntry,
} from './storyScriptEngine';

export interface LlmProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  hint: string;
}

export const LLM_PROVIDER_PRESETS: LlmProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
    hint: '中文吐槽网感与性价比极高，写电子斗蛐蛐口播强烈推荐 deepseek-chat',
  },
  {
    id: 'qwen',
    label: '通义千问 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    requiresKey: true,
    hint: '阿里云百炼 OpenAI 兼容接口，整活吐槽与评书风格都很自然',
  },
  {
    id: 'openai',
    label: 'OpenAI / 兼容中转',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: '支持官方或任意 OpenAI 兼容聚合中转 Base URL',
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    requiresKey: true,
    hint: '响应极快，适合快速出稿',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 (SiliconFlow)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    requiresKey: true,
    hint: '可选 Qwen2.5-72B / DeepSeek-V3 等多种开源大模型',
  },
  {
    id: 'ollama',
    label: '本地 Ollama (免Key)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    requiresKey: false,
    hint: '纯本机离线大模型，需本机已启动 Ollama 服务',
  },
  {
    id: 'custom',
    label: '自定义兼容接口',
    baseUrl: '',
    defaultModel: '',
    requiresKey: true,
    hint: '任意支持 /chat/completions 的 OpenAI 兼容服务',
  },
];

const SCRIPT_CACHE_KEY = 'arena_tactics_llm_scripts_v2';
const VALID_EMOTIONS = new Set<CommentaryEmotion>(['calm', 'build', 'hype', 'climax', 'tragic', 'triumph']);
const VALID_MOODS = new Set<AiMoodFace>(['smug', 'sweat', 'shock', 'broken', 'greedy', 'clown', 'fire', 'crown']);

export function isLlmConfigReady(cfg: LlmCommentaryConfig): boolean {
  if (!cfg.baseUrl.trim() || !cfg.model.trim()) return false;
  const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === cfg.providerId);
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(cfg.baseUrl.trim());
  if (preset && !preset.requiresKey) return true;
  if (isLocal) return true;
  return Boolean(cfg.apiKey.trim());
}

/** Compress full match dossier (including comedy blunders & quirks!) into a vivid brief for LLM post-processing. */
export function serializeDossierForLlm(dossier: MatchStoryDossier): string {
  const lines: string[] = [];
  lines.push(`# 《弈境：封神西游》八人 AI 对抗赛完整复盘与槽点素材`);
  lines.push(`总回合数：${dossier.totalRounds}（终局回合 ${dossier.finalRoundKey}）`);

  lines.push(`\n## 一、八位参赛 AI 终局战绩与人设画像`);
  for (const s of dossier.standings) {
    const quirks: string[] = [];
    if (s.minHpSeen <= 18) quirks.push(`曾掉至${s.minHpSeen}血(${s.minHpRoundKey})`);
    if (s.goldAtElimination >= 35) quirks.push(`出局时兜里还揣着${s.goldAtElimination}金币没花`);
    if (s.maxHoardedItems >= 6) quirks.push(`${s.maxHoardedItemsRoundKey}背包囤了${s.maxHoardedItems}件装备不穿`);
    if (s.totalGoldRolled >= 45) quirks.push(`全场D牌狂砸${s.totalGoldRolled}金币`);
    if (s.maxWinStreak >= 4) quirks.push(`最高${s.maxWinStreak}连胜`);
    if (s.threeStarsHit.length > 0) {
      quirks.push(`追出三星:${s.threeStarsHit.map((x) => `${x.roundKey}·${x.champion}`).join('、')}`);
    }
    if (s.rejectedActionsCount > 0) quirks.push(`违规提交被裁判驳回${s.rejectedActionsCount}次`);
    lines.push(
      `第${s.placement}名 ${s.name}（外号参考:${s.personaTag}）：终局${s.finalComp}（主C ${s.finalCarry}），Lv.${s.finalLevel}，${s.totalWins}胜${s.totalLosses}负，终局血量${s.finalHp}${s.eliminatedRoundKey ? `，${s.eliminatedRoundKey}出局` : ''}${quirks.length > 0 ? `；看点:[${quirks.join('；')}]` : ''}`
    );
  }

  if (dossier.storyArcs.length > 0) {
    lines.push(`\n## 二、全盘核心剧情主线（用于前后呼应与埋伏笔，切记前中期严禁提前剧透最终冠军！）`);
    for (const arc of dossier.storyArcs) {
      lines.push(`- 【${arc.title}】${arc.summary}`);
    }
  }

  if (dossier.topBlunders.length > 0) {
    lines.push(`\n## 三、必吐槽的 AI 离谱/翻车/反差名场面（节目效果拉满的关键素材！）`);
    for (const b of dossier.topBlunders) {
      lines.push(`- [${b.roundKey} · ${b.playerName}] ${b.summary}`);
    }
  }

  if (dossier.awards.length > 0) {
    lines.push(`\n## 四、系统初拟的赛后整活奖项（请用你的风格把吐槽词写得更毒舌好笑！）`);
    for (const a of dossier.awards) {
      lines.push(`- ${a.icon} ${a.title} -> ${a.winnerName}（事实依据：${a.roast}）`);
    }
  }

  lines.push(`\n## 五、逐回合实况提要`);
  for (const r of dossier.rounds) {
    const parts: string[] = [`R${r.roundIndex}(${r.roundKey},${r.roundType},存活${r.aliveCountBefore}->${r.aliveCountAfter})`];
    if (r.leader) parts.push(`领跑:${r.leader.name}(${r.leader.hp}血${r.leader.winStreak >= 3 ? `,${r.leader.winStreak}连胜` : ''})`);
    if (r.auctionNotes.length > 0) parts.push(`拍卖:[${r.auctionNotes.slice(0, 3).join(' | ')}]`);
    if (r.notableEvents.length > 0) parts.push(`大事:[${r.notableEvents.slice(0, 3).join('；')}]`);
    if (r.comedyBeats.length > 0) parts.push(`槽点:[${r.comedyBeats.slice(0, 2).map((c) => c.summary).join('；')}]`);
    if (r.spotlightDetail) {
      const sp = r.spotlightDetail;
      const winDesc =
        sp.winnerSide === 'tie'
          ? '打平'
          : `${sp.winnerName}胜(剩${sp.survivorsLeft}人,扣${sp.damageDealt}血)`;
      const mvpStr = sp.mvpDamage ? `,输出王:${sp.mvpDamage.name}(${sp.mvpDamage.damage})` : '';
      const slackerStr = sp.slackerUnit ? `,逛街大哥:${sp.slackerUnit.ownerName}的${sp.slackerUnit.star}★${sp.slackerUnit.name}仅打${sp.slackerUnit.damage}` : '';
      const otStr = sp.reachedOvertime ? ',打进加时' : '';
      const meetStr = (sp.priorMeetings ?? 0) >= 2 ? `,第${(sp.priorMeetings ?? 0) + 1}次撞车(${sp.priorScoreText ?? ''})` : '';
      parts.push(
        `焦点[${sp.badge}]: ${sp.focusName}(${sp.focusComp},${sp.focusHpBefore}血) vs ${sp.opponentName}${sp.opponentComp ? `(${sp.opponentComp})` : ''} -> ${winDesc},耗时${sp.durationSec.toFixed(1)}s${mvpStr}${slackerStr}${otStr}${meetStr}`
      );
    }
    if (r.eliminations.length > 0) {
      parts.push(
        `淘汰:${r.eliminations.map((e) => `${e.name}#${e.placement}(剩${e.goldLeft}g,${e.itemsLeft}装)`).join('、')}`
      );
    }
    lines.push(parts.join(' | '));
  }

  return lines.join('\n');
}

export function buildLlmMessages(
  dossier: MatchStoryDossier,
  style: CommentaryStyle,
  customPersona?: string
): Array<{ role: 'system' | 'user'; content: string }> {
  let styleBlock = '';
  if (style === 'douququ') {
    styleBlock = `你的解说风格是【B 站爆款「电子斗蛐蛐 / AI 算法对抗大赛」整活口播风】（参考 UP 主“喵了个猫了个咪了个猫”的节目编导与解说气质）：
- **绝不端着播音腔！** 你是拉着兄弟们一起看热闹不嫌事大的金牌吐槽役 UP 主，把 8 位冷冰冰的 AI 策略彻底拟人化成鲜活的牌桌活宝（“铁公鸡守财奴”“上头赌狗”“法宝博物馆长”“老实人”“专属提款机”“大魔王”）；
- **核心秘诀 = 反差感 + 抓离谱槽点 + 节奏急转弯**：
  - 看到有人揣着 80+ 金币淘汰出局，绝不要平淡地说“遗憾淘汰”，要猛戳笑点（例如：“好家伙！兜里揣着 104 块钱安详离场，哥们你是准备带去阴间吃利息吗？！”）；
  - 看到有人背包塞满装备死活不穿、或者猛刷 7 次商店颗粒无收、或者重金养的 2★ 大哥全场输出 150、或者撞车 5 次 0-5 惨案，一定要拿出来重点调侃！
  - 语气鲜活口语化、短句干脆利落，善用“兄弟们”“好家伙”“但是！问题来了”“绷不住了”“主打一个……”“裁判可不惯着你”等自然网感表达（但绝不低俗、不尬用烂梗）；
- **张弛有度，拒绝每回合都一个调调**：平淡过渡回合一句俏皮话轻松带过（15~30字就够），把爆发力和篇幅留给三星降临、翻车名场面、拍卖冤种、连胜被断和决赛绝杀！`;
  } else if (style === 'pingshu') {
    styleBlock = `你的解说风格是【封神评书·古风说书人】：
- 口吻如评书大家说《封神演义》，用“列位看官”“且说”“啪！惊堂木一拍”“好家伙”“冤家路窄”“一锤定音”等鲜活古风韵味；
- 同样要善用反讽与幽默调侃 AI 的奇葩行为（如怀揣百两黄金抱憾离席、满囊神兵藏而不露），做到雅俗共赏、抑扬顿挫；
- 结尾给出一段荡气回肠、颇具古风气韵的封神榜总评。`;
  } else {
    styleBlock = `你的解说风格是【激情电竞赛事解说】：
- 口吻如顶级官方电竞赛事王牌解说搭档，真实、鲜活、有情绪起伏和临场感染力；
- 开局轻松点题埋伏笔，中盘拉满悬念与毒奶调侃，遇到三星降临/连胜被断/极限翻盘/残血绝杀时情绪瞬间拉爆，淘汰时带点惋惜悲情，决赛加冕激情澎湃；
- 同样要敏锐捕捉选手的失误与抽象决策并幽默点评，绝对拒绝机械死板的“数据播报腔”！`;
  }

  const personaExtra = customPersona?.trim()
    ? `\n用户特别补充的解说人设与偏好：${customPersona.trim()}`
    : '';

  const systemPrompt = `你是东方神话八人自走棋《弈境：封神西游》的金牌赛事编导兼主解说。你将收到一整场已经打完的完整赛况复盘与翻车槽点素材，请以后处理总编剧的视角，写出一份真正**有血有肉、有笑点、有反转、听得停不下来**的整局解说脚本！

${styleBlock}${personaExtra}

绝对不可违背的铁律：
1. **直呼正式策略名**：严格使用素材中的选手正式名字（如“追星者”“潮汐”“APEX v3.1”“守财者”），严禁使用任何编号（AI-01、p0、guest1、选手1）。
2. **禁止提前剧透冠军**：你拥有全盘上帝视角，用来“埋伏笔、立 Flag、埋毒奶”（例如在未来逆袭者血量见底时调侃“大伙都以为他要打包回家了，先别急着滑走”），但 ` + '`openingMonologue`' + ` 与前中期回合绝不能提前点破谁最终吃鸡！
3. **100% 忠于真实数据**：所有金币、血量、装备数、连胜、阵容、英雄、伤害必须来自素材，绝不杜撰事实。
4. **口语好念、避免句式重复**：每一回合的句式和切入角度要有变化，绝不要连续两回合用相似的开头或结尾！平淡回合精短俏皮，高光/翻车回合尽情发挥。
5. **只输出合法 JSON**（不要在 JSON 外写解释），结构如下：
{
  "matchTitle": "极具点击欲的 B 站/赛事爆款大标题（18~36字）",
  "openingMonologue": "像真人 UP 主开麦唠嗑一样的开场口播（65~130字，点出本局最抽象或最燃的看点，绝不剧透冠军）",
  "storyArcsSummary": ["看点主线1", "看点主线2", "看点主线3"],
  "awardsSummary": [
    { "id": "award-1", "icon": "👑", "title": "趣味奖项名", "winnerName": "真实选手名", "roast": "一句毒舌/爆笑/燃情颁奖词（18~42字）" }
  ],
  "closingMonologue": "赛后带感情、有梗、有回味的收官口播（70~150字）",
  "rounds": [
    {
      "roundIndex": 1,
      "emotion": "calm|build|hype|climax|tragic|triumph",
      "moodFace": "smug|sweat|shock|broken|greedy|clown|fire|crown",
      "moodLabel": "2~4字情绪标签（如：稳如老狗 / 抽象整活 / 带钱入土 / 战神附体）",
      "chapterTitle": "仅在阶段转折或重大名场面填写短幕名，普通回合省略或null",
      "openingHook": "本回合开场切入/吐槽/铺垫（20~62字）",
      "combatCallout": "团战高能/翻车瞬间呼喊（平淡回合可省略，20~48字）",
      "closingVerdict": "回合落幕犀利点评或反转钩子（20~60字）"
    }
  ]
}
请务必覆盖素材中的每一个 roundIndex（共 ${dossier.totalRounds} 个回合）。`;

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: serializeDossierForLlm(dossier) },
  ];
}

/** Robustly extract a JSON object from LLM text (handles <think> blocks and markdown fences). */
export function extractJsonObjectFromText(raw: string): Record<string, unknown> {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) {
    cleaned = fence[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned) as Record<string, unknown>;
}

/** Merge LLM JSON output onto a local baseline script so missing rounds/fields never break playback. */
export function mergeLlmScriptWithBaseline(
  rawJson: Record<string, unknown>,
  dossier: MatchStoryDossier,
  style: CommentaryStyle,
  modelLabel: string
): MatchBroadcastScript {
  const baseline = generateLocalBroadcastScript(dossier, style);
  const str = (v: unknown, fb: string) => (typeof v === 'string' && v.trim() ? v.trim() : fb);

  const playerIdByName = new Map<string, string>();
  for (const [pid, name] of Object.entries(dossier.nameByPlayerId)) {
    playerIdByName.set(name, pid);
  }

  const rawArcs = Array.isArray(rawJson.storyArcsSummary)
    ? rawJson.storyArcsSummary.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
    : [];

  let mergedAwards: FunMatchAward[] = baseline.awardsSummary;
  if (Array.isArray(rawJson.awardsSummary) && rawJson.awardsSummary.length > 0) {
    const parsedAwards: FunMatchAward[] = [];
    for (let i = 0; i < rawJson.awardsSummary.length; i++) {
      const a = rawJson.awardsSummary[i];
      if (!a || typeof a !== 'object') continue;
      const obj = a as Record<string, unknown>;
      const wName = typeof obj.winnerName === 'string' ? obj.winnerName.trim() : '';
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      const roast = typeof obj.roast === 'string' ? obj.roast.trim() : '';
      if (!wName || !title || !roast) continue;
      parsedAwards.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `llm-award-${i}`,
        icon: typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim() : '🏅',
        title,
        winnerId: playerIdByName.get(wName) ?? dossier.champion.playerId,
        winnerName: wName,
        roast,
      });
    }
    if (parsedAwards.length > 0) mergedAwards = parsedAwards.slice(0, 6);
  }

  const mergedRounds: Record<number, RoundScriptEntry> = { ...baseline.rounds };
  if (Array.isArray(rawJson.rounds)) {
    for (const item of rawJson.rounds) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const rIdx = Number(obj.roundIndex);
      if (!Number.isFinite(rIdx) || !mergedRounds[rIdx]) continue;
      const baseRound = mergedRounds[rIdx];
      const rawEmotion = typeof obj.emotion === 'string' ? (obj.emotion.trim() as CommentaryEmotion) : baseRound.emotion;
      const rawMood = typeof obj.moodFace === 'string' ? (obj.moodFace.trim() as AiMoodFace) : baseRound.moodFace;
      mergedRounds[rIdx] = {
        ...baseRound,
        emotion: VALID_EMOTIONS.has(rawEmotion) ? rawEmotion : baseRound.emotion,
        moodFace: VALID_MOODS.has(rawMood) ? rawMood : baseRound.moodFace,
        moodLabel: str(obj.moodLabel, baseRound.moodLabel),
        chapterTitle:
          typeof obj.chapterTitle === 'string' && obj.chapterTitle.trim()
            ? obj.chapterTitle.trim()
            : baseRound.chapterTitle,
        openingHook: str(obj.openingHook, baseRound.openingHook),
        combatCallout:
          typeof obj.combatCallout === 'string' && obj.combatCallout.trim()
            ? obj.combatCallout.trim()
            : baseRound.combatCallout,
        closingVerdict: str(obj.closingVerdict, baseRound.closingVerdict),
      };
    }
  }

  return {
    matchId: dossier.matchId,
    style,
    source: 'llm',
    modelLabel,
    generatedAt: new Date().toISOString(),
    matchTitle: str(rawJson.matchTitle, baseline.matchTitle),
    openingMonologue: str(rawJson.openingMonologue, baseline.openingMonologue),
    storyArcsSummary: rawArcs.length > 0 ? rawArcs.slice(0, 5) : baseline.storyArcsSummary,
    awardsSummary: mergedAwards,
    rounds: mergedRounds,
    closingMonologue: str(rawJson.closingMonologue, baseline.closingMonologue),
  };
}

async function callChatCompletion(params: {
  config: LlmCommentaryConfig;
  messages: Array<{ role: 'system' | 'user'; content: string }>;
  temperature?: number;
  maxTokens?: number;
  responseFormatJson?: boolean;
}): Promise<string> {
  const { config, messages, temperature = 0.88, maxTokens = 4096, responseFormatJson = true } = params;

  const tryProxy = async (useJsonFormat: boolean): Promise<Response> =>
    fetch('/api/llm/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.model,
        messages,
        temperature,
        maxTokens,
        responseFormatJson: useJsonFormat,
      }),
    });

  const tryDirect = async (useJsonFormat: boolean): Promise<Response> => {
    const cleanBase = config.baseUrl.trim().replace(/\/+$/, '');
    const url = /\/chat\/completions$/i.test(cleanBase) ? cleanBase : `${cleanBase}/chat/completions`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.apiKey.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    const body: Record<string, unknown> = {
      model: config.model.trim(),
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    };
    if (useJsonFormat) body.response_format = { type: 'json_object' };
    return fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  };

  let resp = await tryProxy(responseFormatJson);
  if (resp.status === 404) {
    resp = await tryDirect(responseFormatJson);
  }
  if (resp.status === 400 && responseFormatJson) {
    resp = await tryProxy(false);
    if (resp.status === 404) resp = await tryDirect(false);
  }

  const text = await resp.text();
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`模型返回非 JSON 内容 (HTTP ${resp.status}): ${text.slice(0, 180)}`);
  }

  if (!resp.ok) {
    throw new Error(parsed?.error?.message || parsed?.error || `HTTP ${resp.status}`);
  }

  const content = parsed?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('模型返回内容为空，请检查模型名称是否正确');
  }
  return content;
}

export async function generateLlmBroadcastScript(
  dossier: MatchStoryDossier,
  style: CommentaryStyle,
  config: LlmCommentaryConfig
): Promise<MatchBroadcastScript> {
  if (!isLlmConfigReady(config)) {
    throw new Error('请先在「AI 解说配置」中填写模型 API 地址、模型名称与 API Key');
  }
  const messages = buildLlmMessages(dossier, style, config.customPersona);
  const content = await callChatCompletion({
    config,
    messages,
    temperature: style === 'douququ' || style === 'pingshu' ? 0.92 : 0.85,
    maxTokens: Math.min(8192, Math.max(3600, dossier.totalRounds * 200 + 1000)),
    responseFormatJson: true,
  });

  let parsedObj: Record<string, unknown>;
  try {
    parsedObj = extractJsonObjectFromText(content);
  } catch (err) {
    throw new Error(`解析模型剧本 JSON 失败：${err instanceof Error ? err.message : String(err)}`);
  }

  const script = mergeLlmScriptWithBaseline(parsedObj, dossier, style, config.model.trim());
  saveCachedScript(script);
  return script;
}

export async function testLlmConnection(config: LlmCommentaryConfig): Promise<string> {
  if (!isLlmConfigReady(config)) {
    throw new Error('请先填写完整的 Base URL、模型名称与 API Key');
  }
  const reply = await callChatCompletion({
    config,
    messages: [
      { role: 'system', content: '你是B站《电子斗蛐蛐》风格的自走棋解说UP主，请用不超过24个字向兄弟们热情开场。' },
      { role: 'user', content: '测试连通性，说一句接地气的开场白。' },
    ],
    temperature: 0.8,
    maxTokens: 64,
    responseFormatJson: false,
  });
  return reply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 80);
}

// ==================== Local Script Cache ====================

function cacheSlotKey(matchId: string, style: CommentaryStyle): string {
  return `${matchId}__${style}`;
}

export function loadCachedScript(matchId: string, style: CommentaryStyle): MatchBroadcastScript | null {
  try {
    const raw = localStorage.getItem(SCRIPT_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, MatchBroadcastScript>;
    return map[cacheSlotKey(matchId, style)] ?? null;
  } catch {
    return null;
  }
}

export function saveCachedScript(script: MatchBroadcastScript): void {
  try {
    const raw = localStorage.getItem(SCRIPT_CACHE_KEY);
    const map: Record<string, MatchBroadcastScript> = raw ? JSON.parse(raw) : {};
    map[cacheSlotKey(script.matchId, script.style)] = script;
    const entries = Object.entries(map).sort(
      (a, b) => new Date(b[1].generatedAt).getTime() - new Date(a[1].generatedAt).getTime()
    );
    const trimmed = Object.fromEntries(entries.slice(0, 16));
    localStorage.setItem(SCRIPT_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedScript(matchId: string, style: CommentaryStyle): void {
  try {
    const raw = localStorage.getItem(SCRIPT_CACHE_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, MatchBroadcastScript>;
    delete map[cacheSlotKey(matchId, style)];
    localStorage.setItem(SCRIPT_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}
