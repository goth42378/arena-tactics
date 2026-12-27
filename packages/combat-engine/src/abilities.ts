import type { DamageType, HexCoord, SeededRng } from '@arena/shared';
import { CHAMPION_BY_ID } from '@arena/content';
import { HexGrid, hexDistance, hexNeighbors } from './hexGrid';
import { CombatUnit } from './runtimeUnit';

export interface CombatHost {
  nowSec: number;
  rng: SeededRng;
  grid: HexGrid;
  units: CombatUnit[];
  getAliveEnemies(team: 0 | 1): CombatUnit[];
  getAliveAllies(team: 0 | 1): CombatUnit[];
  getNonSummonDeathCount(team?: 0 | 1): number;
  dealDamage(
    attacker: CombatUnit,
    target: CombatUnit,
    rawAmount: number,
    damageType: DamageType,
    opts?: { isAbility?: boolean; canCrit?: boolean; triggerDepth?: number; label?: string }
  ): number;
  healUnit(source: CombatUnit, target: CombatUnit, amount: number, label?: string): number;
  shieldUnit(source: CombatUnit, target: CombatUnit, amount: number, durationSec: number, label?: string): number;
  applyStun(source: CombatUnit, target: CombatUnit, durationSec: number): boolean;
  applySilence(source: CombatUnit, target: CombatUnit, durationSec: number): void;
  applyGrievous(source: CombatUnit, target: CombatUnit, pct: number, durationSec: number): void;
  applyWeaken(source: CombatUnit, target: CombatUnit, pct: number, durationSec: number): void;
  applyResistShred(source: CombatUnit, target: CombatUnit, armorPct: number, mrPct: number, durationSec: number): void;
  addDot(source: CombatUnit, target: CombatUnit, kind: 'burn' | 'poison', totalDmg: number, durationSec: number, isTrue: boolean): void;
  repositionUnit(unit: CombatUnit, dest: HexCoord, label: string): boolean;
  spawnSummon(owner: CombatUnit, spec: { name: string; pos: HexCoord; hp: number; ad: number; armor: number; mr: number; durationSec: number }): CombatUnit | null;
  emit(ev: {
    kind: 'cast' | 'status' | 'trait_proc' | 'projectile' | 'move';
    actorUid?: string;
    targetUid?: string;
    fromRow?: number;
    fromCol?: number;
    toRow?: number;
    toCol?: number;
    amount?: number;
    label?: string;
  }): void;
}

function starIdx(unit: CombatUnit): 0 | 1 | 2 {
  return unit.star === 1 ? 0 : unit.star === 2 ? 1 : 2;
}

function apScale(unit: CombatUnit, host: CombatHost): number {
  return 1 + unit.getEffectiveAp(host.nowSec) / 100;
}

function findDensestEnemyCenter(enemies: CombatUnit[], radius: number): CombatUnit | null {
  if (enemies.length === 0) return null;
  let best = enemies[0];
  let bestCount = -1;
  for (const e of enemies) {
    const cnt = enemies.filter((o) => hexDistance(e.pos, o.pos) <= radius).length;
    if (cnt > bestCount) {
      bestCount = cnt;
      best = e;
    }
  }
  return best;
}

/**
 * Registry of ALL 40 original champion abilities + 3 Mechanical Construct abilities.
 * Every single champion executes distinct, rule-accurate tactical mechanics!
 */
