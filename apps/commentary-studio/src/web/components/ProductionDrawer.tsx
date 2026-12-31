import React, { useState } from 'react';
import type {
  AudioTimelineManifest,
  SpeakerConfig,
  StudioBroadcastScript,
  VideoExportConfig,
  VideoExportResult,
} from '../../shared/types';
import type { VoicePresetOption } from '../../engine/scriptEngine';

interface JobStatusView {
  status: 'idle' | 'running' | 'done' | 'error';
  pct: number;
  message: string;
}

interface Props {
  mode: 'audio' | 'video';
  script: StudioBroadcastScript;
  voices: VoicePresetOption[];
  audioTimeline: AudioTimelineManifest | null;
  latestVideo: VideoExportResult | null;
  audioJob: JobStatusView;
  videoJob: JobStatusView;
  onUpdateScript: (next: StudioBroadcastScript) => void;
  onSaveScript: (next: StudioBroadcastScript) => Promise<void>;
  onSynthesizeAudio: (opts: {
    cutMode: 'full' | 'highlights';
    bgmMode: 'procedural' | 'none';
    bgmVolume: number;
    force: boolean;
  }) => Promise<void>;
  onExportVideo: (cfg: VideoExportConfig) => Promise<void>;
  onToggleCoverPreview: (show: boolean) => void;
  onSetPreviewAspect: (aspect: '16:9' | '9:16') => void;
}

