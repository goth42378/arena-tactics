import type {
  DialogueLine,
  LlmSettings,
  MatchIntelligenceDossier,
  StudioBroadcastScript,
  StudioRoundScript,
} from '../shared/types';
import { cleanSpeechText } from './scriptEngine';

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
    hint: '中文网感与双人斗蛐蛐相声节奏极佳，推荐 deepseek-chat',
  },
  {
    id: 'qwen',
    label: '通义千问 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    requiresKey: true,
    hint: '阿里云百炼 OpenAI 兼容接口，评书与赛事分析稳定自然',
  },
  {
    id: 'openai',
    label: 'OpenAI / 兼容中转',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: '支持官方或任意 OpenAI 兼容聚合网关 Base URL',
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    requiresKey: true,
    hint: '速度快、成本低，适合快速试稿',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 (SiliconFlow)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    requiresKey: true,
    hint: '支持 Qwen2.5-72B / DeepSeek-V3 等多种开源模型',
  },
  {
    id: 'ollama',
    label: '本地 Ollama (免Key)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    requiresKey: false,
    hint: '完全本机离线运行，无需联网费用（需先启动本地 Ollama）',
  },
];

export function normalizeChatEndpoint(baseUrl: string): string {
  const raw = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!raw) throw new Error('LLM API Base URL 不能为空');
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http 或 https 协议的 API 地址');
  }
  if (/\/chat\/completions$/i.test(parsed.pathname)) return parsed.toString();
  return `${raw}/chat/completions`;
}

export function extractJsonFromLlmText(rawText: string): unknown {
  const trimmed = rawText.trim();
  // Try direct parse first
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown fences if present
  }
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // fall through
    }
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }
  throw new Error('模型输出中未找到有效 JSON 对象');
}

