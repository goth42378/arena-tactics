import React, { useState } from 'react';
import type { LlmSettings } from '../../shared/types';
import type { LlmProviderPreset } from '../../engine/llmPolisher';

interface Props {
  open: boolean;
  presets: LlmProviderPreset[];
  initialSettings: LlmSettings & { hasApiKey?: boolean };
  polishing: boolean;
  polishProgress: { pct: number; message: string };
  onClose: () => void;
  onSave: (settings: LlmSettings) => Promise<void>;
  onPolishFullScript: (settings: LlmSettings) => Promise<void>;
}

export const LlmSettingsModal: React.FC<Props> = ({
  open,
  presets,
  initialSettings,
  polishing,
  polishProgress,
  onClose,
  onSave,
  onPolishFullScript,
}) => {
  const [cfg, setCfg] = useState<LlmSettings>({
    enabled: initialSettings.enabled,
    providerId: initialSettings.providerId || 'deepseek',
    baseUrl: initialSettings.baseUrl || 'https://api.deepseek.com/v1',
    model: initialSettings.model || 'deepseek-chat',
    apiKey: initialSettings.hasApiKey ? '***SET***' : '',
    temperature: initialSettings.temperature ?? 0.82,
    customPromptHint: initialSettings.customPromptHint ?? '',
  });
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  if (!open) return null;

  const selectPreset = (presetId: string) => {
    const p = presets.find((x) => x.id === presetId);
    if (!p) {
      setCfg({ ...cfg, providerId: 'custom' });
      return;
    }
    setCfg({
      ...cfg,
      providerId: p.id,
      baseUrl: p.baseUrl,
      model: p.defaultModel,
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const resp = await fetch('/api/llm/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg),
      });
      const data = (await resp.json()) as { ok?: boolean; reply?: string; latencyMs?: number; error?: string };
      if (!resp.ok || !data.ok) throw new Error(data.error || '连通性测试失败');
      setTestMsg(`✓ 连通成功（${data.latencyMs}ms）：${data.reply}`);
    } catch (err) {
      setTestMsg(`✗ 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTesting(false);
    }
  };

  const activePreset = presets.find((p) => p.id === cfg.providerId);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 className="serif" style={{ margin: 0, fontSize: 18, color: 'var(--accent-gold)' }}>
            ✨ 大模型编剧与润色配置
          </h3>
          <button className="btn btn-sm" onClick={onClose}>
            ✕ 关闭
          </button>
        </div>

        <p style={{ fontSize: 12, color: '#a7b1c2', margin: '0 0 12px', lineHeight: 1.5 }}>
          本地情报引擎已可 100% 离线生成高质量双人解说脚本；配置大模型后可进一步进行<strong>事实锚定全本精修</strong>或单回合灵感重写。密钥仅保存在本机 <code>studio.config.local.json</code>（已 gitignore）。
        </p>

        <div className="field">
          <label>模型服务商预设</label>
          <select
            className="select-ctrl"
            value={cfg.providerId}
            onChange={(e) => selectPreset(e.target.value)}
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — {p.defaultModel}
              </option>
            ))}
            <option value="custom">自定义 OpenAI 兼容接口</option>
          </select>
          {activePreset && (
            <span style={{ fontSize: 11, color: '#2dd4bf', marginTop: 2 }}>{activePreset.hint}</span>
          )}
        </div>

        <div className="form-grid">
          <div className="field">
            <label>API Base URL</label>
            <input
              className="input-ctrl"
              value={cfg.baseUrl}
              onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Model 名称</label>
            <input
              className="input-ctrl"
              value={cfg.model}
              onChange={(e) => setCfg({ ...cfg, model: e.target.value })}
            />
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <label>API Key（Ollama 本地可留空）</label>
            <input
              className="input-ctrl"
              type="password"
              placeholder="sk-..."
              value={cfg.apiKey}
              onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })}
            />
          </div>
          <div className="field">
            <label>创造性温度 ({cfg.temperature})</label>
            <input
              type="range"
              min={0.2}
              max={1.2}
              step={0.05}
              value={cfg.temperature}
              onChange={(e) => setCfg({ ...cfg, temperature: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="field">
          <label>导演风格补充指令（可选）</label>
          <textarea
            className="line-textarea"
            placeholder="例如：多用云顶/棋牌室黑话，搭档晓伊专门负责拆云希的台，节奏更快更狠..."
            value={cfg.customPromptHint ?? ''}
            onChange={(e) => setCfg({ ...cfg, customPromptHint: e.target.value })}
          />
        </div>

        {testMsg && (
          <div
            style={{
              padding: '7px 10px',
              borderRadius: 7,
              marginBottom: 10,
              fontSize: 12,
              background: testMsg.startsWith('✓') ? 'rgba(45,212,191,0.12)' : 'rgba(229,83,75,0.14)',
              color: testMsg.startsWith('✓') ? '#8bf5e6' : '#fca5a5',
            }}
          >
            {testMsg}
          </div>
        )}

        {polishing && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 12, color: '#e6b450' }}>{polishProgress.message}</div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${polishProgress.pct}%` }} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 12 }}>
          <button className="btn" disabled={testing} onClick={() => void handleTest()}>
            {testing ? '测试中...' : '🔌 测试连通性'}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-jade"
              onClick={async () => {
                await onSave({ ...cfg, enabled: true });
                setTestMsg('✓ 配置已保存到本机 studio.config.local.json');
              }}
            >
              💾 仅保存配置
            </button>
            <button
              className="btn btn-gold"
              disabled={polishing}
              onClick={async () => {
                await onSave({ ...cfg, enabled: true });
                await onPolishFullScript({ ...cfg, enabled: true });
              }}
            >
              {polishing ? '润色中...' : '✨ 保存并全本 AI 精修'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
