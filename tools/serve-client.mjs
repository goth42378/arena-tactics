import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handleLlmProxyRequest } from './llm-proxy.mjs';
import { handleTtsSpeakRequest, handleTtsDubBatchRequest, serveAudioFile } from './tts-service.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.resolve(repoRoot, 'apps/client/dist');
const replaysDir = path.resolve(repoRoot, 'replays');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

function parseArgs() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      out[k] = v;
    }
  }
  return out;
}

const args = parseArgs();
const desiredPort = Number(args.port ?? 4173);
const mode = args.mode ?? 'menu';
const shouldOpen = args.open === 'true';

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('错误：未找到前端构建产物 apps/client/dist/index.html，请先运行 npm run build。');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const rawUrl = (req.url || '/').split('?')[0];

  // Local CORS-free relay for user-configured LLM commentary post-processing
  if (rawUrl === '/api/llm/chat') {
    void handleLlmProxyRequest(req, res);
    return;
  }

  // Local Neural TTS synthesis & batch dubbing endpoints
  if (rawUrl === '/api/tts/speak') {
    void handleTtsSpeakRequest(req, res);
    return;
  }
  if (rawUrl === '/api/tts/dub-script') {
    void handleTtsDubBatchRequest(req, res);
    return;
  }
  if (rawUrl.startsWith('/replays/audio/')) {
    serveAudioFile(rawUrl, res);
    return;
  }

  // Read-only list of local replay JSONs in repoRoot/replays/
  if (rawUrl === '/api/replays') {
    const items = [];
    if (fs.existsSync(replaysDir)) {
      const files = fs.readdirSync(replaysDir).filter((f) => f.endsWith('.json') && !f.endsWith('.script.json')).sort();
      for (const name of files) {
        try {
          const full = path.join(replaysDir, name);
          const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
          const champ = parsed?.finalStandings?.[0];
          const matchId = parsed.matchId || name;
          const scriptPath = path.join(replaysDir, `${matchId}.script.json`);
          const baseScriptPath = path.join(replaysDir, `${name.replace(/\.json$/i, '')}.script.json`);
          const hasCuratedScript = fs.existsSync(scriptPath) || fs.existsSync(baseScriptPath);
          items.push({
            filename: name,
            matchId,
            seed: parsed.seed ?? 0,
            rounds: parsed.roundHashes?.length ?? 0,
            champion: champ?.name ?? '',
            championBotId: champ?.botId ?? '',
            championHp: champ?.hp ?? 0,
            finalRoundKey: parsed.roundHashes?.[parsed.roundHashes.length - 1]?.roundKey ?? '',
            hasCuratedScript,
          });
        } catch {
          // skip unreadable json
        }
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify(items));
    return;
  }

  // Read-only serving of /replays/<file>.json
  if (rawUrl.startsWith('/replays/')) {
    const base = path.basename(decodeURIComponent(rawUrl.slice('/replays/'.length)));
    const target = path.resolve(replaysDir, base);
    if (!base.endsWith('.json') || !target.startsWith(replaysDir) || !fs.existsSync(target)) {
      res.writeHead(404);
      res.end('Replay not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    fs.createReadStream(target).pipe(res);
    return;
  }

  let relPath = rawUrl === '/' ? 'index.html' : decodeURIComponent(rawUrl).replace(/^\/+/, '');
  const fullPath = path.resolve(distDir, relPath);

  // Prevent directory traversal outside distDir
  if (!fullPath.startsWith(distDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let fileToServe = fullPath;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    fileToServe = path.join(distDir, 'index.html');
  }

  const ext = path.extname(fileToServe).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(fileToServe).pipe(res);
});

function startListening(port, retriesLeft) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && retriesLeft > 0) {
      startListening(port + 1, retriesLeft - 1);
    } else {
      console.error('启动本地服务失败:', err.message);
      process.exit(1);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    const query = mode && mode !== 'menu' ? `/?mode=${encodeURIComponent(mode)}` : '/';
    const url = `http://127.0.0.1:${port}${query}`;
    console.log('====================================================');
    console.log('  《弈境：封神西游》 Project Arena 本地客户端服务已就绪');
    console.log(`  访问地址: ${url}`);
    console.log('  关闭此窗口即可退出游戏服务（纯本地运行，不联网）');
    console.log('====================================================');
    if (shouldOpen && process.platform === 'win32') {
      exec(`start "" "${url}"`);
    }
  });
}

startListening(desiredPort, 10);
