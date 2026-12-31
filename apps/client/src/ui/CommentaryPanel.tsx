import React, { useMemo, useState } from 'react';
import type {
  CombatSubtitleBeat,
  CommentaryItem,
  DirectorSpotlight,
  IntentTone,
  PlayerTacticalProfile,
} from '../commentary/commentaryEngine';
import {
  MOOD_FACE_META,
  exportScriptAsMarkdown,
  type AiMoodFace,
  type CommentaryEmotion,
  type CommentaryStyle,
  type MatchBroadcastScript,
  type MatchStoryDossier,
} from '../commentary/storyScriptEngine';
import {
  NEURAL_VOICE_OPTIONS,
  speechNarrator,
  type SpeechNarrationMode,
} from '../commentary/speechNarrator';
import { soundEngine } from '../audio/soundEngine';
import type { ClientSettings } from '../state/settings';

const TONE_STYLE: Record<IntentTone, { color: string; bg: string; border: string }> = {
  gold: { color: '#fef08a', bg: 'rgba(234, 179, 8, 0.16)', border: 'rgba(250, 204, 21, 0.55)' },
  cyan: { color: '#7dd3fc', bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.5)' },
  crimson: { color: '#fda4af', bg: 'rgba(244, 63, 94, 0.16)', border: 'rgba(244, 63, 94, 0.55)' },
  emerald: { color: '#6ee7b7', bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(16, 185, 129, 0.5)' },
  violet: { color: '#d8b4fe', bg: 'rgba(168, 85, 247, 0.16)', border: 'rgba(168, 85, 247, 0.55)' },
};

export const EMOTION_META: Record<CommentaryEmotion, { label: string; icon: string; tone: IntentTone }> = {
  calm: { label: '开局定调', icon: '🌤', tone: 'cyan' },
  build: { label: '暗流涌动', icon: '⚡', tone: 'violet' },
  hype: { label: '战局升温', icon: '🔥', tone: 'gold' },
  climax: { label: '高潮爆发', icon: '💥', tone: 'crimson' },
  tragic: { label: '悲壮落幕', icon: '💔', tone: 'crimson' },
  triumph: { label: '封神加冕', icon: '🏆', tone: 'gold' },
};

function itemTone(item: CommentaryItem): IntentTone {
  if (item.priority === 'critical') return item.category === 'summary' ? 'crimson' : 'gold';
  if (item.category === 'auction') return 'violet';
  if (item.category === 'highlight') return 'gold';
  if (item.category === 'combat') return 'emerald';
  if (item.category === 'director') return 'cyan';
  return 'cyan';
}

interface CommentaryControlsProps {
  settings: ClientSettings;
  onUpdateSettings: (next: ClientSettings) => void;
  smartDirector: boolean;
  onToggleDirector: () => void;
  onOpenLlmConfig?: () => void;
}

const SPEECH_CYCLE: SpeechNarrationMode[] = ['off', 'highlights', 'all'];
const SPEECH_LABEL: Record<SpeechNarrationMode, string> = {
  off: '语音:关',
  highlights: '语音:重点',
  all: '语音:全播',
};

const STYLE_CYCLE: CommentaryStyle[] = ['douququ', 'esports', 'pingshu'];
const STYLE_META: Record<CommentaryStyle, { label: string; btnClass: string; greet: string }> = {
  douququ: { label: '🎪 斗蛐蛐', btnClass: 'btn-gold', greet: '兄弟们好，电子斗蛐蛐整活解说已上线！' },
  esports: { label: '🔥 电竞风', btnClass: 'btn-cyan', greet: '激情赛事解说台已就绪！' },
  pingshu: { label: '📜 评书风', btnClass: 'btn-gold', greet: '啪！惊堂木一拍，封神评书开讲！' },
};

export const CommentaryControls: React.FC<CommentaryControlsProps> = ({
  settings,
  onUpdateSettings,
  smartDirector,
  onToggleDirector,
  onOpenLlmConfig,
}) => {
  const speechSupported = speechNarrator.isSupported();
  const mode = settings.commentarySpeech ?? 'off';
  const voiceId = settings.commentaryVoice ?? NEURAL_VOICE_OPTIONS[0].id;
  const activeVoice = NEURAL_VOICE_OPTIONS.find((v) => v.id === voiceId) ?? NEURAL_VOICE_OPTIONS[0];
  const style: CommentaryStyle = STYLE_CYCLE.includes(settings.commentaryStyle as CommentaryStyle)
    ? (settings.commentaryStyle as CommentaryStyle)
    : 'douququ';

  const cycleSpeech = () => {
    if (!speechSupported) return;
    soundEngine.play('ui_click');
    const next = SPEECH_CYCLE[(SPEECH_CYCLE.indexOf(mode) + 1) % SPEECH_CYCLE.length];
    speechNarrator.setVoice(activeVoice.id);
    speechNarrator.setMode(next);
    onUpdateSettings({ ...settings, commentarySpeech: next });
    if (next !== 'off') {
      speechNarrator.speak(
        activeVoice.sampleLine,
        'critical',
        `mode-${next}-${activeVoice.id}-${Date.now()}`,
        'hype',
        true
      );
    }
  };

  const cycleVoice = () => {
    if (!speechSupported) return;
    soundEngine.play('ui_click');
    const idx = NEURAL_VOICE_OPTIONS.findIndex((v) => v.id === activeVoice.id);
    const nextVoice = NEURAL_VOICE_OPTIONS[(idx + 1) % NEURAL_VOICE_OPTIONS.length];
    speechNarrator.setVoice(nextVoice.id);
    onUpdateSettings({ ...settings, commentaryVoice: nextVoice.id });
    speechNarrator.speak(
      nextVoice.sampleLine,
      'critical',
      `voice-${nextVoice.id}-${Date.now()}`,
      'hype',
      true
    );
  };

  const toggleStyle = () => {
    soundEngine.play('ui_click');
    const next = STYLE_CYCLE[(STYLE_CYCLE.indexOf(style) + 1) % STYLE_CYCLE.length];
    onUpdateSettings({ ...settings, commentaryStyle: next });
  };

  return (
    <>
      <button
        className={`btn btn-sm ${STYLE_META[style].btnClass}`}
        title="循环切换解说风格：🎪 斗蛐蛐整活风 → 🔥 激情电竞风 → 📜 封神评书风"
        onClick={toggleStyle}
      >
        {STYLE_META[style].label}
      </button>
      <button
        className={`btn btn-sm ${smartDirector ? 'btn-audio-amb' : ''}`}
        title={smartDirector ? '智能导播已开启：每轮自动切到焦点对局（点击右侧选手可切回手动）' : '点击开启智能导播，每轮自动切焦点战'}
        onClick={() => {
          soundEngine.play('ui_click');
          onToggleDirector();
        }}
      >
        🎬 {smartDirector ? '导播:开' : '导播:关'}
      </button>
      <button
        className={`btn btn-sm ${mode !== 'off' ? 'btn-audio-on' : 'btn-audio-off'}`}
        disabled={!speechSupported}
        title="切换真人神经配音模式：关 → 仅播重点 → 完整播报"
        onClick={cycleSpeech}
      >
        🎙 {SPEECH_LABEL[mode]}
      </button>
      <button
        className="btn btn-sm"
        disabled={!speechSupported}
        title={`点击切换真人声优（当前：${activeVoice.fullLabel}）`}
        onClick={cycleVoice}
      >
        🗣️ {activeVoice.shortLabel}
      </button>
      {onOpenLlmConfig && (
        <button
          className="btn btn-sm"
          title="配置大模型 API，生成真人级后处理赛事解说剧本"
          onClick={() => {
            soundEngine.play('ui_click');
            onOpenLlmConfig();
          }}
        >
          ✨ 解说模型
        </button>
      )}
    </>
  );
};

interface LiveCommentarySubtitleProps {
  roundKey: string;
  phase: 'prep' | 'combat' | 'auction' | 'idle';
  activeBeat: CombatSubtitleBeat | null;
  scriptLine?: { badge: string; text: string; emotion: CommentaryEmotion; moodFace?: AiMoodFace } | null;
  povProfile: PlayerTacticalProfile | null;
  spotlight: DirectorSpotlight | null;
  currentPovId: string;
  onJumpToPlayer: (playerId: string) => void;
  fallbackText?: string;
}

export const LiveCommentarySubtitle: React.FC<LiveCommentarySubtitleProps> = ({
  roundKey,
  phase,
  activeBeat,
  scriptLine,
  povProfile,
  spotlight,
  currentPovId,
  onJumpToPlayer,
  fallbackText,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const display = useMemo(() => {
    if (scriptLine) {
      const em = EMOTION_META[scriptLine.emotion] ?? EMOTION_META.build;
      const face = scriptLine.moodFace ? MOOD_FACE_META[scriptLine.moodFace].emoji : em.icon;
      return {
        badge: `${face} ${scriptLine.badge}`,
        text: scriptLine.text,
        tone: em.tone,
      };
    }
    if (phase === 'combat' && activeBeat) {
      return {
        badge: `${activeBeat.badge} · ${activeBeat.t.toFixed(1)}s`,
        text: activeBeat.text,
        tone: activeBeat.tone,
      };
    }
    if (povProfile) {
      return {
        badge: `${roundKey} ${povProfile.intentTag}`,
        text: povProfile.intentOneLiner,
        tone: povProfile.intentTone,
      };
    }
    if (fallbackText) {
      return {
        badge: `${roundKey} 赛事解说`,
        text: fallbackText,
        tone: 'cyan' as IntentTone,
      };
    }
    return null;
  }, [scriptLine, phase, activeBeat, povProfile, roundKey, fallbackText]);

  if (!display) return null;

  if (collapsed) {
    return (
      <button
        className="btn btn-sm commentary-subtitle-expand"
        onClick={() => setCollapsed(false)}
      >
        🎙 展开解说字幕
      </button>
    );
  }

  const st = TONE_STYLE[display.tone];
  const showSpotlightJump =
    Boolean(spotlight) &&
    spotlight!.focusPlayerId !== currentPovId &&
    spotlight!.opponentPlayerId !== currentPovId;

  return (
    <div
      className="commentary-subtitle-bar"
      style={{ borderBottomColor: st.border }}
    >
      <span
        className="commentary-subtitle-badge"
        style={{ color: st.color, background: st.bg, borderColor: st.border }}
      >
        {display.badge}
      </span>
      <span className="commentary-subtitle-text" title={display.text}>
        {display.text}
      </span>
      {showSpotlightJump && spotlight && (
        <button
          className="btn btn-sm btn-gold commentary-jump-btn"
          title={spotlight.reason}
          onClick={() => onJumpToPlayer(spotlight.focusPlayerId)}
        >
          🎬 切看{spotlight.badge}
        </button>
      )}
      <button
        className="commentary-subtitle-close"
        title="收起解说字幕"
        onClick={() => setCollapsed(true)}
      >
        ×
      </button>
    </div>
  );
};

/**
 * Post-Processed Story Script Studio Panel (used in ReplayView):
 * displays full-match story title, story arcs, LLM post-processing trigger,
 * emotional 3-act commentary for the current round, and clickable highlight jumps.
 */
interface StoryScriptStudioPanelProps {
  dossier: MatchStoryDossier;
  script: MatchBroadcastScript;
  currentRoundIndex: number;
  activeStage: 'opening' | 'callout' | 'closing';
  currentPovId: string;
  povProfile: PlayerTacticalProfile | null;
  llmReady: boolean;
  llmGenerating: boolean;
  llmError: string | null;
  dubbing?: boolean;
  dubMessage?: string | null;
  onGenerateLlm: () => void;
  onDubScript?: () => void;
  onOpenLlmConfig: () => void;
  onImportScript?: () => void;
  onSelectPlayer: (playerId: string) => void;
  onJumpToFrameIndex: (frameIdx: number) => void;
  smartDirector: boolean;
  onEnableDirector: () => void;
}

export const StoryScriptStudioPanel: React.FC<StoryScriptStudioPanelProps> = ({
  dossier,
  script,
  currentRoundIndex,
  activeStage,
  currentPovId,
  povProfile,
  llmReady,
  llmGenerating,
  llmError,
  dubbing,
  dubMessage,
  onGenerateLlm,
  onDubScript,
  onOpenLlmConfig,
  onImportScript,
  onSelectPlayer,
  onJumpToFrameIndex,
  smartDirector,
  onEnableDirector,
}) => {
  const [drawerTab, setDrawerTab] = useState<'none' | 'overview' | 'awards'>('none');
  const [copiedScript, setCopiedScript] = useState(false);
  const [feedMode, setFeedMode] = useState<'highlights' | 'all'>('highlights');

  const roundEntry = script.rounds[currentRoundIndex];
  const emMeta = roundEntry ? EMOTION_META[roundEntry.emotion] : EMOTION_META.calm;
  const emStyle = TONE_STYLE[emMeta.tone];
  const moodMeta = roundEntry ? MOOD_FACE_META[roundEntry.moodFace] : MOOD_FACE_META.smug;

  const handleCopyMarkdownScript = async () => {
    const md = exportScriptAsMarkdown(script, dossier);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // Fallback download if clipboard permission denied
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${script.matchId}_script.md`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const roundFrameIndexMap = useMemo(() => {
    const m = new Map<number, number>();
    dossier.rounds.forEach((r, idx) => m.set(r.roundIndex, idx));
    return m;
  }, [dossier]);

  const highlightRounds = useMemo(() => {
    return dossier.rounds
      .map((r, idx) => ({ r, idx, entry: script.rounds[r.roundIndex] }))
      .filter(({ r, idx, entry }) => {
        if (feedMode === 'all') return true;
        return (
          idx === 0 ||
          idx === dossier.rounds.length - 1 ||
          r.threeStarEvents.length > 0 ||
          r.eliminations.length > 0 ||
          r.streakSnaps.length > 0 ||
          r.comedyBeats.length > 0 ||
          r.roundType === 'auction' ||
          entry?.emotion === 'climax' ||
          entry?.emotion === 'hype' ||
          entry?.emotion === 'triumph'
        );
      });
  }, [dossier.rounds, script.rounds, feedMode]);

  const isFinalRound =
    dossier.rounds.length > 0 &&
    dossier.rounds[dossier.rounds.length - 1].roundIndex === currentRoundIndex;

  return (
    <div className="commentary-panel-root">
      {/* Match Title & LLM Post-Processing Action Bar */}
      <div className={`story-hero-card ${script.source === 'llm' || script.source === 'curated' ? 'is-llm' : ''}`}>
        <div className="story-hero-badges">
          <span className="story-source-pill">
            {script.source === 'curated'
              ? `✨ ${script.modelLabel ?? '亲笔精修剧本'}`
              : script.source === 'llm'
                ? `✨ 大模型 · ${script.modelLabel ?? 'LLM'}`
                : script.style === 'douququ'
                  ? '🎪 斗蛐蛐剧本'
                  : script.style === 'pingshu'
                    ? '📜 封神评书'
                    : '🔥 电竞剧本'}
          </span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              className="story-mini-link"
              onClick={() => setDrawerTab((t) => (t === 'awards' ? 'none' : 'awards'))}
            >
              🏅 颁奖台{drawerTab === 'awards' ? '▲' : '▼'}
            </button>
            <button
              className="story-mini-link"
              onClick={() => setDrawerTab((t) => (t === 'overview' ? 'none' : 'overview'))}
            >
              总纲{drawerTab === 'overview' ? '▲' : '▼'}
            </button>
            <button
              className="story-mini-link"
              title="一键复制整局完整口播脚本 (Markdown)"
              onClick={handleCopyMarkdownScript}
            >
              {copiedScript ? '✓已复制' : '📋复制'}
            </button>
          </div>
        </div>

        <div className="story-match-title">{script.matchTitle}</div>

        <div className="story-llm-actions">
          <button
            className={`btn btn-sm ${script.source === 'llm' || script.source === 'curated' ? 'btn-cyan' : 'btn-gold'}`}
            style={{ flex: 1, padding: '4px 6px', fontSize: 11 }}
            disabled={llmGenerating}
            onClick={llmReady ? onGenerateLlm : onOpenLlmConfig}
          >
            {llmGenerating
              ? '⏳ 正在编排全剧吐槽脚本...'
              : llmReady
                ? script.source === 'llm' || script.source === 'curated'
                  ? '🔄 用大模型重润色'
                  : '✨ 大模型一键润色剧本'
                : script.source === 'curated'
                  ? '✨ 已加载精修剧本（可配API重润色）'
                  : '✨ 配置大模型生成爆款解说'}
          </button>
          {onDubScript && (
            <button
              className="btn btn-sm btn-audio-on"
              style={{ padding: '4px 7px', fontSize: 11 }}
              disabled={dubbing}
              title="用当前真人声优将整局剧本批量合成为本地高清 MP3，播放零延迟"
              onClick={onDubScript}
            >
              {dubbing ? '⏳配音中' : '🎧配音'}
            </button>
          )}
          {onImportScript && (
            <button
              className="btn btn-sm"
              style={{ padding: '4px 7px', fontSize: 11 }}
              title="导入外部精修好的 .script.json 剧本文件"
              onClick={onImportScript}
            >
              📥
            </button>
          )}
          <button
            className="btn btn-sm"
            style={{ padding: '4px 7px', fontSize: 11 }}
            title="配置模型 API / 风格人设"
            onClick={onOpenLlmConfig}
          >
            ⚙
          </button>
        </div>

        {dubMessage && (
          <div style={{ fontSize: 10.5, color: '#a7f3d0', background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: 5, padding: '3px 6px' }}>
            {dubMessage}
          </div>
        )}
        {llmError && <div className="story-error-box">{llmError}</div>}

        {drawerTab === 'awards' && (
          <div className="story-overview-drawer">
            <div className="story-overview-head">
              <span>🏅 本局电子斗蛐蛐整活颁奖台</span>
              {speechNarrator.isSupported() && script.awardsSummary.length > 0 && (
                <button
                  className="story-speak-btn"
                  onClick={() => {
                    const text = script.awardsSummary
                      .map((a) => `${a.title}颁给${a.winnerName}：${a.roast}`)
                      .join(' ');
                    speechNarrator.speak(text, 'critical', `awards-${Date.now()}`, 'hype', true, {
                      matchId: script.matchId,
                      clipKey: 'awards_all',
                    });
                  }}
                >
                  🔊 念颁奖
                </button>
              )}
            </div>
            {script.awardsSummary.map((a) => (
              <div
                key={a.id}
                className="story-award-row"
                onClick={() => onSelectPlayer(a.winnerId)}
                title={`点击切看 ${a.winnerName}`}
              >
                <div className="story-award-top">
                  <span>
                    {a.icon} <b>{a.title}</b>
                  </span>
                  <span style={{ color: '#7dd3fc', fontWeight: 700 }}>{a.winnerName}</span>
                </div>
                <div className="story-award-roast">{a.roast}</div>
              </div>
            ))}
          </div>
        )}

        {drawerTab === 'overview' && (
          <div className="story-overview-drawer">
            <div className="story-overview-sec">
              <div className="story-overview-head">
                <span>开场口播</span>
                {speechNarrator.isSupported() && (
                  <button
                    className="story-speak-btn"
                    onClick={() =>
                      speechNarrator.speak(script.openingMonologue, 'critical', `open-${Date.now()}`, 'hype', true, {
                        matchId: script.matchId,
                        clipKey: 'opening_monologue',
                      })
                    }
                  >
                    🔊 朗读
                  </button>
                )}
              </div>
              <p>{script.openingMonologue}</p>
            </div>
            {script.storyArcsSummary.length > 0 && (
              <div className="story-overview-sec">
                <div className="story-overview-head">
                  <span>本局名场面主线</span>
                </div>
                {script.storyArcsSummary.map((arc, idx) => (
                  <div key={idx} className="story-arc-bullet">
                    • {arc}
                  </div>
                ))}
              </div>
            )}
            <div className="story-overview-sec">
              <div className="story-overview-head">
                <span>收官总结</span>
                {speechNarrator.isSupported() && (
                  <button
                    className="story-speak-btn"
                    onClick={() =>
                      speechNarrator.speak(script.closingMonologue, 'critical', `close-${Date.now()}`, 'triumph', true, {
                        matchId: script.matchId,
                        clipKey: 'closing_monologue',
                      })
                    }
                  >
                    🔊 朗读
                  </button>
                )}
              </div>
              <p>{script.closingMonologue}</p>
            </div>
          </div>
        )}
      </div>

      {/* Current Round Emotional 3-Act Script with Reaction Mood Badge */}
      {roundEntry && (
        <div className="story-round-card" style={{ borderColor: emStyle.border }}>
          <div className="story-round-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
              <span
                className="story-mood-chip"
                style={{ color: moodMeta.color, borderColor: emStyle.border, background: emStyle.bg }}
              >
                {moodMeta.emoji} {roundEntry.moodLabel}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: '#94a3b8' }}>
                {roundEntry.roundKey}
              </span>
            </div>
            {speechNarrator.isSupported() && (
              <button
                className="story-speak-btn"
                title="完整朗读本回合解说"
                onClick={() => {
                  const full = [roundEntry.openingHook, roundEntry.combatCallout, roundEntry.closingVerdict]
                    .filter(Boolean)
                    .join(' ');
                  speechNarrator.speak(full, 'critical', `manual-${roundEntry.roundIndex}-${Date.now()}`, roundEntry.emotion, true);
                }}
              >
                🔊 念本回
              </button>
            )}
          </div>

          {roundEntry.chapterTitle && (
            <div className="story-chapter-title">{roundEntry.chapterTitle}</div>
          )}

          <div className={`story-beat-line ${activeStage === 'opening' ? 'is-live' : ''}`}>
            <span className="story-beat-tag">开场</span>
            <span>{roundEntry.openingHook}</span>
          </div>

          {roundEntry.combatCallout && (
            <div className={`story-beat-line is-callout ${activeStage === 'callout' ? 'is-live' : ''}`}>
              <span className="story-beat-tag">高能</span>
              <span>{roundEntry.combatCallout}</span>
            </div>
          )}

          <div className={`story-beat-line ${activeStage === 'closing' ? 'is-live' : ''}`}>
            <span className="story-beat-tag">落幕</span>
            <span>{roundEntry.closingVerdict}</span>
          </div>

          {isFinalRound && (
            <div className="story-finale-quote">
              🏆 {script.closingMonologue}
            </div>
          )}

          {roundEntry.keyPlayers.length > 0 && (
            <div className="commentary-player-chips" style={{ marginTop: 4 }}>
              {roundEntry.keyPlayers.map((pid) => {
                const name = dossier.nameByPlayerId[pid] ?? pid;
                return (
                  <button
                    key={pid}
                    className={`commentary-player-chip ${pid === currentPovId ? 'is-active' : ''}`}
                    onClick={() => onSelectPlayer(pid)}
                  >
                    👁 {name}
                  </button>
                );
              })}
              {!smartDirector && (
                <button
                  className="commentary-player-chip"
                  style={{ borderColor: 'rgba(168,85,247,0.55)', color: '#e9d5ff' }}
                  onClick={onEnableDirector}
                >
                  🎬 恢复导播
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact POV Mini-Tag */}
      {povProfile && (
        <div className="story-pov-strip">
          <b>{povProfile.name}</b> · {povProfile.compLabel} · 主C {povProfile.carrySummary}
          {povProfile.nearThreeStar.length > 0 && (
            <span style={{ color: '#fde047', marginLeft: 4 }}>
              ⭐听牌{povProfile.nearThreeStar[0].name}({povProfile.nearThreeStar[0].copies}/9)
            </span>
          )}
        </div>
      )}

      {/* Clickable Chapter / Highlight Jump List */}
      <div className="rail-title" style={{ marginTop: 2 }}>
        <span>🎞 剧情进度目录</span>
        <div style={{ display: 'flex', gap: 3 }}>
          <button
            className={`btn btn-sm ${feedMode === 'highlights' ? 'btn-gold' : ''}`}
            style={{ padding: '1px 6px', fontSize: 10 }}
            onClick={() => setFeedMode('highlights')}
          >
            名场面 ({highlightRounds.length})
          </button>
          <button
            className={`btn btn-sm ${feedMode === 'all' ? 'btn-gold' : ''}`}
            style={{ padding: '1px 6px', fontSize: 10 }}
            onClick={() => setFeedMode('all')}
          >
            全回合
          </button>
        </div>
      </div>

      <div className="commentary-feed-list">
        {highlightRounds.map(({ r, entry }) => {
          const em = entry ? EMOTION_META[entry.emotion] : EMOTION_META.calm;
          const face = entry ? MOOD_FACE_META[entry.moodFace].emoji : em.icon;
          const st = TONE_STYLE[em.tone];
          const isCur = r.roundIndex === currentRoundIndex;
          const targetIdx = roundFrameIndexMap.get(r.roundIndex) ?? 0;
          return (
            <div
              key={r.roundIndex}
              className={`story-timeline-item ${isCur ? 'is-current' : ''}`}
              style={{ borderLeftColor: st.border }}
              onClick={() => onJumpToFrameIndex(targetIdx)}
            >
              <div className="commentary-card-top">
                <span style={{ fontSize: 10.5, fontWeight: 800, color: st.color }}>
                  {face} {r.roundKey} {entry?.chapterTitle ? `· ${entry.chapterTitle}` : entry?.moodLabel ? `· ${entry.moodLabel}` : ''}
                </span>
                <span className="commentary-round-tag">{isCur ? '当前' : '跳转 ▶'}</span>
              </div>
              <div className="story-timeline-snippet">
                {entry?.closingVerdict ?? entry?.openingHook ?? ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface CommentaryPanelProps {
  povProfile: PlayerTacticalProfile | null;
  spotlight: DirectorSpotlight | null;
  items: CommentaryItem[];
  currentPovId: string;
  onSelectPlayer: (playerId: string) => void;
  smartDirector: boolean;
  onEnableDirector?: () => void;
}

export const CommentaryPanel: React.FC<CommentaryPanelProps> = ({
  povProfile,
  spotlight,
  items,
  currentPovId,
  onSelectPlayer,
  smartDirector,
  onEnableDirector,
}) => {
  const [filter, setFilter] = useState<'all' | 'highlights'>('all');

  const visibleItems = useMemo(() => {
    const filtered =
      filter === 'highlights'
        ? items.filter((i) => i.priority !== 'normal' || i.category === 'auction')
        : items;
    return [...filtered].reverse().slice(0, 60);
  }, [items, filter]);

  return (
    <div className="commentary-panel-root">
      {povProfile && (
        <div
          className="commentary-pov-card"
          style={{ borderColor: TONE_STYLE[povProfile.intentTone].border }}
        >
          <div className="commentary-pov-head">
            <span className="commentary-pov-name" title={povProfile.name}>
              {povProfile.name}
            </span>
            <span
              className="commentary-tag-pill"
              style={{
                color: TONE_STYLE[povProfile.intentTone].color,
                background: TONE_STYLE[povProfile.intentTone].bg,
                borderColor: TONE_STYLE[povProfile.intentTone].border,
              }}
            >
              {povProfile.intentTag}
            </span>
          </div>
          <div className="commentary-pov-meta">
            <span>阵容：{povProfile.compLabel}</span>
            <span>主C：{povProfile.carrySummary}</span>
          </div>
          <div className="commentary-pov-line">{povProfile.intentOneLiner}</div>
          {povProfile.nearThreeStar.length > 0 && (
            <div className="commentary-near-row">
              {povProfile.nearThreeStar.slice(0, 2).map((h) => (
                <span key={h.championId} className="commentary-near-chip">
                  ⭐ 听牌追三：{h.name} ({h.copies}/9，差{h.missing})
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {spotlight && (
        <div
          className="commentary-director-card"
          onClick={() => onSelectPlayer(spotlight.focusPlayerId)}
          title="点击立即切换到本轮焦点视角"
        >
          <div className="commentary-director-top">
            <span className="commentary-director-badge">🎬 {spotlight.badge}</span>
            <span style={{ fontSize: 10, color: '#94a3b8' }}>
              {spotlight.focusPlayerId === currentPovId || spotlight.opponentPlayerId === currentPovId
                ? '正在观看'
                : '点击切镜 ▶'}
            </span>
          </div>
          <div className="commentary-director-reason">{spotlight.reason}</div>
          {!smartDirector && onEnableDirector && (
            <button
              className="btn btn-sm"
              style={{ marginTop: 4, padding: '2px 7px', fontSize: 10, alignSelf: 'flex-start' }}
              onClick={(e) => {
                e.stopPropagation();
                onEnableDirector();
              }}
            >
              开启自动导播跟踪
            </button>
          )}
        </div>
      )}

      <div className="rail-title" style={{ marginTop: 2 }}>
        <span>🎙 实时赛事解说</span>
        <div style={{ display: 'flex', gap: 3 }}>
          <button
            className={`btn btn-sm ${filter === 'all' ? 'btn-gold' : ''}`}
            style={{ padding: '1px 6px', fontSize: 10 }}
            onClick={() => setFilter('all')}
          >
            全部
          </button>
          <button
            className={`btn btn-sm ${filter === 'highlights' ? 'btn-gold' : ''}`}
            style={{ padding: '1px 6px', fontSize: 10 }}
            onClick={() => setFilter('highlights')}
          >
            高光
          </button>
        </div>
      </div>

      <div className="commentary-feed-list">
        {visibleItems.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '8px 2px', lineHeight: 1.5 }}>
            {filter === 'highlights'
              ? '本局暂未出现三星降临、连胜终结、淘汰出局或拍卖高光事件。'
              : '等待推进回合，赛事解说将自动解读各家运营意图、关键合星、拍卖捡漏与团战复盘。'}
          </div>
        ) : (
          visibleItems.map((item) => {
            const st = TONE_STYLE[itemTone(item)];
            return (
              <div
                key={item.id}
                className={`commentary-card ${item.priority === 'critical' ? 'is-critical' : ''}`}
                style={{ borderLeftColor: st.border }}
              >
                <div className="commentary-card-top">
                  <span
                    className="commentary-tag-pill"
                    style={{ color: st.color, background: st.bg, borderColor: st.border }}
                  >
                    {item.badge}
                  </span>
                  <span className="commentary-round-tag">{item.roundKey}</span>
                </div>
                <div className="commentary-card-headline">{item.headline}</div>
                {item.detail && <div className="commentary-card-detail">{item.detail}</div>}
                {item.players.length > 0 && (
                  <div className="commentary-player-chips">
                    {item.players.map((pr) => (
                      <button
                        key={`${item.id}-${pr.playerId}`}
                        className={`commentary-player-chip ${pr.playerId === currentPovId ? 'is-active' : ''}`}
                        title={`点击切换视角至 ${pr.name}`}
                        onClick={() => onSelectPlayer(pr.playerId)}
                      >
                        👁 {pr.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
