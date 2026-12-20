import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { aggregateTournamentResults, runSingleTournamentMatch, SingleMatchAnalytics } from './runner';

function parseArgs(): Record<string, string> {
  const out: Record<string, string> = {};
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

// Worker shard mode: runs [start..end) games and writes JSON shard
if (args.shard === 'true') {
  const start = Number(args.start ?? 0);
  const end = Number(args.end ?? 10);
  const baseSeed = Number(args.seed ?? 20260401);
  const shardOut = args.shardOut!;
  const results: SingleMatchAnalytics[] = [];
  for (let i = start; i < end; i++) {
    results.push(runSingleTournamentMatch(i, baseSeed));
  }
  fs.writeFileSync(shardOut, JSON.stringify(results), 'utf8');
  process.exit(0);
}

// Coordinator mode: fans out across multi-process tsx workers for clean cross-platform speed!
async function main() {
  const games = Math.max(1, Number(args.games ?? 100));
  const baseSeed = Number(args.seed ?? 20260401);
  const cpuCount = Math.max(1, Math.min(os.cpus().length - 1, 8));
  const workers = Math.max(1, Math.min(Number(args.workers ?? cpuCount), games));
  const outPath = args.out ?? path.resolve(process.cwd(), `reports/tournament_${games}.json`);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const t0 = performance.now();
  let allMatches: SingleMatchAnalytics[] = [];

  if (workers === 1 || games <= 8) {
    for (let i = 0; i < games; i++) {
      allMatches.push(runSingleTournamentMatch(i, baseSeed));
    }
  } else {
    const tmpDir = path.resolve(process.cwd(), 'reports/.tmp_shards');
    fs.mkdirSync(tmpDir, { recursive: true });
    const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
    const selfScript = path.resolve(process.cwd(), 'apps/tournament/src/cli.ts');

    const chunkSize = Math.ceil(games / workers);
    const promises: Promise<string>[] = [];

    for (let w = 0; w < workers; w++) {
      const start = w * chunkSize;
      const end = Math.min(games, start + chunkSize);
      if (start >= end) break;
      const shardFile = path.join(tmpDir, `shard_${baseSeed}_${w}.json`);
      promises.push(
        new Promise((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [tsxCli, selfScript, '--shard', 'true', '--start', String(start), '--end', String(end), '--seed', String(baseSeed), '--shardOut', shardFile],
            { stdio: ['ignore', 'inherit', 'inherit'] }
          );
          child.on('exit', (code) => {
            if (code === 0) resolve(shardFile);
            else reject(new Error(`Tournament worker ${w} exited with code ${code}`));
          });
        })
      );
    }

    const shardFiles = await Promise.all(promises);
    for (const f of shardFiles) {
      const chunk = JSON.parse(fs.readFileSync(f, 'utf8')) as SingleMatchAnalytics[];
      allMatches.push(...chunk);
      fs.unlinkSync(f);
    }
    try {
      fs.rmdirSync(tmpDir);
    } catch {
      // ignore if non-empty
    }
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  const report = aggregateTournamentResults(allMatches, elapsedSec);
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf8');

  console.log(`\n=== 《弈境：诸王纷争》 AI 竞技场 ${games} 局批量比赛完成 (${report.elapsedSec}s, ${workers} workers) ===`);
  console.log(`平均回合: ${report.avgRounds} | 卡池守恒率: ${report.poolConservationRatePct}%`);
  console.log(`拍卖统计: 场均拍品=${report.auctionStats.avgLotsPerGame} | 流拍率=${report.auctionStats.unsoldRatePct}% | 均价=${report.auctionStats.avgPaidPerSoldLot}g | 最高单人占比=${report.auctionStats.avgTopPlayerSharePct}%\n`);
  console.table(
    report.botLeaderboard.map((b) => ({
      AI: b.botName,
      均名: b.avgPlacement,
      前四率: `${b.top4RatePct}%`,
      登顶率: `${b.winRatePct}%`,
      老八率: `${b.eighthRatePct}%`,
      均级: b.avgLevel,
      D牌金: b.avgRollGold,
      经验金: b.avgXpGold,
      拍卖金: b.avgAuctionSpent,
      三星: b.avgThreeStars,
      耗时ms: b.avgDecisionMs,
    }))
  );
  console.log(`完整报告已写入: ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