async function callOpenAiCompatible(
  config: LlmSettings,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options: { maxTokens?: number; responseJson?: boolean; timeoutMs?: number } = {}
): Promise<string> {
  const endpoint = normalizeChatEndpoint(config.baseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  const body: Record<string, unknown> = {
    model: config.model.trim(),
    messages,
    temperature: config.temperature ?? 0.82,
    max_tokens: options.maxTokens ?? 4096,
    stream: false,
  };
  if (options.responseJson) {
    body.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 90000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await resp.text();
    if (!resp.ok) {
      let detail = text.slice(0, 300);
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
        detail = parsed.error?.message || parsed.message || detail;
      } catch {
        // keep text
      }
      throw new Error(`LLM 接口返回 HTTP ${resp.status}: ${detail}`);
    }
    const parsed = JSON.parse(text) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = parsed.choices?.[0]?.message?.content;
    if (!content) throw new Error('LLM 返回内容为空');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

export async function testLlmConnection(config: LlmSettings): Promise<{ ok: boolean; reply: string; latencyMs: number }> {
  const t0 = Date.now();
  const reply = await callOpenAiCompatible(
    config,
    [
      { role: 'system', content: '你是《弈境：封神西游》解说演播室连通性自检助手，请用不超过20个字回复确认。' },
      { role: 'user', content: '演播室试音，请简短回应。' },
    ],
    { maxTokens: 80, responseJson: false, timeoutMs: 25000 }
  );
  return { ok: true, reply: reply.trim(), latencyMs: Date.now() - t0 };
}

function styleSystemPrompt(script: StudioBroadcastScript, customHint?: string): string {
  const hostDesc =
    script.hostMode === 'duo'
      ? `采用双人搭档解说：hostA 是【${script.hosts.hostA.displayName}（${script.hosts.hostA.title}）】，hostB 是【${script.hosts.hostB.displayName}（${script.hosts.hostB.title}）】。两人要像真正搭档一样互相接梗、拆台、补充数据，切忌两句重复说同一件事。`
      : `采用单人口播解说：全部台词仅由 hostA【${script.hosts.hostA.displayName}】输出。`;

  const styleGuide: Record<StudioBroadcastScript['style'], string> = {
    douququ: 'B站爆款「电子斗蛐蛐」风格：口语化、有网感、犀利幽默、节奏明快，善用反差吐槽与情绪铺垫，绝对避免僵硬翻译腔和播音腔。',
    esports: 'LPL/云顶职业赛事演播风格：主解说充满团战感染力，搭档分析师精准点出经济、胜率、阵容克制与暗标博弈。',
    pingshu: '东方神话评书茶馆风格：带章回感、醒木味与古典幽默，捧哏适时接话捧场，既有烟火气又有史诗感。',
    short_clip: '60-180秒短视频高能快剪风格：黄金三秒强抓眼球，每句话精炼有钩子，信息密度高、情绪直接拉满。',
  };

  return [
    `你是《弈境：封神西游》顶级赛事编剧与口播导演。`,
    styleGuide[script.style],
    hostDesc,
    `【绝对硬性防幻觉铁律】：`,
    `1. 只能使用提供给你的真实事实清单里的选手名、英雄名、羁绊名、回合号、血量、金币、伤害与拍卖数据，严禁编造任何未出现的数据或英雄！`,
    `2. 每条台词字数控制在 22~72 个汉字之间，适合直接语音播报，不要带 Markdown 符号、星号或括号舞台说明。`,
    `3. 严格返回合法 JSON，不要附带任何额外解释文字。`,
    customHint?.trim() ? `【用户补充风格要求】：${customHint.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildFactSheet(dossier: MatchIntelligenceDossier): string {
  const standingsText = dossier.standings
    .map(
      (p) =>
        `#${p.placement} ${p.name}（${p.personaTag}）| ${p.finalComp} | 主C:${p.finalCarry} | ${p.totalWins}胜${p.totalLosses}负 | 最低血:${p.minHpSeen}(${p.minHpRoundKey}) | D牌:${p.totalGoldRolled}g | 拍卖:${p.totalAuctionSpent}g | 三星:${
          p.threeStarsHit.map((t) => `${t.champion}(${t.roundKey})`).join('、') || '无'
        }`
    )
    .join('\n');

  return [
    `【本局权威事实档案】`,
    `对局ID: ${dossier.matchId} | 总回合: ${dossier.totalRounds} (${dossier.finalRoundKey})`,
    `最终排名:\n${standingsText}`,
    `核心故事线:\n${dossier.storyArcs.map((a) => `- ${a.title}: ${a.summary}`).join('\n')}`,
    `名场面槽点:\n${dossier.topBlunders.slice(0, 5).map((b) => `- [${b.roundKey}] ${b.summary}`).join('\n')}`,
  ].join('\n\n');
}

function applyPolishedLines(
  originalLines: DialogueLine[],
  rewritten: Array<{ id?: string; text?: string; speaker?: string }>,
  script: StudioBroadcastScript
): DialogueLine[] {
  const byId = new Map<string, { text?: string; speaker?: string }>();
  for (const item of rewritten) {
    if (item && typeof item.id === 'string' && typeof item.text === 'string' && item.text.trim()) {
      byId.set(item.id, item);
    }
  }
  return originalLines.map((line, idx) => {
    const matched = byId.get(line.id) ?? rewritten[idx];
    if (!matched || typeof matched.text !== 'string' || !matched.text.trim()) return line;
    const cleanText = matched.text.trim().replace(/^["「]|["」]$/g, '');
    const speaker =
      script.hostMode === 'duo' &&
      (matched.speaker === 'hostA' || matched.speaker === 'hostB' || matched.speaker === 'announcer')
        ? matched.speaker
        : line.speaker;
    return {
      ...line,
      speaker,
      speakerName: script.hosts[speaker].displayName,
      text: cleanText,
      speechText: cleanSpeechText(cleanText),
    };
  });
}

/**
 * Polish a full StudioBroadcastScript using the user-configured LLM in safe chunked passes
 * (Intro/Outro + round batches), with automatic fallback per chunk so it never fails mid-match.
 */
export async function polishFullScriptWithLlm(
  dossier: MatchIntelligenceDossier,
  baseScript: StudioBroadcastScript,
  llmConfig: LlmSettings,
  onProgress?: (pct: number, message: string) => void
): Promise<{ script: StudioBroadcastScript; polishedChunks: number; failedChunks: number }> {
  const nextScript: StudioBroadcastScript = structuredClone(baseScript);
  const sysPrompt = styleSystemPrompt(nextScript, llmConfig.customPromptHint);
  const factSheet = buildFactSheet(dossier);

  let polishedChunks = 0;
  let failedChunks = 0;

  // Pass 1: Title, Cover, Opening, Awards, Closing
  onProgress?.(10, '正在用大模型润色标题、开场白、颁奖词与收尾...');
  try {
    const userPrompt = [
      factSheet,
      `\n请润色以下开场、颁奖与收尾台词，以及视频标题和封面大字（12字以内）。返回 JSON 格式：`,
      `{"matchTitle":"...","coverHeadline":"...","coverTagline":"...","openingLines":[{"id":"...","speaker":"hostA|hostB","text":"..."}],"awardsLines":[{"id":"...","speaker":"...","text":"..."}],"closingLines":[{"id":"...","speaker":"...","text":"..."}]}`,
      `\n原始初稿 JSON：\n${JSON.stringify({
        matchTitle: nextScript.matchTitle,
        coverHeadline: nextScript.coverHeadline,
        coverTagline: nextScript.coverTagline,
        openingLines: nextScript.openingLines.map((l) => ({ id: l.id, speaker: l.speaker, text: l.text })),
        awardsLines: nextScript.awardsLines.map((l) => ({ id: l.id, speaker: l.speaker, text: l.text })),
        closingLines: nextScript.closingLines.map((l) => ({ id: l.id, speaker: l.speaker, text: l.text })),
      })}`,
    ].join('\n');

    const raw = await callOpenAiCompatible(
      llmConfig,
      [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ],
      { maxTokens: 2048, responseJson: true }
    );
    const parsed = extractJsonFromLlmText(raw) as Record<string, unknown>;
    if (typeof parsed.matchTitle === 'string' && parsed.matchTitle.trim()) {
      nextScript.matchTitle = parsed.matchTitle.trim();
    }
    if (typeof parsed.coverHeadline === 'string' && parsed.coverHeadline.trim()) {
      nextScript.coverHeadline = parsed.coverHeadline.trim();
    }
    if (typeof parsed.coverTagline === 'string' && parsed.coverTagline.trim()) {
      nextScript.coverTagline = parsed.coverTagline.trim();
    }
    if (Array.isArray(parsed.openingLines)) {
      nextScript.openingLines = applyPolishedLines(nextScript.openingLines, parsed.openingLines, nextScript);
    }
    if (Array.isArray(parsed.awardsLines)) {
      nextScript.awardsLines = applyPolishedLines(nextScript.awardsLines, parsed.awardsLines, nextScript);
    }
    if (Array.isArray(parsed.closingLines)) {
      nextScript.closingLines = applyPolishedLines(nextScript.closingLines, parsed.closingLines, nextScript);
    }
    polishedChunks++;
  } catch {
    failedChunks++;
  }

  // Pass 2..N: Round batches (6 rounds per batch; for short_clip only polish highlight rounds!)
  const allRounds = Object.values(nextScript.rounds).sort((a, b) => a.roundIndex - b.roundIndex);
  const targetRounds =
    nextScript.style === 'short_clip' ? allRounds.filter((r) => r.includedInHighlight) : allRounds;
  const batchSize = 6;
  const totalBatches = Math.max(1, Math.ceil(targetRounds.length / batchSize));

  for (let bIdx = 0; bIdx < targetRounds.length; bIdx += batchSize) {
    const batch = targetRounds.slice(bIdx, bIdx + batchSize);
    const batchNo = Math.floor(bIdx / batchSize) + 1;
    const pct = Math.min(95, 15 + Math.round((batchNo / totalBatches) * 80));
    onProgress?.(
      pct,
      `正在润色第 ${batch[0].roundKey} ~ ${batch[batch.length - 1].roundKey} 回合（批次 ${batchNo}/${totalBatches}）...`
    );

    const roundFacts = batch
      .map((rs) => {
        const intel = dossier.rounds.find((x) => x.roundIndex === rs.roundIndex);
        return {
          roundIndex: rs.roundIndex,
          roundKey: rs.roundKey,
          dramaScore: rs.dramaScore,
          dramaTags: intel?.dramaTags ?? [],
          spotlight: intel?.spotlight
            ? `${intel.spotlight.focusName}(${intel.spotlight.focusHpBefore}HP,${intel.spotlight.focusComp}) vs ${intel.spotlight.opponentName}(${intel.spotlight.opponentHpBefore}HP,${intel.spotlight.opponentComp}), 胜者:${intel.spotlight.winnerName ?? '平局'}, 时长:${intel.spotlight.durationSec}s`
            : '拍卖/非战斗',
          auction: intel?.auctionDrama?.highlights ?? [],
          events: intel?.events.map((e) => e.headline) ?? [],
          blunders: intel?.blunders.map((b) => b.summary) ?? [],
          draftLines: rs.lines.map((l) => ({ id: l.id, speaker: l.speaker, beat: l.beat, text: l.text })),
        };
      });

    try {
      const prompt = [
        `以下是本局全局背景摘要：冠军 ${dossier.champion.name}（${dossier.champion.finalComp}），亚军 ${
          dossier.runnerUp?.name ?? '无'
        }。`,
        `请根据各回合真实战报润色每个回合的台词和弹幕（严格保留 id，不得篡改数据）。返回 JSON：`,
        `{"rounds":[{"roundIndex":1,"chapterTitle":"可选","danmaku":["弹幕1","弹幕2"],"lines":[{"id":"...","speaker":"hostA|hostB","text":"..."}]}]}`,
        `\n本批回合数据：\n${JSON.stringify(roundFacts)}`,
      ].join('\n');

      const raw = await callOpenAiCompatible(
        llmConfig,
        [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: prompt },
        ],
        { maxTokens: 3500, responseJson: true }
      );
      const parsed = extractJsonFromLlmText(raw) as {
        rounds?: Array<{
          roundIndex?: number;
          chapterTitle?: string;
          danmaku?: string[];
          lines?: Array<{ id?: string; speaker?: string; text?: string }>;
        }>;
      };
      if (Array.isArray(parsed.rounds)) {
        for (const pr of parsed.rounds) {
          if (typeof pr.roundIndex !== 'number') continue;
          const target = nextScript.rounds[pr.roundIndex];
          if (!target) continue;
          if (typeof pr.chapterTitle === 'string' && pr.chapterTitle.trim()) {
            target.chapterTitle = pr.chapterTitle.trim();
          }
          if (Array.isArray(pr.danmaku) && pr.danmaku.length > 0) {
            target.danmaku = pr.danmaku.filter((x) => typeof x === 'string' && x.trim()).slice(0, 6);
          }
          if (Array.isArray(pr.lines)) {
            target.lines = applyPolishedLines(target.lines, pr.lines, nextScript);
          }
        }
        polishedChunks++;
      } else {
        failedChunks++;
      }
    } catch {
      failedChunks++;
    }
  }

  if (polishedChunks > 0) {
    nextScript.source = 'llm_polished';
    nextScript.modelLabel = `${llmConfig.model} (事实锚定编剧)`;
    nextScript.generatedAt = new Date().toISOString();
  }
  onProgress?.(100, polishedChunks > 0 ? '大模型润色完成！' : '大模型调用失败，已保留本地高质量脚本。');
  return { script: nextScript, polishedChunks, failedChunks };
}

/** Regenerate a single round's script lines with an optional creative instruction. */
export async function regenerateSingleRoundWithLlm(
  dossier: MatchIntelligenceDossier,
  script: StudioBroadcastScript,
  roundIndex: number,
  llmConfig: LlmSettings,
  instruction?: string
): Promise<StudioRoundScript> {
  const existing = script.rounds[roundIndex];
  if (!existing) throw new Error(`找不到第 ${roundIndex} 回合脚本`);
  const intel = dossier.rounds.find((r) => r.roundIndex === roundIndex);
  const sysPrompt = styleSystemPrompt(script, llmConfig.customPromptHint);

  const userPrompt = [
    `请单独重写 ${existing.roundKey} 回合的解说台词与弹幕。`,
    instruction?.trim() ? `特别导演要求：${instruction.trim()}` : '',
    `真实战报：${JSON.stringify({
      roundKey: existing.roundKey,
      dramaTags: intel?.dramaTags,
      spotlight: intel?.spotlight,
      auctionDrama: intel?.auctionDrama,
      events: intel?.events.map((e) => e.headline),
      blunders: intel?.blunders.map((b) => b.summary),
    })}`,
    `原台词结构（保留 id）：${JSON.stringify(
      existing.lines.map((l) => ({ id: l.id, speaker: l.speaker, beat: l.beat, text: l.text }))
    )}`,
    `请返回 JSON：{"chapterTitle":"可选","danmaku":["..."],"lines":[{"id":"...","speaker":"hostA|hostB","text":"..."}]}`,
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await callOpenAiCompatible(
    llmConfig,
    [
      { role: 'system', content: sysPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 1200, responseJson: true, timeoutMs: 45000 }
  );
  const parsed = extractJsonFromLlmText(raw) as {
    chapterTitle?: string;
    danmaku?: string[];
    lines?: Array<{ id?: string; speaker?: string; text?: string }>;
  };

  const updated: StudioRoundScript = structuredClone(existing);
  if (typeof parsed.chapterTitle === 'string' && parsed.chapterTitle.trim()) {
    updated.chapterTitle = parsed.chapterTitle.trim();
  }
  if (Array.isArray(parsed.danmaku) && parsed.danmaku.length > 0) {
    updated.danmaku = parsed.danmaku.filter((x) => typeof x === 'string' && x.trim()).slice(0, 6);
  }
  if (Array.isArray(parsed.lines)) {
    updated.lines = applyPolishedLines(updated.lines, parsed.lines, script);
  }
  return updated;
}