export const ProductionDrawer: React.FC<Props> = ({
  mode,
  script,
  voices,
  audioTimeline,
  latestVideo,
  audioJob,
  videoJob,
  onUpdateScript,
  onSaveScript,
  onSynthesizeAudio,
  onExportVideo,
  onToggleCoverPreview,
  onSetPreviewAspect,
}) => {
  const [cutMode, setCutMode] = useState<'highlights' | 'full'>(
    script.style === 'short_clip' ? 'highlights' : 'highlights'
  );
  const [bgmMode, setBgmMode] = useState<'procedural' | 'none'>('procedural');
  const [bgmVolume, setBgmVolume] = useState(0.16);
  const [forceResynth, setForceResynth] = useState(false);

  const [videoCfg, setVideoCfg] = useState<VideoExportConfig>({
    aspect: '16:9',
    resolution: '720p',
    cutMode: 'highlights',
    fps: 24,
    burnSubtitles: true,
    includeBgm: true,
    bgmVolume: 0.16,
    showDanmaku: true,
    showWinProb: true,
    showHosts: true,
  });

  const patchSpeaker = (role: 'hostA' | 'hostB', patch: Partial<SpeakerConfig>) => {
    const next = structuredClone(script);
    next.hosts[role] = { ...next.hosts[role], ...patch };
    // Sync display name into lines
    const syncNames = (lines: typeof next.openingLines) =>
      lines.map((l) => (l.speaker === role ? { ...l, speakerName: next.hosts[role].displayName } : l));
    next.openingLines = syncNames(next.openingLines);
    next.awardsLines = syncNames(next.awardsLines);
    next.closingLines = syncNames(next.closingLines);
    for (const r of Object.values(next.rounds)) {
      r.lines = syncNames(r.lines);
    }
    onUpdateScript(next);
  };

  if (mode === 'audio') {
    const renderHostCard = (role: 'hostA' | 'hostB', label: string) => {
      const spk = script.hosts[role];
      return (
        <div className="card" key={role}>
          <div className="card-title">
            <span style={{ color: spk.accentColor }}>● {label}</span>
            <span style={{ fontSize: 11, color: '#8a96ab' }}>{spk.title}</span>
          </div>
          <div className="form-grid">
            <div className="field">
              <label>解说昵称</label>
              <input
                className="input-ctrl"
                value={spk.displayName}
                onChange={(e) => patchSpeaker(role, { displayName: e.target.value })}
              />
            </div>
            <div className="field">
              <label>语音引擎</label>
              <select
                className="select-ctrl"
                value={spk.ttsProvider}
                onChange={(e) =>
                  patchSpeaker(role, {
                    ttsProvider: e.target.value as 'edge' | 'custom_http',
                  })
                }
              >
                <option value="edge">Microsoft Edge 神经语音（内置免费）</option>
                <option value="custom_http">开源克隆音色 HTTP（GPT-SoVITS/Fish/CosyVoice）</option>
              </select>
            </div>
          </div>

          {spk.ttsProvider === 'edge' ? (
            <div className="field">
              <label>神经音色选择</label>
              <select
                className="select-ctrl"
                value={spk.voiceId}
                onChange={(e) => patchSpeaker(role, { voiceId: e.target.value })}
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="form-grid">
              <div className="field">
                <label>克隆 TTS HTTP 接口地址</label>
                <input
                  className="input-ctrl"
                  placeholder="http://127.0.0.1:9880/v1/audio/speech"
                  value={spk.customEndpoint ?? ''}
                  onChange={(e) => patchSpeaker(role, { customEndpoint: e.target.value })}
                />
              </div>
              <div className="field">
                <label>角色 Voice ID / 模型名</label>
                <input
                  className="input-ctrl"
                  placeholder="custom_speaker_01"
                  value={spk.voiceId}
                  onChange={(e) => patchSpeaker(role, { voiceId: e.target.value })}
                />
              </div>
            </div>
          )}

          <div className="form-grid">
            <div className="field">
              <label>语速微调 ({spk.rateDelta ?? 0}%)</label>
              <input
                type="range"
                min={-15}
                max={20}
                value={spk.rateDelta ?? 0}
                onChange={(e) => patchSpeaker(role, { rateDelta: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>音调微调 ({spk.pitchDelta ?? 0}Hz)</label>
              <input
                type="range"
                min={-8}
                max={8}
                value={spk.pitchDelta ?? 0}
                onChange={(e) => patchSpeaker(role, { pitchDelta: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>
      );
    };

    return (
      <div>
        {renderHostCard('hostA', '主解说声道（Host A）')}
        {script.hostMode === 'duo' && renderHostCard('hostB', '搭档声道（Host B）')}

        <div className="card">
          <div className="card-title">🎚️ 多轨混音与字幕母带生成</div>
          <div className="form-grid">
            <div className="field">
              <label>剪辑版本</label>
              <select
                className="select-ctrl"
                value={cutMode}
                onChange={(e) => setCutMode(e.target.value as 'highlights' | 'full')}
              >
                <option value="highlights">🔥 高能集锦版（约 1.5~3 分钟，节奏极爽）</option>
                <option value="full">📼 全场比赛完整版（逐回合完整播报）</option>
              </select>
            </div>
            <div className="field">
              <label>背景配乐（BGM 自动闪避）</label>
              <select
                className="select-ctrl"
                value={bgmMode}
                onChange={(e) => setBgmMode(e.target.value as 'procedural' | 'none')}
              >
                <option value="procedural">🎵 内置古风演武配乐 + 人声自动闪避</option>
                <option value="none">🔇 纯解说人声（无 BGM）</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label>BGM 混音比例：{Math.round(bgmVolume * 100)}%</label>
            <input
              type="range"
              min={0.05}
              max={0.35}
              step={0.01}
              value={bgmVolume}
              onChange={(e) => setBgmVolume(Number(e.target.value))}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 6 }}>
            <label style={{ fontSize: 11.5, color: '#a7b1c2', display: 'flex', alignItems: 'center', gap: 5 }}>
              <input
                type="checkbox"
                checked={forceResynth}
                onChange={(e) => setForceResynth(e.target.checked)}
              />
              忽略缓存强制重录
            </label>
            <button
              className="btn btn-gold"
              disabled={audioJob.status === 'running'}
              onClick={async () => {
                await onSaveScript(script);
                await onSynthesizeAudio({ cutMode, bgmMode, bgmVolume, force: forceResynth });
              }}
            >
              {audioJob.status === 'running' ? '正在多轨合成...' : '🎙️ 一键合成多轨配音 + 字幕'}
            </button>
          </div>

          {audioJob.status !== 'idle' && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 12, color: audioJob.status === 'error' ? '#fca5a5' : '#e6b450' }}>
                {audioJob.message}
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${audioJob.pct}%` }} />
              </div>
            </div>
          )}
        </div>

        {audioTimeline && (
          <div className="card">
            <div className="card-title">
              <span>✅ 已就绪母带（{audioTimeline.clips.length} 句 · {(audioTimeline.totalDurationMs / 1000).toFixed(1)}s）</span>
              <span className="mono" style={{ fontSize: 11, color: '#2dd4bf' }}>
                {audioTimeline.cutMode === 'highlights' ? '高能版' : '完整版'}
              </span>
            </div>
            <audio controls src={audioTimeline.masterAudioUrl} style={{ width: '100%', height: 36, marginBottom: 8 }} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a className="btn btn-sm" href={audioTimeline.masterAudioUrl} download style={{ textDecoration: 'none' }}>
                ⬇ 下载混音 MP3
              </a>
              <a className="btn btn-sm" href={audioTimeline.voiceOnlyAudioUrl} download style={{ textDecoration: 'none' }}>
                ⬇ 下载纯人声 MP3
              </a>
              <a className="btn btn-sm btn-jade" href={audioTimeline.srtUrl} download style={{ textDecoration: 'none' }}>
                ⬇ 下载 SRT 字幕
              </a>
              <a className="btn btn-sm btn-jade" href={audioTimeline.assUrl} download style={{ textDecoration: 'none' }}>
                ⬇ 下载分色 ASS 字幕
              </a>
            </div>
          </div>
        )}
      </div>
    );
  }

  // VIDEO EXPORT MODE
  return (
    <div>
      <div className="card">
        <div className="card-title">
          <span>🎬 一键成片流水线（Playwright 帧精准 + FFmpeg H.264）</span>
          <button
            className="btn btn-sm"
            onMouseDown={() => onToggleCoverPreview(true)}
            onMouseUp={() => onToggleCoverPreview(false)}
            onMouseLeave={() => onToggleCoverPreview(false)}
          >
            👁 按住预览封面
          </button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>画面比例（同步切换舞台预览）</label>
            <select
              className="select-ctrl"
              value={videoCfg.aspect}
              onChange={(e) => {
                const aspect = e.target.value as '16:9' | '9:16';
                setVideoCfg({ ...videoCfg, aspect });
                onSetPreviewAspect(aspect);
              }}
            >
              <option value="16:9">📺 16:9 横屏（B站 / YouTube）</option>
              <option value="9:16">📱 9:16 竖屏（抖音 / 快手 / 视频号）</option>
            </select>
          </div>
          <div className="field">
            <label>清晰度</label>
            <select
              className="select-ctrl"
              value={videoCfg.resolution}
              onChange={(e) =>
                setVideoCfg({ ...videoCfg, resolution: e.target.value as '720p' | '1080p' })
              }
            >
              <option value="720p">720p 高清（极速渲染）</option>
              <option value="1080p">1080p 全高清（推荐投稿）</option>
            </select>
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>内容剪辑模式</label>
            <select
              className="select-ctrl"
              value={videoCfg.cutMode}
              onChange={(e) =>
                setVideoCfg({ ...videoCfg, cutMode: e.target.value as 'highlights' | 'full' })
              }
            >
              <option value="highlights">🔥 高能集锦版（自动只剪核爆回合，强推！）</option>
              <option value="full">📼 全场完整版（从 1-1 到决赛逐回合）</option>
            </select>
          </div>
          <div className="field">
            <label>视频帧率</label>
            <select
              className="select-ctrl"
              value={videoCfg.fps}
              onChange={(e) => setVideoCfg({ ...videoCfg, fps: Number(e.target.value) as 24 | 30 })}
            >
              <option value={24}>24 fps（电影感 + 快速导出）</option>
              <option value={30}>30 fps（丝滑高帧率）</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, margin: '8px 0 12px', fontSize: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={videoCfg.burnSubtitles}
              onChange={(e) => setVideoCfg({ ...videoCfg, burnSubtitles: e.target.checked })}
            />
            硬压分角色彩色 ASS 字幕
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={videoCfg.includeBgm}
              onChange={(e) => setVideoCfg({ ...videoCfg, includeBgm: e.target.checked })}
            />
            混入自动闪避 BGM
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={videoCfg.showDanmaku}
              onChange={(e) => setVideoCfg({ ...videoCfg, showDanmaku: e.target.checked })}
            />
            滚动弹幕层
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={videoCfg.showWinProb}
              onChange={(e) => setVideoCfg({ ...videoCfg, showWinProb: e.target.checked })}
            />
            实时胜率对比条
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={videoCfg.showHosts}
              onChange={(e) => setVideoCfg({ ...videoCfg, showHosts: e.target.checked })}
            />
            双人虚拟演播席
          </label>
        </div>

        <button
          className="btn btn-cinnabar"
          style={{ width: '100%', padding: '10px 14px', fontSize: 13.5 }}
          disabled={videoJob.status === 'running'}
          onClick={async () => {
            await onSaveScript(script);
            await onExportVideo(videoCfg);
          }}
        >
          {videoJob.status === 'running'
            ? `🎬 正在渲染成片 (${videoJob.pct}%)...`
            : '🎬 一键渲染导出 MP4 成片 + 封面 PNG'}
        </button>

        {videoJob.status !== 'idle' && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 12, color: videoJob.status === 'error' ? '#fca5a5' : '#e6b450' }}>
              {videoJob.message}
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${videoJob.pct}%` }} />
            </div>
          </div>
        )}
      </div>

      {latestVideo && (
        <div className="card">
          <div className="card-title">
            <span>🎉 最新成品 MP4</span>
            <span className="mono" style={{ fontSize: 11, color: '#2dd4bf' }}>
              {latestVideo.width}×{latestVideo.height} · {latestVideo.durationSec}s ·{' '}
              {(latestVideo.sizeBytes / 1024 / 1024).toFixed(2)} MB
            </span>
          </div>
          <video
            controls
            src={latestVideo.mp4Url}
            poster={latestVideo.coverUrl}
            style={{
              width: '100%',
              maxHeight: 280,
              borderRadius: 8,
              background: '#000',
              marginBottom: 8,
            }}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn btn-sm btn-gold" href={latestVideo.mp4Url} download style={{ textDecoration: 'none' }}>
              ⬇ 下载成片 MP4
            </a>
            <a className="btn btn-sm" href={latestVideo.coverUrl} download style={{ textDecoration: 'none' }}>
              🖼 下载封面 PNG
            </a>
            <a className="btn btn-sm" href={latestVideo.srtUrl} download style={{ textDecoration: 'none' }}>
              ⬇ 字幕 SRT
            </a>
          </div>
          <div className="mono" style={{ fontSize: 10.5, color: '#6f7c91', marginTop: 6, wordBreak: 'break-all' }}>
            保存路径：{latestVideo.mp4Path}
          </div>
        </div>
      )}
    </div>
  );
};
