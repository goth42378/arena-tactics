// Read aggregate results only. No simulation, no entrant imports.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'reports/v040';
const rulesPath = process.argv.find((arg) => arg.startsWith('--rules='))?.slice(8);
const rules = readFileSync(rulesPath || new URL('../configs/season1_rules.json', import.meta.url), 'utf8');
const sha = (text) => createHash('sha256').update(text).digest('hex');
const portableHashes = [sha(rules.replaceAll('\r\n', '\n')), sha(rules.replace(/\r?\n/g, '\r\n'))];
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
const sum = (rows, field) => rows.reduce((n, r) => n + r[field], 0);
const fingerprints = (suite) => Object.fromEntries(suite.reproducibility.entrantsMeta
  .filter((e) => e.kind === 'external').map((e) => [e.id, e.entryFileSha256]));
const stats = [];
const comparing = process.argv.includes('--compare-candidate');
const usedSeeds = new Set();
let source, entrants;
for (const [name, mode, games, seed] of [
  ['v032_1024', 'builtin', 1024, 640040],
  ['v032_ext_256', 'external', 256, 574012],
  ['release_1024', 'builtin', 1024, 640040],
  ['release_mirror_1024', 'mirror', 1024, 798030],
  ['release_ext_256', 'external', 256, 574012],
  ['release_mixed_256', 'external', 256, 875209],
  ...comparing ? [] : [['holdout_512', 'builtin', 512, 902111]],
]) {
  const s = read(name);
  const m = s.reproducibility;
  const a = s.actionHygiene;
  const isRelease = !name.startsWith('v032_');
  assert.equal(s.mode, mode, name);
  assert.equal(s.rulesVersion, 's1-xiyou-v' + (isRelease ? '0.4.0' : '0.3.2'), name);
  assert.equal(m.baseSeed, seed, name);
  assert.equal(m.seedFormula, 'baseSeed + gameIndex * 7919', name);
  assert.equal(m.plannedGames, games, name);
  assert.equal(m.completedGames, games, name);
  assert.equal(s.games, games, name);
  assert.equal(s.totalPlayerEntries, 8 * games, name);
  assert.equal(s.failedGames, 0, name);
  assert.equal(s.poolConservationRatePct, 100, name);
  assert.equal(s.ledgerConservationRatePct, 100, name);
  assert.equal(a.totalAttempted, a.totalAccepted + a.totalRejected, name);
  assert.equal(a.totalRejected, sum(s.contestants, 'rejectedActions'), name);
  assert.equal(a.totalAccepted, sum(s.contestants, 'acceptedActions'), name);
  assert.equal(a.totalFallbacks + a.totalTimeouts, 0, name);
  for (let i = 0; i < 8; i++) {
    assert.equal(s.contestants.reduce((n, c) => n + c.placementDist[i], 0), games, name);
  }
  assert.equal(sum(s.archetypeV2.strengthDistribution, 'wins'), games, name);
  if (mode === 'external') {
    const entries = fingerprints(s);
    assert.equal(Object.keys(entries).length, 4, name);
    for (const hash of Object.values(entries)) assert.match(hash, /^[a-f0-9]{64}$/);
    entrants ??= entries;
    assert.deepEqual(entries, entrants, name);
    assert.equal(s.contestants.length, name.includes('mixed') ? 8 : 4, name);
    for (const c of s.contestants) if (!entries[c.id]) assert.equal(c.rejectedActions, 0, c.id);
  } else assert.equal(a.totalRejected, 0, name);
  if (isRelease) {
    for (let i = 0; i < games; i++) {
      const gameSeed = seed + i * 7919;
      assert(!usedSeeds.has(gameSeed), 'Overlapping V0.4 seed ' + gameSeed);
      usedSeeds.add(gameSeed);
    }
    assert.ok(portableHashes.includes(m.rulesConfigSha256), name + ' has different rules');
    assert.match(m.sourceArchiveSha256, /^[a-f0-9]{64}$/);
    source ??= m.sourceArchiveSha256;
    assert.equal(m.sourceArchiveSha256, source, name);
    assert.equal(sum(s.finalLevelDistribution, 'entries'), games * 8, name);
    assert.equal(sum(s.finalLevelDistribution, 'top4'), games * 4, name);
    assert.equal(sum(s.finalLevelDistribution, 'wins'), games, name);
    if (comparing) {
      const candidate = read(name.replace('release_', 'v040_'));
      for (const key of ['finalLevelDistribution', 'seatFairness', 'actionHygiene', 'archetypeV2', 'pacingByStage']) {
        assert.deepEqual(s[key], candidate[key], name + ' changed ' + key);
      }
      assert.deepEqual(s.contestants.map((c) => c.placementDist), candidate.contestants.map((c) => c.placementDist), name);
    }
  }
  const fast = s.archetypeV2.economyRouteDistribution.find((r) => r.label === '快速升8');
  const reroll = s.archetypeV2.strengthDistribution.filter((r) => /^[123]费三星主C$/.test(r.label));
  stats.push({ name, games, machine: m.hostEnv.hostname, retries: m.retriedGames,
    accepted: a.totalAccepted, rejected: a.totalRejected, fast8Entries: fast?.allEntries ?? 0,
    fast8Wins: fast?.wins ?? 0, rerollCarryWins: sum(reroll, 'wins') });
}
console.table(stats);
console.log('Verified release package:', source);
