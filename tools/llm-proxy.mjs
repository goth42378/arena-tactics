/**
 * Lightweight local-only proxy for user-configured LLM API endpoints.
 * Solves browser CORS restrictions when calling OpenAI-compatible providers
 * (DeepSeek, OpenAI, DashScope/Qwen, Zhipu, SiliconFlow, Ollama, etc.).
 * Never logs or persists user API keys.
 */

export function normalizeChatEndpoint(baseUrl) {
  const raw = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!raw) throw new Error('API Base URL 不能为空');
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('无效的 API Base URL 格式');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http 或 https 协议的 API 地址');
  }
  if (/\/chat\/completions$/i.test(parsed.pathname)) {
    return parsed.toString();
  }
  return `${raw}/chat/completions`;
}

export async function handleLlmProxyRequest(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  let bodyStr = '';
  try {
    for await (const chunk of req) {
      bodyStr += chunk.toString('utf8');
      if (bodyStr.length > 2 * 1024 * 1024) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '请求体过大' }));
        return;
      }
    }
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '读取请求失败' }));
    return;
  }

  let payload;
  try {
    payload = JSON.parse(bodyStr);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '请求 JSON 格式错误' }));
    return;
  }

  let endpoint;
  try {
    endpoint = normalizeChatEndpoint(payload.baseUrl);
  } catch (err) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    return;
  }

  const model = typeof payload.model === 'string' ? payload.model.trim() : '';
  const apiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
  const messages = Array.isArray(payload.messages) ? payload.messages : null;
  if (!model || !messages || messages.length === 0) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '缺少 model 或 messages 参数' }));
    return;
  }

  const upstreamBody = {
    model,
    messages,
    temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.85,
    max_tokens: typeof payload.maxTokens === 'number' ? payload.maxTokens : 4096,
    stream: false,
  };
  if (payload.responseFormatJson) {
    upstreamBody.response_format = { type: 'json_object' };
  }

  const headers = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(120000, Math.max(10000, Number(payload.timeoutMs ?? 90000))));

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(upstreamBody),
      signal: controller.signal,
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      let detail = text.slice(0, 400);
      try {
        const parsedErr = JSON.parse(text);
        detail = parsedErr?.error?.message || parsedErr?.message || detail;
      } catch {
        // keep raw text snippet
      }
      res.writeHead(upstream.status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `模型接口返回 HTTP ${upstream.status}: ${detail}` }));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(text);
  } catch (err) {
    const msg =
      err?.name === 'AbortError'
        ? '请求大模型超时，请检查网络或尝试更快的模型'
        : `连接大模型失败: ${err instanceof Error ? err.message : String(err)}`;
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: msg }));
  } finally {
    clearTimeout(timer);
  }
}
