import React, { useState } from 'react';
import type { ClientSettings, LlmCommentaryConfig } from '../state/settings';
import {
  LLM_PROVIDER_PRESETS,
  isLlmConfigReady,
  testLlmConnection,
} from '../commentary/llmScriptGenerator';
import type { CommentaryStyle } from '../commentary/storyScriptEngine';
import { soundEngine } from '../audio/soundEngine';

interface LlmConfigModalProps {
  settings: ClientSettings;
  onSave: (next: ClientSettings) => void;
  onClose: () => void;
}

export const LlmConfigModal: React.FC<LlmConfigModalProps> = ({ settings, onSave, onClose }) => {
  const [draft, setDraft] = useState<LlmCommentaryConfig>(() => ({ ...settings.llmCommentary }));
  const [style, setStyle] = useState<CommentaryStyle>(settings.commentaryStyle ?? 'douququ');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const activePreset = LLM_PROVIDER_PRESETS.find((p) => p.id === draft.providerId);

  const selectPreset = (presetId: string) => {
    soundEngine.play('ui_click');
    const p = LLM_PROVIDER_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setDraft((prev) => ({
      ...prev,
      providerId: p.id,
      baseUrl: p.baseUrl || prev.baseUrl,
      model: p.defaultModel || prev.model,
    }));
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const reply = await testLlmConnection(draft);
      setTestResult({ ok: true, msg: `连接成功！模型回应：“${reply}”` });
    } catch (err) {
      setTestResult({ ok: false, msg: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    soundEngine.play('ui_click');
    onSave({
      ...settings,
      commentaryStyle: style,
      llmCommentary: {
        ...draft,
        baseUrl: draft.baseUrl.trim(),
        apiKey: draft.apiKey.trim(),
        model: draft.model.trim(),
        customPersona: draft.customPersona.trim(),
      },
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 660 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 18 }}>
              ✨ 大模型后处理解说配置
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 3 }}>
              使用你自己的 OpenAI 兼容模型 API，将整局赛况压缩后一次性润色成跌宕起伏的赛事解说剧本（API Key 仅保存在本机浏览器，不入库不上传）。
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* Provider Presets */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gold)', marginBottom: 6 }}>
            快捷服务商模板
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {LLM_PROVIDER_PRESETS.map((p) => (
              <button
                key={p.id}
                className={`btn btn-sm ${draft.providerId === p.id ? 'btn-gold' : ''}`}
                onClick={() => selectPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {activePreset && (
            <div style={{ fontSize: 11, color: '#93c5fd', marginTop: 5 }}>{activePreset.hint}</div>
          )}
        </div>

        {/* Form Fields */}
        <div style={{ display: 'grid', gap: 10 }}>
          <label className="llm-field">
            <span>API Base URL（支持 OpenAI 兼容地址）</span>
            <input
              type="text"
              className="llm-input"
              placeholder="https://api.deepseek.com/v1"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="llm-field">
              <span>模型名称 (Model)</span>
              <input
                type="text"
                className="llm-input"
                placeholder="deepseek-chat / qwen-plus / gpt-4o-mini"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              />
            </label>

            <label className="llm-field">
              <span>API Key {activePreset && !activePreset.requiresKey ? '（本地模型可留空）' : ''}</span>
              <div style={{ display: 'flex', gap: 5 }}>
                <input
                  type={showKey ? 'text' : 'password'}
                  className="llm-input"
                  style={{ flex: 1 }}
                  placeholder={activePreset && !activePreset.requiresKey ? '本地服务无需填写' : 'sk-...'}
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowKey((v) => !v)}
                >
                  {showKey ? '隐藏' : '显示'}
                </button>
              </div>
            </label>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gold)', marginBottom: 6 }}>
              默认解说口吻风格
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${style === 'douququ' ? 'btn-gold' : ''}`}
                style={{ flexDirection: 'column', gap: 2, padding: '8px 6px' }}
                onClick={() => setStyle('douququ')}
              >
                <span>🎪 斗蛐蛐整活风 (推荐)</span>
                <span style={{ fontSize: 10, opacity: 0.85, fontWeight: 500 }}>拟人吐槽 · 抓翻车 · 梗密度拉满</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${style === 'esports' ? 'btn-gold' : ''}`}
                style={{ flexDirection: 'column', gap: 2, padding: '8px 6px' }}
                onClick={() => setStyle('esports')}
              >
                <span>🔥 激情电竞风</span>
                <span style={{ fontSize: 10, opacity: 0.85, fontWeight: 500 }}>悬念铺垫 · 高能反转 · 毒奶金句</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${style === 'pingshu' ? 'btn-gold' : ''}`}
                style={{ flexDirection: 'column', gap: 2, padding: '8px 6px' }}
                onClick={() => setStyle('pingshu')}
              >
                <span>📜 封神评书风</span>
                <span style={{ fontSize: 10, opacity: 0.85, fontWeight: 500 }}>古风说书 · 惊堂木韵味 · 江湖恩怨</span>
              </button>
            </div>
          </div>

          <label className="llm-field">
            <span>自定义解说人设补充（可选）</span>
            <input
              type="text"
              className="llm-input"
              placeholder="例如：像“喵了个咪”一样节奏飞快、嘴毒但搞笑，疯狂吐槽攒钱带进棺材和囤装备的AI"
              value={draft.customPersona}
              onChange={(e) => setDraft({ ...draft, customPersona: e.target.value })}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#cbd5e1', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.autoGenerateOnReplay}
              onChange={(e) => setDraft({ ...draft, autoGenerateOnReplay: e.target.checked })}
            />
            打开新回放且暂无缓存剧本时，自动调用大模型生成解说剧本（默认关闭，推荐手动一键点击生成）
          </label>
        </div>

        {testResult && (
          <div
            style={{
              marginTop: 12,
              padding: '8px 10px',
              borderRadius: 7,
              fontSize: 12,
              background: testResult.ok ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)',
              border: `1px solid ${testResult.ok ? 'rgba(16,185,129,0.55)' : 'rgba(244,63,94,0.55)'}`,
              color: testResult.ok ? '#a7f3d0' : '#fecdd3',
              lineHeight: 1.45,
            }}
          >
            {testResult.msg}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, gap: 8 }}>
          <button
            className="btn btn-cyan"
            disabled={testing || !isLlmConfigReady(draft)}
            onClick={handleTest}
          >
            {testing ? '⏳ 正在测试模型连通性...' : '⚡ 测试连通性'}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={onClose}>
              取消
            </button>
            <button className="btn btn-gold" onClick={handleSave}>
              保存配置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