export function executeChampionAbility(unit: CombatUnit, primaryTarget: CombatUnit | null, host: CombatHost): void {
  const now = host.nowSec;
  const enemies = host.getAliveEnemies(unit.team);
  const allies = host.getAliveAllies(unit.team);
  const target = primaryTarget && primaryTarget.isTargetable(now) ? primaryTarget : enemies[0] ?? null;

  // Handle Mechanical Constructs first
  if (unit.constructType) {
    executeConstructAbility(unit, target, host);
    return;
  }

  const def = CHAMPION_BY_ID[unit.championId];
  if (!def) return;

  const si = starIdx(unit);
  const v1 = def.ability.baseValues[si];
  const v2 = def.ability.secondaryValues ? def.ability.secondaryValues[si] : 0;
  const apMult = apScale(unit, host);
  const ad = unit.getEffectiveAd(now);
  const castBoost = 1 + unit.nextCastBonusAmp;
  unit.nextCastBonusAmp = 0;

  host.emit({
    kind: 'cast',
    actorUid: unit.uid,
    targetUid: target?.uid,
    fromRow: unit.pos.row,
    fromCol: unit.pos.col,
    toRow: target?.pos.row ?? unit.pos.row,
    toCol: target?.pos.col ?? unit.pos.col,
    label: def.ability.name,
  });

  switch (def.ability.id) {
    // ==================== F01 花果齐天 ====================
    case 'tielei_bastion': {
      host.shieldUnit(unit, unit, v1 * apMult * castBoost, def.ability.durationSec ?? 4, '禅杖护体');
      unit.setOrRefreshTimedBuff('dr_pct', v2, def.ability.durationSec ?? 4, now);
      break;
    }
    case 'huiya_bloodbite': {
      if (target) {
        host.dealDamage(unit, target, (v1 + ad * 0.9) * castBoost, 'physical', { isAbility: true, label: '倒打一耙' });
      }
      host.healUnit(unit, unit, v2 * apMult, '化斋回血');
      break;
    }
    case 'chiyu_cleave': {
      const center = target ?? unit;
      const hitList = enemies.filter((e) => hexDistance(unit.pos, e.pos) <= 1 || (target && hexDistance(center.pos, e.pos) <= 1));
      const targets = hitList.length > 0 ? hitList : target ? [target] : [];
      for (const e of targets) {
        host.dealDamage(unit, e, (v1 + ad * v2) * castBoost, 'physical', { isAbility: true, label: '随心横扫' });
      }
      break;
    }
    case 'huochong_blast': {
      if (!target) break;
      const dmg = (v1 + ad * 1.1) * castBoost;
      host.dealDamage(unit, target, dmg, 'physical', { isAbility: true, label: '三昧真火' });
      for (const e of enemies) {
        if (e.uid !== target.uid && hexDistance(target.pos, e.pos) <= 1) {
          host.dealDamage(unit, e, dmg * v2, 'physical', { isAbility: true, label: '真火溅射' });
        }
      }
      break;
    }
    case 'fenfeng_whirl': {
      if (target) {
        const dashCell = host.grid.findNearestFreeHex(target.pos, 1, unit.uid);
        if (dashCell) host.repositionUnit(unit, dashCell, '风火冲阵');
      }
      const hits = enemies.filter((e) => hexDistance(unit.pos, e.pos) <= 1);
      for (const e of hits) {
        host.dealDamage(unit, e, (v1 + ad * 1.0) * castBoost, 'physical', { isAbility: true, label: '火尖旋枪' });
        host.addDot(unit, e, 'burn', e.maxHp * 0.06, 3, true);
      }
      break;
    }
    case 'tiexue_bulwark': {
      for (const a of allies) {
        if (hexDistance(unit.pos, a.pos) <= 2) {
          host.shieldUnit(unit, a, v1 * apMult * castBoost, 4, '平天庇护');
        }
      }
      for (const e of enemies) {
        if (hexDistance(unit.pos, e.pos) <= 2) {
          e.tauntTargetUid = unit.uid;
          e.tauntUntil = now + 2.0;
          host.dealDamage(unit, e, v2 * apMult * castBoost, 'physical', { isAbility: true, label: '平天怒吼' });
        }
      }
      break;
    }
    case 'zhanwang_banner': {
      for (const a of allies) {
        if (hexDistance(unit.pos, a.pos) <= 2) {
          a.setOrRefreshTimedBuff('as_pct', v2, 5, now, unit.championId);
          a.setOrRefreshTimedBuff('ad_pct', 0.2, 5, now, unit.championId);
        }
      }
      const missingBonus = 1 + (1 - unit.hp / Math.max(1, unit.maxHp)) * 0.5;
      const hits = enemies.filter((e) => hexDistance(unit.pos, e.pos) <= 2);
      for (const e of hits) {
        host.dealDamage(unit, e, (v1 + ad * 1.2) * missingBonus * castBoost, 'physical', { isAbility: true, label: '大闹天宫' });
      }
      break;
    }

    // ==================== F02 昆仑仙庭 ====================
    case 'xinghuo_bolts': {
      if (!target) break;
      const each = (v1 * apMult * castBoost) / 2;
      host.dealDamage(unit, target, each, 'magic', { isAbility: true, label: '雷公珠' });
      if (target.alive) host.dealDamage(unit, target, each, 'magic', { isAbility: true, label: '雷公珠' });
      break;
    }
    case 'yinling_ward': {
      const lowest = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] ?? unit;
      host.shieldUnit(unit, lowest, v1 * apMult * castBoost, 4, '慈悲佛光');
      host.healUnit(unit, lowest, v2 * apMult * castBoost, '佛光普照');
      break;
    }
    case 'xingfu_bind': {
      if (!target) break;
      host.dealDamage(unit, target, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '玲珑镇压' });
      host.applyStun(unit, target, v2);
      target.setOrRefreshTimedBuff('as_slow', 0.35, 4, now);
      break;
    }
    case 'liuguang_beam': {
      if (!target) break;
      const maxBounces = Math.max(2, Math.round(v2));
      const hitSet = new Set<string>([target.uid]);
      let cur: CombatUnit = target;
      for (let i = 0; i < maxBounces; i++) {
        host.dealDamage(unit, cur, v1 * apMult * castBoost * Math.pow(0.88, i), 'magic', { isAbility: true, label: '仙光折射' });
        const next = enemies
          .filter((e) => !hitSet.has(e.uid) && e.alive)
          .sort((a, b) => hexDistance(cur.pos, a.pos) - hexDistance(cur.pos, b.pos))[0];
        if (!next || hexDistance(cur.pos, next.pos) > 3) break;
        hitSet.add(next.uid);
        cur = next;
      }
      break;
    }
    case 'yueshi_eclipse': {
      const center = findDensestEnemyCenter(enemies, 2);
      if (!center) break;
      for (const e of enemies) {
        if (hexDistance(center.pos, e.pos) <= 2) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '广寒月落' });
          host.applySilence(unit, e, 1.25);
        }
      }
      break;
    }
    case 'xingzhu_reconstruct': {
      const center = findDensestEnemyCenter(enemies, 2);
      if (center) {
        for (const e of enemies) {
          if (hexDistance(center.pos, e.pos) <= 2) {
            host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '封神敕令' });
          }
        }
      }
      for (const a of allies) {
        if (hexDistance(unit.pos, a.pos) <= 2) {
          a.nextCastBonusAmp = Math.max(a.nextCastBonusAmp, v2);
        }
      }
      break;
    }

    // ==================== F03 四海灵林 ====================
    case 'taiwei_grow': {
      const bonusMax = Math.round(v2 * apMult);
      unit.maxHp += bonusMax;
      host.healUnit(unit, unit, (v1 + bonusMax * 0.5) * apMult * castBoost, '玄龟延寿');
      break;
    }
    case 'qingzhi_vinearrow': {
      if (!target) break;
      host.dealDamage(unit, target, (v1 + ad * 0.8) * castBoost, 'physical', { isAbility: true, label: '碧波灵箭' });
      host.addDot(unit, target, 'poison', v2 * apMult * castBoost, 4, false);
      break;
    }
    case 'yanmu_bark': {
      host.shieldUnit(unit, unit, v1 * apMult * castBoost, 5, '黑风铁甲');
      unit.setOrRefreshTimedBuff('armor_flat', v2, 5, now);
      unit.setOrRefreshTimedBuff('mr_flat', v2, 5, now);
      break;
    }
    case 'luming_link': {
      const sorted = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      const a1 = sorted[0] ?? unit;
      const a2 = sorted[1] ?? unit;
      host.healUnit(unit, a1, v1 * apMult * castBoost, '九色灵犀');
      if (a2.uid !== a1.uid) {
        host.healUnit(unit, a2, v1 * apMult * castBoost, '九色灵犀');
        a1.linkedAllyUid = a2.uid;
        a2.linkedAllyUid = a1.uid;
        a1.linkedUntil = now + 5;
        a2.linkedUntil = now + 5;
      }
      a1.linkDrUntil = now + 5;
      a2.linkDrUntil = now + 5;
      break;
    }
    case 'fengji_dance': {
      const reachable = enemies
        .filter((e) => hexDistance(unit.pos, e.pos) <= 3)
        .sort((a, b) => hexDistance(unit.pos, a.pos) - hexDistance(unit.pos, b.pos))
        .slice(0, 3);
      const list = reachable.length > 0 ? reachable : target ? [target] : [];
      for (const e of list) {
        const slot = host.grid.findNearestFreeHex(e.pos, 1, unit.uid);
        if (slot) host.repositionUnit(unit, slot, '冰戟突进');
        host.dealDamage(unit, e, (v1 + ad * 0.85) * castBoost, 'physical', { isAbility: true, label: '冰戟破浪' });
        host.healUnit(unit, unit, v2 * apMult, '龙元回春');
      }
      break;
    }
    case 'gushu_root': {
      for (const e of enemies) {
        if (hexDistance(unit.pos, e.pos) <= 2) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '呼风唤雨' });
          host.applyStun(unit, e, 1.5);
        }
      }
      for (const a of allies) {
        if (hexDistance(unit.pos, a.pos) <= 2) {
          host.healUnit(unit, a, v2 * apMult * castBoost, '甘霖普降');
        }
      }
      break;
    }

    // ==================== F04 狮驼魔域 ====================
    case 'heiyu_backstab': {
      if (!target) break;
      const isBackstab = target.targetUid !== unit.uid;
      const mult = isBackstab ? 1.5 : 1.0;
      host.dealDamage(unit, target, (v1 + ad * 1.1) * mult * castBoost, 'physical', { isAbility: true, label: isBackstab ? '画皮背刺!' : '白骨利爪' });
      break;
    }
    case 'duya_mist': {
      const center = target ?? enemies[0];
      if (!center) break;
      for (const e of enemies) {
        if (hexDistance(center.pos, e.pos) <= 1) {
          host.addDot(unit, e, 'poison', v1 * apMult * castBoost, 4, false);
          host.applyGrievous(unit, e, 0.40, 4);
        }
      }
      break;
    }
    case 'shuangya_twin': {
      if (target) {
        host.dealDamage(unit, target, (v1 + ad * 0.95) * castBoost, 'physical', { isAbility: true, label: '狐火袭魂' });
      }
      const low = enemies
        .filter((e) => e.alive && hexDistance(unit.pos, e.pos) <= 3)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (low) {
        const slot = host.grid.findNearestFreeHex(low.pos, 1, unit.uid);
        if (slot) host.repositionUnit(unit, slot, '魅影闪袭');
        host.dealDamage(unit, low, (v1 + ad * 0.95) * castBoost, 'physical', { isAbility: true, label: '狐火双袭' });
      }
      break;
    }
    case 'yenu_hunt': {
      const prey = [...enemies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (!prey) break;
      for (let i = 0; i < 3; i++) {
        if (!prey.alive) break;
        const lowBonus = prey.hp / prey.maxHp < 0.45 ? 1.35 : 1.0;
        host.dealDamage(unit, prey, (v1 + ad * 0.55) * lowBonus * castBoost, 'physical', { isAbility: true, label: '盘丝三箭' });
      }
      break;
    }
    case 'yexiao_execute': {
      unit.untargetableUntil = now + 0.75;
      const prey = [...enemies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (!prey) break;
      const slot = host.grid.findNearestFreeHex(prey.pos, 1, unit.uid);
      if (slot) host.repositionUnit(unit, slot, '抟风俯冲');
      host.dealDamage(unit, prey, (v1 + ad * 1.45) * castBoost, 'physical', { isAbility: true, label: '抟风斩杀' });
      let executed = !prey.alive;
      if (prey.alive && prey.hp / prey.maxHp <= v2) {
        host.dealDamage(unit, prey, prey.hp + prey.getTotalShield(now) + 100, 'true', { isAbility: true, canCrit: false, label: '大鹏处决!' });
        executed = !prey.alive;
      }
      if (executed && unit.alive) {
        host.healUnit(unit, unit, unit.maxHp * 0.20, '大鹏嗜血');
        if (unit.maxMana < 900) unit.mana = Math.min(unit.maxMana, unit.mana + 15);
      }
      break;
    }

    // ==================== F05 墨家天工 ====================
    case 'maoding_armor': {
      host.shieldUnit(unit, unit, v1 * apMult * castBoost, 4, '遁地玄甲');
      unit.setOrRefreshTimedBuff('armor_flat', v2, 4, now);
      unit.setOrRefreshTimedBuff('mr_flat', v2, 4, now);
      break;
    }
    case 'huoyao_grenade': {
      const farthest = [...enemies].sort((a, b) => hexDistance(unit.pos, b.pos) - hexDistance(unit.pos, a.pos))[0];
      if (!farthest) break;
      for (const e of enemies) {
        if (hexDistance(farthest.pos, e.pos) <= 1) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '幌金爆裂' });
        }
      }
      break;
    }
    case 'tongquan_punch': {
      if (!target) break;
      host.dealDamage(unit, target, (v1 + ad * 1.0) * castBoost, 'physical', { isAbility: true, label: '宣花重锤' });
      if (host.applyStun(unit, target, v2)) {
        const kb = host.grid.findKnockbackHex(unit.pos, target.pos);
        if (kb) host.repositionUnit(target, kb, '击退');
      }
      break;
    }
    case 'cihe_pull': {
      const center = target ?? enemies[0];
      if (!center) break;
      for (const e of enemies) {
        if (hexDistance(center.pos, e.pos) <= 2) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '紫金吸纳' });
          host.applyResistShred(unit, e, 0.22, 0.22, 4);
          if (e.uid !== center.uid) {
            const closer = hexNeighbors(e.pos)
              .filter((c) => host.grid.isFree(c))
              .sort((a, b) => hexDistance(a, center.pos) - hexDistance(b, center.pos))[0];
            if (closer && hexDistance(closer, center.pos) < hexDistance(e.pos, center.pos)) {
              host.repositionUnit(e, closer, '葫芦牵引');
            }
          }
        }
      }
      break;
    }
    case 'tiangong_overclock': {
      const construct = allies.find((a) => Boolean(a.constructType));
      const buffTarget = construct ?? [...allies].sort((a, b) => b.getEffectiveAd(now) - a.getEffectiveAd(now))[0] ?? unit;
      host.shieldUnit(unit, buffTarget, v2 * apMult * castBoost, 4, '鬼斧超载');
      buffTarget.setOrRefreshTimedBuff('as_pct', 0.40, 4, now, unit.championId);
      for (const e of enemies) {
        if (hexDistance(buffTarget.pos, e.pos) <= 2) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '机关雷震' });
          host.applyStun(unit, e, 1.0);
        }
      }
      break;
    }

    // ==================== F06 天庭神将 ====================
    case 'bailing_focus': {
      if (!target) break;
      const focusMult = 1 + Math.min(6, unit.focusHitStacks) * 0.06;
      host.dealDamage(unit, target, (v1 + ad * 1.0) * focusMult * castBoost, 'physical', { isAbility: true, label: '捣药飞杵' });
      unit.addTimedBuff('as_pct', 0.15, 3, now);
      break;
    }
    case 'fengxing_intercept': {
      const backlineAllies = allies.filter((a) => a.role === 'ranged_carry' || a.role === 'caster');
      const threat = enemies.find((e) => backlineAllies.some((b) => hexDistance(e.pos, b.pos) <= 2)) ?? target;
      if (threat) {
        const slot = host.grid.findNearestFreeHex(threat.pos, 1, unit.uid);
        if (slot) host.repositionUnit(unit, slot, '神犬护主');
        host.dealDamage(unit, threat, (v1 + ad * 0.9) * castBoost, 'physical', { isAbility: true, label: '哮天扑咬' });
        if (host.applyStun(unit, threat, 1.0)) {
          const kb = host.grid.findKnockbackHex(unit.pos, threat.pos);
          if (kb) host.repositionUnit(threat, kb, '神犬击退');
        }
      }
      host.shieldUnit(unit, unit, v2 * apMult, 4, '哮天护盾');
      break;
    }
    case 'feisun_swoop': {
      const far = [...enemies].sort((a, b) => hexDistance(unit.pos, b.pos) - hexDistance(unit.pos, a.pos))[0];
      if (far) {
        const slot = host.grid.findNearestFreeHex(far.pos, 1, unit.uid);
        if (slot) host.repositionUnit(unit, slot, '风雷掠空');
        host.dealDamage(unit, far, (v1 + ad * 1.15) * castBoost, 'physical', { isAbility: true, canCrit: true, label: '风雷双翅' });
      }
      unit.dodgePct = Math.max(unit.dodgePct, 0.35);
      unit.dodgeUntil = Math.max(unit.dodgeUntil, now + 3.0);
      break;
    }
    case 'chuanyun_pierce': {
      if (!target) break;
      // Pierce along straight vector from unit through target across arena
      const dr = target.pos.row - unit.pos.row;
      const dc = target.pos.col - unit.pos.col;
      const len = Math.max(1, Math.hypot(dr, dc));
      const nr = dr / len;
      const nc = dc / len;
      const pierced = enemies.filter((e) => {
        const er = e.pos.row - unit.pos.row;
        const ec = e.pos.col - unit.pos.col;
        const proj = er * nr + ec * nc;
        if (proj <= 0) return false;
        const perp = Math.abs(er * nc - ec * nr);
        return perp <= 1.15;
      });
      const list = pierced.length > 0 ? pierced : [target];
      for (const e of list) {
        host.applyResistShred(unit, e, 0.25, 0, 4);
        host.dealDamage(unit, e, (v1 + ad * 1.45) * castBoost, 'physical', { isAbility: true, label: '天眼贯云' });
      }
      break;
    }

    // ==================== F07 幽冥地府 ====================
    case 'guzu_remains': {
      host.shieldUnit(unit, unit, v1 * apMult * castBoost, 4, '冥骨壁垒');
      break;
    }
    case 'hundeng_soulshield': {
      const deadAllies = host.getNonSummonDeathCount(unit.team);
      const shieldVal = (v1 + deadAllies * v2) * apMult * castBoost;
      const sorted = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
      for (const a of sorted) {
        host.shieldUnit(unit, a, shieldVal, 4, '招魂引灯');
      }
      break;
    }
    case 'zhougu_curse': {
      const center = target ?? enemies[0];
      if (!center) break;
      for (const e of enemies) {
        if (hexDistance(center.pos, e.pos) <= 1) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '忘川迷汤' });
          host.applyWeaken(unit, e, v2, 5);
        }
      }
      break;
    }
    case 'minghuang_wraith': {
      const center = findDensestEnemyCenter(enemies, 2);
      if (!center) break;
      const totalDead = Math.min(8, host.getNonSummonDeathCount());
      const mult = 1 + totalDead * v2;
      for (const e of enemies) {
        if (hexDistance(center.pos, e.pos) <= 2) {
          host.dealDamage(unit, e, v1 * apMult * mult * castBoost, 'magic', { isAbility: true, label: '生死簿' });
        }
      }
      break;
    }

    // ==================== F08 财神宝阁 ====================
    case 'shuishou_barrel': {
      host.healUnit(unit, unit, v1 * apMult * castBoost, '聚宝金钵');
      unit.setOrRefreshTimedBuff('dr_pct', 0.25, 3.5, now);
      for (const e of enemies) {
        if (hexDistance(unit.pos, e.pos) <= 1) {
          host.dealDamage(unit, e, v2 * apMult * castBoost, 'magic', { isAbility: true, label: '金钵震击' });
        }
      }
      break;
    }
    case 'dutu_cards': {
      if (!target) break;
      const cardType = host.rng.nextInt(0, 2); // 0=Gold, 1=Red, 2=Blue (deterministic stream!)
      if (cardType === 0) {
        host.dealDamage(unit, target, v1 * 1.15 * apMult * castBoost, 'magic', { isAbility: true, canCrit: true, label: '落宝金钱' });
        host.applyStun(unit, target, 1.4);
      } else if (cardType === 1) {
        for (const e of enemies) {
          if (hexDistance(target.pos, e.pos) <= 1) {
            host.dealDamage(unit, e, v1 * 0.95 * apMult * castBoost, 'magic', { isAbility: true, label: '赤焰定海珠' });
          }
        }
      } else {
        host.dealDamage(unit, target, v1 * 1.35 * apMult * castBoost, 'magic', { isAbility: true, label: '碧水定海珠' });
        unit.mana = Math.min(unit.maxMana, unit.mana + 20);
      }
      break;
    }
    case 'lianjinshi_elixir': {
      const center = target ?? enemies[0] ?? unit;
      for (const a of allies) {
        if (hexDistance(unit.pos, a.pos) <= 2 || hexDistance(center.pos, a.pos) <= 2) {
          host.healUnit(unit, a, v2 * apMult * castBoost, '九转金丹');
          a.setOrRefreshTimedBuff('as_pct', 0.25, 4, now, unit.championId);
          a.setOrRefreshTimedBuff('ad_pct', 0.20, 4, now, unit.championId);
        }
      }
      for (const e of enemies) {
        if (hexDistance(center.pos, e.pos) <= 2) {
          host.dealDamage(unit, e, v1 * apMult * castBoost, 'magic', { isAbility: true, label: '八卦丹火' });
        }
      }
      break;
    }
  }
}

