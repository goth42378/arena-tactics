import fs from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import {
  listAvailableReplays,
  loadReplayFileByPath,
  replayAndVerify,
  simulateNewArenaMatch,
} from '../apps/commentary-studio/src/engine/matchLoader';
import { analyzeMatchIntelligence } from '../apps/commentary-studio/src/engine/intelligence';
import {
  cleanSpeechText,
  flattenScriptLines,
  generateStudioScript,
  toUpstreamScriptJson,
} from '../apps/commentary-studio/src/engine/scriptEngine';
import {
  buildAssContent,
  buildSrtContent,
  formatAssTime,
  formatSrtTime,
  wrapSubtitleText,
} from '../apps/commentary-studio/src/engine/audioPipeline';
import {
  extractJsonFromLlmText,
  normalizeChatEndpoint,
} from '../apps/commentary-studio/src/engine/llmPolisher';
import type { AudioTimelineClip, CommentaryStyle } from '../apps/commentary-studio/src/shared/types';

const createdTestFiles: string[] = [];

afterAll(() => {
  for (const f of createdTestFiles) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // ignore
    }
  }
});

describe('Commentary Broadcast Studio (@arena/commentary-studio)', () => {
  const featured = listAvailableReplays().find((r) => r.label.includes('v040_featured_showdown'));

  it('analyzes featured V0.4.0 showdown with dynamic win-prob curves, clutch detection & highlights', () => {
    expect(featured).toBeDefined();
    const replay = loadReplayFileByPath(featured!.filePath);
    const verification = replayAndVerify(replay, true);
    expect(verification.ok).toBe(true);

    const { dossier, visuals } = analyzeMatchIntelligence(replay, verification);
    expect(dossier.verified).toBe(true);
    expect(dossier.totalRounds).toBe(29);
    expect(dossier.standings).toHaveLength(8);
    expect(dossier.champion.placement).toBe(1);
    expect(dossier.highlightRoundIndices).toContain(29);
    expect(dossier.storyArcs.length).toBeGreaterThanOrEqual(4);
    expect(dossier.awards.length).toBeGreaterThanOrEqual(3);
    expect(visuals).toHaveLength(29);

    for (const pt of dossier.winProbSeries) {
      const sum = Object.values(pt.values).reduce((a, b) => a + b, 0);
      expect(sum).toBeGreaterThanOrEqual(99);
      expect(sum).toBeLessThanOrEqual(101);
    }
  });

  it('simulates a live 8-AI competitive match and extracts complete intelligence dossier', () => {
    const { replay, verification, filePath } = simulateNewArenaMatch({
      seed: 20261231,
      mode: 'competitive',
      matchId: 'studio_vitest_20261231',
    });
    createdTestFiles.push(filePath);

    expect(verification.ok).toBe(true);
    const { dossier } = analyzeMatchIntelligence(replay, verification);
    expect(dossier.totalRounds).toBeGreaterThan(10);
    expect(dossier.champion.placement).toBe(1);
    expect(dossier.champion.finalCarry).not.toBe('无明显主C');
  });

  it.each<CommentaryStyle>(['douququ', 'esports', 'pingshu', 'short_clip'])(
    'generates dual-host script and exports upstream-compatible *.script.json for style=%s',
    (style) => {
      const replay = loadReplayFileByPath(featured!.filePath);
      const { dossier } = analyzeMatchIntelligence(replay, replayAndVerify(replay, true));
      const script = generateStudioScript(dossier, { style, hostMode: 'duo' });

      expect(script.schemaVersion).toBe('2.0');
      expect(script.openingLines.length).toBeGreaterThanOrEqual(2);
      expect(script.closingLines.length).toBeGreaterThanOrEqual(2);
      const fullLines = flattenScriptLines(script, 'full');
      const hlLines = flattenScriptLines(script, 'highlights');
      expect(fullLines.length).toBeGreaterThan(hlLines.length);
      expect(hlLines.some((l) => l.speaker === 'hostA')).toBe(true);
      expect(hlLines.some((l) => l.speaker === 'hostB')).toBe(true);

      const upstream = toUpstreamScriptJson(script);
      expect(upstream.matchId).toBe(dossier.matchId);
      expect(upstream.rounds).toHaveLength(dossier.totalRounds);
      expect(upstream.openingMonologue.length).toBeGreaterThan(20);
    }
  );

  it('builds valid SRT/ASS subtitles, speech cleaning, and LLM JSON extraction', () => {
    expect(cleanSpeechText('3★二郎神 Lv.8 剩42g vs 11HP')).toBe('三星二郎神 8人口 剩42金币 对阵 11血量');
    expect(formatSrtTime(65432)).toBe('00:01:05,432');
    expect(formatAssTime(65432)).toBe('0:01:05.43');
    expect(wrapSubtitleText('来到四杠四暗标拍卖，五家疯抢二郎神，最终收藏家一锤定音！', 16)).toContain('\\N');

    const clips: AudioTimelineClip[] = [
      {
        lineId: 'open-1',
        clipKey: '001_open_1',
        speaker: 'hostA',
        speakerName: '云希',
        emotion: 'hype',
        beat: 'opening_monologue',
        text: '兄弟们，封神牌桌开战！',
        startMs: 350,
        endMs: 3200,
        durationMs: 2850,
        audioUrl: '/workspace/a.mp3',
      },
    ];
    expect(buildSrtContent(clips)).toContain('【云希】');
    expect(buildAssContent(clips, { aspect: '16:9' })).toContain('PlayResX: 1920');
    expect(buildAssContent(clips, { aspect: '9:16' })).toContain('PlayResY: 1920');

    expect(normalizeChatEndpoint('https://api.deepseek.com/v1/')).toBe(
      'https://api.deepseek.com/v1/chat/completions'
    );
    expect(extractJsonFromLlmText('```json\n{"ok":true}\n```')).toEqual({ ok: true });
  });
});
