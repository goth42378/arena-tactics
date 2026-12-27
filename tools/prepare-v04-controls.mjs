// Run from the workstation experiment root containing baseline/ (c431604)
// and arena-tactics/ (candidate). Never edit either source directory.
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const candidate = join(root, 'arena-tactics');
const base = join(root, 'baseline');
const readRules = (dir) => JSON.parse(readFileSync(join(dir, 'configs/season1_rules.json'), 'utf8'));
const old = readRules(base);
const current = readRules(candidate);
if (old.gameVersion !== '0.3.2' || current.gameVersion !== '0.4.0') throw Error('Unexpected source versions');

for (const arm of ['mechanics', 'policy', 'economy']) {
  const dir = join(root, 'control-' + arm);
  if (existsSync(dir)) throw Error('Control already exists: ' + dir);
  mkdirSync(dir);
  for (const part of ['apps/tournament/src', 'competitors/contract.mjs', 'tsconfig.base.json', 'package.json']) {
    cpSync(join(candidate, part), join(dir, part), { recursive: true });
  }
  for (const pkg of ['ai-sdk', 'bots', 'shared', 'game-core', 'combat-engine', 'economy-engine', 'content', 'replay']) {
    const src = arm === 'mechanics' && pkg === 'bots' ? base : candidate;
    cpSync(join(src, 'packages', pkg), join(dir, 'packages', pkg), { recursive: true });
  }
  const cfg = structuredClone(current);
  cfg.rulesVersion += '-control-' + arm;
  if (arm !== 'economy') {
    cfg.economy = old.economy;
    cfg.shopOddsByLevel = old.shopOddsByLevel;
    cfg.combat.stageBaseDamage = old.combat.stageBaseDamage;
  }
  for (const cost of Object.keys(cfg.combat.threeStarByCost)) {
    cfg.combat.threeStarByCost[cost] = { hp: 3.85, ad: 2.95, ap: 0 };
  }
  mkdirSync(join(dir, 'configs'));
  writeFileSync(join(dir, 'configs/season1_rules.json'), JSON.stringify(cfg, null, 2) + '\n');
  // Share the loader only. Every control must resolve its *own* engine/config.
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(join(candidate, 'node_modules/tsx'), join(dir, 'node_modules/tsx'), 'junction');
  symlinkSync(join(dir, 'packages'), join(dir, 'node_modules/@arena'), 'junction');
}