function executeConstructAbility(unit: CombatUnit, target: CombatUnit | null, host: CombatHost): void {
  const tier = Math.max(1, unit.constructTier);
  const allies = host.getAliveAllies(unit.team);
  const enemies = host.getAliveEnemies(unit.team);
  host.emit({ kind: 'cast', actorUid: unit.uid, label: `${unit.name}技能` });

  if (unit.constructType === 'heavy_bastion') {
    host.shieldUnit(unit, unit, 260 * tier, 4, '壁垒护盾');
    if (tier >= 2) {
      for (const e of enemies) {
        if (hexDistance(unit.pos, e.pos) <= 1) {
          host.dealDamage(unit, e, 110 * tier, 'magic', { isAbility: true, label: '壁垒反震' });
          if (tier >= 3) {
            e.tauntTargetUid = unit.uid;
            e.tauntUntil = host.nowSec + 2.0;
          }
        }
      }
    }
  } else if (unit.constructType === 'auto_turret') {
    if (!target) return;
    const dmg = 140 * tier + unit.getEffectiveAd(host.nowSec) * 0.8;
    host.dealDamage(unit, target, dmg, 'physical', { isAbility: true, label: '炮台齐射' });
    if (tier >= 2) {
      for (const e of enemies) {
        if (e.uid !== target.uid && hexDistance(target.pos, e.pos) <= 1) {
          host.dealDamage(unit, e, dmg * 0.6, 'physical', { isAbility: true, label: '炮台溅射' });
        }
      }
    }
    if (tier >= 3) {
      host.applyResistShred(unit, target, 0.25, 0, 4);
      if (target.alive) host.dealDamage(unit, target, dmg * 0.7, 'physical', { isAbility: true, label: '双管连射' });
    }
  } else if (unit.constructType === 'energy_nexus') {
    const radius = tier >= 3 ? 8 : 2;
    for (const a of allies) {
      if (hexDistance(unit.pos, a.pos) <= radius) {
        host.shieldUnit(unit, a, 140 * tier, 4, '能量护盾');
        a.mana = Math.min(a.maxMana, a.mana + 12 * tier);
        if (tier >= 2) a.setOrRefreshTimedBuff('as_pct', 0.18 * tier, 4, host.nowSec, 'construct');
      }
    }
  }
}
