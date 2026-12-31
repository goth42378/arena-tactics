/**
 * Local Neural TTS service powered by Microsoft Edge Neural Voices (via edge-tts).
 * Generates and caches high-quality Chinese MP3 dubbing locally under replays/audio/.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const audioRoot = path.resolve(repoRoot, 'replays/audio');
const cacheDir = path.join(audioRoot, '_cache');
const dubScriptPath = path.resolve(__dirname, 'dub-script.py');

export const ALLOWED_VOICES = new Set([
  'zh-CN-YunxiNeural',
  'zh-CN-YunjianNeural',
  'zh-CN-XiaoyiNeural',
  'zh-CN-XiaoxiaoNeural',
  'zh-CN-YunyangNeural',
  'zh-CN-liaoning-XiaobeiNeural',
]);

const DEFAULT_VOICE = 'zh-CN-YunxiNeural';

// Deduplicate concurrent synthesis requests for the same target file
const inflight = new Map();

function sanitizeSeg(raw) {
  return String(raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

function sanitizeRate(raw) {
  const s = String(raw ?? '+8%').trim();
  return /^[+-]\d{1,2}%$/.test(s) ? s : '+8%';
}

function sanitizePitch(raw) {
  const s = String(raw ?? '+0Hz').trim();
  return /^[+-]\d{1,2}Hz$/.test(s) ? s : '+0Hz';
}

function runEdgeTts(text, voice, rate, pitch, outFile) {
  if (inflight.has(outFile)) return inflight.get(outFile);

  const task = new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const tmpFile = `${outFile}.${process.pid}.${Date.now()}.tmp.mp3`;
    const args = [
      '-m',
      'edge_tts',
      '--voice',
      voice,
      `--rate=${rate}`,
      `--pitch=${pitch}`,
      '--text',
      text,
      '--write-media',
      tmpFile,
    ];
    const child = spawn('python', args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    const timer = setTimeout(() => {
      child.kill();
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
      reject(new Error('语音合成超时'));
    }, 25000);

    child.on('error', (err) => {
      clearTimeout(timer);
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
      reject(err);
    });

    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(tmpFile) && fs.statSync(tmpFile).size > 200) {
        try {
          fs.renameSync(tmpFile, outFile);
          resolve(outFile);
        } catch (err) {
          // If another process raced and wrote outFile, reuse it
          try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
          if (fs.existsSync(outFile)) resolve(outFile);
          else reject(err);
        }
      } else {
        try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
        reject(new Error(`edge-tts 退出码 ${code}: ${stderr.trim().slice(0, 240)}`));
      }
    });
  }).finally(() => {
    inflight.delete(outFile);
  });

  inflight.set(outFile, task);
  return task;
}

export async function handleTtsSpeakRequest(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  let bodyStr = '';
  try {
    for await (const chunk of req) {
      bodyStr += chunk.toString('utf8');
      if (bodyStr.length > 65536) {
        res.writeHead(413);
        res.end('Payload too large');
        return;
      }
    }
  } catch {
    res.writeHead(400);
    res.end('Invalid request');
    return;
  }

  let payload;
  try {
    payload = JSON.parse(bodyStr);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'JSON 解析失败' }));
    return;
  }

  const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 500) : '';
  if (!text) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '缺少朗读文本' }));
    return;
  }

  const voice = ALLOWED_VOICES.has(payload.voice) ? payload.voice : DEFAULT_VOICE;
  const rate = sanitizeRate(payload.rate);
  const pitch = sanitizePitch(payload.pitch);

  // Check pre-dubbed match clip first if matchId + clipKey provided
  let targetFile = null;
  if (payload.matchId && payload.clipKey) {
    const preFile = path.join(audioRoot, sanitizeSeg(payload.matchId), voice, `${sanitizeSeg(payload.clipKey)}.mp3`);
    if (fs.existsSync(preFile) && fs.statSync(preFile).size > 200) {
      targetFile = preFile;
    }
  }

  if (!targetFile) {
    const hash = crypto
      .createHash('sha256')
      .update(`${voice}|${rate}|${pitch}|${text}`)
      .digest('hex')
      .slice(0, 24);
    targetFile = path.join(cacheDir, `${hash}.mp3`);
  }

  try {
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).size <= 200) {
      await runEdgeTts(text, voice, rate, pitch, targetFile);
    }
    const stat = fs.statSync(targetFile);
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=86400',
    });
    fs.createReadStream(targetFile).pipe(res);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}

export async function handleTtsDubBatchRequest(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  let bodyStr = '';
  for await (const chunk of req) {
    bodyStr += chunk.toString('utf8');
    if (bodyStr.length > 2 * 1024 * 1024) {
      res.writeHead(413);
      res.end('Payload too large');
      return;
    }
  }

  let payload;
  try {
    payload = JSON.parse(bodyStr);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'JSON 解析失败' }));
    return;
  }

  const voice = ALLOWED_VOICES.has(payload.voice) ? payload.voice : DEFAULT_VOICE;
  const scriptObj = payload.script;
  if (!scriptObj || !scriptObj.matchId || !scriptObj.rounds) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '缺少剧本内容' }));
    return;
  }

  const matchDir = path.join(audioRoot, sanitizeSeg(scriptObj.matchId));
  fs.mkdirSync(matchDir, { recursive: true });
  const tmpScript = path.join(matchDir, `_dub_input_${Date.now()}.json`);
  fs.writeFileSync(tmpScript, JSON.stringify(scriptObj), 'utf8');

  try {
    await new Promise((resolve, reject) => {
      const child = spawn('python', [dubScriptPath, tmpScript, '--voice', voice, '--out-dir', matchDir], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      let errOut = '';
      child.stderr.on('data', (c) => { errOut += c.toString('utf8'); });
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`批量配音失败(${code}): ${errOut.slice(0, 300)}`));
      });
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, matchId: scriptObj.matchId, voice }));
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  } finally {
    try { fs.unlinkSync(tmpScript); } catch { /* ignore */ }
  }
}

export function serveAudioFile(rawUrl, res) {
  const rel = decodeURIComponent(rawUrl.slice('/replays/audio/'.length)).replace(/^\/+/, '');
  const target = path.resolve(audioRoot, rel);
  if (!target.startsWith(audioRoot) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    res.writeHead(404);
    res.end('Audio not found');
    return;
  }
  const ext = path.extname(target).toLowerCase();
  const mime = ext === '.json' ? 'application/json; charset=utf-8' : 'audio/mpeg';
  const stat = fs.statSync(target);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': 'public, max-age=86400',
  });
  fs.createReadStream(target).pipe(res);
}
