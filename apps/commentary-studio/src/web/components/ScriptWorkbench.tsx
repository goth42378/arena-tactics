import React, { useRef, useState } from 'react';
import type {
  CommentaryEmotion,
  DialogueLine,
  SpeakerRole,
  StudioBroadcastScript,
} from '../../shared/types';

interface Props {
  script: StudioBroadcastScript;
  currentRoundIndex: number;
  activeLineId?: string | null;
  hasLlmConfigured: boolean;
  onUpdateScript: (next: StudioBroadcastScript) => void;
  onSaveScript: (next: StudioBroadcastScript) => Promise<void>;
  onRewriteRoundLlm: (roundIndex: number, instruction: string) => Promise<void>;
  onJumpToRound: (roundIndex: number) => void;
}

const EMOTIONS: Array<{ id: CommentaryEmotion; label: string }> = [
  { id: 'calm', label: '沉稳' },
  { id: 'build', label: '铺垫' },
  { id: 'banter', label: '吐槽' },
  { id: 'hype', label: '高能' },
  { id: 'climax', label: '爆燃' },
  { id: 'tragic', label: '悲壮' },
  { id: 'triumph', label: '夺冠' },
];

export const ScriptWorkbench: React.FC<Props> = ({
  script,
  currentRoundIndex,
  activeLineId,
  hasLlmConfigured,
  onUpdateScript,
  onSaveScript,
  onRewriteRoundLlm,
  onJumpToRound,
}) => {
  const [filter, setFilter] = useState<'all' | 'highlights' | 'intro_outro'>('highlights');
  const [saving, setSaving] = useState(false);
  const [auditioningId, setAuditioningId] = useState<string | null>(null);
  const [rewritingRound, setRewritingRound] = useState<number | null>(null);
  const [rewriteNote, setRewriteNote] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const handleAudition = async (line: DialogueLine) => {
    setAuditioningId(line.id);
    try {
      const spk = script.hosts[line.speaker] ?? script.hosts.hostA;
      const resp = await fetch('/api/audio/audition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: line.text,
          speaker: spk,
          emotion: line.emotion,
        }),
      });
      const data = (await resp.json()) as { audioUrl?: string; error?: string };
      if (!resp.ok || !data.audioUrl) throw new Error(data.error || '试听失败');
      if (!audioRef.current) audioRef.current = new Audio();
      audioRef.current.src = data.audioUrl;
      await audioRef.current.play();
    } catch (err) {
      alert(`试听失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAuditioningId(null);
    }
  };

  const patchLine = (
    section: 'opening' | 'awards' | 'closing' | 'round',
    lineId: string,
    patch: Partial<DialogueLine>,
    roundIndex?: number
  ) => {
    const next = structuredClone(script);
    const applyPatch = (arr: DialogueLine[]) =>
      arr.map((l) => {
        if (l.id !== lineId) return l;
        const merged = { ...l, ...patch };
        if (patch.speaker) {
          merged.speakerName = next.hosts[patch.speaker].displayName;
        }
        return merged;
      });

    if (section === 'opening') next.openingLines = applyPatch(next.openingLines);
    else if (section === 'awards') next.awardsLines = applyPatch(next.awardsLines);
    else if (section === 'closing') next.closingLines = applyPatch(next.closingLines);
    else if (section === 'round' && roundIndex !== undefined && next.rounds[roundIndex]) {
      next.rounds[roundIndex].lines = applyPatch(next.rounds[roundIndex].lines);
    }
    onUpdateScript(next);
  };

  const toggleHighlightRound = (roundIndex: number) => {
    const next = structuredClone(script);
    if (next.rounds[roundIndex]) {
      next.rounds[roundIndex].includedInHighlight = !next.rounds[roundIndex].includedInHighlight;
      onUpdateScript(next);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveScript(script);
    } finally {
      setSaving(false);
    }
  };

  const renderLineRow = (
    line: DialogueLine,
    section: 'opening' | 'awards' | 'closing' | 'round',
    roundIndex?: number
  ) => (
    <div
      key={line.id}
      className={`line-editor-row ${activeLineId === line.id ? 'active-line' : ''}`}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <select
            className="select-ctrl"
            style={{ padding: '2px 6px', fontSize: 11.5 }}
            value={line.speaker}
            onChange={(e) =>
              patchLine(section, line.id, { speaker: e.target.value as SpeakerRole }, roundIndex)
            }
          >
            <option value="hostA">主解说 · {script.hosts.hostA.displayName}</option>
            <option value="hostB">搭档 · {script.hosts.hostB.displayName}</option>
            <option value="announcer">司仪 · {script.hosts.announcer.displayName}</option>
          </select>

          <select
            className="select-ctrl"
            style={{ padding: '2px 6px', fontSize: 11.5 }}
            value={line.emotion}
            onChange={(e) =>
              patchLine(
                section,
                line.id,
                { emotion: e.target.value as CommentaryEmotion },
                roundIndex
              )
            }
          >
            {EMOTIONS.map((em) => (
              <option key={em.id} value={em.id}>
                情绪：{em.label}
              </option>
            ))}
          </select>
        </div>

        <button
          className="btn btn-sm btn-jade"
          disabled={auditioningId === line.id}
          onClick={() => void handleAudition(line)}
        >
          {auditioningId === line.id ? '合成中...' : '🔊 试听'}
        </button>
      </div>

      <textarea
        className="line-textarea"
        value={line.text}
        onChange={(e) => patchLine(section, line.id, { text: e.target.value }, roundIndex)}
      />
    </div>
  );

  const sortedRounds = Object.values(script.rounds).sort((a, b) => a.roundIndex - b.roundIndex);
  const visibleRounds =
    filter === 'highlights'
      ? sortedRounds.filter((r) => r.includedInHighlight)
      : filter === 'all'
      ? sortedRounds
      : [];

  return (
    <div>
      {/* Script Toolbar */}
      <div className="card">
        <div className="card-title">
          <span>✍️ 脚本精修与双人台本</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn-sm btn-gold" disabled={saving} onClick={() => void handleSave()}>
              {saving ? '保存中...' : '💾 保存修改'}
            </button>
            <a
              className="btn btn-sm"
              href={`/api/script/export-upstream/${encodeURIComponent(script.matchId)}`}
              download={`${script.matchId}.script.json`}
              style={{ textDecoration: 'none' }}
            >
              ⬇ 导出上游 .script.json
            </a>
          </div>
        </div>

        <div className="field">
          <label>视频标题 / 节目主标题</label>
          <input
            className="input-ctrl"
            value={script.matchTitle}
            onChange={(e) => onUpdateScript({ ...script, matchTitle: e.target.value })}
          />
        </div>
        <div className="form-grid">
          <div className="field">
            <label>封面主大字（12字内最佳）</label>
            <input
              className="input-ctrl"
              value={script.coverHeadline}
              onChange={(e) => onUpdateScript({ ...script, coverHeadline: e.target.value })}
            />
          </div>
          <div className="field">
            <label>封面副标</label>
            <input
              className="input-ctrl"
              value={script.coverTagline}
              onChange={(e) => onUpdateScript({ ...script, coverTagline: e.target.value })}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <button
            className={`btn btn-sm ${filter === 'highlights' ? 'btn-gold' : ''}`}
            onClick={() => setFilter('highlights')}
          >
            🔥 仅看高光回合 ({sortedRounds.filter((r) => r.includedInHighlight).length})
          </button>
          <button
            className={`btn btn-sm ${filter === 'all' ? 'btn-gold' : ''}`}
            onClick={() => setFilter('all')}
          >
            全部回合 ({sortedRounds.length})
          </button>
          <button
            className={`btn btn-sm ${filter === 'intro_outro' ? 'btn-gold' : ''}`}
            onClick={() => setFilter('intro_outro')}
          >
            开场 / 颁奖 / 收尾
          </button>
        </div>
      </div>

      {/* Opening / Awards / Closing */}
      {(filter === 'intro_outro' || filter === 'highlights') && (
        <div className="card">
          <div className="card-title">🎬 开场白</div>
          {script.openingLines.map((l) => renderLineRow(l, 'opening'))}
        </div>
      )}

      {/* Round Cards */}
      {visibleRounds.map((r) => (
        <div
          key={r.roundIndex}
          className="card"
          style={{
            borderColor:
              r.roundIndex === currentRoundIndex ? 'var(--accent-gold)' : 'var(--border-subtle)',
          }}
        >
          <div className="card-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="mono">{r.roundKey}</span>
              <span>{r.chapterTitle || r.moodLabel}</span>
              <span
                className="mono"
                style={{
                  fontSize: 10.5,
                  padding: '1px 6px',
                  borderRadius: 99,
                  background: r.dramaScore >= 65 ? 'rgba(229,83,75,0.22)' : 'rgba(255,255,255,0.08)',
                  color: r.dramaScore >= 65 ? '#fca5a5' : '#a7b1c2',
                }}
              >
                热度 {r.dramaScore}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label style={{ fontSize: 11, color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={r.includedInHighlight}
                  onChange={() => toggleHighlightRound(r.roundIndex)}
                />
                高光剪辑
              </label>
              <button className="btn btn-sm" onClick={() => onJumpToRound(r.roundIndex)}>
                定位画面
              </button>
              <button
                className="btn btn-sm btn-jade"
                disabled={!hasLlmConfigured || rewritingRound === r.roundIndex}
                title={hasLlmConfigured ? '用已配置大模型单独重写本回合' : '请先点击顶部「大模型配置」设置 API'}
                onClick={async () => {
                  setRewritingRound(r.roundIndex);
                  try {
                    await onRewriteRoundLlm(r.roundIndex, rewriteNote);
                  } finally {
                    setRewritingRound(null);
                  }
                }}
              >
                {rewritingRound === r.roundIndex ? '重写中...' : '✨ AI重写'}
              </button>
            </div>
          </div>

          {hasLlmConfigured && r.roundIndex === currentRoundIndex && (
            <div style={{ marginBottom: 8 }}>
              <input
                className="input-ctrl"
                style={{ width: '100%', fontSize: 11.5 }}
                placeholder="可选导演指示（如：更毒舌一点、重点夸二郎神输出、加入双人接梗）..."
                value={rewriteNote}
                onChange={(e) => setRewriteNote(e.target.value)}
              />
            </div>
          )}

          {r.lines.map((l) => renderLineRow(l, 'round', r.roundIndex))}
        </div>
      ))}

      {(filter === 'intro_outro' || filter === 'highlights') && (
        <>
          <div className="card">
            <div className="card-title">🏆 赛后颁奖词</div>
            {script.awardsLines.map((l) => renderLineRow(l, 'awards'))}
          </div>
          <div className="card">
            <div className="card-title">🎤 结语与互动引导</div>
            {script.closingLines.map((l) => renderLineRow(l, 'closing'))}
          </div>
        </>
      )}
    </div>
  );
};
